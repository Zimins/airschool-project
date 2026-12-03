-- Permission matrix for anon / member / admin after migrations 030-032.
-- Run by run.sh on a throwaway Postgres (00_supabase_stub.sql + baseline +
-- migrations). Every check runs as the given role with that user's JWT claims
-- and is rolled back, so checks do not affect each other.
-- Each check prints "PASS <label>" or "FAIL <label>: expected ..., got ...".
--
-- Outcomes: rows=N (rows read or written), denied (permission or RLS error),
-- missing (table/function does not exist), ok (statement ran), or the value
-- returned by a 'value' check.

\set ON_ERROR_STOP 1
SET client_min_messages = warning;
\pset tuples_only on
\pset format unaligned

-- ---------------------------------------------------------------------------
-- Harness
-- ---------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS sectest;
GRANT USAGE ON SCHEMA sectest TO anon, authenticated;

CREATE OR REPLACE FUNCTION sectest.check(label text, kind text, q text, expected text)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  n bigint;
  v text;
  got text;
  detail text := '';
BEGIN
  BEGIN
    IF kind = 'count' THEN
      EXECUTE format('SELECT count(*) FROM (%s) s', q) INTO n;
      got := 'rows=' || n;
    ELSIF kind = 'dml' THEN
      EXECUTE format('WITH r AS (%s RETURNING 1) SELECT count(*) FROM r', q) INTO n;
      got := 'rows=' || n;
    ELSIF kind = 'value' THEN
      EXECUTE q INTO v;
      got := coalesce(v, 'null');
    ELSE
      EXECUTE q;
      got := 'ok';
    END IF;
    RAISE EXCEPTION USING ERRCODE = 'SECTR', MESSAGE = got;  -- always roll back
  EXCEPTION
    WHEN SQLSTATE 'SECTR' THEN got := SQLERRM;
    WHEN insufficient_privilege THEN got := 'denied'; detail := SQLERRM;
    WHEN undefined_table OR undefined_function OR undefined_column THEN got := 'missing'; detail := SQLERRM;
    WHEN OTHERS THEN got := 'error ' || SQLSTATE || ' ' || SQLERRM;
  END;
  IF got = expected THEN
    RETURN 'PASS ' || label;
  END IF;
  RETURN 'FAIL ' || label || ': expected ' || expected || ', got ' || got
    || CASE WHEN detail <> '' THEN ' (' || detail || ')' ELSE '' END;
END;
$$;
GRANT EXECUTE ON FUNCTION sectest.check(text, text, text, text) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures (as the database owner)
-- ---------------------------------------------------------------------------
-- Member A has set user_metadata.role = 'admin' on themselves (any user can).
INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', 'member.a@example.test', now(), '{"role":"admin"}'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'member.b@example.test', now(), '{}'),
  ('cccccccc-0000-4000-8000-000000000003', 'admin@example.test', now(), '{}');
INSERT INTO public.admin_users (id, email, role) VALUES
  ('cccccccc-0000-4000-8000-000000000003', 'admin@example.test', 'admin');
-- profiles.nickname is NOT NULL, so the signup trigger's insert fails (it only
-- warns); the app upserts the profile with a nickname after sign-up.
INSERT INTO public.profiles (id, nickname) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Member A'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'Member B'),
  ('cccccccc-0000-4000-8000-000000000003', 'Admin')
ON CONFLICT (id) DO UPDATE SET nickname = EXCLUDED.nickname;

INSERT INTO public.flight_schools (id, name, location, city, country, status) VALUES
  ('5c000000-0000-4000-8000-000000000001', 'Test School', 'Austin, TX', 'Austin', 'USA', 'active');
INSERT INTO public.programs (id, school_id, name, status) VALUES
  ('90000000-0000-4000-8000-000000000001', '5c000000-0000-4000-8000-000000000001', 'PPL', 'active');
