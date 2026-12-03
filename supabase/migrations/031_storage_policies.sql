-- 031: Storage policies (LIGH-569)
--
-- Before: the only bucket, school-images (public), let ANY signed-in user
-- upload, overwrite or delete ANY file in it (migration 019), with no file
-- size or type limit.
--
-- After, for every bucket:
--   * Admins (public.is_admin()) may read, upload, replace and delete any file.
--     This is how a reported file is removed (Storage API remove() as an admin).
--   * Members may upload only into their own folder — the first path segment
--     must be their user id: "<auth.uid()>/<file>" — and may replace or delete
--     only files they own (owner_id = auth.uid()). This applies only to buckets
--     listed in public.storage_member_upload_buckets(). The list is empty
--     today: no screen lets members upload files, and school-images holds
--     admin-managed school photos. A feature that adds member uploads adds its
--     bucket to that list (CREATE OR REPLACE, keeping existing entries).
--   * Anyone else (anon, members outside their folder) can write nothing.
--
-- school-images stays a public bucket: files are served by public URL and the
-- bucket can be listed by anyone. New uploads are limited to JPEG/PNG/WebP up
-- to 5 MB (enforced by the Storage server).
--
-- Deleting through SQL is blocked by Supabase (storage.protect_delete); files
-- are removed through the Storage API, which applies these policies.
--
-- Idempotent: safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. Buckets that accept member uploads (none yet)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.storage_member_upload_buckets()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT ARRAY[]::text[];
$$;

COMMENT ON FUNCTION public.storage_member_upload_buckets() IS
  'Storage buckets where members may upload into their own <user id>/ folder (031). Empty = admin-only uploads everywhere.';

-- ---------------------------------------------------------------------------
-- 2. Remove the old "any signed-in user" policies (019)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public can view school images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload school images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update school images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete school images" ON storage.objects;

DROP POLICY IF EXISTS "school_images_public_read" ON storage.objects;
DROP POLICY IF EXISTS "storage_member_read_own" ON storage.objects;
DROP POLICY IF EXISTS "storage_member_insert_own_folder" ON storage.objects;
DROP POLICY IF EXISTS "storage_member_update_own" ON storage.objects;
DROP POLICY IF EXISTS "storage_member_delete_own" ON storage.objects;
DROP POLICY IF EXISTS "storage_admin_select" ON storage.objects;
DROP POLICY IF EXISTS "storage_admin_insert" ON storage.objects;
DROP POLICY IF EXISTS "storage_admin_update" ON storage.objects;
DROP POLICY IF EXISTS "storage_admin_delete" ON storage.objects;

-- ---------------------------------------------------------------------------
-- 3. Public read of school images
-- ---------------------------------------------------------------------------
CREATE POLICY "school_images_public_read" ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'school-images');

-- ---------------------------------------------------------------------------
-- 4. Members: own folder, own files, member-upload buckets only
-- ---------------------------------------------------------------------------
CREATE POLICY "storage_member_read_own" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = ANY (public.storage_member_upload_buckets())
    AND owner_id = auth.uid()::text
  );

CREATE POLICY "storage_member_insert_own_folder" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = ANY (public.storage_member_upload_buckets())
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "storage_member_update_own" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = ANY (public.storage_member_upload_buckets())
    AND owner_id = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = ANY (public.storage_member_upload_buckets())
    AND owner_id = auth.uid()::text
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "storage_member_delete_own" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = ANY (public.storage_member_upload_buckets())
    AND owner_id = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 5. Admins: everything, every bucket (moderation and school photos)
-- ---------------------------------------------------------------------------
CREATE POLICY "storage_admin_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "storage_admin_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "storage_admin_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "storage_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- ---------------------------------------------------------------------------
-- 6. school-images limits (new uploads only; existing files are untouched)
-- ---------------------------------------------------------------------------
UPDATE storage.buckets
SET file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'school-images';
