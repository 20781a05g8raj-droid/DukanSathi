import { createClient, type User } from '@supabase/supabase-js';
import { isValidNepaliMobile, normalizeNepaliMobile } from './businessRules';

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://gzrhlpmrwniosqkzgngo.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_RP1ou0zngg-KsAiLnPqGYA_UlERY6kQ';

export const SUPABASE_PROJECT_REF = 'gzrhlpmrwniosqkzgngo';
export const SHOP_ASSETS_BUCKET = 'shop-assets';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export interface CloudAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  provider: string;
}

export const BOOTSTRAP_ADMIN_EMAIL = '20781a05g8raj@gmail.com';
export const SUPER_ADMIN_MOBILE_ID = '9811110703';
export const MOBILE_AUTH_DOMAIN = 'phone.dukaansathi.app';
export const PENDING_AUTH_MODE_KEY = 'ds_pending_auth_mode';

const MOBILE_AUTH_EMAIL_RE = /^(\d{10})@phone\.dukaansathi\.app$/;

export function mapSupabaseUser(user: User | null): CloudAuthUser | null {
  if (!user) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (user.app_metadata ?? {}) as Record<string, unknown>;
  const rawName = meta.full_name ?? meta.name ?? meta.display_name ?? null;
  return {
    uid: user.id,
    email: user.email ?? null,
    displayName: typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null,
    emailVerified: Boolean(user.email_confirmed_at),
    provider: typeof appMeta.provider === 'string' ? appMeta.provider : 'email',
  };
}

export function mobileToAuthEmail(rawMobile: string): string {
  const digits = normalizeNepaliMobile(rawMobile);
  if (!isValidNepaliMobile(digits)) {
    throw new Error('Please enter a valid 10-digit mobile number.');
  }
  return `${digits}@${MOBILE_AUTH_DOMAIN}`;
}

export function authEmailToMobile(email: string | null | undefined): string {
  if (!email) return '';
  const match = MOBILE_AUTH_EMAIL_RE.exec(email.trim().toLowerCase());
  return match ? match[1] : '';
}

export function isMobileAuthUser(user: CloudAuthUser | null): boolean {
  if (!user || !user.email) return false;
  return MOBILE_AUTH_EMAIL_RE.test(user.email.trim().toLowerCase());
}

export function isAuthorizedCloudUser(user: CloudAuthUser | null): boolean {
  if (!user) return false;
  if (isMobileAuthUser(user)) return true;
  return Boolean(user.emailVerified || user.provider === 'google');
}

export function formatCloudAuthError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const lower = raw.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'Wrong mobile number or password. If this is a new shop, switch to Register.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'This mobile number is already registered. Please log in with your password.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email confirmation is enabled in Supabase Auth. Disable "Confirm email" in Supabase Dashboard → Authentication → Providers → Email for instant Mobile + Password login.';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'This sign-in method is not enabled yet in Supabase Dashboard → Authentication → Providers.';
  }
  if (lower.includes('password should be at least')) {
    return 'Password must be at least 6 characters long.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a few minutes and try again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Network error while connecting to Supabase. Check your internet connection.';
  }
  return raw || 'Sign-in failed. Please try again.';
}

export async function getCurrentCloudUser(): Promise<CloudAuthUser | null> {
  const { data } = await supabase.auth.getUser();
  return mapSupabaseUser(data.user ?? null);
}

export async function signInWithGoogleOAuth(mode: 'shop' | 'admin' = 'shop'): Promise<void> {
  if (typeof window !== 'undefined') {
    window.sessionStorage.setItem(PENDING_AUTH_MODE_KEY, mode);
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });
  if (error) throw error;
}

export function consumePendingAuthMode(): 'shop' | 'admin' | null {
  if (typeof window === 'undefined') return null;
  const val = window.sessionStorage.getItem(PENDING_AUTH_MODE_KEY);
  if (val === 'shop' || val === 'admin') {
    window.sessionStorage.removeItem(PENDING_AUTH_MODE_KEY);
    return val;
  }
  return null;
}

export async function signInWithMobilePassword(
  mobile: string,
  password: string
): Promise<CloudAuthUser> {
  const email = mobileToAuthEmail(mobile);
  if (!password) throw new Error('Please enter your password.');
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  const mapped = mapSupabaseUser(data.user);
  if (!mapped) throw new Error('Could not complete sign-in.');
  return mapped;
}

export async function registerWithMobilePassword(
  mobile: string,
  password: string
): Promise<CloudAuthUser> {
  const email = mobileToAuthEmail(mobile);
  if (password.length < 6) throw new Error('Password must be at least 6 characters long.');
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw error;
  const mapped = mapSupabaseUser(data.user);
  if (!mapped) throw new Error('Could not complete registration.');
  if (!data.session) {
    throw new Error(
      'Account created, but email confirmation is required. Turn off "Confirm email" in Supabase Dashboard → Authentication → Providers → Email for instant shop login.'
    );
  }
  return mapped;
}

/**
 * Creates a Supabase Email/Password account (mapped to a 10-digit mobile alias)
 * on an isolated non-persisted client so the currently signed-in Super Admin
 * session stays active without getting replaced.
 */
export async function createMobileAccountWithoutSwitching(
  mobile: string,
  password: string
): Promise<{ uid: string; email: string }> {
  const email = mobileToAuthEmail(mobile);
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }
  const isolated = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const { data, error } = await isolated.auth.signUp({ email, password });
  if (error) throw error;
  if (!data.user?.id) throw new Error('Failed to create mobile login account.');
  await isolated.auth.signOut().catch(() => {});
  return { uid: data.user.id, email };
}

export async function changeCurrentMobilePassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const mapped = mapSupabaseUser(userData.user ?? null);
  if (!mapped || !mapped.email || !isMobileAuthUser(mapped)) {
    throw new Error('Password change is only available for Mobile + Password accounts.');
  }
  if (newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters long.');
  }
  // Re-verify current password before updating
  const { error: verifyErr } = await supabase.auth.signInWithPassword({
    email: mapped.email,
    password: currentPassword,
  });
  if (verifyErr) throw new Error('Current password is incorrect.');
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

export async function signOutCloud(): Promise<void> {
  await supabase.auth.signOut();
}

export function subscribeCloudAuth(cb: (user: CloudAuthUser | null) => void): () => void {
  let active = true;
  void supabase.auth.getSession().then(({ data }) => {
    if (!active) return;
    cb(mapSupabaseUser(data.session?.user ?? null));
  });
  const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
    if (!active) return;
    cb(mapSupabaseUser(session?.user ?? null));
  });
  return () => {
    active = false;
    sub.subscription.unsubscribe();
  };
}
