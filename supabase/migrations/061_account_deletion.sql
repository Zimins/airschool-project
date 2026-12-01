-- 061: Complete self-service account deletion (LIGH-572)
--
-- Profile Settings -> Delete Account calls public.delete_user() (023). The
-- Privacy Policy and Terms say that deleting an account immediately removes the
-- account, profile, reviews, posts and comments, so content is deleted, not
-- anonymized. Compared with 023 this version also:
--
--   * removes the user's admin_users row (it holds the e-mail address and has no
--     foreign key to auth.users, so it would otherwise outlive the account);
--   * clears references that are not personal data on their own but would
--     either block the delete or keep pointing at the deleted id:
--       - app_settings.updated_by has a foreign key without ON DELETE, and its
--         BEFORE UPDATE trigger stamps updated_by = auth.uid() on every update,
--         so clearing it from delete_user() was overwritten with the leaving
--         user's id and an admin who had edited App Settings could not delete
--         their account (FK violation). The trigger now stamps only when a
--         setting changes and the FK becomes ON DELETE SET NULL;
--       - reviews.moderated_by, flight_schools.created_by/updated_by and
--         legal_document_versions.updated_by have no foreign key;
--       - admin_activity_logs keeps the action (audit trail) but drops the IP
--         address. (Nothing writes to that table today; production has 0 rows.)
--   * deletes auth.users last, which cascades to auth.identities, sessions,
--     refresh tokens, MFA factors and one-time tokens, so the account can no
--     longer sign in. profiles, community_posts and community_comments also
--     cascade, but they are deleted explicitly above to keep the intent clear;
--     comments by other people on the user's posts go with those posts.
--
-- Storage: Supabase blocks deleting storage.objects rows from SQL
-- (protect_objects_delete) and a row delete would not remove the file anyway.
-- Members cannot upload files today (031: no bucket in
-- storage_member_upload_buckets()), so there is nothing to remove. A feature
-- that opens a bucket to member uploads must remove the member's folder with
-- the Storage API in AuthService.deleteAccount() before calling this function.
--
-- New tables that store a user id must either use ON DELETE CASCADE / SET NULL
-- or be handled here.
--
-- CREATE OR REPLACE keeps the function's privileges; the REVOKE/GRANT from 030
-- is repeated anyway so that this migration is correct on its own. Idempotent.

-- app_settings: stamp the editor only when a setting actually changes, so that
-- clearing updated_by (here, or by ON DELETE SET NULL) is not overwritten.
CREATE OR REPLACE FUNCTION public.update_app_settings_timestamp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF ROW(NEW.setting_key, NEW.setting_value, NEW.description)
       IS DISTINCT FROM ROW(OLD.setting_key, OLD.setting_value, OLD.description) THEN
    NEW.updated_at = now();
    NEW.updated_by = auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE public.app_settings DROP CONSTRAINT IF EXISTS app_settings_updated_by_fkey;
ALTER TABLE public.app_settings
  ADD CONSTRAINT app_settings_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.delete_user()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_user_id uuid := auth.uid();
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  -- Content the user published
  DELETE FROM public.reviews WHERE user_id = current_user_id;
  DELETE FROM public.community_comments WHERE author_id = current_user_id;
  DELETE FROM public.community_posts WHERE author_id = current_user_id;

  -- Profile and admin membership
  DELETE FROM public.profiles WHERE id = current_user_id;
  DELETE FROM public.admin_users WHERE id = current_user_id;

  -- References left on records that stay
  UPDATE public.app_settings SET updated_by = NULL WHERE updated_by = current_user_id;
  UPDATE public.reviews SET moderated_by = NULL WHERE moderated_by = current_user_id;
  UPDATE public.flight_schools SET created_by = NULL WHERE created_by = current_user_id;
  UPDATE public.flight_schools SET updated_by = NULL WHERE updated_by = current_user_id;
  UPDATE public.legal_document_versions SET updated_by = NULL WHERE updated_by = current_user_id;
  UPDATE public.admin_activity_logs SET ip_address = NULL WHERE admin_id = current_user_id;

  -- The account itself (cascades to identities, sessions, tokens, MFA)
  DELETE FROM auth.users WHERE id = current_user_id;
END;
$$;

COMMENT ON FUNCTION public.delete_user() IS
  'Deletes the signed-in user''s account, profile, reviews, posts, comments and admin membership (Privacy Policy: account deletion). Callable by signed-in users only.';

REVOKE ALL ON FUNCTION public.delete_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_user() TO authenticated;
