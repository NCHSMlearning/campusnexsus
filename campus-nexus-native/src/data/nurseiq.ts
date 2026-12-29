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

export type Stored = Draft & { id: string; courseId: string; published: boolean };
export const toPractice = (q: Stored): Question => ({
  id: q.id, unitId: q.topic, unit: q.topic, text: q.text, options: q.options, answer: q.answer, explanation: q.explanation,
});
