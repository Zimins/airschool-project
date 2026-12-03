-- 040: Content reports (LIGH-570)
--
-- Signed-in users can report a review or a community post once each, with a
-- reason (copyright / spam / inappropriate / other) and an optional note.
-- Admins review the reports in Admin -> Reports and either remove the content
-- or dismiss the reports.
--
-- * public.reports: one row per (reporter, target). Reporters can read only
--   their own reports; admins (public.is_admin(), migration 026) read all.
--   Nobody can UPDATE or DELETE rows directly: reports are resolved only
--   through public.resolve_content_reports(), which records who resolved them,
--   when, and how.
-- * prepare_report() (BEFORE INSERT) fills every server-owned column: the
--   reporter is always auth.uid(), status is always 'open', and the target's
--   author and a snapshot of its text are copied from the target row, so the
--   admin still sees what was reported after the author edits or the admin
--   deletes it.
-- * resolve_content_reports() deletes the target row (action 'remove') or
--   leaves it (action 'dismiss') and closes every open report on it in one
--   transaction. For 'remove' it also returns the storage objects that the
--   deleted text linked to and that the content's author owns; the app then
--   deletes those files through the Storage API (files cannot be deleted
--   with SQL). Storage delete permission for admins comes from the storage
--   policies (security migrations 030-039), not from this migration.
--
-- Report targets: 'review' (public.reviews, only approved reviews are visible
-- and reportable) and 'community_post' (public.community_posts). Study
-- materials are admin-authored and are not reportable. To add a target type,
-- extend the CHECK below, prepare_report() and resolve_content_reports().
--
-- Idempotent: safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. Table
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- SET NULL keeps the moderation record when the reporter deletes their account.
  reporter_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  reason text NOT NULL,
  details text,
  status text NOT NULL DEFAULT 'open',
  target_author_id uuid,
  target_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolution_note text,
  resolution_details jsonb,
  CONSTRAINT reports_target_type_check CHECK (target_type IN ('review', 'community_post')),
  CONSTRAINT reports_reason_check CHECK (reason IN ('copyright', 'spam', 'inappropriate', 'other')),
  CONSTRAINT reports_status_check CHECK (status IN ('open', 'removed', 'dismissed')),
  CONSTRAINT reports_details_length CHECK (details IS NULL OR char_length(details) <= 1000),
  CONSTRAINT reports_other_needs_details CHECK (reason <> 'other' OR coalesce(btrim(details), '') <> ''),
  CONSTRAINT reports_resolution_note_length CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 1000),
  CONSTRAINT reports_resolved_when_closed CHECK ((status = 'open') = (resolved_at IS NULL)),
  CONSTRAINT reports_one_per_reporter UNIQUE (reporter_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS reports_status_created_idx ON public.reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS reports_target_idx ON public.reports (target_type, target_id);

COMMENT ON TABLE public.reports IS
  'User reports of reviews and community posts (migration 040). Resolved only via resolve_content_reports().';

-- ---------------------------------------------------------------------------
-- 2. Server-owned columns on insert
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prepare_report()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_author uuid;
  v_snapshot jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to report content.' USING ERRCODE = '42501';
  END IF;

  NEW.reporter_id := auth.uid();
  NEW.status := 'open';
  NEW.created_at := now();
  NEW.resolved_at := NULL;
  NEW.resolved_by := NULL;
  NEW.resolution_note := NULL;
  NEW.resolution_details := NULL;
  NEW.details := nullif(btrim(NEW.details), '');

  -- This function bypasses RLS, so it only accepts targets that the reporter
  -- can see in the app.
  IF NEW.target_type = 'review' THEN
    SELECT r.user_id,
           jsonb_build_object(
             'title', r.title,
             'excerpt', left(coalesce(r.content, ''), 1000),
             'author_name', r.user_name,
             'school_id', r.school_id,
             'rating', r.rating,
             'created_at', r.created_at
           )
      INTO v_author, v_snapshot
      FROM public.reviews r
     WHERE r.id = NEW.target_id
       AND r.status = 'approved';
  ELSIF NEW.target_type = 'community_post' THEN
    SELECT p.author_id,
           jsonb_build_object(
             'title', p.title,
             'excerpt', left(coalesce(p.content, ''), 1000),
             'author_name', p.author_name,
             'category', p.category,
             'created_at', p.created_at
           )
      INTO v_author, v_snapshot
      FROM public.community_posts p
     WHERE p.id = NEW.target_id;
  END IF;

  IF v_snapshot IS NULL THEN
    RAISE EXCEPTION 'This content is no longer available.' USING ERRCODE = 'P0002';
  END IF;

  IF v_author IS NOT NULL AND v_author = auth.uid() THEN
    RAISE EXCEPTION 'You cannot report your own content.' USING ERRCODE = '22023';
  END IF;

  NEW.target_author_id := v_author;
  NEW.target_snapshot := v_snapshot;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_report() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS prepare_report_before_insert ON public.reports;
CREATE TRIGGER prepare_report_before_insert
  BEFORE INSERT ON public.reports
  FOR EACH ROW EXECUTE FUNCTION public.prepare_report();

-- ---------------------------------------------------------------------------
-- 3. RLS and privileges
-- ---------------------------------------------------------------------------
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reports_reporter_or_admin_read" ON public.reports;
DROP POLICY IF EXISTS "reports_member_insert" ON public.reports;

CREATE POLICY "reports_reporter_or_admin_read" ON public.reports
  FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR public.is_admin());

