import { test } from 'node:test';
import assert from 'node:assert/strict';
import { track } from '../src/data/goal.ts';

test('counts new questions today and days in a row', () => {
  const first = track(null, '2026-03-01', 40);
  assert.equal(first.today, 0);
  const later = track(first.goal, '2026-03-01', 60);
  assert.deepEqual([later.today, later.streak], [20, 1]);
  const next = track(later.goal, '2026-03-02', 85);
  assert.deepEqual([next.today, next.streak], [25, 2]);
  assert.equal(track(next.goal, '2026-03-05', 86).streak, 0);
});
