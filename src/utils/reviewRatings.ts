import type { ReviewRatings } from '../types/flightSchool';

export const REVIEW_RATINGS = [
  { key: 'rating', label: 'Overall' },
  { key: 'managementRating', label: 'Management' },
  { key: 'instructorRating', label: 'Instructor' },
  { key: 'aircraftRating', label: 'Aircraft' },
] as const;

export function isStarRating(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
}

export function ratingError(ratings: ReviewRatings): string | undefined {
  const invalid = REVIEW_RATINGS.find(({ key }) => !isStarRating(ratings[key]));
  if (invalid) return `Please select 1 to 5 stars for ${invalid.label}.`;
}
