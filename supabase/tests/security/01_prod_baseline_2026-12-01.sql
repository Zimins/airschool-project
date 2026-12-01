-- Schema-only snapshot of the production public schema and storage policies,
-- read from the catalog on 2026-12-01 (LIGH-569) before migrations 030-032.
-- No row data. Used by run.sh so the security migrations are tested against
-- what production actually has (the repo's older migrations do not reproduce
-- it: several tables and the draft 027/028 functions were applied by hand).
-- Regenerate with snapshot.sql if production changes before 030 is applied.

SET check_function_bodies = off;
SET search_path = public, extensions;

-- Tables ---------------------------------------------------------------------
CREATE TABLE public.admin_activity_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  admin_id uuid NOT NULL,
  action character varying(100) NOT NULL,
  entity_type character varying(50),
  entity_id uuid,
  changes jsonb,
  ip_address character varying(45),
  created_at timestamp with time zone DEFAULT now()
);
CREATE TABLE public.admin_users (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  email character varying(255) NOT NULL,
  role character varying(20) DEFAULT 'admin'::character varying,
  created_at timestamp with time zone DEFAULT now(),
  setup_note text DEFAULT 'Pending Supabase Auth setup'::text
);
CREATE TABLE public.app_settings (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  setting_key text NOT NULL,
  setting_value text NOT NULL,
  description text,
  updated_at timestamp with time zone DEFAULT now(),
  updated_by uuid
);
CREATE TABLE public.community_comments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  post_id uuid,
  author_id uuid,
  author_name text NOT NULL,
  content text NOT NULL,
  created_at timestamp with time zone DEFAULT now()
);
CREATE TABLE public.community_posts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  title text NOT NULL,
  author_id uuid,
  author_name text NOT NULL,
  category text NOT NULL,
  content text NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  likes integer DEFAULT 0,
  views integer DEFAULT 0
);
CREATE TABLE public.flight_schools (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name character varying(255) NOT NULL,
  location character varying(255) NOT NULL,
  city character varying(100) NOT NULL,
  country character varying(100) NOT NULL,
  rating numeric(2,1) DEFAULT 0,
  review_count integer DEFAULT 0,
  description text,
  short_description text,
  image character varying(500),
  gallery jsonb DEFAULT '[]'::jsonb,
  features jsonb DEFAULT '[]'::jsonb,
  phone character varying(50),
  email character varying(255),
  website character varying(255),
  address character varying(500),
  status character varying(20) DEFAULT 'active'::character varying,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  contact_email character varying(255),
  contact_phone character varying(50),
  contact_website character varying(255),
  contact_address text,
  image_url text,
  state character varying(100)
);
CREATE TABLE public.legal_document_versions (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  slug text NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  effective_date date NOT NULL,
  updated_at timestamp with time zone NOT NULL,
  updated_by uuid,
  archived_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.legal_documents (
  slug text NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  effective_date date DEFAULT CURRENT_DATE NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid
);
CREATE TABLE public.password_reset_tokens (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  token text NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  used_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now()
);
CREATE TABLE public.profiles (
  id uuid NOT NULL,
  nickname text NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);
CREATE TABLE public.programs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  school_id uuid NOT NULL,
  name character varying(255) NOT NULL,
  duration character varying(100),
  description text,
  price numeric(10,2),
  status character varying(20) DEFAULT 'active'::character varying,
  display_order integer DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);
