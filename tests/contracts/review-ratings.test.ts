import { describe, expect, it, jest } from '@jest/globals';
import { FlightSchoolService } from '../../src/services/FlightSchoolService';
import { supabase } from '../../src/lib/supabase';
import type { ReviewSubmission } from '../../src/types/flightSchool';

jest.mock('../../src/lib/supabase', () => ({ supabase: { from: jest.fn() } }));

const submission = {
  rating: 5, managementRating: 3, instructorRating: 4, aircraftRating: 2,
  title: 'Flight training', content: 'Good instruction.',
} satisfies ReviewSubmission;
const service = new FlightSchoolService();

describe('review submission', () => {
  it.each(['rating', 'managementRating', 'instructorRating', 'aircraftRating'])(
    'rejects missing, fractional and out-of-range %s before issuing a write',
    async (key) => {
      for (const value of [undefined, null, 0, 6, 2.5, NaN, '5']) {
        await expect(service.addReview('school', 'user', 'Member', { ...submission, [key]: value }))
          .rejects.toMatchObject({ name: 'ReviewSubmitError', code: 'failed' });
      }
      expect(supabase.from).not.toHaveBeenCalled();
    },
  );

  it('keeps the author’s Overall score on the returned row and publishes with moderation defaults', async () => {
    const row = {
      rating: 5, management_rating: 3, instructor_rating: 4, aircraft_rating: 2,
      title: submission.title, content: submission.content, created_at: '2026-12-01',
    };
    const insert = jest.fn().mockReturnThis();
    const query = { insert, select: jest.fn().mockReturnThis(), single: async () => ({ data: row }) };
    jest.mocked(supabase.from).mockReturnValueOnce(query as unknown as ReturnType<typeof supabase.from>);

    const result = await service.addReview('school', 'user', 'Member', submission);
    expect(insert).toHaveBeenCalledWith([expect.objectContaining({
      school_id: 'school', user_id: 'user', status: 'approved', is_verified: false, helpful_count: 0,
      rating: 5, management_rating: 3, instructor_rating: 4, aircraft_rating: 2,
    })]);
    expect(result).toMatchObject(submission);
  });
});
