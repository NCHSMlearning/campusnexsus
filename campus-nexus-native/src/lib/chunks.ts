const CHUNK_BYTES = 1800;

/** Split so that every part is at most CHUNK_BYTES in UTF-8, never cutting a character in half. */
export function splitChunks(value: string, limit = CHUNK_BYTES): string[] {
  const parts: string[] = [];
  let part = '';
  let size = 0;
  for (const char of value) {
    const code = char.codePointAt(0) as number;
    const bytes = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (size + bytes > limit) { parts.push(part); part = ''; size = 0; }
    part += char;
    size += bytes;
  }
  parts.push(part);
  return parts;
}

/** A missing part means the stored value is damaged; treat it as absent rather than returning a fragment. */
export function joinChunks(parts: (string | null)[]): string | null {
  return parts.some(part => part === null) ? null : parts.join('');
}
