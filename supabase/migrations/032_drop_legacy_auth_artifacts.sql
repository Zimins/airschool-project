-- 032: Remove what is left of the old custom auth (LIGH-569)
--
-- Passwords are handled only by Supabase Auth (signUp / signInWithPassword /
-- updateUser / resetPasswordForEmail). These objects come from the earlier
-- custom-auth prototype and are not used by the app:
--   * public.password_reset_tokens + cleanup_expired_reset_tokens()
--     (production: 0 rows on 2026-12-01; Supabase Auth sends reset e-mails)
--   * public.reviews.user_email — a personal-data column that the public
--     "approved reviews" policy would expose. The app never writes or reads it
--     (production: 0 rows with a value on 2026-12-01).
--   * public.users — the custom table with SHA-256 password_hash (migrations
--     001_create_users_table / 002 / 003). Not present in production; dropped
--     where an environment was built from those files.
--
-- DESTRUCTIVE: drops a table, a function and a column. Apply only with the
-- project owner's approval. Safe to run more than once.

DO $$
DECLARE
  n bigint;
BEGIN
  IF to_regclass('public.password_reset_tokens') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.password_reset_tokens' INTO n;
    RAISE NOTICE '032: dropping public.password_reset_tokens (% rows)', n;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'reviews' AND column_name = 'user_email') THEN
    EXECUTE 'SELECT count(*) FROM public.reviews WHERE nullif(user_email, '''') IS NOT NULL' INTO n;
    RAISE NOTICE '032: dropping public.reviews.user_email (% rows with a value)', n;
  END IF;
  IF to_regclass('public.users') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.users' INTO n;
    RAISE NOTICE '032: dropping legacy public.users (% rows)', n;
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.cleanup_expired_reset_tokens();
DROP TABLE IF EXISTS public.password_reset_tokens;

ALTER TABLE public.reviews DROP COLUMN IF EXISTS user_email;

DROP TABLE IF EXISTS public.users;
