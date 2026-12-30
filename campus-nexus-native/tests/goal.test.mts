import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAILY_GOAL, progressToday } from '../src/data/goal.ts';

const many = (day: string, n = DAILY_GOAL) => Array.from({ length: n }, () => day);

test('counts today and the days in a row the goal was met', () => {
  assert.deepEqual(progressToday([], '2026-12-30'), { today: 0, streak: 0 });
  assert.deepEqual(progressToday([...many('2026-12-28'), ...many('2026-12-29'), ...many('2026-12-30', 3)], '2026-12-30'), { today: 3, streak: 2 });
  assert.deepEqual(progressToday([...many('2026-12-29'), ...many('2026-12-30')], '2026-12-30'), { today: DAILY_GOAL, streak: 2 });
});

test('a missed day ends the streak', () => {
  assert.equal(progressToday(many('2026-12-27'), '2026-12-30').streak, 0);
});
