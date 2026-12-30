import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '';

const isPlaceholderUrl =
  !supabaseUrl || supabaseUrl.includes('your-project-ref.supabase.co');
const isPlaceholderKey =
  !supabaseAnonKey || supabaseAnonKey === 'your-public-anon-key';

export const isSupabaseConfigured = !isPlaceholderUrl && !isPlaceholderKey;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;

export const APP_CONFIG = {
  demoMode: (import.meta.env.VITE_DEMO_MODE ?? 'true') === 'true',
  defaultPrinterMode:
    import.meta.env.VITE_DEFAULT_PRINTER_MODE === 'bluetooth'
      ? ('bluetooth' as const)
      : ('pdf' as const),
  defaultBranchSlug: import.meta.env.VITE_DEFAULT_BRANCH_SLUG?.trim() || 'kochi-flagship',
};