CREATE POLICY "reports_member_insert" ON public.reports
  FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());

-- No UPDATE/DELETE policy. Table privileges are narrowed as well, so a missing
-- policy is not the only guard: guests get nothing, members may only choose
-- the target, reason and note.
REVOKE ALL ON public.reports FROM anon, authenticated;
GRANT SELECT ON public.reports TO authenticated;
GRANT INSERT (target_type, target_id, reason, details) ON public.reports TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Admin resolution
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_content_reports(
  p_target_type text,
  p_target_id uuid,
  p_action text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_note text := nullif(btrim(p_note), '');
  v_author uuid;
  v_text text;
  v_deleted boolean := false;
  v_attachments jsonb := '[]'::jsonb;
  v_resolved integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can resolve reports.' USING ERRCODE = '42501';
  END IF;
  IF p_target_type IS NULL OR p_target_type NOT IN ('review', 'community_post') THEN
    RAISE EXCEPTION 'Unknown report target type: %', p_target_type USING ERRCODE = '22023';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('remove', 'dismiss') THEN
    RAISE EXCEPTION 'Unknown action: %', p_action USING ERRCODE = '22023';
  END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 1000 THEN
    RAISE EXCEPTION 'The note must be 1000 characters or fewer.' USING ERRCODE = '22023';
  END IF;

  -- Lock the open reports so two admins cannot resolve the same item twice.
  PERFORM 1 FROM public.reports
   WHERE target_type = p_target_type AND target_id = p_target_id AND status = 'open'
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'There are no open reports for this content.' USING ERRCODE = 'P0002';
  END IF;

  IF p_action = 'remove' THEN
    IF p_target_type = 'review' THEN
      DELETE FROM public.reviews WHERE id = p_target_id
        RETURNING user_id, concat_ws(E'\n', title, content, user_avatar) INTO v_author, v_text;
    ELSE
      DELETE FROM public.community_posts WHERE id = p_target_id
        RETURNING author_id, concat_ws(E'\n', title, content) INTO v_author, v_text;
    END IF;
    v_deleted := FOUND;

    -- Files the deleted text linked to (public, signed or authenticated
    -- Storage URLs) that its author uploaded. Ownership keeps a post that
    -- links someone else's file (e.g. a school photo) from deleting it.
    IF v_deleted AND v_author IS NOT NULL AND v_text IS NOT NULL THEN
      SELECT coalesce(jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'path', o.name) ORDER BY o.bucket_id, o.name), '[]'::jsonb)
        INTO v_attachments
        FROM storage.objects o
       WHERE (o.owner = v_author OR o.owner_id = v_author::text)
         AND (
           strpos(v_text, '/storage/v1/object/public/' || o.bucket_id || '/' || o.name) > 0
           OR strpos(v_text, '/storage/v1/object/sign/' || o.bucket_id || '/' || o.name) > 0
           OR strpos(v_text, '/storage/v1/object/authenticated/' || o.bucket_id || '/' || o.name) > 0
         );
    END IF;
  END IF;

  UPDATE public.reports
     SET status = CASE WHEN p_action = 'remove' THEN 'removed' ELSE 'dismissed' END,
         resolved_at = now(),
         resolved_by = auth.uid(),
         resolution_note = v_note,
         resolution_details = jsonb_build_object(
           'action', p_action,
           'content_deleted', v_deleted,
           'attachments', v_attachments
         )
   WHERE target_type = p_target_type AND target_id = p_target_id AND status = 'open';
  GET DIAGNOSTICS v_resolved = ROW_COUNT;

  RETURN jsonb_build_object(
    'resolved', v_resolved,
    'content_deleted', v_deleted,
    'attachments', v_attachments
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_content_reports(text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_content_reports(text, uuid, text, text) TO authenticated;

COMMENT ON FUNCTION public.resolve_content_reports(text, uuid, text, text) IS
  'Admin only. Removes (deletes the target) or dismisses every open report on one review/community post; returns the storage files to delete.';
