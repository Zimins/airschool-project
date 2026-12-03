/**
 * Authentication Service Implementation
 * T024-T027: AuthService implementation with Supabase integration
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { Platform } from 'react-native';
import {
  User,
  UserSession,
  UserLoginData,
  UserCreateData,
  DatabaseUser,
  AuthError,
  AuthErrorType
} from '../types/auth';
import { UserModel, UserValidationError } from '../models/User';
import { SessionManager } from '../utils/session';
import * as Linking from 'expo-linking';

/** Where members can ask for help, e.g. to have an account deleted for them. */
export const SUPPORT_EMAIL = 'support@preflightnet.com';

/**
 * Sign-in was refused because the e-mail address is not confirmed yet. Happens
 * when Supabase Auth has "Confirm email" on: e-mail/password accounts cannot
 * sign in before the address is confirmed.
 */
export class EmailNotConfirmedError extends Error {
  constructor(public email: string) {
    super('Please verify your email address before signing in. Check your inbox for the link we sent you.');
    this.name = 'EmailNotConfirmedError';
  }
}

/**
 * URL that Supabase Auth sends the user back to from a confirmation e-mail.
 * It must match Auth -> URL Configuration -> Redirect URLs (see CLAUDE.md),
 * otherwise Supabase falls back to the project's Site URL.
 */
export function getEmailRedirectUrl(path: string = '/'): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
    return `${window.location.origin}${path.startsWith('/') ? path : `/${path}`}`;
  }
  return Linking.createURL(path);
}

export class AuthService {
  public supabase: SupabaseClient;
  
  constructor() {
    // Reuse the single shared Supabase client (see src/lib/supabase.ts).
    // Creating a client per service spawns duplicate GoTrueClient instances
    // that fight over the same auth storage key.
    this.supabase = supabase;
  }

  /**
   * T024: Implement AuthService.login() method using Supabase Auth
   * Authenticate user with email and password using Supabase Auth
   */
  async login(credentials: UserLoginData): Promise<UserSession | null> {
    try {
      // Validate input
      UserModel.validateUserLoginData(credentials);

      const normalizedEmail = UserModel.normalizeEmail(credentials.email);

      // Use Supabase Auth for authentication
      const { data, error } = await this.supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: credentials.password,
      });

      if (error && (error.code === 'email_not_confirmed' || /email not confirmed/i.test(error.message))) {
        throw new EmailNotConfirmedError(normalizedEmail);
      }

      if (error || !data.user || !data.session) {
        console.error('Supabase Auth error:', error?.message);
        return null; // Invalid credentials
      }

      // Role is a server-side fact (admin_users membership), never user_metadata.
      const userRole = await this.fetchRole();

      // Fetch additional user data from profiles table (including nickname)
      let nickname: string | undefined;
      try {
        const { data: profileData, error: profileError } = await this.supabase
          .from('profiles')
          .select('nickname')
          .eq('id', data.user.id)
          .maybeSingle();

        if (!profileError && profileData) {
          nickname = profileData.nickname;
        }
      } catch (profileError) {
        console.warn('Failed to fetch profile data:', profileError);
        // Continue with login even if profile fetch fails
      }

      // Create our internal session format with nickname
      const session: UserSession = {
        userId: data.user.id,
        email: data.user.email || normalizedEmail,
        role: userRole as 'user' | 'admin',
        nickname, // Add nickname to session
        emailVerified: Boolean(data.user.email_confirmed_at),
        loginTimestamp: Date.now(),
        token: data.session.access_token,
        supabaseSession: data.session // Store the full Supabase session
      };

      // Save session to AsyncStorage
      await SessionManager.saveSession(session);

