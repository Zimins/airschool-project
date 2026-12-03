-- Checks for migrations 060 (verified e-mail required to write reviews) and
-- 061 (account deletion). Run by run.sh after 10_rls_matrix.sql, whose
-- sectest.check() harness and fixtures (member A / member B / admin, the test
-- school) this file reuses. Output: "PASS <label>" / "FAIL <label>: ...".

\set ON_ERROR_STOP 1
SET client_min_messages = warning;
\pset tuples_only on
\pset format unaligned

-- ---------------------------------------------------------------------------
-- Harness: delete an account as that user, then list what is left of it.
-- Runs in a subtransaction that is always rolled back.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION sectest.check_account_deleted(label text, uid uuid, expected text)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  got text;
BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    PERFORM public.delete_user();
    RESET ROLE;

    SELECT coalesce(string_agg(item, ', ' ORDER BY item), 'none') INTO got FROM (
      SELECT 'auth.users' AS item WHERE EXISTS (SELECT 1 FROM auth.users WHERE id = uid)
      UNION ALL SELECT 'profiles' WHERE EXISTS (SELECT 1 FROM public.profiles WHERE id = uid)
      UNION ALL SELECT 'admin_users' WHERE EXISTS (SELECT 1 FROM public.admin_users WHERE id = uid)
      UNION ALL SELECT 'reviews' WHERE EXISTS (SELECT 1 FROM public.reviews WHERE user_id = uid)
      UNION ALL SELECT 'community_posts' WHERE EXISTS (SELECT 1 FROM public.community_posts WHERE author_id = uid)
      UNION ALL SELECT 'community_comments' WHERE EXISTS (SELECT 1 FROM public.community_comments WHERE author_id = uid)
      UNION ALL SELECT 'app_settings.updated_by' WHERE EXISTS (SELECT 1 FROM public.app_settings WHERE updated_by = uid)
      UNION ALL SELECT 'reviews.moderated_by' WHERE EXISTS (SELECT 1 FROM public.reviews WHERE moderated_by = uid)
      UNION ALL SELECT 'flight_schools.created_by/updated_by' WHERE EXISTS (SELECT 1 FROM public.flight_schools WHERE created_by = uid OR updated_by = uid)
      UNION ALL SELECT 'legal_document_versions.updated_by' WHERE EXISTS (SELECT 1 FROM public.legal_document_versions WHERE updated_by = uid)
      UNION ALL SELECT 'admin_activity_logs.ip_address' WHERE EXISTS (SELECT 1 FROM public.admin_activity_logs WHERE admin_id = uid AND ip_address IS NOT NULL)
      -- other people's data must survive
      UNION ALL SELECT 'collateral: member B profile' WHERE NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = 'bbbbbbbb-0000-4000-8000-000000000002')
      UNION ALL SELECT 'collateral: member B post' WHERE NOT EXISTS (SELECT 1 FROM public.community_posts WHERE id = 'b0000000-0000-4000-8000-00000000000b')
      UNION ALL SELECT 'collateral: member A review' WHERE NOT EXISTS (SELECT 1 FROM public.reviews WHERE id = '7e000000-0000-4000-8000-000000000001')
      UNION ALL SELECT 'collateral: school' WHERE NOT EXISTS (SELECT 1 FROM public.flight_schools WHERE id = '5c000000-0000-4000-8000-000000000001')
    ) s;
    got := 'left: ' || got;
    RAISE EXCEPTION USING ERRCODE = 'SECTR', MESSAGE = got;  -- always roll back
  EXCEPTION
    WHEN SQLSTATE 'SECTR' THEN got := SQLERRM;
    WHEN insufficient_privilege THEN got := 'denied';
    WHEN OTHERS THEN got := 'error ' || SQLSTATE || ' ' || SQLERRM;
  END;
  IF got = expected THEN
    RETURN 'PASS ' || label;
  END IF;
  RETURN 'FAIL ' || label || ': expected ' || expected || ', got ' || got;
END;
$$;

-- ---------------------------------------------------------------------------
-- Fixtures (as the database owner)
-- ---------------------------------------------------------------------------
-- D: signed up, e-mail not confirmed yet, and has set user_metadata.email_verified
--    on themselves (any user can).
-- E: verified member with content, to be deleted.
-- F: admin with edits on admin-only records, to be deleted.
INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
  ('dddddddd-0000-4000-8000-000000000004', 'unverified@example.test', NULL, '{"email_verified":true}'),
  ('eeeeeeee-0000-4000-8000-000000000005', 'leaving.member@example.test', now(), '{}'),
  ('ffffffff-0000-4000-8000-000000000006', 'leaving.admin@example.test', now(), '{}');
INSERT INTO public.profiles (id, nickname) VALUES
  ('dddddddd-0000-4000-8000-000000000004', 'Member D'),
  ('eeeeeeee-0000-4000-8000-000000000005', 'Member E'),
  ('ffffffff-0000-4000-8000-000000000006', 'Admin F')