INSERT INTO public.reviews (id, school_id, user_id, user_name, rating, title, content, status) VALUES
  ('7e000000-0000-4000-8000-000000000001', '5c000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Member A', 5, 'Great', 'Great school', 'approved'),
  ('7e000000-0000-4000-8000-000000000002', '5c000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'Member B', 2, 'Hmm', 'Waiting for moderation', 'pending');
INSERT INTO public.community_posts (id, title, author_id, author_name, category, content) VALUES
  ('b0000000-0000-4000-8000-00000000000b', 'B post', 'bbbbbbbb-0000-4000-8000-000000000002', 'Member B', 'Tips', 'Hello');
INSERT INTO public.admin_activity_logs (admin_id, action, entity_type) VALUES
  ('cccccccc-0000-4000-8000-000000000003', 'test', 'test');
INSERT INTO public.study_materials (title, author, category, content) VALUES ('Guide', 'Admin', 'Written Test', 'Body');
INSERT INTO public.legal_documents (slug, title, content) VALUES ('terms', 'Terms', 'Terms body')
  ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.app_settings (setting_key, setting_value) VALUES ('app_name', 'Preflightnet')
  ON CONFLICT (setting_key) DO NOTHING;

INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES
  ('school-images', 'schools/school_1.jpg', 'cccccccc-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000003');

-- Columns that anon can read and whose name looks like personal data.
CREATE OR REPLACE VIEW sectest.anon_pii_columns AS
  SELECT cl.relname || '.' || a.attname AS col
  FROM pg_class cl
  JOIN pg_namespace n ON n.oid = cl.relnamespace
  JOIN pg_attribute a ON a.attrelid = cl.oid AND a.attnum > 0 AND NOT a.attisdropped
  WHERE n.nspname = 'public'
    AND cl.relkind IN ('r', 'v', 'm', 'p', 'f')
    AND a.attname ~* '(email|password|token|phone|ip_address)'
    AND has_column_privilege('anon', cl.oid, a.attnum, 'SELECT')
    -- business contact details of flight schools are public by design
    AND cl.relname <> 'flight_schools';
GRANT SELECT ON sectest.anon_pii_columns TO anon, authenticated;

-- ===========================================================================
-- anon (signed out, public anon key)
-- ===========================================================================
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
SET ROLE anon;

SELECT sectest.check('anon: no readable e-mail/password/token columns', 'count', 'SELECT * FROM sectest.anon_pii_columns', 'rows=0');
SELECT sectest.check('anon: profiles readable (nickname only)', 'count', 'SELECT id, nickname FROM public.profiles', 'rows=3');
SELECT sectest.check('anon: auth.users not readable', 'count', 'SELECT id FROM auth.users', 'denied');
SELECT sectest.check('anon: admin_users not readable', 'count', 'SELECT id FROM public.admin_users', 'denied');
SELECT sectest.check('anon: only approved reviews', 'count', 'SELECT id FROM public.reviews', 'rows=1');
SELECT sectest.check('anon: reviews.user_email gone', 'count', 'SELECT user_email FROM public.reviews', 'missing');
SELECT sectest.check('anon: admin_activity_logs not readable', 'count', 'SELECT id FROM public.admin_activity_logs', 'denied');
SELECT sectest.check('anon: legal_document_versions not readable', 'count', 'SELECT id FROM public.legal_document_versions', 'denied');
SELECT sectest.check('anon: password_reset_tokens gone', 'count', 'SELECT id FROM public.password_reset_tokens', 'missing');
SELECT sectest.check('anon: legacy users table gone', 'count', 'SELECT * FROM public.users', 'missing');
SELECT sectest.check('anon: flight_schools readable', 'count', 'SELECT id FROM public.flight_schools', 'rows=1');

SELECT sectest.check('anon: insert community_posts', 'dml', $q$INSERT INTO public.community_posts (title, author_name, category, content) VALUES ('x', 'x', 'Tips', 'x')$q$, 'denied');
SELECT sectest.check('anon: update flight_schools', 'dml', $q$UPDATE public.flight_schools SET name = 'x'$q$, 'denied');
SELECT sectest.check('anon: update app_settings', 'dml', $q$UPDATE public.app_settings SET setting_value = 'x'$q$, 'denied');
SELECT sectest.check('anon: delete profiles', 'dml', $q$DELETE FROM public.profiles$q$, 'denied');
SELECT sectest.check('anon: insert programs', 'dml', $q$INSERT INTO public.programs (school_id, name) VALUES ('5c000000-0000-4000-8000-000000000001', 'x')$q$, 'denied');
SELECT sectest.check('anon: insert reviews', 'dml', $q$INSERT INTO public.reviews (school_id, user_name, rating, title, content) VALUES ('5c000000-0000-4000-8000-000000000001', 'x', 5, 'x', 'x')$q$, 'denied');

SELECT sectest.check('anon: update_user_role_by_email() removed', 'exec', $q$SELECT public.update_user_role_by_email('member.a@example.test', 'admin')$q$, 'missing');
SELECT sectest.check('anon: delete_user() not callable', 'exec', 'SELECT public.delete_user()', 'denied');
SELECT sectest.check('anon: cleanup_expired_reset_tokens() removed', 'exec', 'SELECT public.cleanup_expired_reset_tokens()', 'missing');
SELECT sectest.check('anon: is_admin() = false', 'value', 'SELECT public.is_admin()::text', 'false');

SELECT sectest.check('anon: list school-images', 'count', $q$SELECT id FROM storage.objects WHERE bucket_id = 'school-images'$q$, 'rows=1');
SELECT sectest.check('anon: upload to school-images', 'dml', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('school-images', 'schools/evil.jpg')$q$, 'denied');
SELECT sectest.check('anon: delete school image', 'dml', $q$DELETE FROM storage.objects WHERE bucket_id = 'school-images'$q$, 'rows=0');
RESET ROLE;

-- ===========================================================================
-- member A (signed-in, not an admin)
-- ===========================================================================
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","email":"member.a@example.test"}', false);
SET ROLE authenticated;

SELECT sectest.check('member: auth.users not readable', 'count', 'SELECT id FROM auth.users', 'denied');
SELECT sectest.check('member: admin_users shows nothing', 'count', 'SELECT id FROM public.admin_users', 'rows=0');
SELECT sectest.check('member: cannot add self to admin_users', 'dml', $q$INSERT INTO public.admin_users (id, email, role) VALUES ('aaaaaaaa-0000-4000-8000-000000000001', 'member.a@example.test', 'super_admin')$q$, 'denied');
SELECT sectest.check('member: is_admin() = false', 'value', 'SELECT public.is_admin()::text', 'false');
SELECT sectest.check('member: pending reviews of others hidden', 'count', $q$SELECT id FROM public.reviews WHERE status = 'pending'$q$, 'rows=0');
SELECT sectest.check('member: admin_activity_logs hidden', 'count', 'SELECT id FROM public.admin_activity_logs', 'rows=0');

SELECT sectest.check('member: insert programs', 'dml', $q$INSERT INTO public.programs (school_id, name) VALUES ('5c000000-0000-4000-8000-000000000001', 'x')$q$, 'denied');
SELECT sectest.check('member: update programs', 'dml', $q$UPDATE public.programs SET name = 'x'$q$, 'rows=0');
SELECT sectest.check('member: delete programs', 'dml', $q$DELETE FROM public.programs$q$, 'rows=0');
SELECT sectest.check('member (user_metadata.role=admin): update app_settings', 'dml', $q$UPDATE public.app_settings SET setting_value = 'x'$q$, 'rows=0');
SELECT sectest.check('member: update flight_schools', 'dml', $q$UPDATE public.flight_schools SET name = 'x'$q$, 'rows=0');
SELECT sectest.check('member: insert study_materials', 'dml', $q$INSERT INTO public.study_materials (title, author, category, content) VALUES ('x', 'x', 'x', 'x')$q$, 'denied');
SELECT sectest.check('member: update reviews', 'dml', $q$UPDATE public.reviews SET is_verified = true$q$, 'rows=0');
SELECT sectest.check('member: delete reviews', 'dml', $q$DELETE FROM public.reviews$q$, 'rows=0');
SELECT sectest.check('member: update legal_documents', 'dml', $q$UPDATE public.legal_documents SET content = 'x'$q$, 'rows=0');
SELECT sectest.check('member: truncate community_posts', 'exec', 'TRUNCATE public.community_posts CASCADE', 'denied');

SELECT sectest.check('member: post as self', 'dml', $q$INSERT INTO public.community_posts (title, author_id, author_name, category, content) VALUES ('x', 'aaaaaaaa-0000-4000-8000-000000000001', 'Member A', 'Tips', 'x')$q$, 'rows=1');
SELECT sectest.check('member: post as someone else', 'dml', $q$INSERT INTO public.community_posts (title, author_id, author_name, category, content) VALUES ('x', 'bbbbbbbb-0000-4000-8000-000000000002', 'Member B', 'Tips', 'x')$q$, 'denied');
SELECT sectest.check('member: edit others post', 'dml', $q$UPDATE public.community_posts SET title = 'x' WHERE author_id = 'bbbbbbbb-0000-4000-8000-000000000002'$q$, 'rows=0');
SELECT sectest.check('member: delete others post', 'dml', $q$DELETE FROM public.community_posts WHERE author_id = 'bbbbbbbb-0000-4000-8000-000000000002'$q$, 'rows=0');
SELECT sectest.check('member: edit own profile', 'dml', $q$UPDATE public.profiles SET nickname = 'A2' WHERE id = 'aaaaaaaa-0000-4000-8000-000000000001'$q$, 'rows=1');
SELECT sectest.check('member: edit others profile', 'dml', $q$UPDATE public.profiles SET nickname = 'x' WHERE id = 'bbbbbbbb-0000-4000-8000-000000000002'$q$, 'rows=0');

SELECT sectest.check('member: delete_user() allowed for own account', 'exec', 'SELECT public.delete_user()', 'ok');

-- storage, default: no bucket accepts member uploads
SELECT sectest.check('member: upload to own folder in school-images', 'dml', $q$INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('school-images', 'aaaaaaaa-0000-4000-8000-000000000001/a.jpg', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, 'denied');
SELECT sectest.check('member: upload to schools/ in school-images', 'dml', $q$INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('school-images', 'schools/fake.jpg', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, 'denied');
SELECT sectest.check('member: overwrite admin school image', 'dml', $q$UPDATE storage.objects SET metadata = '{}' WHERE bucket_id = 'school-images'$q$, 'rows=0');
SELECT sectest.check('member: delete admin school image', 'dml', $q$DELETE FROM storage.objects WHERE bucket_id = 'school-images'$q$, 'rows=0');
RESET ROLE;

-- ===========================================================================
-- admin
-- ===========================================================================
SELECT set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated","email":"admin@example.test"}', false);
SET ROLE authenticated;

SELECT sectest.check('admin: is_admin() = true', 'value', 'SELECT public.is_admin()::text', 'true');
SELECT sectest.check('admin: sees own admin_users row', 'count', 'SELECT id FROM public.admin_users', 'rows=1');
SELECT sectest.check('admin: sees pending reviews', 'count', 'SELECT id FROM public.reviews', 'rows=2');
SELECT sectest.check('admin: reads activity logs', 'count', 'SELECT id FROM public.admin_activity_logs', 'rows=1');
SELECT sectest.check('admin: insert programs', 'dml', $q$INSERT INTO public.programs (school_id, name) VALUES ('5c000000-0000-4000-8000-000000000001', 'x')$q$, 'rows=1');
SELECT sectest.check('admin: update programs', 'dml', $q$UPDATE public.programs SET name = 'x'$q$, 'rows=1');
SELECT sectest.check('admin: delete programs', 'dml', $q$DELETE FROM public.programs$q$, 'rows=1');
SELECT sectest.check('admin: update app_settings', 'dml', $q$UPDATE public.app_settings SET setting_value = 'x' WHERE setting_key = 'app_name'$q$, 'rows=1');
SELECT sectest.check('admin: update flight_schools', 'dml', $q$UPDATE public.flight_schools SET name = 'x'$q$, 'rows=1');
SELECT sectest.check('admin: moderate reviews', 'dml', $q$UPDATE public.reviews SET is_verified = true$q$, 'rows=2');
SELECT sectest.check('admin: delete any post', 'dml', $q$DELETE FROM public.community_posts$q$, 'rows=1');
SELECT sectest.check('admin: update legal_documents', 'dml', $q$UPDATE public.legal_documents SET content = 'Terms body v2' WHERE slug = 'terms'$q$, 'rows=1');
SELECT sectest.check('admin: upload school image', 'dml', $q$INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('school-images', 'schools/school_2.jpg', 'cccccccc-0000-4000-8000-000000000003')$q$, 'rows=1');
SELECT sectest.check('admin: delete school image', 'dml', $q$DELETE FROM storage.objects WHERE bucket_id = 'school-images'$q$, 'rows=1');
RESET ROLE;

-- ===========================================================================
-- Storage with a bucket opened to member uploads (how a future feature would
-- use 031). The list function is replaced only inside this test database.
-- ===========================================================================
INSERT INTO storage.buckets (id, name, public) VALUES ('member-files', 'member-files', false);
CREATE OR REPLACE FUNCTION public.storage_member_upload_buckets() RETURNS text[]
  LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT ARRAY['member-files']::text[] $$;
INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES
  ('member-files', 'aaaaaaaa-0000-4000-8000-000000000001/a.pdf', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('member-files', 'bbbbbbbb-0000-4000-8000-000000000002/b.pdf', 'bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002');

SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
SET ROLE authenticated;
SELECT sectest.check('member files: upload into own folder', 'dml', $q$INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('member-files', 'aaaaaaaa-0000-4000-8000-000000000001/new.pdf', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, 'rows=1');
SELECT sectest.check('member files: upload into another member folder', 'dml', $q$INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('member-files', 'bbbbbbbb-0000-4000-8000-000000000002/x.pdf', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, 'denied');
SELECT sectest.check('member files: upload outside any folder', 'dml', $q$INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('member-files', 'x.pdf', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, 'denied');
SELECT sectest.check('member files: sees only own files', 'count', $q$SELECT id FROM storage.objects WHERE bucket_id = 'member-files'$q$, 'rows=1');
SELECT sectest.check('member files: rename own file in own folder', 'dml', $q$UPDATE storage.objects SET name = 'aaaaaaaa-0000-4000-8000-000000000001/renamed.pdf' WHERE name = 'aaaaaaaa-0000-4000-8000-000000000001/a.pdf'$q$, 'rows=1');
SELECT sectest.check('member files: move own file into another folder', 'dml', $q$UPDATE storage.objects SET name = 'bbbbbbbb-0000-4000-8000-000000000002/moved.pdf' WHERE name = 'aaaaaaaa-0000-4000-8000-000000000001/a.pdf'$q$, 'denied');
SELECT sectest.check('member files: delete own file', 'dml', $q$DELETE FROM storage.objects WHERE name = 'aaaaaaaa-0000-4000-8000-000000000001/a.pdf'$q$, 'rows=1');
SELECT sectest.check('member files: delete another member file', 'dml', $q$DELETE FROM storage.objects WHERE name = 'bbbbbbbb-0000-4000-8000-000000000002/b.pdf'$q$, 'rows=0');
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
SET ROLE anon;
SELECT sectest.check('member files: anon sees nothing', 'count', $q$SELECT id FROM storage.objects WHERE bucket_id = 'member-files'$q$, 'rows=0');
SELECT sectest.check('member files: anon cannot upload', 'dml', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('member-files', 'aaaaaaaa-0000-4000-8000-000000000001/x.pdf')$q$, 'denied');
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', false);
SET ROLE authenticated;
SELECT sectest.check('member files: admin sees all files', 'count', $q$SELECT id FROM storage.objects WHERE bucket_id = 'member-files'$q$, 'rows=2');
SELECT sectest.check('member files: admin deletes a reported file', 'dml', $q$DELETE FROM storage.objects WHERE name = 'bbbbbbbb-0000-4000-8000-000000000002/b.pdf'$q$, 'rows=1');
RESET ROLE;
