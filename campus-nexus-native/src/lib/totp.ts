import { hmac } from '@noble/hashes/hmac';
import { sha1 } from '@noble/hashes/sha1';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function decodeBase32(value: string): Uint8Array {
  const clean = value.toUpperCase().replace(/[=\s-]/g, '');
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    const digit = ALPHABET.indexOf(char);
    if (digit < 0) throw new Error('The saved authenticator secret is invalid.');
    buffer = ((buffer << 5) | digit) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  if (!bytes.length) throw new Error('The saved authenticator secret is empty.');
  return new Uint8Array(bytes);
}

export function totpAt(secret: string, unixSeconds: number): string {
  const message = new Uint8Array(8);
  let counter = Math.floor(unixSeconds / 30);
  for (let i = 7; i >= 0; i -= 1) {
    message[i] = counter % 256;
    counter = Math.floor(counter / 256);
  }
  const digest = hmac(sha1, decodeBase32(secret), message);
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24) | (digest[offset + 1] << 16)
    | (digest[offset + 2] << 8) | digest[offset + 3];
  return String(binary % 1_000_000).padStart(6, '0');
}

/** RFC 6238 check, accepting one 30-second step either side for clock drift. */
export function verifyTotp(code: string, secret: string, now = Date.now()): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const seconds = Math.floor(now / 1000);
  return [-30, 0, 30].some(drift => totpAt(secret, seconds + drift) === code);
}