      return session;
    } catch (error) {
      if (error instanceof UserValidationError || error instanceof EmailNotConfirmedError) {
        throw error;
      }
      console.error('Login error:', error);
      throw new Error('Login failed');
    }
  }

  /**
   * T025: Implement AuthService.register() method using Supabase Auth
   * Create new user account using Supabase Auth
   */
  async register(userData: UserCreateData): Promise<any> {
    try {
      // Validate input
      UserModel.validateUserCreateData(userData);

      const normalizedEmail = UserModel.normalizeEmail(userData.email);

      // Create user with Supabase Auth
      const { data, error } = await this.supabase.auth.signUp({
        email: normalizedEmail,
        password: userData.password,
        options: {
          // The confirmation link brings the user back to the app.
          emailRedirectTo: getEmailRedirectUrl('/'),
          // handle_new_user() (migration 062) creates the profile from this,
          // because the upsert below needs a session, which there is none of
          // while the address is unconfirmed.
          data: userData.nickname ? { nickname: userData.nickname } : undefined,
        },
      });

      if (error) {
        console.error('Supabase Auth signup error:', error?.message);
        throw new Error(error?.message || 'Failed to create user');
      }

      // If user was created successfully and we have a nickname, upsert profile
      // Use exponential backoff retry logic to wait for database triggers
      if (data.user && userData.nickname) {
        try {
          // The database trigger may create the profile row asynchronously, but
          // this upsert is idempotent (onConflict: 'id'), so we write the
          // nickname immediately instead of polling for the trigger. The old
          // exponential-backoff loop blocked signup for 3.5-8s and issued
          // several 406 responses (from .single() hitting a not-yet-created
          // row) before falling back to the very same upsert.
          const { error: profileError } = await this.supabase
            .from('profiles')
            .upsert({
              id: data.user.id,
              nickname: userData.nickname,
              updated_at: new Date().toISOString(),
            }, {
              onConflict: 'id' // Update if profile already exists
            })
            .select();

          if (profileError) {
            if (__DEV__) {
              console.error('❌ Failed to upsert profile:', profileError.message);
            }
          } else if (__DEV__) {
            console.log('✅ Profile upserted successfully');
          }
        } catch (profileError) {
          if (__DEV__) {
            console.error('❌ Profile upsert error:', profileError);
          }
          // Continue without throwing - user account is already created
        }
      }

      // Return the full Supabase Auth response so caller can handle different scenarios
      return data;
    } catch (error) {
      if (error instanceof UserValidationError) {
        throw error;
      }
      console.error('Registration error:', error);
      throw error;
    }
  }

  /**
   * T026: Implement AuthService admin operations
   * Admin-specific operations for user management
   */
  async getUserById(userId: string, adminSession: UserSession): Promise<User | null> {
    // Check admin permissions
    if (!SessionManager.isAdmin(adminSession)) {
      throw new Error('Admin access required');
    }

    if (!SessionManager.isAuthenticated(adminSession)) {
      throw new Error('Invalid session');
    }

    try {
      const { data: user, error } = await this.supabase
        .from('users')
        .select('id, email, role, created_at, last_login, is_active')
        .eq('id', userId)
        .eq('is_active', true)
        .single();

      if (error || !user) {
        return null;
      }

      return UserModel.formatUserForDisplay(user);
    } catch (error) {
      throw new Error('Failed to get user');
    }
  }

  async listUsers(adminSession: UserSession, limit?: number, offset?: number): Promise<User[]> {
    // Check admin permissions
    if (!SessionManager.isAdmin(adminSession)) {
      throw new Error('Admin access required');
    }

    if (!SessionManager.isAuthenticated(adminSession)) {
      throw new Error('Invalid session');
    }

    try {
      let query = this.supabase
        .from('users')
        .select('id, email, role, created_at, last_login, is_active')
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (limit) {
        query = query.limit(limit);
      }

      if (offset) {
        query = query.range(offset, offset + (limit || 10) - 1);
      }

      const { data: users, error } = await query;

      if (error) {
        throw new Error('Failed to list users');
      }

      return (users || []).map(user => UserModel.formatUserForDisplay(user));
    } catch (error) {
      throw error;
    }
  }

  isAdmin(session: UserSession): boolean {
    return SessionManager.isAdmin(session);
  }

  /**
   * T027: Add error handling and validation to AuthService methods
   * Logout functionality using Supabase Auth
   */
  async logout(): Promise<void> {
    try {
      // Sign out from Supabase Auth
      await this.supabase.auth.signOut();
      // Clear local session
      await SessionManager.clearSession();
    } catch (error) {
      console.warn('Logout cleanup failed:', error);
      // Still clear local session even if Supabase logout fails
      await SessionManager.clearSession();
    }
  }

  /**
   * Get current session
   */
  async getCurrentSession(): Promise<UserSession | null> {
    try {
      return await SessionManager.getSession();
    } catch (error) {
      console.warn('Failed to get current session:', error);
      return null;
    }
  }

  /**
   * Get current Supabase Auth session
   */
  async getCurrentSupabaseSession(): Promise<any> {
    try {
      const { data: { session }, error } = await this.supabase.auth.getSession();
      if (error) {
        console.warn('Supabase session error:', error.message);
        return null;
      }
      return session;
    } catch (error) {
      console.warn('Failed to get Supabase session:', error);
      return null;
    }
  }

  /**
   * Check if user is authenticated
   */
  async isAuthenticated(): Promise<boolean> {
    try {
      const session = await this.getCurrentSession();
      return SessionManager.isAuthenticated(session);
    } catch {
      return false;
    }
  }

  /**
   * Refresh current session
   */
  async refreshSession(): Promise<UserSession | null> {
    try {
      const currentSession = await this.getCurrentSession();
      if (!currentSession) {
        return null;
      }

      return await SessionManager.refreshSession(currentSession);
    } catch (error) {
      console.warn('Failed to refresh session:', error);
      return null;
    }
  }

  /**
   * Change user password (authenticated users only)
   * Uses Supabase Auth to update password
   */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const session = await this.getCurrentSession();
    if (!session) {
      throw new Error('Not authenticated');
    }

    // Validate new password
    UserModel.validatePassword(newPassword);

    try {
      // First, verify current password by trying to sign in
      const { data: signInData, error: signInError } = await this.supabase.auth.signInWithPassword({
        email: session.email,
        password: currentPassword,
      });

      if (signInError || !signInData.user) {
        throw new Error('Current password is incorrect');
      }

      // If current password is correct, update to new password
      const { error: updateError } = await this.supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        console.error('Supabase update password error:', updateError?.message);
        throw new Error(updateError?.message || 'Failed to update password');
      }

      console.log('✅ Password updated successfully');
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error('Failed to change password');
    }
  }

  /**
   * Deactivate user account (admin only)
   */
  async deactivateUser(userId: string, adminSession: UserSession): Promise<void> {
    if (!SessionManager.isAdmin(adminSession)) {
      throw new Error('Admin access required');
    }

    try {
      const { error } = await this.supabase
        .from('users')
        .update({ is_active: false })
        .eq('id', userId);

      if (error) {
        throw new Error('Failed to deactivate user');
      }
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get user statistics (admin only)
   */
  async getUserStats(adminSession: UserSession): Promise<any> {
    if (!SessionManager.isAdmin(adminSession)) {
      throw new Error('Admin access required');
    }

    try {
      const { data: stats, error } = await this.supabase
        .from('users')
        .select('role, is_active')
        .eq('is_active', true);

      if (error) {
        throw new Error('Failed to get user statistics');
      }

      const totalUsers = stats?.length || 0;
      const adminUsers = stats?.filter(u => u.role === 'admin').length || 0;
      const regularUsers = stats?.filter(u => u.role === 'user').length || 0;

      return {
        totalUsers,
        adminUsers,
        regularUsers,
        activeUsers: totalUsers // All returned users are active due to filter
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Delete the signed-in user's account.
   *
   * public.delete_user() (migration 061) removes the account, profile,
   * reviews, posts, comments and admin membership in one transaction, so the
   * address can no longer sign in. Then the stored Supabase session is
   * dropped; otherwise a reload would restore the deleted user from local
   * storage until the access token expires.
   *
   * Members cannot upload files today. If a bucket is opened to member uploads,
   * remove the user's files here with the Storage API before calling the RPC.
   */
  async deleteAccount(session: UserSession): Promise<void> {
    if (!session || !session.userId) {
      throw new Error('No active session found');
    }

    const { error: deleteError } = await this.supabase.rpc('delete_user');

    if (deleteError) {
      console.error('Failed to delete account:', deleteError.message);
      throw new Error(
        `We couldn't delete your account. Please try again. If it keeps failing, email ${SUPPORT_EMAIL} from the address on your account and we will delete it for you.`,
      );
    }

    // The user row is gone, so the server may reject the sign-out call; the
    // local session is removed either way.
    try {
      await this.supabase.auth.signOut({ scope: 'local' });
    } catch (signOutError) {
      console.warn('Sign-out after account deletion failed:', signOutError);
    }
    await SessionManager.clearSession();
  }

  /**
   * Whether the signed-in user's e-mail address is confirmed, read fresh from
   * Supabase Auth (the cached session may predate the confirmation, e.g. when
   * the link was opened on another device). Throws if there is no valid user.
   */
  async isEmailVerified(): Promise<boolean> {
    const { data, error } = await this.supabase.auth.getUser();
    if (error || !data.user) {
      throw new Error(error?.message || 'Not signed in');
    }
    return Boolean(data.user.email_confirmed_at);
  }

  /**
   * Send the sign-up confirmation e-mail again. `redirectPath` is where the
   * link brings the user back to (defaults to the home page).
   */
  async resendVerificationEmail(email: string, redirectPath: string = '/'): Promise<void> {
    const normalizedEmail = UserModel.normalizeEmail(email);
    const { error } = await this.supabase.auth.resend({
      type: 'signup',
      email: normalizedEmail,
      options: { emailRedirectTo: getEmailRedirectUrl(redirectPath) },
    });

    if (error) {
      console.warn('Resend verification email failed:', error.message);
      if (error.status === 429 || /rate limit|security purposes/i.test(error.message)) {
        throw new Error('Too many emails were requested. Please wait a few minutes and try again.');
      }
      throw new Error('We could not send the verification email. Please try again later.');
    }
  }

  /**
   * Resolve the current user's role from the server. Admin status lives in
   * public.admin_users and is exposed through the is_admin() RPC, so a user
   * cannot grant it to themselves (user_metadata is client-writable).
   */
  async fetchRole(): Promise<'user' | 'admin'> {
    try {
      const { data, error } = await this.supabase.rpc('is_admin');
      if (error) {
        console.warn('is_admin RPC failed, defaulting to user role:', error.message);
        return 'user';
      }
      return data === true ? 'admin' : 'user';
    } catch (error) {
      console.warn('is_admin RPC threw, defaulting to user role:', error);
      return 'user';
    }
  }

  /**
   * Send password reset email
   * Uses Supabase Auth to send password reset link
   */
  async resetPasswordEmail(email: string): Promise<void> {
    try {
      const normalizedEmail = UserModel.normalizeEmail(email);

      // Get redirect URL based on platform
      const redirectTo = Platform.OS === 'web'
        ? (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:19006')
        : 'airschool://reset-password'; // Deep link for mobile

      const { error } = await this.supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo,
      });

      if (error) {
        if (__DEV__) {
          console.error('Supabase reset password error:', error?.message);
        }
        throw new Error(error?.message || 'Failed to send reset email');
      }

      if (__DEV__) {
        console.log('✅ Password reset email sent successfully');
      }
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error('Failed to send reset email');
    }
  }

}