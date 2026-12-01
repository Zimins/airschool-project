-- 050: Study Materials as an admin-written blog (LIGH-571)
--
-- * public.study_materials keeps every existing row and gains the blog fields:
--     slug                 → shareable URL /study/<slug> (unique, a-z 0-9 and "-")
--     summary              → excerpt for the list (optional; the app falls back
--                            to the start of the Markdown body)
--     cover_image_url      → cover image (optional; the app shows a placeholder)
--     rights_confirmed_at  → when the author confirmed "I created this material
--     rights_confirmed_by     or have permission to share it." (required for
--                            new posts; stamped by the server, not the client)
--   Existing rows get a slug generated from their title. Their legacy counters
--   (likes/comments/views/attachments) stay in the table but are no longer
--   shown. rights_confirmed_at stays NULL for them: nobody confirmed it.
-- * Writes stay admin-only (public.is_admin(), migration 026). The four
--   policies from 026 are re-created here so this file guarantees the rule on
--   its own; anon additionally loses table write privileges (defense in depth,
--   TRUNCATE is not covered by RLS at all).
-- * Cover images live in the public storage bucket "study-images". Anyone can
--   view them through the public URL; only admins can upload, replace or
--   delete objects in it. Limits: 5 MB, JPEG/PNG/WebP/GIF.
--
-- Limits mirror STUDY_POST_LIMITS / slugifyStudyTitle in
-- src/services/StudyMaterialService.ts (tests/contracts/study-materials.test.ts
-- keeps them in sync). Requires migration 026 (public.is_admin()).
-- Safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.study_materials
  ADD COLUMN IF NOT EXISTS slug                text,
  ADD COLUMN IF NOT EXISTS summary             text,
  ADD COLUMN IF NOT EXISTS cover_image_url     text,
  ADD COLUMN IF NOT EXISTS rights_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS rights_confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- 2. Slugs
