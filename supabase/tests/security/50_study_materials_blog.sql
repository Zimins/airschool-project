-- Checks for migration 050 (Study Materials blog: slug, summary, cover image,
-- upload-rights confirmation, study-images bucket). Run by run.sh after
-- 10_rls_matrix.sql, whose sectest.check() harness and fixtures (member A with
-- a forged user_metadata.role = 'admin', member B, admin, the 'Guide' study
-- material inserted by the database owner) this file reuses.
-- Output: "PASS <label>" / "FAIL <label>: ...". Every check is rolled back.

\set ON_ERROR_STOP 1
SET client_min_messages = warning;
\pset tuples_only on
\pset format unaligned

-- A row the database owner inserted (seed / SQL editor) gets a slug and no
-- rights confirmation.
SELECT sectest.check('study: owner insert gets a generated slug', 'value',
  $q$SELECT slug || '|' || coalesce(rights_confirmed_at::text, 'none') FROM public.study_materials WHERE title = 'Guide'$q$, 'guide|none');
SELECT sectest.check('study: cover bucket is public, 5 MB, images only', 'value',
  $q$SELECT public || '|' || file_size_limit || '|' || array_to_string(allowed_mime_types, ',') FROM storage.buckets WHERE id = 'study-images'$q$,
  'true|5242880|image/jpeg,image/png,image/webp,image/gif');
SELECT sectest.check('study: members cannot upload to the cover bucket', 'value',
  $q$SELECT ('study-images' = ANY (public.storage_member_upload_buckets()))::text$q$, 'false');

-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
SET ROLE anon;
SELECT sectest.check('study anon: read posts with slugs', 'count', $q$SELECT slug, summary, cover_image_url FROM public.study_materials$q$, 'rows=1');
SELECT sectest.check('study anon: insert', 'dml',
  $q$INSERT INTO public.study_materials (title, author, category, content, rights_confirmed_at) VALUES ('x', 'x', 'Other', 'x', now())$q$, 'denied');
SELECT sectest.check('study anon: update', 'dml', $q$UPDATE public.study_materials SET slug = 'hacked'$q$, 'denied');
SELECT sectest.check('study anon: delete', 'dml', $q$DELETE FROM public.study_materials$q$, 'denied');
SELECT sectest.check('study anon: upload a cover', 'dml',
  $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('study-images', 'covers/anon.png')$q$, 'denied');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Member A claims admin in user_metadata; that must not matter.
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
SET ROLE authenticated;
SELECT sectest.check('study member: insert with rights confirmation', 'dml',
  $q$INSERT INTO public.study_materials (title, author, category, content, rights_confirmed_at) VALUES ('x', 'x', 'Other', 'x', now())$q$, 'denied');
SELECT sectest.check('study member: insert without confirmation is an RLS denial', 'dml',
  $q$INSERT INTO public.study_materials (title, author, category, content) VALUES ('x', 'x', 'Other', 'x')$q$, 'denied');
