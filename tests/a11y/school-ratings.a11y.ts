import { expect, test, type Page } from '@playwright/test';

const academy = {
  id: '1', name: 'Academy College', location: 'Bloomington, MN', city: 'Bloomington',
  description: 'Flight training', rating: 4.9, review_count: 0,
};
const other = { ...academy, id: '2', name: 'West Aviation', rating: 0, review_count: 82 };

function review(id: string, rating: number, status = 'approved', school_id = academy.id) {
  return {
    id, rating, status, school_id, user_name: 'Pilot', created_at: '2026-01-01T00:00:00Z',
    title: `Review ${id}`, content: 'Training experience', helpful_count: 0,
  };
}

// Simulate an admin who could read every status and a two-row API page cap.
// All data, including the changes between visits, stays in this test.
async function stubSchools(page: Page, reviews: ReturnType<typeof review>[] | null) {
  await page.route('**/rest/v1/**', async route => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname.endsWith('/flight_schools')) {
      return route.fulfill({ json: searchParams.has('id') ? academy : [academy, other] });
    }
    if (!pathname.endsWith('/reviews')) return route.fulfill({ json: [] });
    if (!reviews) return route.fulfill({ status: 403, json: { message: 'Unavailable' } });
    const rows = reviews.filter(row =>
      (!searchParams.has('school_id') || searchParams.get('school_id') === `eq.${row.school_id}`) &&
      (!searchParams.has('status') || searchParams.get('status') === `eq.${row.status}`));
    const offset = Number(searchParams.get('offset'));
    const data = rows.slice(offset, offset + 2);
    const range = data.length ? `${offset}-${offset + data.length - 1}` : '*';
    return route.fulfill({
      headers: { 'content-range': `${range}/${rows.length}`, 'access-control-expose-headers': 'content-range' },
      json: data,
    });
  });
}

test('school rating follows only published Overall scores on cards, hero and Reviews', async ({ page }) => {
  const rows = [
    review('hidden', 1, 'pending'),
    review('rejected', 5, 'rejected'),
    review('other', 3, 'approved', other.id),
  ];
  await stubSchools(page, rows);
  await page.goto('/');

  const card = page.getByRole('button', { name: /Academy College/ });
  const cards = page.getByRole('button', { name: /Academy College|West Aviation/ });
  const back = page.getByRole('button', { name: 'Go back' });
  const tab = page.getByRole('tab', { name: 'Reviews' });
  const panel = page.getByRole('tabpanel');
  const empty = async () => {
    await expect(card).toHaveAccessibleName(/No reviews yet/);
    await expect(card).not.toHaveAccessibleName(/Rated|4\.9|out of 5/);
    await expect(cards.first()).toHaveAccessibleName(/West Aviation/);
    await card.click();
    await tab.click();
    await expect(page.getByRole('main').getByText('No reviews yet')).toHaveCount(2);
    await expect(page.getByRole('img', { name: /Rated|stars?:/ })).toHaveCount(0);
    await expect(panel).not.toContainText(/4\.9|[★☆]|NaN|Infinity|Average rating/);
    await expect(panel.getByRole('heading', { level: 3 })).toHaveCount(0);
  };
  await empty();

  rows.push(review('first', 5));
  await back.click();
  await expect(cards.first()).toHaveAccessibleName(/Academy College.*Rated 5\.0 out of 5, 1 review\b/);
  await card.click();
  await tab.click();
  await expect(page.getByRole('img', { name: 'Rated 5.0 out of 5, 1 review' })).toHaveCount(2);
  await expect(panel.getByRole('img', { name: '5 stars: 1 review' })).toBeVisible();

  rows.push(review('second', 5), review('third', 3));
  await back.click();
  await expect(card).toHaveAccessibleName(/Rated 4\.3 out of 5, 3 reviews/);
  await card.click();
  await tab.click();
  await expect(page.getByRole('img', { name: 'Rated 4.3 out of 5, 3 reviews' })).toHaveCount(2);
  await expect(panel.getByRole('heading', { level: 3 })).toHaveCount(3);
  for (const label of ['5 stars: 2 reviews', '4 stars: 0 reviews', '3 stars: 1 review', '2 stars: 0 reviews', '1 star: 0 reviews']) {
    await expect(panel.getByRole('img', { name: label })).toBeVisible();
  }

  rows.splice(rows.findIndex(row => row.id === 'second'));
  await back.click();
  await expect(card).toHaveAccessibleName(/Rated 5\.0 out of 5, 1 review\b/);
  await card.click();
  await tab.click();
  await expect(panel.getByRole('heading', { level: 3 })).toHaveCount(1);
  rows.splice(rows.findIndex(row => row.id === 'first'), 1);
  await back.click();
  await empty();
});

test('a failed review query shows neither sample reviews nor an empty rating', async ({ page }) => {
  await stubSchools(page, null);
  await page.goto('/');
  await page.getByRole('button', { name: /Academy College.*Reviews unavailable/ }).click();
  await page.getByRole('tab', { name: 'Reviews' }).click();
  await expect(page.getByRole('main').getByText('Reviews unavailable')).toHaveCount(2);
  await expect(page.getByRole('img', { name: /Rated|stars?:/ })).toHaveCount(0);
  await expect(page.getByRole('tabpanel').getByRole('heading', { level: 3 })).toHaveCount(0);
});
