import 'react-native-url-polyfill/auto';
import { AppState } from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { secureStorage } from './secureStorage';

// Publishable values: already shipped in the public website and protected by RLS.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://irahplkvocaakjxuisto.supabase.co';
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX';

export const SESSION_KEY = 'cn.auth.session';

export const supabase = createClient(url, key, {
  auth: {
    storage: secureStorage,
    storageKey: SESSION_KEY,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

export const publicResourceUrl = (path: string) =>
  supabase.storage.from('resources').getPublicUrl(path).data.publicUrl;

// Timers pause in the background, so refresh only while the app is in front.
AppState.addEventListener('change', state => {
  if (state === 'active') void supabase.auth.startAutoRefresh();
  else void supabase.auth.stopAutoRefresh();
});
