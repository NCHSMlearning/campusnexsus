/** Pure rules for public NurseIQ courses and the superadmin's question editor. Unit tested. */
import type { Question } from './student';

export type Course = {
  id: string; name: string; description: string; open: boolean; trialDays: number; price: number | null; accessDays: number; payment: string;
};
export type Subscription = { courseId: string; trialEnds: number | null; paidUntil: number | null };
export type Access = { state: 'closed' | 'trial-available' | 'trial' | 'paid' | 'expired' | 'locked'; until: number | null };
export function access(course: Course, sub: Subscription | undefined, now: number): Access {
  if (!course.open) return { state: 'closed', until: null };
  if (sub?.paidUntil && sub.paidUntil > now) return { state: 'paid', until: sub.paidUntil };
  if (sub?.trialEnds && sub.trialEnds > now) return { state: 'trial', until: sub.trialEnds };
  if (sub) return { state: 'expired', until: null };
  return { state: course.trialDays > 0 ? 'trial-available' : 'locked', until: null };
}

export type Draft = { topic: string; text: string; options: string[]; answer: number; explanation: string };
export function draftProblem(d: Draft): string | null {
  const options = d.options.map(o => o.trim()).filter(Boolean);
  if (!d.text.trim()) return 'Write the question.';
  if (options.length < 2) return 'Give at least two options.';
  if (new Set(options.map(o => o.toLowerCase())).size !== options.length) return 'Two options are the same.';
  if (!d.options[d.answer]?.trim()) return 'Mark the correct option.';
  return null;
}
/**
 * Reads pasted questions, separated by blank lines:
 *   question (may start with "1."), options "A) ...", "Answer: B", optional "Topic:" and "Explanation:".
 */
export function parseQuestions(input: string): { questions: Draft[]; errors: string[] } {
  const questions: Draft[] = [], errors: string[] = [];
  input.replace(/\r/g, '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean).forEach((block, n) => {
    const d: Draft = { topic: 'General', text: '', options: [], answer: -1, explanation: '' };
    let field: 'text' | 'option' | 'explanation' = 'text';
    for (const line of block.split('\n').map(l => l.trim()).filter(Boolean)) {
      let m: RegExpMatchArray | null;
      if ((m = line.match(/^answer\s*[:\-]\s*\(?([a-f])\b/i))) d.answer = m[1].toLowerCase().charCodeAt(0) - 97;
      else if ((m = line.match(/^topic\s*:\s*(.+)/i))) d.topic = m[1].trim();
      else if ((m = line.match(/^(?:explanation|rationale)\s*:\s*(.*)/i))) { d.explanation = m[1]; field = 'explanation'; }
      else if ((m = line.match(/^\(?([a-f])\s*[).:]\s+(.+)/i)) && m[1].toLowerCase().charCodeAt(0) - 97 === d.options.length) { d.options.push(m[2].trim()); field = 'option'; }
      else if (field === 'explanation') d.explanation = `${d.explanation} ${line}`.trim();
      else if (field === 'option') d.options[d.options.length - 1] += ` ${line}`;
      else d.text = `${d.text} ${line.replace(/^(?:q(?:uestion)?\s*)?\d+\s*[).:]\s*/i, '')}`.trim();
    }
    const problem = draftProblem(d);
    if (problem) errors.push(`Question ${n + 1}: ${problem}`);
    else questions.push(d);
  });
  return { questions, errors };
}

/** Rows of a comma separated file; fields may be quoted and hold commas or line breaks. */
function csvRows(input: string): string[][] {
  const rows: string[][] = [[]];
  let field = '', quoted = false;
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') { field += '"'; i += 1; }
      else quoted = false;
    } else if (ch === '"' && !field) quoted = true;
    else if (ch === ',') { rows[rows.length - 1].push(field); field = ''; }
    else if (ch === '\n') { rows[rows.length - 1].push(field); field = ''; rows.push([]); }
    else field += ch;
  }
  rows[rows.length - 1].push(field);
  return rows.filter(r => r.some(v => v.trim()));
}
export const CSV_TEMPLATE = 'topic,question,A,B,C,D,answer,explanation\nPharmacology,Which insulin acts fastest?,Lispro,Glargine,Detemir,NPH,A,Lispro is rapid acting.\n';
/** A spreadsheet saved as CSV, with the columns of the template. */
export function parseCsv(input: string): { questions: Draft[]; errors: string[] } {
  const [head, ...rows] = csvRows(input);
  const names = (head ?? []).map(h => h.trim().toLowerCase());
  const col = (...wanted: string[]) => names.findIndex(n => wanted.includes(n));
  const question = col('question', 'question_text'), answer = col('answer', 'correct', 'correct answer', 'correct_answer');
  const options = ['a', 'b', 'c', 'd', 'e', 'f'].map(l => col(l, `option ${l}`, `option_${l}`)).filter(i => i >= 0);
  const topic = col('topic', 'unit'), explanation = col('explanation', 'rationale');
  if (question < 0 || answer < 0 || options.length < 2) return { questions: [], errors: ['The first row must name the columns: question, A, B and answer at least.'] };
  const questions: Draft[] = [], errors: string[] = [];
  rows.forEach((row, n) => {
    const at = (i: number) => (i < 0 ? '' : (row[i] ?? '').trim());
    const listed = options.map(at);
    const given = at(answer);
    const letter = /^[a-f]$/i.test(given) ? given.toLowerCase().charCodeAt(0) - 97 : listed.findIndex(o => o.toLowerCase() === given.toLowerCase() && !!o);
    const d: Draft = { topic: at(topic) || 'General', text: at(question), options: listed, answer: letter, explanation: at(explanation) };
    const problem = draftProblem(d);
    if (problem) errors.push(`Row ${n + 2}: ${problem}`);
    else questions.push(d);
  });
  if (!rows.length) errors.push('The file has no questions.');
  return { questions, errors };
}

export type Stored = Draft & { id: string; courseId: string; published: boolean };
export const toPractice = (q: Stored): Question => ({
  id: q.id, unitId: q.topic, unit: q.topic, text: q.text, options: q.options, answer: q.answer, explanation: q.explanation,
});
