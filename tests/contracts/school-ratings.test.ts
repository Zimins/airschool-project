import { expect, it, jest } from '@jest/globals';
import { FlightSchoolService } from '../../src/services/FlightSchoolService';
import { formatRating, summarizeReviews } from '../../src/utils/schoolRatings';

jest.mock('../../src/lib/supabase', () => {
  const schools = [
    { id: 'a', name: 'Alpha', rank: 1, rating: 4.9, review_count: 99 },
    { id: 'b', name: 'Zulu', rank: 1, rating: 0, review_count: 0 },
    { id: 'c', name: 'Charlie', rank: 2, rating: 5, review_count: 0 },
  ];
  const reviews = [
    ...Array.from({ length: 20 }, () => ({ school_id: 'b', rating: 4 })),
    { school_id: 'b', rating: 5 },
    { school_id: 'c', rating: 4 },
  ];
  function query(data: unknown[]) {
    return {
      select() { return this; },
      eq() { return this; },
      order() { return this; },
      range: async () => ({ data, count: data.length, error: null }),
    };
  }
  return { supabase: {
    from: (table: string) => query(table === 'reviews' ? reviews : schools),
    rpc: () => query(schools),
  } };
});

it('uses only Overall, preserving the raw mean and rounding once at display time', () => {
  const reviews = [
    ...Array.from({ length: 19 }, () => ({ rating: 4, otherScore: 1 })),
    { rating: 5, otherScore: 1 },
  ];
  const stats = summarizeReviews(reviews);
  expect(stats).toEqual({
    rating: 4.05, reviewCount: 20, distribution: { 1: 0, 2: 0, 3: 0, 4: 19, 5: 1 },
  });
  expect(formatRating(stats.rating!)).toBe('4.1');
});

it('ranks by full precision even when two school cards display 4.0, then lists unrated schools', async () => {
  const schools = await new FlightSchoolService().getAllFlightSchools();
  expect(schools.map(s => s.id)).toEqual(['b', 'c', 'a']);
  expect(schools[2].reviewStats).toMatchObject({ rating: null, reviewCount: 0 });
});

it('keeps search relevance and breaks ties with public counts only', async () => {
  const schools = await new FlightSchoolService().searchFlightSchools('aviation');
  expect(schools.map(s => s.id)).toEqual(['c', 'b', 'a']);
});
