/**
 * @jest-environment node
 *
 * Contract tests for e-mail-verified reviews and account deletion (LIGH-572).
 *
 * The SQL behaviour is tested against a real Postgres by
 * supabase/tests/security/run.sh (60_email_verification_account_deletion.sql).
 * These checks keep the repo from drifting: the server-side gate and the app
 * gate must stay in place together, and deleting an account must go through
 * delete_user() and sign the user out.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** SQL with comments removed, so checks only look at statements. */
const statements = (p: string): string => read(p).replace(/--[^\n]*/g, '');

describe('reviews need a verified e-mail address (060)', () => {
  const sql = statements('supabase/migrations/060_email_verified_reviews.sql');

  it('reads the confirmation from auth.users, never from client-writable metadata', () => {
    expect(sql).toMatch(/FUNCTION public\.is_email_verified\(\)[\s\S]*?SECURITY DEFINER\s+SET search_path = public/);
    expect(sql).toMatch(/FROM auth\.users u\s+WHERE u\.id = auth\.uid\(\)\s+AND u\.email_confirmed_at IS NOT NULL/);
    expect(sql).not.toMatch(/user_metadata|raw_user_meta_data|auth\.jwt\(\)/);
  });

  it('is not callable by anon', () => {
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.is_email_verified() FROM PUBLIC, anon;');
  });

  it('lets a verified member insert only their own, unmoderated review', () => {
    const policy = sql.match(/CREATE POLICY reviews_verified_member_insert ON public\.reviews[\s\S]*?\);/)?.[0] ?? '';
    expect(policy).toMatch(/FOR INSERT\s+TO authenticated/);
    for (const condition of [
      'user_id = auth.uid()',
      'public.is_email_verified()',
      "status = 'approved'",
      'is_verified = false',
      'admin_reply IS NULL',
      'moderated_by IS NULL',
    ]) {
      expect(policy).toContain(condition);
    }
  });

  it('keeps the reviews policies of 030 (does not drop or replace them)', () => {
    expect(sql).not.toMatch(/DROP POLICY IF EXISTS (?!reviews_verified_member_insert)/);
  });

  it('the app publishes reviews with the status the policy accepts', () => {
    expect(read('src/services/FlightSchoolService.ts')).toMatch(/status: 'approved'/);
  });

  it('the app checks verification before opening the review form', () => {
    const screen = read('src/screens/FlightSchoolDetailScreen.tsx');
    expect(screen).toContain('refreshEmailVerification');
    expect(screen).toContain('<EmailVerificationModal');
  });

  it('confirmation links come back to the app', () => {
    const service = read('src/services/AuthService.ts');
    expect(service).toMatch(/signUp\(\{[\s\S]*?emailRedirectTo: getEmailRedirectUrl\(/);
    expect(service).toMatch(/resend\(\{\s+type: 'signup'/);
  });

  it('keeps the sign-up nickname when there is no session yet (062)', () => {
    expect(read('src/services/AuthService.ts')).toMatch(/signUp\(\{[\s\S]*?data: userData\.nickname \? \{ nickname: userData\.nickname \}/);
    const sql = statements('supabase/migrations/062_profile_from_signup_metadata.sql');
    expect(sql).toMatch(/FUNCTION public\.handle_new_user\(\)[\s\S]*?SECURITY DEFINER\s+SET search_path = public/);
    expect(sql).toContain("NEW.raw_user_meta_data ->> 'nickname'");
    expect(sql).toMatch(/EXCEPTION\s+WHEN OTHERS THEN/);
  });
});

describe('account deletion (061)', () => {
  const sql = statements('supabase/migrations/061_account_deletion.sql');
  const fn = sql.match(/CREATE OR REPLACE FUNCTION public\.delete_user\(\)[\s\S]*?\$\$;/)?.[0] ?? '';

  it('deletes the account and everything the Privacy Policy promises', () => {
    for (const stmt of [
      'DELETE FROM public.reviews WHERE user_id = current_user_id;',
      'DELETE FROM public.community_comments WHERE author_id = current_user_id;',
      'DELETE FROM public.community_posts WHERE author_id = current_user_id;',
      'DELETE FROM public.profiles WHERE id = current_user_id;',
      'DELETE FROM public.admin_users WHERE id = current_user_id;',
      'DELETE FROM auth.users WHERE id = current_user_id;',
    ]) {
      expect(fn).toContain(stmt);
    }
  });

  it('only deletes the caller and stays callable by signed-in users only', () => {
    expect(fn).toContain('current_user_id uuid := auth.uid();');
    expect(fn).toMatch(/SECURITY DEFINER\s+SET search_path = public/);
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.delete_user() FROM PUBLIC, anon;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.delete_user() TO authenticated;');
  });

  it('does not let app_settings.updated_by block the delete', () => {
    expect(sql).toMatch(/FOREIGN KEY \(updated_by\) REFERENCES auth\.users\(id\) ON DELETE SET NULL/);
  });

  it('the app deletes through delete_user() and signs out afterwards', () => {
    const service = read('src/services/AuthService.ts');
    const method = service.match(/async deleteAccount\(session: UserSession\)[\s\S]*?\n {2}\}\n/)?.[0] ?? '';
    expect(method).toContain("rpc('delete_user')");
    expect(method).toContain("signOut({ scope: 'local' })");
  });

  it('Profile Settings deletes through the auth context so the app state signs out too', () => {
    const modal = read('src/components/ProfileSettingsModal.tsx');
    expect(modal).toContain('authActions.deleteAccount()');
    expect(modal).not.toMatch(/authService\.deleteAccount\(/);
    expect(modal).toContain('SUPPORT_EMAIL');
  });
});
