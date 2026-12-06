import { createClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL || "https://irahplkvocaakjxuisto.supabase.co";
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX";

const secureStorage = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key)
};

export const supabase = url && key
  ? createClient(url, key, {
      auth: {
        storage: Platform.OS === "web" ? undefined : secureStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false
      }
    })
  : null;

export const isSupabaseConfigured = Boolean(supabase);
