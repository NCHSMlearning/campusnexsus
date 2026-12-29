/** Saved practice answers, in the same shape the website keeps in user_progress. Pure, unit tested. */
export type Answer = {
  answered?: boolean; correct?: boolean; selectedOption?: string; selectedOptionIndex?: number; correctAnswer?: string;
  timestamp?: string; courseId?: unknown; courseName?: string; questionText?: string;
};
export type Answers = Record<string, Answer>;
export type Asked = { id: string; unitId: string; unit: string; text: string; options: string[]; answer: number };

/** Points per question answered correctly, as on the website. */
export const POINTS = 2;
export const earned = (answers: Answers) => Object.values(answers).filter(a => a?.answered && a.correct).length * POINTS;

export const toAnswer = (q: Asked, picked: number, now: Date): Answer => ({
  answered: true, correct: picked === q.answer, selectedOption: q.options[picked], selectedOptionIndex: picked,
  correctAnswer: q.options[q.answer], timestamp: now.toISOString(),
  courseId: /^\d+$/.test(q.unitId) ? Number(q.unitId) : q.unitId, courseName: q.unit, questionText: q.text,
});

/** A point already earned is never taken away by practising the question again. */
export function mergeAnswers(stored: Answers, fresh: Answers): Answers {
  const out: Answers = { ...stored };
  for (const [id, a] of Object.entries(fresh)) if (!out[id]?.correct || a.correct) out[id] = a;
  return out;
}

export function unitProgress(questions: { id: string }[], answers: Answers) {
  const done = questions.filter(q => answers[q.id]?.answered);
  return { total: questions.length, done: done.length, correct: done.filter(q => answers[q.id].correct).length };
}

/** Where to carry on: the first question not yet answered. */
export function resumeAt(questions: { id: string }[], answers: Answers): number {
  const i = questions.findIndex(q => !answers[q.id]?.answered);
  return i < 0 ? 0 : i;
}
