import * as SecureStore from 'expo-secure-store';
import { joinChunks, splitChunks } from './chunks';

/**
 * SecureStore only guarantees values up to ~2 KB, and a Supabase session is usually larger.
 * Values are split across numbered keys, with the count stored under the main key.
 */
const safeKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');

async function chunkCount(key: string): Promise<number> {
  const count = Number(await SecureStore.getItemAsync(key));
  return Number.isInteger(count) && count > 0 ? count : 0;
}

export const secureStorage = {
  async getItem(name: string): Promise<string | null> {
    const key = safeKey(name);
    const count = await chunkCount(key);
    if (!count) return null;
    const parts = await Promise.all(
      Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)),
    );
    return joinChunks(parts);
  },
  async setItem(name: string, value: string): Promise<void> {
    const key = safeKey(name);
    const previous = await chunkCount(key);
    const parts = splitChunks(value);
    for (let i = 0; i < parts.length; i += 1) await SecureStore.setItemAsync(`${key}.${i}`, parts[i]);
    await SecureStore.setItemAsync(key, String(parts.length));
    for (let i = parts.length; i < previous; i += 1) await SecureStore.deleteItemAsync(`${key}.${i}`);
  },
  async removeItem(name: string): Promise<void> {
    const key = safeKey(name);
    const count = await chunkCount(key);
    await SecureStore.deleteItemAsync(key);
    for (let i = 0; i < count; i += 1) await SecureStore.deleteItemAsync(`${key}.${i}`);
  },
};