CREATE TABLE public.reviews (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  school_id uuid NOT NULL,
  user_name character varying(255) NOT NULL,
  user_email character varying(255),
  user_avatar character varying(500),
  rating integer NOT NULL,
  title character varying(255),
  content text,
  helpful_count integer DEFAULT 0,
  status character varying(20) DEFAULT 'pending'::character varying,
  admin_reply text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  moderated_at timestamp with time zone,
  moderated_by uuid,
  user_id uuid,
  is_verified boolean DEFAULT false NOT NULL
);
CREATE TABLE public.study_materials (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  title text NOT NULL,
  author text NOT NULL,
  category text NOT NULL,
  content text NOT NULL,
  attachments integer DEFAULT 0,
  likes integer DEFAULT 0,
  comments integer DEFAULT 0,
  views integer DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- Constraints ----------------------------------------------------------------
ALTER TABLE public.admin_activity_logs ADD CONSTRAINT admin_activity_logs_pkey PRIMARY KEY (id);
ALTER TABLE public.admin_users ADD CONSTRAINT admin_users_email_key UNIQUE (email);
ALTER TABLE public.admin_users ADD CONSTRAINT admin_users_pkey PRIMARY KEY (id);
ALTER TABLE public.admin_users ADD CONSTRAINT admin_users_role_check CHECK (((role)::text = ANY ((ARRAY['admin'::character varying, 'super_admin'::character varying])::text[])));
ALTER TABLE public.app_settings ADD CONSTRAINT app_settings_setting_key_key UNIQUE (setting_key);
ALTER TABLE public.app_settings ADD CONSTRAINT app_settings_pkey PRIMARY KEY (id);
ALTER TABLE public.community_comments ADD CONSTRAINT community_comments_pkey PRIMARY KEY (id);
ALTER TABLE public.community_posts ADD CONSTRAINT community_posts_pkey PRIMARY KEY (id);
ALTER TABLE public.community_posts ADD CONSTRAINT community_posts_category_check CHECK ((category = ANY (ARRAY['Experience'::text, 'Tips'::text, 'Question'::text, 'Discussion'::text])));
ALTER TABLE public.flight_schools ADD CONSTRAINT flight_schools_pkey PRIMARY KEY (id);
ALTER TABLE public.flight_schools ADD CONSTRAINT flight_schools_rating_check CHECK (((rating >= (0)::numeric) AND (rating <= (5)::numeric)));
ALTER TABLE public.flight_schools ADD CONSTRAINT flight_schools_status_check CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'inactive'::character varying, 'pending'::character varying])::text[])));
ALTER TABLE public.flight_schools ADD CONSTRAINT valid_email CHECK (((contact_email IS NULL) OR ((contact_email)::text = ''::text) OR ((contact_email)::text ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'::text)));
ALTER TABLE public.legal_document_versions ADD CONSTRAINT legal_document_versions_pkey PRIMARY KEY (id);
ALTER TABLE public.legal_documents ADD CONSTRAINT legal_documents_pkey PRIMARY KEY (slug);
ALTER TABLE public.legal_documents ADD CONSTRAINT legal_documents_slug_check CHECK ((slug = ANY (ARRAY['terms'::text, 'privacy'::text, 'community-guidelines'::text])));
ALTER TABLE public.password_reset_tokens ADD CONSTRAINT password_reset_tokens_token_key UNIQUE (token);
ALTER TABLE public.password_reset_tokens ADD CONSTRAINT password_reset_tokens_pkey PRIMARY KEY (id);
ALTER TABLE public.password_reset_tokens ADD CONSTRAINT token_not_empty CHECK ((length(token) > 0));
ALTER TABLE public.password_reset_tokens ADD CONSTRAINT valid_expiry CHECK ((expires_at > created_at));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);
ALTER TABLE public.programs ADD CONSTRAINT programs_pkey PRIMARY KEY (id);
ALTER TABLE public.programs ADD CONSTRAINT programs_status_check CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'inactive'::character varying])::text[])));
ALTER TABLE public.reviews ADD CONSTRAINT reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5)));
ALTER TABLE public.reviews ADD CONSTRAINT reviews_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[])));
ALTER TABLE public.study_materials ADD CONSTRAINT study_materials_pkey PRIMARY KEY (id);
ALTER TABLE public.app_settings ADD CONSTRAINT app_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);
ALTER TABLE public.community_comments ADD CONSTRAINT community_comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.community_comments ADD CONSTRAINT community_comments_post_id_fkey FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE;
ALTER TABLE public.community_posts ADD CONSTRAINT community_posts_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.legal_document_versions ADD CONSTRAINT legal_document_versions_slug_fkey FOREIGN KEY (slug) REFERENCES legal_documents(slug) ON DELETE CASCADE;
ALTER TABLE public.legal_documents ADD CONSTRAINT legal_documents_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.password_reset_tokens ADD CONSTRAINT password_reset_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.programs ADD CONSTRAINT programs_school_id_fkey FOREIGN KEY (school_id) REFERENCES flight_schools(id) ON DELETE CASCADE;
ALTER TABLE public.reviews ADD CONSTRAINT reviews_school_id_fkey FOREIGN KEY (school_id) REFERENCES flight_schools(id) ON DELETE CASCADE;

