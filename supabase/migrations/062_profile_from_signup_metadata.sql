-- 062: Create the profile (nickname) at sign-up on the server (LIGH-572)
--
-- The app saves the nickname a member picks at Sign Up by upserting
-- public.profiles right after supabase.auth.signUp(). That only works while
-- Supabase Auth hands back a session at sign-up ("Confirm email" off). With
-- e-mail confirmation on, there is no session until the link is opened, the
-- upsert is refused by RLS and the nickname is lost. The on_auth_user_created
-- trigger could not cover for it either: handle_new_user() inserted a profile
-- without a nickname, which violates profiles.nickname NOT NULL, so it only
-- logged a warning.
--
-- The app now also passes the nickname as sign-up metadata
-- (options.data.nickname) and handle_new_user() creates the profile from it.
-- The value is whatever the member typed (user metadata is client-writable),
-- which is exactly what the app's own upsert writes, so it is only trimmed,
-- stripped of control characters and cut to 50 characters. No nickname, no
-- profile row (as before). Errors still never block the sign-up.
-- Idempotent.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  nick text;
BEGIN
  nick := left(
    btrim(regexp_replace(
      regexp_replace(coalesce(NEW.raw_user_meta_data ->> 'nickname', ''), '[[:cntrl:]]', '', 'g'),
      '\s+', ' ', 'g')),
    50);

  IF nick <> '' THEN
    INSERT INTO public.profiles (id, nickname, created_at, updated_at)
    VALUES (NEW.id, nick, now(), now())
    ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Error creating profile: %', SQLERRM;
    RETURN NEW;
END;
$$;
