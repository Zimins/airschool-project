/**
 * Flight School Data Service
 * Handles all flight school related API calls to Supabase
 */

import { FlightSchoolListItem, SchoolReviewStats, rankSchools, summarizeReviews } from '../utils/schoolRatings';
import { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { FlightSchool, Program, Review, ReviewSubmission } from '../types/flightSchool';
import { ratingError } from '../utils/reviewRatings';

/** A review could not be saved; `message` can be shown to the user. */
export class ReviewSubmitError extends Error {
  constructor(public code: 'email_not_verified' | 'failed', message: string) {
    super(message);
    this.name = 'ReviewSubmitError';
  }
}

// Supabase can cap a response below the requested size. Use the actual number
// returned, with a deterministic order, so neither a ranking nor a mean uses
// just the first page.
async function fetchAllRows<T>(page: (from: number, to: number) => PromiseLike<{
  data: T[] | null;
  count: number | null;
  error: { message: string } | null;
}>) {
  const rows: T[] = [];
  const pageSize = 1000;
  while (true) {
    const { data, count, error } = await page(rows.length, rows.length + pageSize - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) return rows;
    rows.push(...data);
    if (count != null ? rows.length >= count : data.length < pageSize) return rows;
  }
}

// Fetch just the two columns needed for all cards, without a request per
// school. Admins can read unpublished rows too, so always filter explicitly.
export async function loadSchoolRatings(): Promise<(schoolId: string) => SchoolReviewStats | null> {
  try {
    const reviews = await fetchAllRows((from, to) => supabase
      .from('reviews')
      .select('school_id, rating', { count: 'exact' })
      .eq('status', 'approved')
      .order('id')
      .range(from, to));
    const bySchool = new Map<string, typeof reviews>();
    for (const review of reviews) {
      const group = bySchool.get(review.school_id);
      if (group) group.push(review);
      else bySchool.set(review.school_id, [review]);
    }
    return id => summarizeReviews(bySchool.get(id) ?? []);
  } catch (error) {
    console.warn('Could not load school ratings:', error);
    return () => null;
  }
}

export class FlightSchoolService {
  private supabase: SupabaseClient;

  constructor() {
    // Reuse the single shared Supabase client (see src/lib/supabase.ts) to
    // avoid spawning duplicate GoTrueClient instances.
    this.supabase = supabase;
  }

  /**
   * Get all flight schools
   */
  async getAllFlightSchools(): Promise<FlightSchoolListItem[]> {
    try {
      const [schools, statsFor] = await Promise.all([
        fetchAllRows((from, to) => this.supabase
          .from('flight_schools')
          .select('*, programs (*)', { count: 'exact' })
          .order('id')
          .range(from, to)),
        loadSchoolRatings(),
      ]);
      return rankSchools(this.formatFlightSchoolsData(schools), statsFor);
    } catch (error) {
      console.error('Flight schools service error:', error);
      throw error;
    }
  }

  /**
   * Search flight schools
   */
  async searchFlightSchools(query: string): Promise<FlightSchoolListItem[]> {
    if (!query.trim()) {
      return this.getAllFlightSchools();
    }

    try {
      const [schools, statsFor] = await Promise.all([
        fetchAllRows<{ id: string; rank: number }>((from, to) => this.supabase
          .rpc('search_flight_schools', { search_query: query }, { count: 'exact' })
          .order('rank', { ascending: false })
          .order('id')
          .range(from, to)),
        loadSchoolRatings(),
      ]);
      // Preserve search relevance without the RPC's stored review_count tie-breaker.
      const rank = new Map(schools.map(school => [school.id, school.rank]));
      return this.formatFlightSchoolsData(schools)
        .map(school => ({ ...school, reviewStats: statsFor(school.id) }))
        .sort((a, b) => (rank.get(b.id) ?? 0) - (rank.get(a.id) ?? 0)
          || (b.reviewStats?.reviewCount ?? 0) - (a.reviewStats?.reviewCount ?? 0)
          || a.name.localeCompare(b.name));
    } catch (error) {
      console.error('Search service error:', error);
      throw error;
    }
  }

  /**
   * Get flight school by ID
   */
  async getFlightSchoolById(id: string): Promise<FlightSchool | null> {
    try {
      const { data, error } = await this.supabase
        .from('flight_schools')
        .select(
          `
          *,
          programs (*)
        `,
        )
        .eq('id', id)
        // .eq('is_active', true)
        .single();

      if (error) {
        console.error('Error fetching flight school:', error.message);
        throw new Error(`Failed to fetch school: ${error.message}`);
      }

      const formatted = this.formatFlightSchoolsData([data]);
      return formatted[0] || null;
    } catch (error) {
      console.error('Flight school service error:', error);
      throw error;
    }
  }

  /**
   * Get reviews for a flight school
   */
  async getReviewsForSchool(schoolId: string): Promise<Review[]> {
    try {
      const reviewsData = await fetchAllRows((from, to) => this.supabase
        .from('reviews')
        .select('*', { count: 'exact' })
        .eq('school_id', schoolId)
        .eq('status', 'approved')
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to));

      // Fetch profiles for each user_id
      const userIds = [...new Set(reviewsData?.map(r => r.user_id).filter(Boolean))];

      let profilesMap: Record<string, any> = {};
      if (userIds.length > 0) {
        const { data: profilesData, error: profilesError } = await this.supabase
          .from('profiles')
          .select('id, nickname')
          .in('id', userIds);

        if (!profilesError && profilesData) {
          profilesMap = profilesData.reduce((acc, profile) => {
            acc[profile.id] = profile;
            return acc;
          }, {} as Record<string, any>);
        }
      }

      // Merge reviews with profile data
      const reviewsWithProfiles = reviewsData?.map(review => ({
        ...review,
        profiles: profilesMap[review.user_id] || null,
      }));

      return this.formatReviewsData(reviewsWithProfiles || []);
    } catch (error) {
      console.error('Reviews service error:', error);
      throw error;
    }
  }

  /**
   * Add a new review
   */
  async addReview(
    schoolId: string,
    userId: string,
    userName: string,
    review: ReviewSubmission,
  ): Promise<Review> {
    const errorMessage = ratingError(review);
    if (errorMessage) throw new ReviewSubmitError('failed', errorMessage);

    try {
      const { data, error } = await this.supabase
        .from('reviews')
        .insert([
          {
            school_id: schoolId,
            user_id: userId,
            user_name: userName,
            user_avatar: `https://i.pravatar.cc/150?u=${userName}`,
            rating: review.rating,
            management_rating: review.managementRating,
            instructor_rating: review.instructorRating,
            aircraft_rating: review.aircraftRating,
            title: review.title,
            content: review.content,
            helpful_count: 0,
            is_verified: false,
            // Published on submit; the INSERT policy (060) only accepts this.
            status: 'approved',
          },
        ])
        .select('*')
        .single();

      if (error) {
        console.error('Error adding review:', error.message);
        // 42501: the reviews INSERT policy refused the row. For a signed-in
        // member writing as themselves that means the e-mail is not verified.
        if (error.code === '42501') {
          throw new ReviewSubmitError(
            'email_not_verified',
            'Please verify your email address before writing a review.',
          );
        }
        throw new ReviewSubmitError('failed', 'Failed to submit review. Please try again.');
      }

      return this.formatReviewsData([data])[0];
    } catch (error) {
      console.error('Add review service error:', error);
      throw error;
    }
  }

  /**
   * Set the "verified" flag on a review (admin-only action, gated in the UI).
   * Returns true on success.
   */
  async setReviewVerified(reviewId: string, verified: boolean): Promise<boolean> {
    try {
      const { data, error } = await this.supabase
        .from('reviews')
        .update({ is_verified: verified })
        .eq('id', reviewId)
        .select('id');

      if (error) {
        console.error('Error updating review verification:', error.message);
        return false;
      }

      // RLS blocks show up as a 0-row update with no error, not as a failure.
      if (!data || data.length === 0) {
        console.error(
          'Review verification update affected no rows — the signed-in user is likely missing from admin_users (RLS).',
        );
        return false;
      }

      return true;
    } catch (error) {
      console.error('Set review verified service error:', error);
      return false;
    }
  }

  /**
   * Format flight schools data from database to app format
   */
  // Tidy up "City , State" / "City,State" spacing that exists in the source
  // data so it displays as "City, State". Does not fix spelling typos in the
  // underlying rows (those require a data migration).
  private normalizeLocation(location: string | null | undefined): string {
    if (!location) return '';
    return location
      .replace(/\s+,/g, ',')      // "Bloomington , MN" -> "Bloomington, MN"
      .replace(/,(?=\S)/g, ', ')  // "City,State" -> "City, State"
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  private formatFlightSchoolsData(data: any[]): FlightSchool[] {
    return data.map(school => ({
      id: school.id,
      name: school.name,
      location: this.normalizeLocation(school.location),
      city: school.city,
      state: school.state || undefined,
      country: school.country,
      description: school.description,
      shortDescription: school.short_description,
      image: school.image_url,
      gallery: school.gallery || [],
      features: school.features || [],
      programs: (school.programs || []).map((p: any) => ({
        id: p.id,
        name: p.name,
        duration: p.duration,
        description: p.description,
      })),
      contact: {
        phone: school.contact_phone || '',
        email: school.contact_email || '',
        website: school.contact_website || '',
        address: school.contact_address || '',
      },
    }));
  }

  /**
   * Format reviews data from database to app format
   */
  private formatReviewsData(data: any[]): Review[] {
    return data.map(review => {
      // Use nickname from profiles if available, otherwise fall back to user_name
      const displayName = review.profiles?.nickname || review.user_name || 'Anonymous';

      return {
        id: review.id,
        schoolId: review.school_id,
        userName: displayName,
        userAvatar: review.user_avatar,
        rating: review.rating,
        managementRating: review.management_rating ?? undefined,
        instructorRating: review.instructor_rating ?? undefined,
        aircraftRating: review.aircraft_rating ?? undefined,
        title: review.title,
        content: review.content,
        date: new Date(review.created_at).toISOString().split('T')[0],
        helpful: review.helpful_count,
        verified: review.is_verified ?? false,
      };
    });
  }

  /**
   * Check if database tables exist and have data
   */
  async isDatabaseReady(): Promise<boolean> {
    try {
      const { count, error } = await this.supabase.from('flight_schools').select('*', { count: 'exact', head: true });

      return !error && count !== null && count > 0;
    } catch {
      return false;
    }
  }
}