-- ---------------------------------------------------------------------------
-- "VFR Navigation: Chart Reading 101" → "vfr-navigation-chart-reading-101".
-- Titles without Latin letters or digits become "post".
CREATE OR REPLACE FUNCTION public.slugify_study_title(input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT coalesce(
    nullif(
      btrim(left(btrim(regexp_replace(lower(coalesce(input, '')), '[^a-z0-9]+', '-', 'g'), '-'), 80), '-'),
      ''
    ),
    'post'
  );
$$;

-- First free slug starting from base: base, base-2, base-3, …
CREATE OR REPLACE FUNCTION public.unique_study_slug(base text, exclude_id uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  candidate text := base;
  n integer := 1;
BEGIN
  WHILE EXISTS (
    SELECT 1 FROM public.study_materials
    WHERE slug = candidate AND (exclude_id IS NULL OR id <> exclude_id)
  ) LOOP
    n := n + 1;
    candidate := btrim(left(base, 80 - char_length(n::text) - 1), '-') || '-' || n;
  END LOOP;
  RETURN candidate;
END;
$$;

-- Backfill existing rows, oldest first, so the first post keeps the plain slug.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT id, title FROM public.study_materials
    WHERE slug IS NULL OR slug = ''
    ORDER BY created_at, id
  LOOP
    UPDATE public.study_materials
    SET slug = public.unique_study_slug(public.slugify_study_title(r.title), r.id)
    WHERE id = r.id;
  END LOOP;
END;
$$;

ALTER TABLE public.study_materials ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS study_materials_slug_key ON public.study_materials (slug);

ALTER TABLE public.study_materials DROP CONSTRAINT IF EXISTS study_materials_slug_format;
ALTER TABLE public.study_materials
  ADD CONSTRAINT study_materials_slug_format
  CHECK (char_length(slug) <= 80 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- ---------------------------------------------------------------------------
-- 3. Write-time rules (trigger, so existing rows are never rejected)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalize_study_material()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.title           := regexp_replace(btrim(coalesce(NEW.title, '')), '\s+', ' ', 'g');
  NEW.author          := regexp_replace(btrim(coalesce(NEW.author, '')), '\s+', ' ', 'g');
  NEW.content         := btrim(coalesce(NEW.content, ''), E' \t\r\n');
  NEW.summary         := nullif(regexp_replace(btrim(coalesce(NEW.summary, '')), '\s+', ' ', 'g'), '');
  NEW.cover_image_url := nullif(btrim(coalesce(NEW.cover_image_url, '')), '');

  IF NEW.title = '' OR NEW.author = '' OR NEW.content = '' THEN
    RAISE EXCEPTION 'title, author and content are required' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(NEW.title) > 200 THEN
    RAISE EXCEPTION 'title is too long (max 200 characters)' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(NEW.author) > 100 THEN
    RAISE EXCEPTION 'author is too long (max 100 characters)' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(NEW.content) > 100000 THEN
    RAISE EXCEPTION 'content is too long (max 100000 characters)' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(coalesce(NEW.summary, '')) > 300 THEN
    RAISE EXCEPTION 'summary is too long (max 300 characters)' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.cover_image_url IS NOT NULL
     AND (char_length(NEW.cover_image_url) > 2000 OR NEW.cover_image_url !~ '^https?://') THEN
    RAISE EXCEPTION 'cover_image_url must be an http(s) URL' USING ERRCODE = 'check_violation';
  END IF;

  -- Slug: an explicit slug is normalized (and must be unique — the index
  -- reports a clash); an empty one is generated from the title on INSERT and
  -- left unchanged on UPDATE, so shared links keep working when a title changes.
  IF nullif(btrim(coalesce(NEW.slug, '')), '') IS NOT NULL THEN
    NEW.slug := public.slugify_study_title(NEW.slug);
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.slug := OLD.slug;
  ELSE
    NEW.slug := public.unique_study_slug(public.slugify_study_title(NEW.title), NEW.id);
  END IF;

  -- Upload rights: every new post needs the confirmation. The client sends any
  -- timestamp; the server records its own time and the confirming user.
  -- On UPDATE a new confirmation is stamped the same way; omitting it keeps the
  -- previous one (it cannot be cleared).
  IF TG_OP = 'INSERT' THEN
    IF NEW.rights_confirmed_at IS NULL THEN
      RAISE EXCEPTION 'confirm that you created this material or have permission to share it'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.rights_confirmed_at := now();
    NEW.rights_confirmed_by := auth.uid();
  ELSIF NEW.rights_confirmed_at IS NULL THEN
    NEW.rights_confirmed_at := OLD.rights_confirmed_at;
    NEW.rights_confirmed_by := OLD.rights_confirmed_by;
  ELSIF NEW.rights_confirmed_at IS DISTINCT FROM OLD.rights_confirmed_at THEN
    NEW.rights_confirmed_at := now();
    NEW.rights_confirmed_by := auth.uid();
  ELSE
    NEW.rights_confirmed_by := OLD.rights_confirmed_by;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_normalize_study_material ON public.study_materials;
CREATE TRIGGER trigger_normalize_study_material
  BEFORE INSERT OR UPDATE ON public.study_materials
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_study_material();

-- ---------------------------------------------------------------------------
-- 4. Privileges and RLS: public read, admin-only writes (same as 026)
-- ---------------------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.study_materials FROM anon;
REVOKE TRUNCATE ON public.study_materials FROM authenticated;
GRANT SELECT ON public.study_materials TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.study_materials TO authenticated;

ALTER TABLE public.study_materials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_materials_public_read" ON public.study_materials;
DROP POLICY IF EXISTS "study_materials_admin_insert" ON public.study_materials;
DROP POLICY IF EXISTS "study_materials_admin_update" ON public.study_materials;
DROP POLICY IF EXISTS "study_materials_admin_delete" ON public.study_materials;

CREATE POLICY "study_materials_public_read" ON public.study_materials
  FOR SELECT USING (true);
CREATE POLICY "study_materials_admin_insert" ON public.study_materials
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "study_materials_admin_update" ON public.study_materials
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "study_materials_admin_delete" ON public.study_materials
  FOR DELETE TO authenticated USING (public.is_admin());

-- ---------------------------------------------------------------------------
-- 5. Storage: cover images (admin-only writes)
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('study-images', 'study-images', true, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
ON CONFLICT (id) DO UPDATE
  SET public             = EXCLUDED.public,
      file_size_limit    = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public URLs of a public bucket are served without RLS; these policies only
-- govern the storage API (list, upload, replace, delete).
DROP POLICY IF EXISTS "study_images_admin_select" ON storage.objects;
DROP POLICY IF EXISTS "study_images_admin_insert" ON storage.objects;
DROP POLICY IF EXISTS "study_images_admin_update" ON storage.objects;
DROP POLICY IF EXISTS "study_images_admin_delete" ON storage.objects;

CREATE POLICY "study_images_admin_select" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'study-images' AND public.is_admin());
CREATE POLICY "study_images_admin_insert" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'study-images' AND public.is_admin());
CREATE POLICY "study_images_admin_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'study-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'study-images' AND public.is_admin());
CREATE POLICY "study_images_admin_delete" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'study-images' AND public.is_admin());