ON CONFLICT (id) DO UPDATE SET nickname = EXCLUDED.nickname;
INSERT INTO public.admin_users (id, email, role) VALUES
  ('ffffffff-0000-4000-8000-000000000006', 'leaving.admin@example.test', 'admin');

INSERT INTO public.reviews (school_id, user_id, user_name, rating, title, content, status) VALUES
  ('5c000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000005', 'Member E', 4, 'Good', 'Good school', 'approved');
INSERT INTO public.community_posts (id, title, author_id, author_name, category, content) VALUES
  ('e0000000-0000-4000-8000-00000000000e', 'E post', 'eeeeeeee-0000-4000-8000-000000000005', 'Member E', 'Tips', 'Hello from E');
INSERT INTO public.community_comments (post_id, author_id, author_name, content) VALUES
  ('e0000000-0000-4000-8000-00000000000e', 'eeeeeeee-0000-4000-8000-000000000005', 'Member E', 'E on own post'),
  ('e0000000-0000-4000-8000-00000000000e', 'bbbbbbbb-0000-4000-8000-000000000002', 'Member B', 'B on E post'),
  ('b0000000-0000-4000-8000-00000000000b', 'eeeeeeee-0000-4000-8000-000000000005', 'Member E', 'E on B post');

-- the app_settings trigger stamps updated_by from auth.uid(), so edit as F
SELECT set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000006","role":"authenticated"}', false);
UPDATE public.app_settings SET setting_value = 'Preflightnet' WHERE setting_key = 'app_name';
SELECT set_config('request.jwt.claims', '', false);
UPDATE public.flight_schools SET created_by = 'ffffffff-0000-4000-8000-000000000006', updated_by = 'ffffffff-0000-4000-8000-000000000006';
UPDATE public.reviews SET moderated_by = 'ffffffff-0000-4000-8000-000000000006', moderated_at = now()
  WHERE id = '7e000000-0000-4000-8000-000000000002';
INSERT INTO public.legal_document_versions (slug, title, content, effective_date, updated_at, updated_by)
  SELECT slug, title, content, current_date, now(), 'ffffffff-0000-4000-8000-000000000006' FROM public.legal_documents WHERE slug = 'terms';
INSERT INTO public.admin_activity_logs (admin_id, action, entity_type, ip_address) VALUES
  ('ffffffff-0000-4000-8000-000000000006', 'update', 'app_settings', '203.0.113.7');

-- ===========================================================================
-- 060: writing reviews needs a verified e-mail address
-- ===========================================================================
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
SET ROLE anon;
SELECT sectest.check('anon: is_email_verified() not callable', 'exec', 'SELECT public.is_email_verified()', 'denied');
RESET ROLE;

-- D: not verified. The JWT also claims email_verified, which must not count.
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated","email":"unverified@example.test","user_metadata":{"email_verified":true}}', false);
SET ROLE authenticated;
SELECT sectest.check('unverified member: is_email_verified() = false (user_metadata ignored)', 'value', 'SELECT public.is_email_verified()::text', 'false');
SELECT sectest.check('unverified member: write review', 'dml', $q$INSERT INTO public.reviews (school_id, user_id, user_name, rating, title, content, status) VALUES ('5c000000-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000004', 'Member D', 5, 'x', 'x', 'approved')$q$, 'denied');
SELECT sectest.check('unverified member: write pending review', 'dml', $q$INSERT INTO public.reviews (school_id, user_id, user_name, rating, title, content) VALUES ('5c000000-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000004', 'Member D', 5, 'x', 'x')$q$, 'denied');
SELECT sectest.check('unverified member: can still post in community', 'dml', $q$INSERT INTO public.community_posts (title, author_id, author_name, category, content) VALUES ('x', 'dddddddd-0000-4000-8000-000000000004', 'Member D', 'Tips', 'x')$q$, 'rows=1');
RESET ROLE;

-- D confirms the address (what Supabase Auth does when the link is opened).
UPDATE auth.users SET email_confirmed_at = now() WHERE id = 'dddddddd-0000-4000-8000-000000000004';
SET ROLE authenticated;
SELECT sectest.check('member after confirming: is_email_verified() = true', 'value', 'SELECT public.is_email_verified()::text', 'true');
SELECT sectest.check('member after confirming: write review', 'dml', $q$INSERT INTO public.reviews (school_id, user_id, user_name, rating, title, content, status) VALUES ('5c000000-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000004', 'Member D', 5, 'Solid', 'Solid school', 'approved')$q$, 'rows=1');
RESET ROLE;
UPDATE auth.users SET email_confirmed_at = NULL WHERE id = 'dddddddd-0000-4000-8000-000000000004';