-- Indexes --------------------------------------------------------------------
CREATE INDEX idx_reviews_status ON public.reviews USING btree (status);
CREATE INDEX idx_reviews_is_verified ON public.reviews USING btree (is_verified);
CREATE INDEX idx_study_materials_category ON public.study_materials USING btree (category);
CREATE INDEX idx_programs_display_order ON public.programs USING btree (display_order);
CREATE INDEX idx_reviews_rating ON public.reviews USING btree (rating);
CREATE INDEX idx_flight_schools_country ON public.flight_schools USING btree (country);
CREATE INDEX idx_admin_activity_logs_admin_id ON public.admin_activity_logs USING btree (admin_id);
CREATE INDEX idx_password_reset_tokens_user_id ON public.password_reset_tokens USING btree (user_id);
CREATE INDEX idx_admin_activity_logs_entity_id ON public.admin_activity_logs USING btree (entity_id);
CREATE INDEX idx_flight_schools_city ON public.flight_schools USING btree (city);
CREATE INDEX idx_password_reset_tokens_token ON public.password_reset_tokens USING btree (token);
CREATE INDEX idx_programs_status ON public.programs USING btree (status);
CREATE INDEX idx_flight_schools_rating ON public.flight_schools USING btree (rating DESC);
CREATE INDEX idx_flight_schools_state ON public.flight_schools USING btree (state);
CREATE INDEX idx_reviews_school_id ON public.reviews USING btree (school_id);
CREATE INDEX idx_admin_activity_logs_created_at ON public.admin_activity_logs USING btree (created_at DESC);
CREATE INDEX idx_admin_users_email ON public.admin_users USING btree (email);
CREATE INDEX idx_flight_schools_status ON public.flight_schools USING btree (status);
CREATE INDEX idx_admin_activity_logs_entity_type ON public.admin_activity_logs USING btree (entity_type);
CREATE INDEX idx_password_reset_tokens_expires_at ON public.password_reset_tokens USING btree (expires_at);
CREATE INDEX idx_programs_school_id ON public.programs USING btree (school_id);
CREATE INDEX legal_document_versions_slug_idx ON public.legal_document_versions USING btree (slug, archived_at DESC);
CREATE INDEX idx_reviews_created_at ON public.reviews USING btree (created_at DESC);
CREATE INDEX idx_community_comments_post_id ON public.community_comments USING btree (post_id);
CREATE INDEX idx_community_posts_created_at ON public.community_posts USING btree (created_at DESC);
CREATE INDEX idx_community_posts_category ON public.community_posts USING btree (category);
CREATE INDEX idx_study_materials_created_at ON public.study_materials USING btree (created_at DESC);

-- Functions ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_legal_document_version()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF (OLD.title, OLD.content, OLD.effective_date)
     IS DISTINCT FROM (NEW.title, NEW.content, NEW.effective_date) THEN
    INSERT INTO public.legal_document_versions
      (slug, title, content, effective_date, updated_at, updated_by)
    VALUES
      (OLD.slug, OLD.title, OLD.content, OLD.effective_date, OLD.updated_at, OLD.updated_by);
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.cleanup_expired_reset_tokens()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  DELETE FROM password_reset_tokens
  WHERE expires_at < NOW() OR used_at IS NOT NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.delete_user()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  current_user_id UUID;
