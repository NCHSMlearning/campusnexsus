import test from 'node:test';
import assert from 'node:assert/strict';
import { formFrom, formProblem, savePayload, slugFrom } from '../src/data/admin.ts';
import { CSV_TEMPLATE, parseCsv } from '../src/data/nurseiq.ts';

const row = { id: 'i1', name: 'Alpha College', short_code: 'ALPHA', slug: 'alpha-college', school_code: '123', status: 'active', logo_url: 'https://x.test/l.png',
  country: 'Kenya', brand_colors: ['#111111', '#222222', '#333333'], primary_color: '#111111', secondary_color: '#222222',
  exam_card_signatories: [{ title: 'Principal' }], portal_mode: 'custom_website', custom_login_url: 'https://x.test', admin_email: 'a@x.test' };
const sub = { plan_name: 'Starter', amount: 500, billing_cycle: 'monthly', status: 'active', starts_at: '2026-01-01T00:00:00+00:00' };

test('editing sends back what the form does not show', () => {
  const sent = savePayload({ ...formFrom(row, ['finance'], sub), phone: '0700' });
  assert.equal(sent.p_payload.id, 'i1');
  assert.equal(sent.p_payload.status, 'active');
  assert.equal(sent.p_payload.logo_url, row.logo_url);
  assert.equal(sent.p_payload.custom_login_url, 'https://x.test');
  assert.deepEqual(sent.p_payload.brand_colors, row.brand_colors);
  assert.deepEqual(sent.p_payload.exam_card_signatories, row.exam_card_signatories);
  assert.equal(sent.p_payload.subscription_starts_at, '2026-01-01');
  assert.deepEqual([sent.p_modules, sent.p_plan_name, sent.p_amount, sent.p_billing_cycle, sent.p_admin_email], [['finance'], 'Starter', 500, 'monthly', null]);
});
test('a changed colour also changes the brand colours', () => {
  assert.deepEqual(savePayload({ ...formFrom(row, [], sub), primary: '#abcdef' }).p_payload.brand_colors, ['#abcdef', '#222222', '#333333']);
});
test('form checks and web names', () => {
  assert.equal(slugFrom('St. Mary’s College!'), 'st-mary-s-college');
  assert.match(formProblem(formFrom(null, [], null))!, /name/);
  assert.equal(formProblem({ ...formFrom(null, [], null), name: 'New College', shortCode: 'nc' }), null);
  assert.match(formProblem({ ...formFrom(row, [], sub), schoolCode: '12' })!, /101/);
});
test('CSV upload: template, quoted fields, answer by letter or text, and bad rows', () => {
  assert.equal(parseCsv(CSV_TEMPLATE).questions.length, 1);
  const got = parseCsv('\uFEFFQuestion,A,B,C,Answer\r\n"Which, of ""these""?",one,two,,two\r\nNo answer,x,y,,\r\n');
  assert.deepEqual(got.questions.map(q => [q.text, q.answer, q.topic]), [['Which, of "these"?', 1, 'General']]);
  assert.match(got.errors[0], /^Row 3/);
  assert.match(parseCsv('a,b\n1,2').errors[0], /first row/);
});
