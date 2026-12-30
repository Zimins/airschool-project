/**
 * Flight School Type Definitions
 * Shared types for flight school data structures
 */

export interface FlightSchool {
  id: string;
  name: string;
  location: string;
  city: string;
  state?: string;
  country: string;
  rating: number;
  reviewCount: number;
  description: string;
  shortDescription: string;
  image?: string;
  gallery: string[];
  features: string[];
  programs: Program[];
  contact: {
    phone: string;
    email: string;
    website: string;
    address: string;
  };
}

export interface Program {
  id: string;
  name: string;
  duration: string;
  description: string;
}

/** New reviews require four choices. rating is the author's Overall score. */
export interface ReviewRatings {
  rating: number;
  managementRating: number;
  instructorRating: number;
  aircraftRating: number;
}

export interface ReviewSubmission extends ReviewRatings {
  title: string;
  content: string;
}

// Reviews written before migration 090 have only the Overall score.
export interface Review extends Partial<ReviewRatings> {
  id: string;
  schoolId: string;
  userName: string;
  userAvatar: string;
  rating: number;
  title: string;
  content: string;
  date: string;
  helpful: number;
  verified?: boolean;
}

export interface DatabaseFlightSchool {
  id: string;
  name: string;
  location: string;
  city: string;
  state?: string;
  country: string;
  rating: number;
  review_count: number;
  description: string;
  short_description: string;
  image_url?: string;
  gallery: string[];
  features: string[];
  contact_phone?: string;
  contact_email?: string;
  contact_website?: string;
  contact_address?: string;
  created_at: string;
  updated_at: string;
  is_active: boolean;
}

export interface DatabaseProgram {
  id: string;
  school_id: string;
  name: string;
  duration?: string;
  description?: string;
  created_at: string;
  updated_at: string;
}

export interface DatabaseReview {
  id: string;
  school_id: string;
  user_name: string;
  user_avatar?: string;
  rating: number;
  management_rating: number | null;
  instructor_rating: number | null;
  aircraft_rating: number | null;
  title: string;
  content: string;
  helpful_count: number;
  is_verified?: boolean;
  created_at: string;
  updated_at: string;
}