SELECT sectest.check('study member: update', 'dml', $q$UPDATE public.study_materials SET title = 'hacked'$q$, 'rows=0');
SELECT sectest.check('study member: delete', 'dml', $q$DELETE FROM public.study_materials$q$, 'rows=0');
SELECT sectest.check('study member: upload a cover', 'dml',
  $q$INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('study-images', 'covers/m.png', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, 'denied');
SELECT sectest.check('study member: upload a cover into own folder', 'dml',
  $q$INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('study-images', 'aaaaaaaa-0000-4000-8000-000000000001/m.png', 'aaaaaaaa-0000-4000-8000-000000000001')$q$, 'denied');
RESET ROLE;

-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', false);
SET ROLE authenticated;
SELECT sectest.check('study admin: insert without rights confirmation', 'dml',
  $q$INSERT INTO public.study_materials (title, author, category, content) VALUES ('No rights', 'Admin', 'Other', 'Body')$q$,
  'error 23514 confirm that you created this material or have permission to share it');
SELECT sectest.check('study admin: confirmation is stamped by the server', 'value',
  $q$WITH i AS (
       INSERT INTO public.study_materials (title, author, category, content, summary, rights_confirmed_at, rights_confirmed_by)
       VALUES ('  Reading a   METAR ', 'Admin', 'Weather', '## METAR', '  Short   intro ', '2000-01-01', 'bbbbbbbb-0000-4000-8000-000000000002')
       RETURNING title, slug, summary, rights_confirmed_at > now() - interval '1 minute' AS fresh, rights_confirmed_by)
     SELECT title || '|' || slug || '|' || summary || '|' || fresh || '|' || rights_confirmed_by FROM i$q$,
  'Reading a METAR|reading-a-metar|Short intro|true|cccccccc-0000-4000-8000-000000000003');
SELECT sectest.check('study admin: same title gets -2', 'value',
  $q$WITH i AS (INSERT INTO public.study_materials (title, author, category, content, rights_confirmed_at) VALUES ('Guide', 'Admin', 'Other', 'b', now()) RETURNING slug) SELECT slug FROM i$q$,
  'guide-2');
SELECT sectest.check('study admin: explicit slug is normalized', 'value',
  $q$WITH i AS (INSERT INTO public.study_materials (title, slug, author, category, content, rights_confirmed_at) VALUES ('C', 'My Custom URL!', 'Admin', 'Other', 'b', now()) RETURNING slug) SELECT slug FROM i$q$,
  'my-custom-url');
SELECT sectest.check('study admin: explicit slug already in use', 'dml',
  $q$INSERT INTO public.study_materials (title, slug, author, category, content, rights_confirmed_at) VALUES ('C', 'guide', 'Admin', 'Other', 'b', now())$q$,
  'error 23505 duplicate key value violates unique constraint "study_materials_slug_key"');
SELECT sectest.check('study admin: renaming keeps the slug and the confirmation', 'value',
  $q$WITH u AS (UPDATE public.study_materials SET title = 'Renamed', slug = '', rights_confirmed_at = NULL WHERE title = 'Guide' RETURNING slug, rights_confirmed_at) SELECT slug || '|' || coalesce(rights_confirmed_at::text, 'none') FROM u$q$,
  'guide|none');
SELECT sectest.check('study admin: re-confirming on update stamps admin', 'value',
  $q$WITH u AS (UPDATE public.study_materials SET rights_confirmed_at = '1999-01-01' WHERE title = 'Guide' RETURNING rights_confirmed_by) SELECT rights_confirmed_by::text FROM u$q$,
  'cccccccc-0000-4000-8000-000000000003');
SELECT sectest.check('study admin: summary goes through sanitize_line (max 300)', 'dml',
  $q$INSERT INTO public.study_materials (title, author, category, content, summary, rights_confirmed_at) VALUES ('S', 'Admin', 'Other', 'b', repeat('s', 301), now())$q$,
  'error 23514 text exceeds 300 characters');
SELECT sectest.check('study admin: non-http cover URL', 'dml',
  $q$INSERT INTO public.study_materials (title, author, category, content, cover_image_url, rights_confirmed_at) VALUES ('C', 'Admin', 'Other', 'b', 'javascript:alert(1)', now())$q$,
  'error 23514 cover_image_url must be an http(s) URL');
SELECT sectest.check('study admin: delete', 'dml', $q$DELETE FROM public.study_materials WHERE title = 'Guide'$q$, 'rows=1');
SELECT sectest.check('study admin: upload a cover', 'dml',
  $q$INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('study-images', 'covers/a.png', 'cccccccc-0000-4000-8000-000000000003')$q$, 'rows=1');

-- Read back the saved URLs as a visitor, including after replacing a cover.
BEGIN;
INSERT INTO public.study_materials (title, author, category, content, cover_image_url, rights_confirmed_at)
VALUES ('Cover test', 'Admin', 'Other', 'Body', 'https://example.test/storage/v1/object/public/study-images/covers/a.png', now());
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT sectest.check('study anon: new cover is public', 'value',
  $q$SELECT cover_image_url FROM public.study_materials WHERE slug = 'cover-test'$q$,
  'https://example.test/storage/v1/object/public/study-images/covers/a.png');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', true);
UPDATE public.study_materials SET cover_image_url = 'https://example.test/storage/v1/object/public/study-images/covers/b.webp'
  WHERE slug = 'cover-test';
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT sectest.check('study anon: replacement is public', 'value',
  $q$SELECT cover_image_url FROM public.study_materials WHERE slug = 'cover-test'$q$,
  'https://example.test/storage/v1/object/public/study-images/covers/b.webp');
ROLLBACK;
RESET ROLE;
