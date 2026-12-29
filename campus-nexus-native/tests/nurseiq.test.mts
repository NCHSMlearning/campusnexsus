import test from 'node:test';
import assert from 'node:assert/strict';
import * as n from '../src/data/nurseiq.ts';

test('pasted questions are read, and faulty ones are reported', () => {
  const { questions, errors } = n.parseQuestions('1. Which insulin\nacts fastest?\nA) Lispro\nB) Glargine\nAnswer: A\nExplanation: Rapid acting.\nTopic: Drugs\n\nNo answer here\nA) x\nB) y\n\nSame\nA) x\nB) X\nAnswer: B');
  assert.deepEqual(questions, [{ topic: 'Drugs', text: 'Which insulin acts fastest?', options: ['Lispro', 'Glargine'], answer: 0, explanation: 'Rapid acting.' }]);
  assert.equal(errors.length, 2);
});
test('access follows the course, payment and trial', () => {
  const course = { id: 'nck', name: '', description: '', open: true, trialDays: 3, price: 500, accessDays: 30, payment: '' };
  const sub = (trialEnds: number | null, paidUntil: number | null) => ({ courseId: 'nck', trialEnds, paidUntil });
  assert.equal(n.access({ ...course, open: false }, sub(null, 99), 1).state, 'closed');
  assert.equal(n.access(course, undefined, 1).state, 'trial-available');
  assert.equal(n.access({ ...course, trialDays: 0 }, undefined, 1).state, 'locked');
  assert.equal(n.access(course, sub(10, null), 1).state, 'trial');
  assert.equal(n.access(course, sub(10, 20), 1).state, 'paid');
  assert.equal(n.access(course, sub(10, 20), 30).state, 'expired');
});
