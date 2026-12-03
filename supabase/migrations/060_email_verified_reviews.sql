-- 060: Only members with a verified e-mail address can write reviews (LIGH-572)
--
-- Before this migration no INSERT policy for members existed on public.reviews,
-- so only admins could write reviews (see the note in 025). This adds one,
-- gated on the e-mail confirmation that Supabase Auth records in
-- auth.users.email_confirmed_at.
--
-- * public.is_email_verified(): true when the signed-in user's address is
--   confirmed. It reads auth.users (SECURITY DEFINER) instead of the JWT,
--   because JWT/user_metadata fields such as email_verified can be set by the
--   client (supabase.auth.updateUser({ data })) and a token issued before the
--   confirmation would be stale.
-- * reviews_verified_member_insert: a member may insert a review only as
--   themselves (user_id = auth.uid()), only when verified, and only with the
--   moderation fields at their defaults. Reviews are published on submit
--   (status 'approved'): there is no approval screen, so a 'pending' review
--   would never be shown. Removing bad reviews is post-moderation (report and
--   admin delete, LIGH-570); admins keep full access through reviews_admin_all.
--
-- Applies after 030-032 and keeps their reviews policies unchanged (public
-- read of approved reviews, reviews_admin_all). Idempotent.
--
-- Note: while "Confirm email" is off in Supabase Auth (mailer_autoconfirm),
-- every new account is confirmed at sign-up, so this check only starts to bite
-- once confirmations are switched on (see the PR for the Auth settings).

CREATE OR REPLACE FUNCTION public.is_email_verified()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
  );
$$;

COMMENT ON FUNCTION public.is_email_verified() IS
  'True when the signed-in user has confirmed their e-mail address (auth.users.email_confirmed_at). Used by the reviews INSERT policy.';

REVOKE ALL ON FUNCTION public.is_email_verified() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_email_verified() TO authenticated;

DROP POLICY IF EXISTS reviews_verified_member_insert ON public.reviews;
CREATE POLICY reviews_verified_member_insert ON public.reviews
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_email_verified()
    AND status = 'approved'
    AND is_verified = false
    AND coalesce(helpful_count, 0) = 0
    AND admin_reply IS NULL
    AND moderated_at IS NULL
    AND moderated_by IS NULL
  );