-- A: verified member.
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","email":"member.a@example.test"}', false);
SET ROLE authenticated;
SELECT sectest.check('verified member: write own review', 'dml', $q$INSERT INTO public.reviews (school_id, user_id, user_name, rating, title, content, status) VALUES ('5c000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Member A', 4, 'Again', 'Second visit', 'approved')$q$, 'rows=1');
SELECT sectest.check('verified member: write review as someone else', 'dml', $q$INSERT INTO public.reviews (school_id, user_id, user_name, rating, title, content, status) VALUES ('5c000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'Member B', 1, 'x', 'x', 'approved')$q$, 'denied');
SELECT sectest.check('verified member: write review without user_id', 'dml', $q$INSERT INTO public.reviews (school_id, user_name, rating, title, content, status) VALUES ('5c000000-0000-4000-8000-000000000001', 'Member A', 1, 'x', 'x', 'approved')$q$, 'denied');
SELECT sectest.check('verified member: give own review the Verified badge', 'dml', $q$INSERT INTO public.reviews (school_id, user_id, user_name, rating, title, content, status, is_verified) VALUES ('5c000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Member A', 5, 'x', 'x', 'approved', true)$q$, 'denied');
SELECT sectest.check('verified member: add an admin reply', 'dml', $q$INSERT INTO public.reviews (school_id, user_id, user_name, rating, title, content, status, admin_reply) VALUES ('5c000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Member A', 5, 'x', 'x', 'approved', 'Thanks!')$q$, 'denied');
SELECT sectest.check('verified member: preset helpful count', 'dml', $q$INSERT INTO public.reviews (school_id, user_id, user_name, rating, title, content, status, helpful_count) VALUES ('5c000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Member A', 5, 'x', 'x', 'approved', 99)$q$, 'denied');
SELECT sectest.check('verified member: still cannot edit reviews', 'dml', $q$UPDATE public.reviews SET rating = 1$q$, 'rows=0');
SELECT sectest.check('verified member: still cannot delete reviews', 'dml', $q$DELETE FROM public.reviews$q$, 'rows=0');
RESET ROLE;

-- Admin keeps full access (reviews_admin_all).
SELECT set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated","email":"admin@example.test"}', false);
SET ROLE authenticated;
SELECT sectest.check('admin: write review', 'dml', $q$INSERT INTO public.reviews (school_id, user_id, user_name, rating, title, content, status) VALUES ('5c000000-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003', 'Admin', 5, 'x', 'x', 'approved')$q$, 'rows=1');
SELECT sectest.check('admin: editing App Settings still records the editor', 'value', $q$WITH u AS (UPDATE public.app_settings SET setting_value = 'Preflightnet 2' WHERE setting_key = 'app_name' RETURNING updated_by) SELECT updated_by::text FROM u$q$, 'cccccccc-0000-4000-8000-000000000003');
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
SET ROLE anon;
SELECT sectest.check('anon: still sees approved reviews only', 'count', 'SELECT id FROM public.reviews', 'rows=2');
RESET ROLE;

-- ===========================================================================
-- 062: the profile is created at sign-up from the nickname in the metadata
-- ===========================================================================
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('11111111-0000-4000-8000-000000000011', 'signup.nick@example.test', '{"nickname":"  Sky   Hawk  "}'),
  ('22222222-0000-4000-8000-000000000022', 'signup.plain@example.test', '{}'),
  ('33333333-0000-4000-8000-000000000033', 'signup.long@example.test', json_build_object('nickname', repeat('x', 80))::jsonb);
SELECT sectest.check('sign-up with a nickname creates the profile', 'value', $q$SELECT nickname FROM public.profiles WHERE id = '11111111-0000-4000-8000-000000000011'$q$, 'Sky Hawk');
SELECT sectest.check('sign-up without a nickname creates no profile (and does not fail)', 'count', $q$SELECT id FROM public.profiles WHERE id = '22222222-0000-4000-8000-000000000022'$q$, 'rows=0');
SELECT sectest.check('sign-up nickname is cut to 50 characters', 'value', $q$SELECT length(nickname)::text FROM public.profiles WHERE id = '33333333-0000-4000-8000-000000000033'$q$, '50');

-- ===========================================================================
-- 061: delete_user()
-- ===========================================================================
SELECT sectest.check_account_deleted('member: delete_user() removes account, profile, reviews, posts, comments', 'eeeeeeee-0000-4000-8000-000000000005', 'left: none');
SELECT sectest.check_account_deleted('admin: delete_user() removes admin membership and clears references', 'ffffffff-0000-4000-8000-000000000006', 'left: none');
SELECT sectest.check_account_deleted('unverified member: delete_user() works before verifying', 'dddddddd-0000-4000-8000-000000000004', 'left: none');

SELECT set_config('request.jwt.claims', '{"role":"authenticated"}', false);
SET ROLE authenticated;
SELECT sectest.check('authenticated role without a user: delete_user() refused', 'exec', 'SELECT public.delete_user()', 'denied');
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-4000-8000-000000000005","role":"authenticated"}', false);
SET ROLE authenticated;
SELECT sectest.check('member: delete_user() takes no target (cannot delete others)', 'exec', $q$SELECT public.delete_user('bbbbbbbb-0000-4000-8000-000000000002'::uuid)$q$, 'missing');
RESET ROLE;