BEGIN
  -- Get the current user's ID
  current_user_id := auth.uid();

  -- Check if user is authenticated
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Delete user's data from profiles table
  DELETE FROM profiles WHERE id = current_user_id;

  -- Delete user's reviews
  DELETE FROM reviews WHERE reviews.user_id = current_user_id;

  -- Delete user's community comments (must be before posts due to foreign key)
  DELETE FROM community_comments WHERE community_comments.author_id = current_user_id;

  -- Delete user's posts
  DELETE FROM community_posts WHERE community_posts.author_id = current_user_id;

  -- Delete the user from auth.users
  -- This requires SECURITY DEFINER to have permission
  DELETE FROM auth.users WHERE id = current_user_id;

  -- Log the deletion
  RAISE NOTICE 'User % deleted successfully', current_user_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  INSERT INTO public.profiles (id, created_at, updated_at)
  VALUES (new.id, now(), now());
  RETURN new;
EXCEPTION
  WHEN unique_violation THEN
    RETURN new;
  WHEN OTHERS THEN
    RAISE WARNING 'Error creating profile: %', SQLERRM;
    RETURN new;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users WHERE id = auth.uid()
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_super_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users
    WHERE id = auth.uid() AND role = 'super_admin'
  );
$function$
;

CREATE OR REPLACE FUNCTION public.normalize_legal_document()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.title   := regexp_replace(btrim(coalesce(NEW.title, '')), '\s+', ' ', 'g');
  NEW.content := btrim(coalesce(NEW.content, ''), E' \t\r\n');

  -- Optional write-time sanitizer (not part of this repository's migrations).
  IF to_regprocedure('public.sanitize_line(text, integer)') IS NOT NULL THEN
    EXECUTE 'SELECT public.sanitize_line($1, $2)' INTO NEW.title USING NEW.title, 200;
  END IF;
  IF to_regprocedure('public.sanitize_content(text, integer)') IS NOT NULL THEN
    EXECUTE 'SELECT public.sanitize_content($1, $2)' INTO NEW.content USING NEW.content, 100000;
  END IF;

  IF coalesce(NEW.title, '') = '' OR coalesce(NEW.content, '') = '' THEN
    RAISE EXCEPTION 'title and content are required' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(NEW.title) > 200 THEN
    RAISE EXCEPTION 'title is too long (max 200 characters)' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(NEW.content) > 100000 THEN
    RAISE EXCEPTION 'content is too long (max 100000 characters)' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.slug       := OLD.slug;
    NEW.updated_at := now();
    NEW.updated_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.sanitize_community_comment()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.author_name := public.sanitize_line(NEW.author_name, 100);
  NEW.content     := public.sanitize_content(NEW.content, 5000);
  IF coalesce(NEW.content, '') = '' THEN
    RAISE EXCEPTION 'content is required' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.sanitize_community_post()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.title       := public.sanitize_line(NEW.title, 200);
  NEW.author_name := public.sanitize_line(NEW.author_name, 100);
  NEW.content     := public.sanitize_content(NEW.content, 50000);
  IF coalesce(NEW.title, '') = '' OR coalesce(NEW.content, '') = '' THEN
    RAISE EXCEPTION 'title and content are required' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.sanitize_content(input text, max_len integer DEFAULT 50000)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
DECLARE
  v text := input;
BEGIN
  IF v IS NULL THEN
    RETURN NULL;
  END IF;

  -- 1. control characters (keep \t \n \r)
  v := regexp_replace(v, '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g');

  -- 2. executable / embedding blocks, including their body ('.' spans newlines in PG ARE).
  --    Note: PG has no \b word boundary (\b is backspace) and the whole RE takes the
  --    greediness of its first quantifier, hence the lookahead and the leading \s*?.
  v := regexp_replace(v,
    '<\s*?(script|style|iframe|object|embed|template|noscript)(?![A-Za-z0-9_])[^>]*>.*?<\s*/\s*\1\s*>',
    '', 'gi');

  -- 3. stray opening/closing tags of dangerous elements
  v := regexp_replace(v,
    '<\s*/?\s*(script|style|iframe|object|embed|template|noscript|form|input|button|textarea|select|link|meta|base|applet|frame|frameset)(?![A-Za-z0-9_])[^>]*>',
    '', 'gi');

  -- 4. escape remaining tag-like "<" (but keep Markdown autolinks)
  v := regexp_replace(v, '<(?!(https?|mailto):[^>\s]+>)(?=[A-Za-z/!?])', '&lt;', 'g');

  -- 5. dangerous URL schemes
  v := regexp_replace(v, '(^|[^a-z0-9])(javascript|vbscript|livescript|mocha)\s*:', '\1blocked:', 'gi');
  v := regexp_replace(v, '(^|[^a-z0-9])data\s*:(?!\s*image/(png|jpe?g|gif|webp);)', '\1blocked:', 'gi');
  v := regexp_replace(v, '(^|[^a-z0-9])file\s*:', '\1blocked:', 'gi');

  -- 6. trim + limit
  v := btrim(v, E' \t\r\n');
  IF length(v) > max_len THEN
    RAISE EXCEPTION 'content exceeds % characters', max_len
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN v;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.sanitize_line(input text, max_len integer DEFAULT 200)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
DECLARE
  v text;
BEGIN
  IF input IS NULL THEN
    RETURN NULL;
  END IF;
  v := public.sanitize_content(input, 2147483647);
  v := btrim(regexp_replace(v, '\s+', ' ', 'g'));
  IF length(v) > max_len THEN
    RAISE EXCEPTION 'text exceeds % characters', max_len
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN v;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.sanitize_review()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.title       := public.sanitize_line(NEW.title, 200);
  NEW.user_name   := public.sanitize_line(NEW.user_name, 100);
  NEW.content     := public.sanitize_content(NEW.content, 10000);
  NEW.admin_reply := public.sanitize_content(NEW.admin_reply, 10000);
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.sanitize_study_material()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.title   := public.sanitize_line(NEW.title, 200);
  NEW.author  := public.sanitize_line(NEW.author, 100);
  NEW.content := public.sanitize_content(NEW.content, 200000);
  IF coalesce(NEW.title, '') = '' OR coalesce(NEW.content, '') = '' THEN
    RAISE EXCEPTION 'title and content are required' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.update_app_settings_timestamp()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  NEW.updated_at = NOW();
  NEW.updated_by = auth.uid();
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.update_study_materials_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
  BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
  END;
  $function$
;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.update_user_role_by_email(user_email text, new_role text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
  BEGIN
    IF new_role NOT IN ('user', 'admin') THEN
      RAISE EXCEPTION 'Invalid role. Must be either "user" or "admin"';
    END IF;

    UPDATE auth.users
    SET raw_user_meta_data =
      COALESCE(raw_user_meta_data, '{}'::jsonb) ||
      jsonb_build_object('role', new_role)
    WHERE email = user_email;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'User with email % not found', user_email;
    END IF;
  END;
  $function$
;

-- Triggers -------------------------------------------------------------------
CREATE TRIGGER update_app_settings_timestamp_trigger BEFORE UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION update_app_settings_timestamp();
CREATE TRIGGER sanitize_community_comment_before_write BEFORE INSERT OR UPDATE OF author_name, content ON public.community_comments FOR EACH ROW EXECUTE FUNCTION sanitize_community_comment();
CREATE TRIGGER sanitize_community_post_before_write BEFORE INSERT OR UPDATE OF title, author_name, content ON public.community_posts FOR EACH ROW EXECUTE FUNCTION sanitize_community_post();
CREATE TRIGGER update_flight_schools_updated_at BEFORE UPDATE ON public.flight_schools FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER archive_legal_document_after_update AFTER UPDATE ON public.legal_documents FOR EACH ROW EXECUTE FUNCTION archive_legal_document_version();
CREATE TRIGGER normalize_legal_document_before_write BEFORE INSERT OR UPDATE ON public.legal_documents FOR EACH ROW EXECUTE FUNCTION normalize_legal_document();
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_programs_updated_at BEFORE UPDATE ON public.programs FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER sanitize_review_before_write BEFORE INSERT OR UPDATE OF title, user_name, content, admin_reply ON public.reviews FOR EACH ROW EXECUTE FUNCTION sanitize_review();
CREATE TRIGGER update_reviews_updated_at BEFORE UPDATE ON public.reviews FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER sanitize_study_material_before_write BEFORE INSERT OR UPDATE OF title, author, content ON public.study_materials FOR EACH ROW EXECUTE FUNCTION sanitize_study_material();
CREATE TRIGGER trigger_update_study_materials_updated_at BEFORE UPDATE ON public.study_materials FOR EACH ROW EXECUTE FUNCTION update_study_materials_updated_at();
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- Row level security ---------------------------------------------------------
ALTER TABLE public.admin_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flight_schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_materials ENABLE ROW LEVEL SECURITY;

-- Policies (public and storage.objects) --------------------------------------
CREATE POLICY admin_activity_logs_admin_insert ON public.admin_activity_logs AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (is_admin());
CREATE POLICY admin_activity_logs_admin_read ON public.admin_activity_logs AS PERMISSIVE FOR SELECT TO authenticated USING (is_admin());
CREATE POLICY "Check admin status" ON public.admin_users AS PERMISSIVE FOR SELECT TO public USING (((auth.uid() = id) OR ((auth.jwt() ->> 'email'::text) = (email)::text)));
CREATE POLICY admin_users_super_admin_manage ON public.admin_users AS PERMISSIVE FOR ALL TO authenticated USING (is_super_admin()) WITH CHECK (is_super_admin());
CREATE POLICY "Anyone can read app settings" ON public.app_settings AS PERMISSIVE FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Only admins can update app settings" ON public.app_settings AS PERMISSIVE FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM auth.users
  WHERE ((users.id = auth.uid()) AND ((users.raw_user_meta_data ->> 'role'::text) = 'admin'::text)))));
