import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_EXAM, examProblem, examRow, parsePaper } from '../src/data/exams.ts';

const form = { ...EMPTY_EXAM, title: 'Anatomy CAT', type: 'CAT_1', program: 'KRCHN', intake: '2025', block: 'Block 2', date: '2027-01-10', time: '09:00', outOf: '30' };
test('an exam is saved as the website saves it', () => {
  assert.equal(examProblem(form), null);
  const row = examRow(form, undefined);
  assert.equal(row.start_time, '2027-01-10T06:00:00.000Z');
  assert.equal(row.end_time, '2027-01-10T08:00:00.000Z');
  assert.equal(row.pass_mark, 15);
  assert.equal(row.status, 'upcoming');
  assert.equal(row.is_main_exam, false);
  assert.match(examProblem({ ...form, time: '9am' })!, /start time/);
});
test('pasted questions are read like the website', () => {
  const [a, b, c] = parsePaper('1. Which organ pumps blood? (2 marks)\nA) Liver\nB) Heart\nC) Lung\nD) Kidney\nAnswer: b\n\n2. Explain homeostasis\n[5 marks]\nMarking key: balance\nfeedback loops\n\n3. Name a bone');
  assert.deepEqual([a.question_type, a.marks, a.correct_answer, a.problem], ['mcq', 2, 'B', null]);
  assert.deepEqual([b.question_type, b.marks, b.marking_key, b.problem], ['essay', 5, 'balance\nfeedback loops', null]);
  assert.match(c.problem!, /marking key/);
});
