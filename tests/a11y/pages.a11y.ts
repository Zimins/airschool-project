import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { firstSchoolPath, stubSupabase, type StubOptions } from './stubs';

/**
 * WCAG 2.1 AA regression checks (LIGH-575). Each page must have no axe
 * violations of impact "critical" or "serious", exactly one <h1>, a page
 * title and <html lang="en">. Keyboard behaviour is covered in keyboard.a11y.ts.
 */

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blocking = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  const report = blocking
    .map((v) => `${v.impact} ${v.id}: ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).slice(0, 5).join('\n  ')}`)
    .join('\n');
  expect(blocking, report).toEqual([]);

  // Screens below the current one in the stack stay mounted, but display:none + aria-hidden.
  await expect(page.locator('h1:visible')).toHaveCount(1);
  await expect(page).toHaveTitle(/Preflightnet/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
}

let schoolPath = '';
test.beforeAll(async () => {
  schoolPath = await firstSchoolPath();
});

async function open(page: Page, path: string, stubs: StubOptions = {}) {
  await stubSupabase(page, stubs);
  await page.goto(path);
  await expect(page.locator('h1:visible')).toBeVisible({ timeout: 30_000 });
}

test('home', async ({ page }) => {
  await open(page, '/');
  await expect(page.getByRole('button', { name: /Rated .* out of 5|No reviews yet/ }).first()).toBeVisible({ timeout: 30_000 });
  await expectAccessible(page);
});

test('school list (search results)', async ({ page }) => {
  await open(page, '/');
  await page.getByRole('textbox', { name: /search flight schools/i }).fill('aviation');
  await expect(page.getByRole('status').filter({ hasText: /school/i }).first()).toHaveText(/\d+ .*school/i);
  await expectAccessible(page);
});

test('school detail', async ({ page }) => {
  await open(page, schoolPath, { withReview: true });
  await page.getByRole('tab', { name: 'Reviews' }).click();
  await expect(page.getByText('Great instructors')).toBeVisible();
  await expectAccessible(page);
});

test('login', async ({ page }) => {
  await open(page, '/login');
  await expectAccessible(page);
});

test('sign up', async ({ page }) => {
  await open(page, '/signup');
  await expectAccessible(page);
});

test('forgot password', async ({ page }) => {
  await open(page, '/ForgotPassword');
  await expectAccessible(page);
});

test('community board', async ({ page }) => {
  await open(page, '/CommunityBoard');
  await expectAccessible(page);
});

test('study materials', async ({ page }) => {
  await open(page, '/StudyBoard');
  await expectAccessible(page);
});

test('accessibility statement', async ({ page }) => {
  await open(page, '/accessibility');
  await expectAccessible(page);
});

test('write review dialog (signed-in, verified member)', async ({ page }) => {
  await open(page, schoolPath, { signedIn: true, withReview: true });
  await page.getByRole('tab', { name: 'Reviews' }).click();
  await page.getByRole('button', { name: 'Write Review' }).click();
  await expect(page.getByRole('dialog', { name: /write review/i })).toBeVisible();
  await expectAccessible(page);
});

test('upload: new study post editor (admin)', async ({ page }) => {
  await open(page, '/', { signedIn: true, admin: true });
  await page.getByRole('button', { name: 'Open admin dashboard' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Study Materials' }).click();
  await page.getByRole('button', { name: 'New Post' }).click();
  await expect(page.getByRole('dialog', { name: 'New Post' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /I created this material/ })).toBeVisible();
  await expectAccessible(page);
});
