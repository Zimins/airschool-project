import fs from 'fs';
import path from 'path';
import type { Page } from '@playwright/test';

/**
 * Supabase stubs for the accessibility tests.
 *
 * Public reads go to the project in .env (anon key, read-only). For signed-in
 * pages a fake session is put in localStorage and the calls that would check
 * it are answered here (auth/v1/user, rpc/is_admin); every other read is sent
 * with the anon key and every write is refused, so the tests never need a real
 * account and never change data.
 */

function readEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  const file = path.join(__dirname, '../../.env');
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const i = line.indexOf('=');
      if (i > 0 && !line.trimStart().startsWith('#')) env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  return { ...env, ...process.env } as Record<string, string>;
}

const env = readEnv();
export const SUPABASE_URL = env.EXPO_PUBLIC_SUPABASE_URL || 'https://fsbwbxlqzdkhapnuypxd.supabase.co';
const ANON_KEY = env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
if (!ANON_KEY) throw new Error('EXPO_PUBLIC_SUPABASE_ANON_KEY is not set (.env or environment)');
const PROJECT_REF = new URL(SUPABASE_URL).hostname.split('.')[0];

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const USER_ID = '00000000-0000-4000-8000-0000000a1100';
const FAKE_USER = {
  id: USER_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'a11y-test@example.com',
  email_confirmed_at: '2026-12-01T00:00:00Z',
  confirmed_at: '2026-12-01T00:00:00Z',
  created_at: '2026-12-01T00:00:00Z',
  last_sign_in_at: '2026-12-01T00:00:00Z',
  app_metadata: { provider: 'email' },
  user_metadata: {},
  identities: [],
};
const FAKE_SESSION = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER_ID, role: 'authenticated', exp: 4102444800 })}.stub`,
  refresh_token: 'stub-refresh-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 4102444800,
  user: FAKE_USER,
};

/** One approved review, so review cards (stars, "…" menu) are checked too. */
export const SAMPLE_REVIEW = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  rating: 4,
  title: 'Great instructors',
  content: 'Structured lessons and well-maintained aircraft. Scheduling can be tight in summer.',
  status: 'approved',
  is_verified: false,
  helpful_count: 0,
  created_at: '2026-11-20T00:00:00Z',
  updated_at: '2026-11-20T00:00:00Z',
};

export interface StubOptions {
  signedIn?: boolean;
  admin?: boolean;
  withReview?: boolean;
}

export async function stubSupabase(page: Page, { signedIn = false, admin = false, withReview = false }: StubOptions = {}) {
  if (signedIn) {
    await page.addInitScript(
      ([key, value]) => window.localStorage.setItem(key, value),
      [`sb-${PROJECT_REF}-auth-token`, JSON.stringify(FAKE_SESSION)] as const,
    );
  }

  await page.route(`${SUPABASE_URL}/**`, async (route) => {
    const request = route.request();
    const url = request.url();
    const method = request.method();
    const json = (status: number, body: unknown) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(body),
      });

    if (withReview && method === 'GET' && /\/rest\/v1\/reviews\?/.test(url)) {
      const schoolId = /school_id=eq\.([^&]+)/.exec(url)?.[1];
      return json(200, [{ ...SAMPLE_REVIEW, school_id: schoolId }]);
    }
    if (!signedIn) return route.continue();
    if (url.includes('/auth/v1/user')) return json(200, FAKE_USER);
    if (url.includes('/rest/v1/rpc/is_admin')) return json(200, admin);
    if (method === 'GET' || method === 'HEAD') {
      return route.continue({ headers: { ...request.headers(), authorization: `Bearer ${ANON_KEY}` } });
    }
    return json(403, { message: 'Writes are blocked in accessibility tests' });
  });
}

/** Path of a real school page (the first school by name), read with the anon key. */
export async function firstSchoolPath(): Promise<string> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/flight_schools?select=id&order=name&limit=1`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
  });
  const [school] = (await res.json()) as Array<{ id: string }>;
  return `/school/${school.id}`;
}
