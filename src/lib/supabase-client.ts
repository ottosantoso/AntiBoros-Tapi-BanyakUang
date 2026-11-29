import { createClient } from '@supabase/supabase-js';

const expectedSupabaseUrl = 'https://bdaoftrmiesxioinsxlp.supabase.co';
const configuredUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const url = configuredUrl?.replace(/\/$/, '');
const validAnonKey = typeof anonKey === 'string' && anonKey.length > 0 ? anonKey : null;

export const supabaseConfigured = url === expectedSupabaseUrl && validAnonKey !== null;

export const supabase = createClient(
  supabaseConfigured ? expectedSupabaseUrl : 'http://localhost',
  supabaseConfigured ? validAnonKey ?? 'missing-anon-key' : 'missing-anon-key',
  { auth: { persistSession: true, autoRefreshToken: true } },
);
