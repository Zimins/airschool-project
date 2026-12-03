/**
 * Type Definitions for Authentication System
 * Based on contracts/types.ts specification
 */

export interface User {
  id: string;
  email: string;
  role: 'user' | 'admin';
  nickname?: string; // Optional nickname from profiles table
  /** Supabase Auth has confirmed the e-mail address (auth.users.email_confirmed_at). */
  emailVerified?: boolean;
  created_at: string;
  last_login: string | null;
  is_active: boolean;
}

export interface UserCreateData {
  email: string;
  password: string;
  nickname?: string; // Optional nickname for profile creation
  role?: 'user' | 'admin';
}

export interface UserLoginData {
  email: string;
  password: string;
}

export interface UserSession {
  userId: string;
  email: string;
  role: 'user' | 'admin';
  nickname?: string; // Optional nickname from profiles table
  /** Supabase Auth has confirmed the e-mail address (auth.users.email_confirmed_at). */
  emailVerified?: boolean;
  loginTimestamp: number;
  token: string;
  supabaseSession?: any; // Store the full Supabase session for advanced features
}

export interface DatabaseUser {
  id: string;
  email: string;
  role: 'user' | 'admin';
  created_at: string;
  last_login: string | null;
  is_active: boolean;
}

export type UserRole = 'user' | 'admin';

/**
 * Authentication State for React Context
 */
export interface AuthState {
  isAuthenticated: boolean;
  isLoading: boolean;
  user: User | null;
  session: UserSession | null;
  error: string | null;
}

/** Outcome of a successful sign-up. */
export interface RegisterResult {
  /**
   * Supabase Auth requires the e-mail address to be confirmed before the first
   * sign-in ("Confirm email" on), so no session was created yet.
   */
  needsEmailConfirmation: boolean;
}

/**
 * Authentication Actions for React Context
 */
export interface AuthActions {
  login: (credentials: UserLoginData) => Promise<void>;
  logout: () => Promise<void>;
  register: (userData: UserCreateData) => Promise<RegisterResult>;
  checkSession: () => Promise<void>;
  clearError: () => void;
  /** Re-reads the signed-in user's e-mail confirmation from Supabase Auth. */
  refreshEmailVerification: () => Promise<boolean>;
  /** Sends the sign-up confirmation e-mail again. */
  resendVerificationEmail: (email: string, redirectPath?: string) => Promise<void>;
  /** Deletes the signed-in user's account (delete_user()) and signs out. */
  deleteAccount: () => Promise<void>;
}

/**
 * Error Types
 */
export enum AuthErrorType {
  INVALID_CREDENTIALS = 'INVALID_CREDENTIALS',
  USER_NOT_FOUND = 'USER_NOT_FOUND',
  EMAIL_ALREADY_EXISTS = 'EMAIL_ALREADY_EXISTS',
  NETWORK_ERROR = 'NETWORK_ERROR',
  PERMISSION_DENIED = 'PERMISSION_DENIED',
  SESSION_EXPIRED = 'SESSION_EXPIRED',
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  DATABASE_ERROR = 'DATABASE_ERROR'
}

export interface AuthError {
  type: AuthErrorType;
  message: string;
  details?: any;
}

/**
 * API Response Types
 */
export interface AuthResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export type LoginResponse = AuthResponse<UserSession>;
export type RegisterResponse = AuthResponse<User>;
export type LogoutResponse = AuthResponse<void>;
export type GetUserResponse = AuthResponse<User>;
export type ListUsersResponse = AuthResponse<User[]>;