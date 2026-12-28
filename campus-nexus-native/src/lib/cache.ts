import AsyncStorage from '@react-native-async-storage/async-storage';

const ALL = 'cn.cache.';
/** Raise the number when a saved shape changes, so an updated app never reads the old one. */
const PREFIX = `${ALL}2.`;
export type Cached<T> = { savedAt: number; data: T };

export async function readCache<T>(key: string): Promise<Cached<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as Cached<T>) : null;
  } catch { return null; }
}

export async function writeCache<T>(key: string, data: T): Promise<void> {
  try { await AsyncStorage.setItem(PREFIX + key, JSON.stringify({ savedAt: Date.now(), data })); }
  catch { /* Saved copies are a convenience; the live data is already on screen. */ }
}

/** Called on sign-out so the next person on this phone never sees the previous account's records. */
export async function clearCache(): Promise<void> {
  const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(ALL));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}
