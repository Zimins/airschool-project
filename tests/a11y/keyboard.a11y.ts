import { test, expect, type Page, type Locator } from '@playwright/test';
import { firstSchoolPath, stubSupabase } from './stubs';

/**
 * Keyboard-only use (WCAG 2.1.1 Keyboard, 2.1.2 No Keyboard Trap, 2.4.3 Focus
 * Order, 2.4.7 Focus Visible) of the main flows (LIGH-575).
 */

/** Presses Tab until `target` has focus (fails after `max` presses). */
async function tabTo(page: Page, target: Locator, max = 60) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
  }
  throw new Error(`Could not reach ${target} with Tab`);
}

async function focusRing(page: Page) {
  return page.evaluate(() => {
    const style = getComputedStyle(document.activeElement as Element);
    return { outline: style.outlineStyle, width: style.outlineWidth };
  });
}

let schoolPath = '';
test.beforeAll(async () => {
  schoolPath = await firstSchoolPath();
});

test('home: search and open a school with the keyboard, with a visible focus ring', async ({ page }) => {
  await stubSupabase(page);
  await page.goto('/');
  const search = page.getByRole('textbox', { name: /search flight schools/i });
  await expect(search).toBeVisible({ timeout: 30_000 });
  await tabTo(page, search);
  await page.keyboard.type('aviation');

  const firstSchool = page.getByRole('button', { name: /Rated .* out of 5|No reviews yet/ }).first();
  await expect(firstSchool).toBeVisible();
  await tabTo(page, firstSchool, 120);
  expect(await focusRing(page)).toEqual({ outline: 'solid', width: '2px' });
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/school\//);
  await expect(page.locator('h1:visible')).toBeVisible();
});

test('school page: tabs work with Space, review dialog with stars, focus trap and Escape', async ({ page }) => {
  await stubSupabase(page, { signedIn: true, withReview: true });
  await page.goto(schoolPath);
  const reviewsTab = page.getByRole('tab', { name: 'Reviews' });
  await expect(reviewsTab).toBeVisible({ timeout: 30_000 });
  await tabTo(page, reviewsTab);
  await page.keyboard.press('Space');
  await expect(reviewsTab).toHaveAttribute('aria-selected', 'true');

  const writeReview = page.getByRole('button', { name: 'Write Review' });
  await tabTo(page, writeReview);
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: /write review/i });
  await expect(dialog).toBeVisible();

  // Star rating: one Tab stop, arrow keys change the selection.
  const stars = dialog.getByRole('radiogroup', { name: 'Overall' });
  await tabTo(page, stars.getByRole('radio').first(), 20);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(stars.getByRole('radio', { name: '3 stars' })).toHaveAttribute('aria-checked', 'true');
  await expect(stars.getByRole('radio', { name: '3 stars' })).toBeFocused();

  for (const name of ['Management', 'Instructor', 'Aircraft']) {
    const group = dialog.getByRole('radiogroup', { name });
    await page.keyboard.press('Tab');
    await expect(group.getByRole('radio', { name: '1 star' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(group.getByRole('radio', { name: '1 star' })).toBeChecked();
    await page.keyboard.press('End');
    await expect(group.getByRole('radio', { name: '5 stars' })).toBeChecked();
    await page.keyboard.press('Home');
    await expect(group.getByRole('radio', { name: '1 star' })).toBeChecked();
  }
  await expect(stars.getByRole('radio', { name: '3 stars' })).toBeChecked();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('textbox', { name: 'Title' })).toBeFocused();

  // Focus stays inside the dialog.
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(writeReview).toBeFocused();
});

test('sign up: the consent checkbox toggles with Space', async ({ page }) => {
  await stubSupabase(page);
  await page.goto('/signup');
  const consent = page.getByRole('checkbox').first();
  await expect(consent).toBeVisible({ timeout: 30_000 });
  await tabTo(page, consent);
  await expect(consent).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Space');
  await expect(consent).toHaveAttribute('aria-checked', 'true');
});

test('login: errors are announced and the fields are labelled', async ({ page }) => {
  await stubSupabase(page);
  await page.goto('/login');
  const email = page.getByRole('textbox', { name: 'Email' });
  await expect(email).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await tabTo(page, page.getByRole('button', { name: /^(Login|Sign in|Log in)$/ }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert').first()).toBeVisible();
});

test('upload: the rights checkbox gates Publish and works with Space', async ({ page }) => {
  await stubSupabase(page, { signedIn: true, admin: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open admin dashboard' }).click({ timeout: 30_000 });
  await page.getByRole('navigation').getByRole('button', { name: 'Study Materials' }).click();
  await page.getByRole('button', { name: 'New Post' }).click();
  const dialog = page.getByRole('dialog', { name: 'New Post' });
  await expect(dialog).toBeVisible();

  const rights = dialog.getByRole('checkbox', { name: /I created this material/ });
  const publish = dialog.getByRole('button', { name: 'Publish' });
  await expect(publish).toHaveAttribute('aria-disabled', 'true');
  await rights.focus();
  await page.keyboard.press('Space');
  await expect(rights).toHaveAttribute('aria-checked', 'true');
  await expect(publish).not.toHaveAttribute('aria-disabled', 'true');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('review "…" menu and report dialog work with the keyboard', async ({ page }) => {
  await stubSupabase(page, { signedIn: true, withReview: true });
  await page.goto(schoolPath);
  const reviewsTab = page.getByRole('tab', { name: 'Reviews' });
  await expect(reviewsTab).toBeVisible({ timeout: 30_000 });
  await reviewsTab.click();

  const more = page.getByRole('button', { name: 'More options for this review' });
  await tabTo(page, more);
  await page.keyboard.press('Enter');
  const report = page.getByRole('menuitem', { name: 'Report' });
  await expect(report).toBeVisible();
  await tabTo(page, report, 5);
  await page.keyboard.press('Enter');

  const dialog = page.getByRole('dialog', { name: /report/i });
  await expect(dialog).toBeVisible();
  const firstReason = dialog.getByRole('radiogroup').getByRole('radio').first();
  await tabTo(page, firstReason, 10);
  await page.keyboard.press('Space');
  await expect(firstReason).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('profile menu opens with Enter and closes with Escape', async ({ page }) => {
  await stubSupabase(page, { signedIn: true });
  await page.goto('/');
  const profile = page.getByRole('button', { name: 'Open profile menu' });
  await expect(profile).toBeVisible({ timeout: 30_000 });
  await tabTo(page, profile);
  await page.keyboard.press('Enter');
  const menu = page.getByRole('dialog', { name: 'Profile menu' });
  await expect(menu).toBeVisible();
  expect(await menu.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(profile).toBeFocused();

  // Menu items work from the keyboard too.
  await page.keyboard.press('Enter');
  await tabTo(page, menu.getByRole('button', { name: 'Profile Settings' }), 10);
  await page.keyboard.press('Enter');
  const settings = page.getByRole('dialog', { name: /profile settings/i });
  await expect(settings).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
});

test('footer legal pages are real links reachable with Tab', async ({ page }) => {
  await stubSupabase(page);
  await page.goto('/');
  const link = page.getByRole('link', { name: 'Accessibility Statement' });
  await expect(link).toBeAttached({ timeout: 30_000 });
  await expect(link).toHaveAttribute('href', '/accessibility');
  await tabTo(page, link, 200);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/accessibility$/);
  await expect(page.locator('h1:visible')).toHaveText('Accessibility Statement', { timeout: 30_000 });
});
