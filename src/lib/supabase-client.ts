import { createClient } from '@supabase/supabase-js';

const expectedSupabaseUrl = 'https://bdaoftrmiesxioinsxlp.supabase.co';
const configuredUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const url = configuredUrl?.replace(/\/$/, '');
const validAnonKey = publishableKey ?? anonKey;
const hasValidKey = typeof validAnonKey === 'string' && validAnonKey.length > 0;

export const supabaseConfigured = url === expectedSupabaseUrl && hasValidKey;

export const supabase = createClient(
  supabaseConfigured ? expectedSupabaseUrl : 'http://localhost',
  supabaseConfigured ? validAnonKey ?? 'missing-anon-key' : 'missing-anon-key',
  { auth: { persistSession: true, autoRefreshToken: true } },
);
