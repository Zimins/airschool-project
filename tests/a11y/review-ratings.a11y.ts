import { test, expect } from '@playwright/test';
import { SAMPLE_REVIEW, SUPABASE_URL, stubSupabase } from './stubs';

test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });

test('review ratings: tap, validate, submit and reopen on a narrow screen', async ({ page }) => {
  await stubSupabase(page, { signedIn: true });
  const school = { id: '5c000000-0000-4000-8000-000000000001', name: 'Test School', rating: 4, review_count: 1 };
  const legacy = { ...SAMPLE_REVIEW, school_id: school.id, user_name: 'Pilot' };
  const reviews = [legacy];
  const alerts: string[] = [];
  page.on('dialog', async (dialog) => {
    alerts.push(dialog.message());
    await dialog.accept();
  });
  // Keep the entire review round trip in this test. Never forward the write.
  await page.route(`${SUPABASE_URL}/rest/v1/flight_schools?*`, (route) => route.fulfill({ json: school }));
  await page.route(`${SUPABASE_URL}/rest/v1/profiles?*`, (route) => route.fulfill({ json: [] }));
  await page.route('https://i.pravatar.cc/**', (route) => route.abort());
  await page.route(`${SUPABASE_URL}/rest/v1/reviews?*`, async (route) => {
    if (route.request().method() === 'POST') {
      const [body] = route.request().postDataJSON();
      const saved = { ...body, id: '33333333-3333-4333-8333-333333333333', created_at: '2026-12-01' };
      reviews.unshift(saved);
      return route.fulfill({ status: 201, json: saved });
    }
    return route.fulfill({ json: reviews });
  });

  await page.goto(`/school/${school.id}`);
  const tab = page.getByRole('tab', { name: 'Reviews' });
  await tab.click();
  await expect(page.getByRole('img', { name: 'Overall 4 out of 5' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Management|Instructor|Aircraft/ })).toHaveCount(0);

  const write = page.getByRole('button', { name: 'Write Review' });
  await write.tap();
  const dialog = page.getByRole('dialog', { name: /write review/i });
  const groups = dialog.getByRole('radiogroup');
  const labels = ['Overall', 'Management', 'Instructor', 'Aircraft'];
  const scores = [5, 3, 4, 2];
  await expect(groups).toHaveCount(4);
  await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(0);
  const submit = dialog.getByRole('button', { name: 'Submit' });
  for (const [i, label] of labels.entries()) {
    const group = groups.nth(i);
    await expect(group).toHaveAccessibleName(label);
    const stars = group.getByRole('radio');
    await expect(stars).toHaveCount(5);
    const last = await stars.last().boundingBox();
    expect(last!.x + last!.width).toBeLessThanOrEqual(320);
    if (label === 'Aircraft') {
      await submit.tap();
      await expect(group).toHaveAttribute('aria-invalid', 'true');
      expect(alerts).toEqual(['Please select 1 to 5 stars for Aircraft.']);
      expect(reviews).toHaveLength(1);
    }
    await stars.nth(scores[i] - 1).tap();
  }
  for (const [i, score] of scores.entries()) {
    await expect(groups.nth(i).getByRole('radio', { name: `${score} stars` })).toBeChecked();
  }
  await dialog.getByRole('textbox', { name: 'Title' }).fill('My training');
  await dialog.getByRole('textbox', { name: 'Review Content' }).fill('Great instruction.');
  // A transient failure must leave the form intact for a retry.
  await page.route(`${SUPABASE_URL}/rest/v1/reviews?*`, (route) =>
    route.fulfill({ status: 400, json: { message: 'Could not save' } }), { times: 1 });
  await submit.tap();
  await expect.poll(() => alerts.at(-1)).toMatch(/failed to submit/i);
  await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(4);
  expect(reviews).toHaveLength(1);
  await submit.tap();
  await expect(dialog).toBeHidden();
  expect(reviews).toHaveLength(2);
  expect(reviews[0]).toMatchObject({
    rating: 5, management_rating: 3, instructor_rating: 4, aircraft_rating: 2, status: 'approved',
  });
  await expect(page.getByText('My training')).toBeVisible();
  await page.reload();
  await tab.click();
  for (const [i, label] of labels.entries()) {
    await expect(page.getByRole('img', { name: `${label} ${scores[i]} out of 5` })).toBeVisible();
  }
  await write.tap();
  await expect(groups).toHaveCount(4);
  await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(0);
});
