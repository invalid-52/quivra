import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

export interface SupabaseConfigStatus {
  configured: boolean;
  urlPresent: boolean;
  keyPresent: boolean;
  urlValid: boolean;
  projectUrl?: string;
  reason?: string;
}

export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  const urlPresent = Boolean(supabaseUrl);
  const keyPresent = Boolean(supabaseKey);
  let urlValid = false;
  if (urlPresent) {
    try {
      const parsed = new URL(supabaseUrl);
      urlValid = parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    } catch {
      urlValid = false;
    }
  }

  const configured = urlPresent && keyPresent && urlValid;
  let reason: string | undefined;
  if (!urlPresent || !keyPresent) {
    reason = 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. Running in local-only mode.';
  } else if (!urlValid) {
    reason = 'Invalid VITE_SUPABASE_URL format.';
  }

  return {
    configured,
    urlPresent,
    keyPresent,
    urlValid,
    projectUrl: urlValid ? supabaseUrl : undefined,
    reason,
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfigStatus().configured;
}

export function getOAuthCallbackUrl(): string {
  if (typeof window === 'undefined') return 'http://localhost:5173/auth/callback';
  return `${window.location.origin}/auth/callback`;
}

// Check the public provider settings before navigating away from the local workspace.
export async function checkGoogleSignIn(): Promise<string | null> {
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: {apikey: supabaseKey},
      cache: 'no-store',
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) throw new Error();
    const settings = await response.json();
    if (settings.external?.google !== true) return 'Google sign-in is unavailable. Try signing in with email.';
    return null;
  } catch {
    return 'QUIVRA Cloud is unreachable. You can keep working locally and try signing in later.';
  }
}

export const supabase: SupabaseClient<Database> | null = isSupabaseConfigured()
  ? createClient<Database>(supabaseUrl, supabaseKey, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        // WorkspaceContext owns PKCE exchange on the callback route.
        detectSessionInUrl: window.location.pathname !== '/auth/callback',
        storageKey: 'quivra-supabase-auth',
      },
    })
  : null;

export function requireSupabase(): SupabaseClient<Database> {
  if (!supabase) {
    throw new Error(getSupabaseConfigStatus().reason ?? 'Supabase client is not configured.');
  }
  return supabase;
}