CREATE POLICY community_comments_member_insert ON public.community_comments AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((author_id = auth.uid()));
CREATE POLICY community_comments_owner_or_admin_delete ON public.community_comments AS PERMISSIVE FOR DELETE TO authenticated USING (((author_id = auth.uid()) OR is_admin()));
CREATE POLICY community_comments_owner_or_admin_update ON public.community_comments AS PERMISSIVE FOR UPDATE TO authenticated USING (((author_id = auth.uid()) OR is_admin())) WITH CHECK (((author_id = auth.uid()) OR is_admin()));
CREATE POLICY community_comments_public_read ON public.community_comments AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY community_posts_member_insert ON public.community_posts AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((author_id = auth.uid()));
CREATE POLICY community_posts_owner_or_admin_delete ON public.community_posts AS PERMISSIVE FOR DELETE TO authenticated USING (((author_id = auth.uid()) OR is_admin()));
CREATE POLICY community_posts_owner_or_admin_update ON public.community_posts AS PERMISSIVE FOR UPDATE TO authenticated USING (((author_id = auth.uid()) OR is_admin())) WITH CHECK (((author_id = auth.uid()) OR is_admin()));
CREATE POLICY community_posts_public_read ON public.community_posts AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Allow public read access" ON public.flight_schools AS PERMISSIVE FOR SELECT TO public USING (((status)::text = 'active'::text));
CREATE POLICY flight_schools_admin_delete ON public.flight_schools AS PERMISSIVE FOR DELETE TO authenticated USING (is_admin());
CREATE POLICY flight_schools_admin_insert ON public.flight_schools AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (is_admin());
CREATE POLICY flight_schools_admin_read_all ON public.flight_schools AS PERMISSIVE FOR SELECT TO authenticated USING (is_admin());
CREATE POLICY flight_schools_admin_update ON public.flight_schools AS PERMISSIVE FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Admins can read legal document history" ON public.legal_document_versions AS PERMISSIVE FOR SELECT TO authenticated USING (is_admin());
CREATE POLICY "Admins can edit legal documents" ON public.legal_documents AS PERMISSIVE FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Legal documents are public" ON public.legal_documents AS PERMISSIVE FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Service role can manage reset tokens" ON public.password_reset_tokens AS PERMISSIVE FOR ALL TO public USING ((auth.role() = 'service_role'::text));
CREATE POLICY profiles_owner_delete ON public.profiles AS PERMISSIVE FOR DELETE TO authenticated USING ((id = auth.uid()));
CREATE POLICY profiles_owner_insert ON public.profiles AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((id = auth.uid()));
CREATE POLICY profiles_owner_update ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING ((id = auth.uid())) WITH CHECK ((id = auth.uid()));
CREATE POLICY profiles_public_read ON public.profiles AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Allow authenticated delete from programs" ON public.programs AS PERMISSIVE FOR DELETE TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert to programs" ON public.programs AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update to programs" ON public.programs AS PERMISSIVE FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Allow public read access" ON public.programs AS PERMISSIVE FOR SELECT TO public USING ((((status)::text = 'active'::text) AND (EXISTS ( SELECT 1
   FROM flight_schools
  WHERE ((flight_schools.id = programs.school_id) AND ((flight_schools.status)::text = 'active'::text))))));
