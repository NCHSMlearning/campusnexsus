import test from 'node:test';
import assert from 'node:assert/strict';
import * as st from '../src/data/student.ts';
import { toMark } from '../src/data/rules.ts';
import { documentAlerts, freshAlerts, retakeAlerts } from '../src/data/actions.ts';

const q = (x: object) => ({ id: 1, question_text: 'Q?', option_a: 'OPV', option_b: 'BCG', option_c: '', correct_answer: 'BCG', ...x });
test('a question is used only when its answer matches one option', () => {
  assert.equal(st.toQuestion(q({}))!.answer, 1);
  assert.equal(st.toQuestion(q({ correct_answer: ' bcg ' }))!.answer, 1);
  assert.equal(st.toQuestion(q({ correct_answer: 'A' }))!.answer, 0);
  assert.equal(st.toQuestion(q({ correct_answer: 'Polio' })), null);
  assert.equal(st.toQuestion(q({ option_b: '' })), null);
  assert.equal(st.toQuestion(q({ correct_answer: 'C' })), null);
});
test('revision never reaches ahead of the student', () => {
  const unit = (year: number, block: string) => ({ unit: { year, block } });
  assert.ok(st.eligibleQuestion(unit(1, 'Block 3'), 'Year 2', 'Block 1'));
  assert.ok(st.eligibleQuestion(unit(2, 'Block 1'), 'Year 2', 'Block 2'));
  assert.ok(!st.eligibleQuestion(unit(2, 'Block 3'), 'Year 2', 'Block 2'));
  assert.ok(!st.eligibleQuestion(unit(3, 'Block 1'), 'Year 2', 'Block 2'));
});
test('cards keep this period only and mark passed units', () => {
  const marks = [toMark({ id: 1, subject_name: 'Anatomy & Physiology', final_score: 70, grade: 'B', block: 'Block 1' })];
  const list = st.cardUnits([
    { unit_name: 'Anatomy and Physiology', status: 'approved', block: 'Block 2' }, { unit_name: 'Pharmacology', status: 'Pending', block: 'Block 2' },
    { unit_name: 'Old unit', status: 'approved', block: 'Block 1' }, { unit_name: 'Dropped', status: 'rejected', block: 'Block 2' },
  ], marks, 'Block 2', false);
  assert.deepEqual(list.map(u => [u.name, u.status, u.passed]), [['Anatomy and Physiology', 'approved', true], ['Pharmacology', 'pending', false]]);
  assert.ok(!st.passedMark(toMark({ final_score: 55, grade: '' }), false) && st.passedMark(toMark({ final_score: 55, grade: '' }), true));
});
test('clinical sheets ignore placeholder zeros', () => {
  assert.deepEqual(st.nckSheet({ id: 1, scores: { MED1: 80, MED2: 0 }, final_score: 80 }).scores, [['MED1', 80]]);
  assert.deepEqual(st.nckSheet({ id: 2, scores: '{"MED1":0}', score_presence: ['MED1'] }).scores, [['MED1', 0]]);
});
test('calendar keeps what is ahead and for this student', () => {
  const e = (date: string, time: string) => ({ id: date + time, date, time, title: 't', detail: '', kind: 'event' as const });
  assert.deepEqual(st.calendar([e('2026-12-30', '10:00'), e('2026-12-01', '09:00'), e('2026-12-30', '08:00')], '2026-12-28').map(x => x.time), ['08:00', '10:00']);
  assert.ok(st.mine({ target_program: 'General' }, 'KRCHN', 'Block 2'));
  assert.ok(!st.mine({ target_program: 'KRCHN', target_block: 'Block 1' }, 'KRCHN', 'Block 2'));
});
test('documents escape names and group marks by period', () => {
  const marks = [toMark({ id: 1, subject_name: '<script>', final_score: 60, block: 'Block 2', academic_year: '2026' }), toMark({ id: 2, subject_name: 'B', final_score: 80, block: 'Block 2', academic_year: '2026' })];
  assert.equal(st.byPeriod(marks)[0].mean, 70);
  const head = st.letterhead(null, 'College'), holder = { name: '<b>x', admission: '1', program: 'P', period: 'Block 2' };
  const html = st.reportHtml(marks, head, holder, '2026-12-28') + st.cardHtml('Exam card', [{ code: 'C', name: '<i>', type: 'Normal', status: 'approved', passed: false }], head, holder, '2026-12-28');
  assert.ok(!/<script>|<b>x|<i>/.test(html));
});

test('release alerts name the unit or document, never a mark', () => {
  const retakes = retakeAlerts([{ id: 'r1', subject_name: 'Anatomy', retake_score: 71 }]);
  assert.deepEqual(retakes, [{ id: 'r1', title: 'Retake result recorded', body: 'Anatomy' }]);
  const documents = documentAlerts([{ id: 'd1', document_type: 'provisional_transcript', status: 'issued' }, { id: 'd2', status: 'revoked' }]);
  assert.deepEqual(documents, [{ id: 'd1', title: 'Document issued', body: 'Provisional transcript' }]);
  // The first check after updating only notes what is already there.
  assert.deepEqual(freshAlerts(undefined, documents), []);
  assert.deepEqual(freshAlerts([], documents), documents);
});
