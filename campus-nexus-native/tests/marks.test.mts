import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BANDS, gradeOf, readScore, scheme, total } from '../src/data/marks.ts';

test('totals match the website', () => {
  assert.equal(total({ cat1: 24, cat2: 18, exam: 50 }, 'full'), 71);
  assert.equal(total({ cat1: 20, cat2: null, exam: 55 }, 'single_cat'), 75);
  assert.equal(total({ cat1: null, cat2: null, exam: 88 }, 'exam_only'), 88);
  assert.equal(total({ cat1: 15, cat2: 30, exam: null }, 'cats_only'), 75);
  assert.equal(total({ cat1: 20, cat2: null, exam: null }, 'cat_only'), 66.7);
  assert.equal(total({ cat1: null, cat2: null, exam: null }, 'full'), null);
});
test('grades follow the programme scheme', () => {
  assert.equal(scheme('KRCHN'), 'nursing');
  assert.equal(scheme('DPOTT'), 'tvet');
  assert.equal(gradeOf(75, DEFAULT_BANDS.nursing), 'A');
  assert.equal(gradeOf(59.9, DEFAULT_BANDS.nursing), 'D');
  assert.equal(gradeOf(50, DEFAULT_BANDS.tvet), 'C');
});
test('score boxes refuse out of range marks', () => {
  assert.equal(readScore('', 30), null);
  assert.equal(readScore('30', 30), 30);
  assert.equal(readScore('31', 30), undefined);
  assert.equal(readScore('1.2.3', 30), undefined);
});