CREATE POLICY programs_admin_all ON public.programs AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Allow public read approved reviews" ON public.reviews AS PERMISSIVE FOR SELECT TO public USING (((status)::text = 'approved'::text));
CREATE POLICY reviews_admin_all ON public.reviews AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY study_materials_admin_delete ON public.study_materials AS PERMISSIVE FOR DELETE TO authenticated USING (is_admin());
CREATE POLICY study_materials_admin_insert ON public.study_materials AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (is_admin());
CREATE POLICY study_materials_admin_update ON public.study_materials AS PERMISSIVE FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY study_materials_public_read ON public.study_materials AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Authenticated users can delete school images" ON storage.objects AS PERMISSIVE FOR DELETE TO public USING (((bucket_id = 'school-images'::text) AND (auth.role() = 'authenticated'::text)));
CREATE POLICY "Authenticated users can update school images" ON storage.objects AS PERMISSIVE FOR UPDATE TO public USING (((bucket_id = 'school-images'::text) AND (auth.role() = 'authenticated'::text)));
CREATE POLICY "Authenticated users can upload school images" ON storage.objects AS PERMISSIVE FOR INSERT TO public WITH CHECK (((bucket_id = 'school-images'::text) AND (auth.role() = 'authenticated'::text)));
CREATE POLICY "Public can view school images" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'school-images'::text));

-- Privileges (mirrors the production ACLs) ------------------------------------
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
REVOKE ALL ON public.admin_users FROM anon, authenticated;
GRANT SELECT, MAINTAIN ON public.admin_users TO anon, authenticated;
REVOKE ALL ON public.legal_document_versions FROM anon, authenticated;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON public.legal_document_versions TO anon, authenticated;
REVOKE ALL ON public.legal_documents FROM anon, authenticated;
GRANT SELECT, REFERENCES, TRIGGER, MAINTAIN ON public.legal_documents TO anon;
GRANT SELECT, UPDATE, REFERENCES, TRIGGER, MAINTAIN ON public.legal_documents TO authenticated;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.is_admin(), public.is_super_admin(), public.archive_legal_document_version(),
  public.sanitize_content(text, integer), public.sanitize_line(text, integer) FROM PUBLIC;

-- Buckets --------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('school-images', 'school-images', true, NULL, NULL);

RESET check_function_bodies;
