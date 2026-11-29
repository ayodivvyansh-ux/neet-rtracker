import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

let currentSession: Session | null = null;

const PENDING_GUEST_PASSWORD_KEY = 'zenneet_finish_guest_account_v1';

function getAuthRedirectUrl(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  return `${window.location.origin}/`;
}

export async function initializeAuthSession(): Promise<Session | null> {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(`Could not restore your session: ${error.message}`);
  currentSession = data.session;
  return currentSession;
}

export function subscribeToAuthState(
  listener: (session: Session | null, event: AuthChangeEvent) => void
): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    currentSession = session;
    listener(session, event);
  });
  return () => data.subscription.unsubscribe();
}

export async function signUpWithEmail(input: {
  email: string;
  password: string;
  displayName: string;
  username: string;
}): Promise<{ session: Session | null; confirmationRequired: boolean }> {
  if (!isSupabaseConfigured()) throw new Error('Supabase authentication is not configured.');

  const email = input.email.trim().toLowerCase();
  const displayName = input.displayName.trim();
  const username = input.username.trim().toLowerCase();
  if (!email) throw new Error('Enter your email address.');
  if (displayName.length < 2) throw new Error('Enter your display name.');
  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    throw new Error('Username must be 3–24 characters using lowercase letters, numbers and underscores.');
  }

  const existing = currentSession || (await supabase.auth.getSession()).data.session;
  if (existing?.user.is_anonymous) {
    const { data, error } = await supabase.auth.updateUser({
      email,
      data: { username, display_name: displayName, full_name: displayName }
    }, { emailRedirectTo: getAuthRedirectUrl() });
    if (error) {
      const detail = error.message.toLowerCase().includes('link') || error.message.toLowerCase().includes('identity')
        ? 'Guest account conversion needs Supabase manual identity linking enabled. In Supabase: Authentication → Sign In / Providers → User Sessions / Identity Linking → enable Manual Linking, then try again.'
        : error.message;
      throw new Error(detail);
    }
    currentSession = (await supabase.auth.getSession()).data.session;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(PENDING_GUEST_PASSWORD_KEY, '1');
    }
    return { session: currentSession, confirmationRequired: true };
  }

  if (input.password.length < 8) throw new Error('Use a password with at least 8 characters.');

  const { data, error } = await supabase.auth.signUp({
    email,
    password: input.password,
    options: {
      data: { username, display_name: displayName, full_name: displayName },
      emailRedirectTo: getAuthRedirectUrl()
    }
  });
  if (error) throw new Error(error.message);
  currentSession = data.session;
  return { session: data.session, confirmationRequired: !data.session };
}

export async function signInWithEmail(email: string, password: string): Promise<Session> {
  if (!isSupabaseConfigured()) throw new Error('Supabase authentication is not configured.');
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password
  });
  if (error || !data.session) throw new Error(error?.message || 'Sign in failed.');
  currentSession = data.session;
  return data.session;
}

export async function sendPasswordReset(email: string): Promise<void> {
  if (!isSupabaseConfigured()) throw new Error('Supabase authentication is not configured.');
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: getAuthRedirectUrl()
  });
  if (error) throw new Error(error.message);
}

export async function updateAccountPassword(password: string): Promise<void> {
  if (password.length < 8) throw new Error('Use a password with at least 8 characters.');
  const completingGuestSetup = hasPendingGuestPasswordSetup();
  const { data, error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(error.message);

  const { data: refreshed, error: refreshError } = await supabase.auth.getSession();
  if (refreshError) throw new Error(`Password updated, but the session could not be refreshed: ${refreshError.message}`);
  currentSession = refreshed.session;

  // A linked guest keeps the same auth user ID, so sync the display name and
  // username collected during conversion into the profile row created earlier.
  if (completingGuestSetup && data.user && !data.user.is_anonymous) {
    const metadata = data.user.user_metadata || {};
    const username = String(metadata.username || '').trim().toLowerCase();
    const displayName = String(metadata.display_name || metadata.full_name || 'Student').trim();
    if (/^[a-z0-9_]{3,24}$/.test(username)) {
      const { error: profileError } = await supabase.rpc('save_my_social_profile', {
        p_username: username,
        p_display_name: displayName.slice(0, 40),
        p_is_discoverable: false
      });
      if (profileError) {
        throw new Error(`Your password was updated, but your profile details could not be saved: ${profileError.message}`);
      }
    }
  }

  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(PENDING_GUEST_PASSWORD_KEY);
  }
}

export function hasPendingGuestPasswordSetup(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(PENDING_GUEST_PASSWORD_KEY) === '1';
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(error.message);
  currentSession = null;
}

export async function getCurrentUserId(): Promise<string> {
  if (!isSupabaseConfigured()) return 'local-user';
  if (currentSession?.user?.id) return currentSession.user.id;
  const { data } = await supabase.auth.getSession();
  currentSession = data.session;
  return data.session?.user?.id || 'local-user';
}

export function getCurrentSession(): Session | null {
  return currentSession;
}

export function getCurrentUser(): User | null {
  return currentSession?.user || null;
}
