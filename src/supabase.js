import { createClient } from '@supabase/supabase-js';
import { clearLegacySessions } from './security';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const hasSupabaseConfig = Boolean(url && anonKey);

// The admin session lives only as long as this browser tab: closing the tab or
// the browser ends it, so a laptop left open later, or a copied browser
// profile, does not carry a signed-in admin. Older versions kept it in
// localStorage; remove that copy.
const sessionStore = (() => {
  try {
    clearLegacySessions(window.localStorage);
    return window.sessionStorage;
  } catch {
    return undefined; // storage blocked: supabase-js falls back to memory
  }
})();

export const supabase = hasSupabaseConfig ? createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // Admins sign in with a password, never through a link, so sign-in
    // tokens are never read from the address bar.
    detectSessionInUrl: false,
    storage: sessionStore,
  },
}) : null;
