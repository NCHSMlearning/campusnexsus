import test from 'node:test';
import assert from 'node:assert/strict';
import * as r from '../src/data/rules.ts';
import { joinChunks, splitChunks } from '../src/lib/chunks.ts';
import { totpAt, verifyTotp } from '../src/lib/totp.ts';

const at = (iso: string) => Date.parse(iso);
const student = { program: 'KRCHN', intake_year: '2025', block: 'Block 2', year_of_study: 'Year 2' };

test('authenticator codes match the RFC 6238 vectors and tolerate one step of drift', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(totpAt(secret, 59), '287082');
  assert.equal(totpAt(secret, 1111111109), '081804');
  assert.equal(totpAt(secret, 20000000000), '353130');
  assert.equal(verifyTotp('287082', 'gezd gnbv-gy3t qojq gezd gnbv gy3t qojq==', 59_000), true);
  assert.equal(verifyTotp('287082', secret, 85_000), true);
  assert.equal(verifyTotp('287082', secret, 150_000), false);
  assert.equal(verifyTotp('28708', secret, 59_000), false);
});

test('large sessions survive secure storage, and damaged ones read as absent', () => {
  const value = JSON.stringify({ token: 'x'.repeat(5000), name: 'Wanjirũ 🎓'.repeat(300) });
  const parts = splitChunks(value);
  assert.ok(parts.length > 3 && parts.every(p => Buffer.byteLength(p) <= 1800));
  assert.equal(joinChunks(parts), value);
  assert.equal(joinChunks([parts[0], null]), null);
  assert.deepEqual(splitChunks(''), ['']);
});

