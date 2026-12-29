/** Builds a readable light or dark palette from a brand colour and an accent. Pure, unit tested. */
type RGB = [number, number, number];
export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const rgb = (hex: string): RGB => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const hex = (v: RGB) => `#${v.map(n => Math.round(n).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
export const mix = (a: string, b: string, t: number) => {
  const x = rgb(a), y = rgb(b);
  return hex([0, 1, 2].map(i => x[i] + (y[i] - x[i]) * t) as RGB);
};
const luminance = (c: string) => {
  const [r, g, b] = rgb(c).map(n => { const v = n / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Moves a colour towards white or black until it can be read against the background. */
function readable(color: string, against: string, towards: string, ratio = 4.5) {
  let out = color;
  for (let t = 0.05; contrast(out, against) < ratio && t <= 1; t += 0.05) out = mix(color, towards, t);
  return out;
}

export type Colors = {
  dark: boolean; bg: string; card: string; sunken: string; line: string; text: string; soft: string; faint: string;
  brand: string; brandSoft: string; onBrand: string; gold: string; onHero: string; onHeroSoft: string; heroAccent: string;
  good: string; goodSoft: string; warn: string; warnSoft: string; bad: string; badSoft: string; hero: readonly [string, string];
};
export function makeColors(primary: string, accent: string, dark: boolean): Colors {
  const deep = readable(primary, '#FFFFFF', '#000000', 7);
  const hero = [mix(deep, '#000000', 0.12), readable(mix(primary, accent, 0.16), '#FFFFFF', '#000000', 5.5)] as const;
  const shared = { hero, onHero: '#FFFFFF', onHeroSoft: mix('#FFFFFF', primary, 0.16), heroAccent: readable(accent, hero[1], '#FFFFFF', 3.2) };
  if (!dark) {
    const brand = readable(primary, '#FFFFFF', '#000000');
    const bg = mix('#FFFFFF', primary, 0.035);
    return {
      ...shared, dark, bg, card: '#FFFFFF', sunken: mix('#FFFFFF', primary, 0.08), line: mix('#FFFFFF', primary, 0.14),
      text: '#0E1726', soft: '#47546A', faint: '#66728A', brand, brandSoft: mix('#FFFFFF', primary, 0.1), onBrand: '#FFFFFF',
      gold: readable(accent, '#FFFFFF', '#000000', 3),
      good: '#0B6E4F', goodSoft: '#DDF3EA', warn: '#8A5300', warnSoft: '#FDEFD2', bad: '#B3261E', badSoft: '#FBE4E2',
    };
  }
  const card = mix('#161A22', primary, 0.14);
  const brand = readable(mix(primary, '#FFFFFF', 0.35), card, '#FFFFFF', 5.5);
  return {
    ...shared, dark, bg: mix('#0C0F15', primary, 0.08), card, sunken: mix('#10131A', primary, 0.12), line: mix('#2A303C', primary, 0.25),
    text: '#F2F5FA', soft: '#BAC4D4', faint: '#93A0B5', brand, brandSoft: mix(card, brand, 0.18), onBrand: mix(primary, '#000000', 0.72),
    gold: readable(accent, card, '#FFFFFF', 4.5),
    good: '#6FDDB2', goodSoft: '#103A30', warn: '#FFCB73', warnSoft: '#3D2E10', bad: '#FF9E96', badSoft: '#43201F',
  };
}

/** `campus` is taken from the Campus Nexus logo. */
export const PALETTES = {
  campus: { name: 'Campus Nexus', primary: '#0B2A6F', accent: '#F0A800' },
  ocean: { name: 'Ocean', primary: '#0B6EA8', accent: '#22C3C3' },
  emerald: { name: 'Emerald', primary: '#0A6B4E', accent: '#D9A62E' },
  violet: { name: 'Violet', primary: '#5B2AA8', accent: '#E0609A' },
  maroon: { name: 'Maroon', primary: '#7B1834', accent: '#D9A441' },
  graphite: { name: 'Graphite', primary: '#222B3A', accent: '#8FA6C8' },
  sunset: { name: 'Sunset', primary: '#9A3412', accent: '#F59E0B' },
} as const;
/** `auto` follows the chosen college, and the logo colours before a college is chosen. */
export type PaletteChoice = 'auto' | keyof typeof PALETTES;
export function baseColors(choice: PaletteChoice, college: { primary?: string | null; accent?: string | null } | null) {
  if (choice !== 'auto' && PALETTES[choice]) return PALETTES[choice];
  const own = PALETTES.campus;
  if (!college || !isHex(college.primary)) return own;
  return { primary: college.primary, accent: isHex(college.accent) ? college.accent : own.accent };
}
