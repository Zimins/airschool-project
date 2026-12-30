import type { FlightSchool, FlightSchoolInfo, SchoolReviewStats } from '../types/flightSchool';

/** Only Overall contributes. Keep full precision for sorting and round once for display. */
export function summarizeReviews(reviews: readonly { rating: number }[]): SchoolReviewStats {
  const distribution: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let total = 0;
  for (const { rating } of reviews) {
    distribution[rating]++;
    total += rating;
  }
  return {
    rating: reviews.length ? total / reviews.length : null,
    reviewCount: reviews.length,
    distribution,
  };
}

export function rankSchools(
  schools: FlightSchoolInfo[],
  statsFor: (id: string) => SchoolReviewStats | null,
): FlightSchool[] {
  return schools
    .map(school => ({ ...school, reviewStats: statsFor(school.id) }))
    .sort((a, b) => (b.reviewStats?.rating ?? 0) - (a.reviewStats?.rating ?? 0)
      || a.name.localeCompare(b.name));
}

export function formatRating(rating: number): string {
  return (Math.round(rating * 10) / 10).toFixed(1);
}

export function reviewCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'review' : 'reviews'}`;
}
