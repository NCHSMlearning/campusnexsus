import test from 'node:test';
import assert from 'node:assert/strict';
import { earned, mergeAnswers, resumeAt, toAnswer, unitProgress } from '../src/data/practice.ts';
import { profileProblem } from '../src/data/profile.ts';
import { pastPeriods } from '../src/data/student.ts';

const q = { id: 'q1', unitId: '17', unit: 'Nursing', text: 'Which?', options: ['A', 'B'], answer: 1 };
const now = new Date('2026-12-29T10:00:00Z');

test('answers are stored in the shape the website reads', () => {
  const a = toAnswer(q, 1, now);
  assert.deepEqual([a.answered, a.correct, a.selectedOption, a.selectedOptionIndex, a.correctAnswer, a.courseId], [true, true, 'B', 1, 'B', 17]);
});

test('two points once for each correct answer, never taken back', () => {
  const right = { q1: toAnswer(q, 1, now) }, wrong = { q1: toAnswer(q, 0, now) };
  assert.equal(earned(right), 2);
  assert.equal(earned(wrong), 0);
  assert.equal(earned(mergeAnswers(right, wrong)), 2);
  assert.equal(earned(mergeAnswers(wrong, right)), 2);
  assert.equal(earned(mergeAnswers(right, right)), 2);
  assert.equal(mergeAnswers({ other: right.q1 }, wrong).other, right.q1);
});

test('practice carries on at the first unanswered question', () => {
  const list = [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }];
  const answers = { q1: toAnswer(q, 1, now), q2: { answered: false } };
  assert.equal(resumeAt(list, answers), 1);
  assert.equal(resumeAt([{ id: 'q1' }], answers), 0);
  assert.deepEqual(unitProgress(list, answers), { total: 3, done: 1, correct: 1 });
});

test('edited details are checked before saving', () => {
  assert.equal(profileProblem({ full_name: 'Amina', phone: '0712 345 678', date_of_birth: '2004-05-31' }), '');
  assert.ok(profileProblem({ full_name: ' ' }));
  assert.ok(profileProblem({ full_name: 'Amina', phone: 'abc' }));
  assert.ok(profileProblem({ full_name: 'Amina', date_of_birth: '2004-02-31' }));
});

test('cards of earlier periods list only approved units of other periods', () => {
  const past = pastPeriods([
    { unit_name: 'Anatomy', unit_code: 'A1', block: 'Block 1', status: 'approved' },
    { unit_name: 'Pending', block: 'Block 1', status: 'pending' },
    { unit_name: 'Current', block: 'Block 2', status: 'approved' },
  ], 'Block 2');
  assert.deepEqual(past.map(p => [p.period, p.units.length]), [['Block 1', 1]]);
});
