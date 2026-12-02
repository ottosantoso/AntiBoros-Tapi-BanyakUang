import { createClient } from '@supabase/supabase-js';

const expectedSupabaseUrl = 'https://bdaoftrmiesxioinsxlp.supabase.co';
const expectedPublishableKey = 'sb_publishable_kJr1iLvy5QV4OWwaI2lztg_b2NsNn0b';
const configuredUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const configuredKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ??
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined);
const url = configuredUrl ? configuredUrl.replace(/\/$/, '') : expectedSupabaseUrl;
const validPublishableKey = configuredKey === expectedPublishableKey ? configuredKey : expectedPublishableKey;

export const supabaseConfigured = url === expectedSupabaseUrl;

export const supabase = createClient(
  supabaseConfigured ? expectedSupabaseUrl : 'http://localhost',
  supabaseConfigured ? validPublishableKey : 'missing-anon-key',
  { auth: { persistSession: true, autoRefreshToken: true } },
);
