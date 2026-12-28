import { secureStorage } from '../lib/secureStorage';
import type { Institution, Profile } from './account';

/** What this phone remembers about the last completed sign-in. Two-factor secrets are never stored. */
export type Saved = { institution: Institution; profile: Profile; lock: boolean };
export const SAVED_KEY = 'cn.auth.account';

export async function readJson<T>(key: string): Promise<T | null> {
  try { const raw = await secureStorage.getItem(key); return raw ? JSON.parse(raw) as T : null; }
  catch { return null; }
}