test('dates use Nairobi time, including just after midnight', () => {
  assert.equal(r.dateKey(at('2026-12-27T21:30:00Z')), '2026-12-28');
  assert.equal(r.clock(r.toMs('2026-12-28', '08:00:00')), '08:00');
  assert.equal(r.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(r.relativeDay('2026-12-29', at('2026-12-28T10:00:00Z')), 'Tomorrow');
  assert.equal(r.shortDate(null), 'Date to be confirmed');
  assert.equal(r.duration(90 * 60000), '1 h 30 min');
});

test('students only see classes for their own cohort', () => {
  const row = { programme: 'krchn', block: 'block_2', intake_year: 2025, year_of_study: 2 };
  const programs = [{ id: 'p1', program_code: 'KRCHN', program_name: 'Nursing' }, { id: 'p2', program_code: 'DICT', program_name: 'ICT' }];
  assert.equal(r.sessionMatchesStudent(row, student), true);
  assert.equal(r.sessionMatchesStudent({ ...row, programme: 'p1' }, student, programs), true);
  assert.equal(r.sessionMatchesStudent({ ...row, programme: 'p2' }, student, programs), false);
  assert.equal(r.sessionMatchesStudent({ ...row, block: 'Block 3' }, student), false);
  assert.equal(r.sessionMatchesStudent({ ...row, intake_year: 2024 }, student), false);
  assert.equal(r.sessionMatchesStudent({}, student), true);
});

test('next class prefers the one in progress and drops rows with impossible times', () => {
  const rows = [
    { id: 2, session_date: '2026-12-28', start_time: '11:00', end_time: '12:00', session_title: 'B' },
    { id: 1, session_date: '2026-12-28', start_time: '08:00', end_time: '10:00', session_title: 'A' },
    { id: 3, session_date: '2026-12-28', start_time: '10:00', end_time: '09:00' },
  ];
  const sessions = r.sortSessions(rows.map(r.toSession));
  assert.deepEqual(sessions.map(s => s.title), ['A', 'B']);
  assert.equal(r.nextSession(sessions, r.toMs('2026-12-28', '09:00')).live, true);
  assert.equal(r.nextSession(sessions, r.toMs('2026-12-28', '10:30')).session?.title, 'B');
  assert.equal(r.nextSession(sessions, r.toMs('2026-12-28', '13:00')).session, null);
});

test('unreleased exam scores are never exposed', () => {
  const now = at('2026-12-28T10:00:00Z');
  const exam = { id: 7, exam_date: '2026-12-01', exam_start_time: '09:00', duration_minutes: 60, status: 'published', total_marks: 50 };
  const grade = { id: 'g1', exam_id: 7, total_score: 40, result_status: 'PENDING_REVIEW' };
  const hidden = r.toExam(exam, [grade], [], now);
  assert.deepEqual([hidden.result, hidden.percentage, hidden.state], ['pending', null, 'past']);
  assert.equal(r.toExam(exam, [grade], ['g1'], now).percentage, 80);
  assert.equal(r.toExam(exam, [{ ...grade, released: true }], [], now).percentage, 80);
  assert.equal(r.toExam(exam, [{ ...grade, result_status: 'RESET_FOR_RETAKE', retake_unlocked: true }], [], now).result, 'retake');
  assert.equal(r.toExam(exam, [], [], now).result, 'none');
  assert.equal(r.toExam({ id: 8, exam_date: '2026-12-28' }, [], [], now).state, 'upcoming');
  assert.equal(r.toExam({ id: 9 }, [], [], now).state, 'unscheduled');
});

test('marks need both publication and approval, and a passed retake replaces the grade', () => {
  assert.equal(r.isPublishedMark({ published: true, approval_status: 'Approved' }), true);
  assert.equal(r.isPublishedMark({ published: true, approval_status: 'pending' }), false);
  assert.equal(r.isPublishedMark({ published: false, approval_status: 'approved' }), false);
  const mark = r.toMark({ id: 1, final_score: 40, grade: 'fail', retake_status: 'passed', retake_grade: 'c', retake_score: 62 });
  assert.deepEqual([mark.grade, mark.total, mark.retaken], ['C', 62, true]);
  assert.equal(r.toMark({ id: 2, final_score: 0, cat1_score: null }).total, 0);
});

test('fee totals come from the finance account and ignore unsettled payments', () => {
  const payments = [{ id: 1, amount: 500, status: 'Completed' }, { id: 2, amount: 900, status: 'pending' }, { id: 3, amount: 1, status: 'failed' }];
  const account = r.toFinance({ total_fees_due: 1000, total_paid: 700, balance: 300 }, payments);
  assert.deepEqual([account.due, account.paid, account.outstanding, account.progress], [1000, 700, 300, 0.7]);
  assert.deepEqual(account.payments.map(p => p.status), ['paid', 'pending', 'failed']);
  assert.equal(r.toFinance({ total_due: 100, total_paid: 150, balance: -50 }, []).outstanding, 0);
  assert.equal(r.toFinance(null, payments).paid, 500);
  assert.equal(r.money(1234567.4), 'KSh 1,234,567');
});

test('assignment marks stay hidden until released', () => {
  const now = at('2026-12-28T10:00:00Z');
  const feed = {
    assignments: [{ id: 'a', due_at: '2026-12-01T00:00:00Z' }, { id: 'b', due_at: '2027-01-01T00:00:00Z' }, { id: 'c', max_marks: 20 }, { id: 'd' }],
    submissions: [{ assignment_id: 'c', result_released: true, marks_obtained: 15 }, { assignment_id: 'd', marks_obtained: 9, feedback: 'draft' }],
  };
  const list = r.toAssignments(feed, now);
  assert.deepEqual(list.map(a => a.state), ['overdue', 'open', 'released', 'submitted']);
  assert.deepEqual([list[2].score, list[2].maxMarks], [15, 20]);
  assert.deepEqual([list[3].score, list[3].feedback], [null, '']);
});

test('announcements and resources respect their audience', () => {
  const now = at('2026-12-28T10:00:00Z');
  assert.equal(r.announcementMatches({ audience_scope: 'all_students' }, student, now), true);
  assert.equal(r.announcementMatches({ audience_scope: 'all_students', publish_at: '2027-01-01T00:00:00Z' }, student, now), false);
  assert.equal(r.announcementMatches({ program: 'KRCHN', target_block: 'Block 3' }, student, now), false);
  assert.equal(r.announcementMatches({ program: 'KRCHN', target_block: 'All' }, student, now), true);
  assert.equal(r.resourceMatches({ approval_status: 'approved', target_program: 'KRCHN' }, student), true);
  assert.equal(r.resourceMatches({ approval_status: 'pending' }, student), false);
  assert.equal(r.resourceMatches({ approval_status: 'approved', program_type: 'DICT' }, student), false);
});

test('attendance status prefers an explicit absence over a verified flag', () => {
  const status = (row: r.Row) => r.toAttendance({ id: 1, check_in_time: '2026-12-28T06:00:00Z', ...row }).status;
  assert.equal(status({ attendance_status: 'Absent', is_verified: true }), 'absent');
  assert.equal(status({ attendance_status: 'Pending' }), 'pending');
  assert.equal(status({ attendance_status: 'Verified' }), 'present');
  assert.equal(status({ is_verified: true }), 'present');
});
