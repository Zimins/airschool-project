/**
 * @jest-environment node
 *
 * Contract tests for the security review (LIGH-569).
 *
 * The SQL behaviour (anon / member / admin permissions) is tested against a
 * real Postgres by supabase/tests/security/run.sh. These checks keep the repo
 * from drifting back: only the anon key in app code, no password handling
 * outside Supabase Auth, and the shape of migrations 030-032.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { scan, jwtRole } = require('../../scripts/check-bundle-secrets');

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** SQL with comments removed, so checks only look at statements. */
const statements = (p: string): string => read(p).replace(/--[^\n]*/g, '');

const listFiles = (dir: string): string[] =>
  readdirSync(join(ROOT, dir)).flatMap((entry) => {
    const rel = `${dir}/${entry}`;
    return statSync(join(ROOT, rel)).isDirectory() ? listFiles(rel) : [rel];
  });
const appFiles = [...listFiles('src'), 'App.tsx', 'index.ts'].filter((f) => /\.(ts|tsx|js|jsx)$/.test(f));

const fakeJwt = (payload: object): string =>
  [{ alg: 'HS256', typ: 'JWT' }, payload]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .concat('c2lnbmF0dXJlLXNpZ25hdHVyZQ')
    .join('.');

describe('Supabase keys', () => {
  it('app code and config contain no key other than the anon key', () => {
    const { problems } = scan(['src', 'App.tsx', 'index.ts', 'app.json', 'eas.json'].map((p) => join(ROOT, p)));
    expect(problems).toEqual([]);
  });

  it('creates the Supabase client with the public anon key only', () => {
    const client = read('src/lib/supabase.ts');
    expect(client).toContain('process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY');
    expect(client).not.toMatch(/SERVICE_ROLE|service_role|sb_secret_/);
  });

  it.each(appFiles)('%s does not read a service-role key', (file) => {
    expect(read(file)).not.toMatch(/SERVICE_ROLE_KEY|serviceRoleKey|sb_secret_/);
  });

  it('exposes no secret through an EXPO_PUBLIC_ variable', () => {
    const sources = ['.env.example', 'app.json', 'eas.json', ...appFiles].map(read).join('\n');
    expect(sources).not.toMatch(/EXPO_PUBLIC_[A-Z0-9_]*(SERVICE|SECRET|PRIVATE)/);
  });

  it('the bundle scanner tells anon and service_role keys apart', () => {
    expect(jwtRole(fakeJwt({ role: 'anon', ref: 'test' }))).toBe('anon');
    expect(jwtRole(fakeJwt({ role: 'service_role', ref: 'test' }))).toBe('service_role');
  });
});

describe('passwords stay in Supabase Auth', () => {
  it('has no client-side password hashing', () => {
    expect(existsSync(join(ROOT, 'src/utils/crypto.ts'))).toBe(false);
    expect(existsSync(join(ROOT, 'scripts/create-admin.js'))).toBe(false);
    for (const file of appFiles) {
      expect(read(file)).not.toMatch(/hashPassword|verifyPassword|password_hash\s*:/);
    }
  });

  it('seeds no user rows with password hashes', () => {
    expect(statements('supabase/seed.sql')).not.toMatch(/INSERT INTO/i);
  });

  it('032 drops the legacy custom-auth objects and the review e-mail column', () => {
    const sql = statements('supabase/migrations/032_drop_legacy_auth_artifacts.sql');
    expect(sql).toContain('DROP TABLE IF EXISTS public.users;');
    expect(sql).toContain('DROP TABLE IF EXISTS public.password_reset_tokens;');
    expect(sql).toContain('DROP FUNCTION IF EXISTS public.cleanup_expired_reset_tokens();');
    expect(sql).toContain('ALTER TABLE public.reviews DROP COLUMN IF EXISTS user_email;');
  });
});

describe('RLS hardening (030)', () => {
  const sql = statements('supabase/migrations/030_security_rls_hardening.sql');

  it('drops the anon-callable role rewriter', () => {
    expect(sql).toContain('DROP FUNCTION IF EXISTS public.update_user_role_by_email(text, text);');
    expect(appFiles.map(read).join('\n')).not.toContain('update_user_role_by_email');
  });

  it('removes the "any signed-in user" program policies', () => {
    for (const cmd of ['insert to', 'update to', 'delete from']) {
      expect(sql).toContain(`DROP POLICY IF EXISTS "Allow authenticated ${cmd} programs" ON public.programs;`);
    }
    expect(sql).toMatch(/"programs_admin_all" ON public\.programs\s+FOR ALL TO authenticated\s+USING \(public\.is_admin\(\)\)\s+WITH CHECK \(public\.is_admin\(\)\)/);
  });

  it('gates app_settings updates on is_admin(), not user_metadata', () => {
    expect(sql).toContain('DROP POLICY IF EXISTS "Only admins can update app settings" ON public.app_settings;');
    expect(sql).toMatch(/"app_settings_admin_update" ON public\.app_settings\s+FOR UPDATE TO authenticated\s+USING \(public\.is_admin\(\)\)/);
    expect(sql).not.toMatch(/raw_user_meta_data|user_metadata/);
  });

  it('lets a member see only their own admin_users row', () => {
    expect(sql).toContain('DROP POLICY IF EXISTS "Check admin status" ON public.admin_users;');
    expect(sql).toMatch(/"admin_users_self_read" ON public\.admin_users\s+FOR SELECT TO authenticated\s+USING \(id = auth\.uid\(\)\)/);
  });

  it('takes write privileges away from anon', () => {
    expect(sql).toMatch(/REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER\s+ON ALL TABLES IN SCHEMA public FROM anon;/);
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.delete_user() FROM PUBLIC, anon;');
  });
});

describe('storage policies (031)', () => {
  const sql = statements('supabase/migrations/031_storage_policies.sql');

  it('drops the policies that let any signed-in user write school-images', () => {
    for (const name of ['upload', 'update', 'delete']) {
      expect(sql).toContain(`DROP POLICY IF EXISTS "Authenticated users can ${name} school images" ON storage.objects;`);
    }
  });

  it('limits members to their own folder and their own files', () => {
    expect(sql).toMatch(/"storage_member_insert_own_folder"[\s\S]*?\(storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::text/);
    expect(sql).toMatch(/"storage_member_delete_own"[\s\S]*?owner_id = auth\.uid\(\)::text/);
    expect(sql).toMatch(/"storage_member_update_own"[\s\S]*?WITH CHECK[\s\S]*?\(storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::text/);
  });

  it('opens no bucket to member uploads yet', () => {
    expect(sql).toMatch(/storage_member_upload_buckets\(\)[\s\S]*?SELECT ARRAY\[\]::text\[\];/);
  });

  it('lets admins delete any file', () => {
    expect(sql).toMatch(/"storage_admin_delete" ON storage\.objects\s+FOR DELETE TO authenticated\s+USING \(public\.is_admin\(\)\)/);
  });

  it('limits school-images uploads to images up to 5 MB', () => {
    expect(sql).toContain("allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']");
    expect(sql).toContain('file_size_limit = 5242880');
  });
});
