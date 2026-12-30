import { test } from 'node:test';
import assert from 'node:assert/strict';
import { average, forStudent, judge, targetOf } from '../src/data/checkin.ts';

const hall = targetOf({ target_latitude: -1.0, target_longitude: 36.0, target_radius: 100, unit_name: 'Anatomy' })!;
const at = (lat: number, accuracy = 10) => ({ lat, lon: 36, accuracy, readings: 5, stdDev: 2, confidence: 96 });
test('status follows distance and accuracy', () => {
  assert.equal(judge(hall, at(-1.0005)).status, 'Present');
  assert.equal(judge(hall, at(-1.0015)).status, 'Pending');
  assert.equal(judge(hall, at(-1.01)).status, 'Absent');
  assert.equal(judge(hall, at(-1.0, 80)).status, 'Pending');
  assert.equal(judge({ ...hall, flexible: true }, at(-1.5)).remote, true);
});
test('three close readings are needed', () => {
  assert.equal(average([at(-1), at(-1)]), null);
  assert.equal(average([at(-1), at(-1), at(-1)])!.readings, 3);
});
test('only the student’s own open sessions', () => {
  const me = { program: 'KRCHN', block: 'Block 2', intake: '2025' };
  assert.ok(forStudent({ target_program: 'KRCHN', block_term: 'Block 2', intake_year: '2025' }, me));
  assert.ok(!forStudent({ target_program: 'KRCHN', block_term: 'Block 3' }, me));
  assert.ok(!forStudent({ target_program: 'DCH' }, me));
  assert.ok(!targetOf({ target_latitude: null, target_longitude: null }));
});
