import test from 'node:test';
import assert from 'node:assert/strict';
import * as f from '../src/data/fees.ts';
import { toFinance } from '../src/data/rules.ts';

const row = (x: object) => ({ id: Math.random(), is_active: true, approval_status: 'published', program: 'Kenya Registered Community Health Nursing', program_code: 'KRCHN', ...x });
const kid = { program: 'KRCHN', block: 'Year 2 - Semester 1', intake_year: '2025' };

test('period names are reduced to the ones the payments table accepts', () => {
  const cases: [unknown, string | null][] = [['Year 2 - Semester 1', 'Semester 1'], ['Term1', 'Term 1'], ['Y1T1', 'Term 1'], ['Y2S2', 'Semester 2'], ['Block 6', 'Block 6'],
    ['Term 4', null], ['Semester 12', null], ['Introductory', null], ['General', null], [null, null], ['', null]];
  for (const [value, expected] of cases) assert.equal(f.periodCode(value), expected, String(value));
});
test('the fee structure shows the student programme and intake, newest version, in order', () => {
  const list = f.feeSchedule([
    row({ block_term: 'Year 2 - Semester 1', period_name: 'Semester 1', total: 60000, intake_year: '2025' }),
    row({ block_term: 'Year 2 - Semester 1', period_name: 'Semester 1', total: 1, intake_year: '2025' }),
    row({ block_term: 'Year 1 - Semester 1', period_name: 'Semester 1', amount: 50000, components: [{ label: 'Tuition', amount: 50000 }, { label: 'None', amount: 0 }] }),
    row({ block_term: 'Year 3 - Semester 1', total: 9, intake_year: '2024' }), row({ block_term: 'Year 4 - Semester 1', approval_status: 'draft' }),
    row({ block_term: 'Year 5 - Semester 1', program: 'Caregiving', program_code: null }),
  ], kid, null);
  assert.deepEqual(list.map(p => [p.label, p.total, p.current]), [['Year 1, Semester 1', 50000, false], ['Year 2, Semester 1', 60000, true]]);
  assert.deepEqual(list[0].items, [{ label: 'Tuition', amount: 50000 }]);
  assert.equal(f.feeSchedule([row({ program: 'Caregiving', program_code: null, period_name: 'Year 1 - Term 1', block_term: 'Term 1' })], { program: 'CCH' }, null)[0].label, 'Year 1, Term 1');
  assert.deepEqual(f.feeSchedule([row({ program: '', program_code: null })], { program: '' }, null), []);
});
test('an unclear current period is not marked, and the student must choose', () => {
  const rows = [row({ block_term: 'Year 1 - Semester 1' }), row({ block_term: 'Year 2 - Semester 1' })];
  assert.equal(f.feeSchedule(rows, { program: 'KRCHN', block: 'Semester 1' }, null).filter(p => p.current).length, 0);
  const intro = f.payPeriods({ block: 'Introductory' }, { current_period: 'Introductory' }, []);
  assert.equal(intro.initial, '');
  assert.ok(intro.options.length > 1 && intro.options.every(p => f.periodCode(p) === p));
  assert.deepEqual(f.payPeriods({ block: 'Term1' }, null, []), { options: ['Term 1'], initial: 'Term 1' });
});
test('clearance follows the institution settings', () => {
  const money = toFinance({ total_fees_due: 1000, total_paid: 600, balance: 400 }, []);
  assert.deepEqual(f.clearances(money, { minimum_payment_percentage: 70, exam_card_payment_required: true, exam_card_minimum_payment_percentage: 100 }).map(x => [x.cleared, x.missing]), [[false, 100], [false, 400]]);
  assert.deepEqual(f.clearances(money, null).map(x => [x.needed, x.cleared]), [[20, true], [100, false]]);
  assert.equal(f.clearances(money, { exam_card_payment_required: false })[1].cleared, true);
  assert.equal(f.clearances(toFinance(null, []), null)[0].cleared, false);
});
test('bank transfers need a whole amount and a new reference', () => {
  const { payments } = toFinance(null, [{ id: 1, amount: 5, status: 'pending', reference_number: 'FT123', receipt_number: 'RCT-1' }]);
  assert.equal(f.transferProblem('500', 'ft123 ', payments), 'You already reported a payment with this reference.');
  assert.ok(f.transferProblem('10.5', 'FT999', payments) && f.transferProblem('0', 'FT999', payments) && f.transferProblem('5', 'x', payments));
  assert.equal(f.transferProblem('500', 'FT999', payments), null);
});
test('receipts and statements escape everything and refuse unsafe branding', () => {
  const head = f.letterhead({ name: '<b>A & B</b>', logo_url: 'javascript:alert(1)', primary_color: 'red;}body{' }, 'College');
  assert.equal(head.logo + head.color, '#0A3D8F');
  const fin = toFinance({ total_fees_due: 100, total_paid: 50, balance: 50 }, [{ id: 1, amount: 50, status: 'completed', receipt_number: '"><script>', period: '<i>' }]);
  const holder = { name: '<img src=x>', admission: 'A1', program: 'P', period: '' };
  for (const html of [f.receiptHtml(fin.payments[0], head, holder), f.statementHtml(fin, head, holder, '2026-12-28')]) assert.ok(!/<script>|<i>|<img|<b>A/.test(html) && html.includes('KSh 50'));
});
test('finance totals add up and rank programmes by what is owed', () => {
  const list = [{ id: 1, student_name: 'A', program: 'X', total_fees_due: 100, total_paid: 100, balance: 0 }, { id: 2, program: 'Y', total_fees_due: 300, total_paid: 100, balance: 200 }].map(f.toAccount);
  const t = f.financeTotals(list);
  assert.deepEqual([t.due, t.paid, t.balance, t.owing, t.rate, t.programs[0].name], [400, 200, 200, 1, 0.5, 'Y']);
  assert.equal(f.financeTotals([]).rate, 0);
});
