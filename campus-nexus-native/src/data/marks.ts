/** Marks entry rules, copied from the website's lecturer marks page. Pure, unit tested. */
export type Kind = 'full' | 'single_cat' | 'exam_only' | 'cats_only' | 'cat_only';
export type Scores = { cat1: number | null; cat2: number | null; exam: number | null };
export type Band = { grade: string; min: number };
export const KINDS: { id: Kind; name: string; fields: (keyof Scores)[] }[] = [
  { id: 'full', name: '2 CATs + exam', fields: ['cat1', 'cat2', 'exam'] },
  { id: 'single_cat', name: '1 CAT + exam', fields: ['cat1', 'exam'] },
  { id: 'exam_only', name: 'Exam only', fields: ['exam'] },
  { id: 'cats_only', name: '2 CATs only', fields: ['cat1', 'cat2'] },
  { id: 'cat_only', name: '1 CAT only', fields: ['cat1'] },
];
export const fieldsOf = (kind: Kind) => (KINDS.find(k => k.id === kind) ?? KINDS[0]).fields;
export const maxOf = (kind: Kind, field: keyof Scores) => (field !== 'exam' ? 30 : kind === 'exam_only' ? 100 : 70);

export function total(s: Scores, kind: Kind): number | null {
  if (fieldsOf(kind).every(f => s[f] === null)) return null;
  const cat1 = Math.min(s.cat1 ?? 0, 30), cat2 = Math.min(s.cat2 ?? 0, 30), exam = s.exam ?? 0;
  const round = (n: number) => Math.round(n * 10) / 10;
  if (kind === 'full') return round((cat1 + cat2) / 60 * 30 + Math.min(exam, 70));
  if (kind === 'single_cat') return round(cat1 + Math.min(exam, 70));
  if (kind === 'exam_only') return round(Math.min(exam, 100));
  if (kind === 'cats_only') return round((cat1 + cat2) / 60 * 100);
  return round(cat1 / 30 * 100);
}

export const DEFAULT_BANDS: Record<'nursing' | 'tvet', Band[]> = {
  nursing: [{ grade: 'A', min: 75 }, { grade: 'B', min: 65 }, { grade: 'C', min: 60 }, { grade: 'D', min: 0 }],
  tvet: [{ grade: 'A', min: 80 }, { grade: 'B', min: 65 }, { grade: 'C', min: 50 }, { grade: 'E', min: 0 }],
};
export const scheme = (program: string) => (program.trim().toUpperCase() === 'KRCHN' ? 'nursing' as const : 'tvet' as const);
export function gradeOf(score: number, bands: Band[]) {
  const sorted = [...bands].sort((a, b) => b.min - a.min);
  return (sorted.find(b => score >= b.min) ?? sorted[sorted.length - 1]).grade;
}
/** Text from a score box: blank is "not entered"; anything else must be a number within the maximum. */
export function readScore(text: string, max: number): number | null | undefined {
  if (!text.trim()) return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : undefined;
}
