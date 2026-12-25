import { hmac } from '@noble/hashes/hmac';
import { sha1 } from '@noble/hashes/legacy';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(input: string): Uint8Array {
  const normalized = input.toUpperCase().replace(/[\s=-]/g, '');
  if (!normalized || /[^A-Z2-7]/.test(normalized)) {
    throw new Error('Invalid authenticator secret.');
  }
  const output: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of normalized) {
    const value = BASE32.indexOf(char);
    if (value < 0) throw new Error('Invalid authenticator secret.');
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      output.push((buffer >>> bits) & 0xff);
    }
  }
  return Uint8Array.from(output);
}

function codeAt(secret: Uint8Array, counter: number): string {
  const message = new Uint8Array(8);
  let value = counter;
  for (let i = 7; i >= 0; i--) {
    message[i] = value % 256;
    value = Math.floor(value / 256);
  }
  const digest = hmac(sha1, secret, message);
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

/** RFC 6238 TOTP (SHA-1, six digits, 30-second period), allowing ±1 time step. */
export function verifyTotp(token: string, base32Secret: string, now = Date.now()): boolean {
  if (!/^\d{6}$/.test(token)) return false;
  try {
    const secret = decodeBase32(base32Secret);
    if (!secret.length) return false;
    const counter = Math.floor(now / 1000 / 30);
    for (let drift = -1; drift <= 1; drift++) {
      if (codeAt(secret, counter + drift) === token) return true;
    }
    return false;
  } catch {
    return false;
  }
}
