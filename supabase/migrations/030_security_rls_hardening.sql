-- 030: Security review (LIGH-569) — close the RLS / privilege gaps found on
--      production (read-only catalog audit, 2026-12-01).
--
-- Findings fixed here:
--   1. programs: three policies left over from 009 let ANY signed-in user
--      insert, update or delete programs. Only admins may write now.
--   2. app_settings: the UPDATE policy trusted user_metadata.role, which every
--      user can set on themselves. It now uses public.is_admin().
--   3. admin_users: the self-check policy also matched rows by the JWT e-mail.
--      Members now see only their own row (by id); anon sees nothing.
--   4. update_user_role_by_email(): SECURITY DEFINER and executable by anon.
--      It rewrote auth.users metadata for any e-mail and its error message told
--      a caller whether an account exists. Nothing in the app uses it (admin is
--      admin_users membership since 026), so it is dropped.
--   5. delete_user() and cleanup_expired_reset_tokens() were executable by
--      anon. delete_user() is limited to signed-in users; the reset-token
--      cleanup (legacy custom auth) is not callable by clients at all.
--   6. SECURITY DEFINER functions without a pinned search_path get one.
--   7. Table privileges: anon never writes, so it loses INSERT/UPDATE/DELETE on
--      every public table (RLS already blocked it; this is a second lock), and
--      all access to the admin-only tables admin_users, admin_activity_logs and
--      legal_document_versions. Nobody outside the database owner needs
--      TRUNCATE/REFERENCES/TRIGGER.
--
-- Not changed (intentional):
--   * profiles stays publicly readable: it holds only id + nickname (no e-mail),
--     which the app shows as review/post author names.
--   * reviews: public read of approved reviews and the admin policy stay as is.
--     Members still cannot INSERT reviews (no policy); LIGH-572 adds that
--     policy together with the e-mail verification check.
--   * Legacy columns/tables that only hold data from the old custom auth are
--     dropped in 032, which needs separate approval.
--
-- Idempotent: safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1. programs: admin-only writes
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow authenticated insert to programs" ON public.programs;
DROP POLICY IF EXISTS "Allow authenticated update to programs" ON public.programs;
DROP POLICY IF EXISTS "Allow authenticated delete from programs" ON public.programs;

DROP POLICY IF EXISTS "programs_admin_all" ON public.programs;
CREATE POLICY "programs_admin_all" ON public.programs
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 2. app_settings: admin-only updates (public read unchanged)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Only admins can update app settings" ON public.app_settings;
DROP POLICY IF EXISTS "app_settings_admin_update" ON public.app_settings;
CREATE POLICY "app_settings_admin_update" ON public.app_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 3. admin_users: a member may read only their own row
--    (is_admin() is SECURITY DEFINER and does not depend on this policy;
--    the super_admin policy is unchanged)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Check admin status" ON public.admin_users;
DROP POLICY IF EXISTS "admin_users_self_read" ON public.admin_users;
CREATE POLICY "admin_users_self_read" ON public.admin_users
  FOR SELECT TO authenticated
  USING (id = auth.uid());

REVOKE ALL ON public.admin_users FROM anon;

-- ---------------------------------------------------------------------------
-- 4. Drop the anon-callable role rewriter
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.update_user_role_by_email(text, text);

-- ---------------------------------------------------------------------------
-- 5. Function EXECUTE privileges
--    New functions get EXECUTE for PUBLIC/anon by default in Supabase. If a
--    later migration DROPs and re-creates delete_user(), repeat this block
--    (CREATE OR REPLACE keeps the privileges).
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.delete_user()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.delete_user() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.delete_user() TO authenticated;
  END IF;

  IF to_regprocedure('public.cleanup_expired_reset_tokens()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.cleanup_expired_reset_tokens() FROM PUBLIC, anon, authenticated;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Pin search_path on SECURITY DEFINER functions that lacked it
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.handle_new_user()') IS NOT NULL THEN
    ALTER FUNCTION public.handle_new_user() SET search_path = public;
  END IF;
  IF to_regprocedure('public.update_app_settings_timestamp()') IS NOT NULL THEN
    ALTER FUNCTION public.update_app_settings_timestamp() SET search_path = public;
  END IF;
  IF to_regprocedure('public.cleanup_expired_reset_tokens()') IS NOT NULL THEN
    ALTER FUNCTION public.cleanup_expired_reset_tokens() SET search_path = public;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Table privileges (tables that exist now; RLS still decides row access)
-- ---------------------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER
  ON ALL TABLES IN SCHEMA public FROM authenticated;

-- Admin-only tables: anon cannot even reach them (RLS already returned no rows).
DO $$
BEGIN
  IF to_regclass('public.admin_activity_logs') IS NOT NULL THEN
    REVOKE ALL ON public.admin_activity_logs FROM anon;
  END IF;
  IF to_regclass('public.legal_document_versions') IS NOT NULL THEN
    REVOKE ALL ON public.legal_document_versions FROM anon;
  END IF;
END;
$$;
