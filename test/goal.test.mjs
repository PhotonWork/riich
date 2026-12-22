import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultGoal, progressFor, validPercent } from '../src/game/goal.ts';
test('7.5% bad-move goal is inclusive and no decisions have no status', () => {
  assert.equal(progressFor(defaultGoal, { bad: 0, n: 0 }), null);
  assert.equal(progressFor(defaultGoal, { bad: 3, n: 40 }).met, true);
  assert.equal(progressFor(defaultGoal, { bad: 0, n: 2 }).met, true);
  assert.equal(progressFor(defaultGoal, { bad: 4, n: 40 }).gap, '2.50');
  assert.equal(progressFor(defaultGoal, { bad: 751, n: 10000 }).met, false);
});
test('Agreement is first-choice agreement and its threshold is a lower bound', () => {
  const goal = { ...defaultGoal, metric: 'first' };
  assert.equal(progressFor(goal, { n: 200, first: 157 }).met, true);
  assert.equal(progressFor(goal, { n: 200, first: 156, two: 190 }).met, false);
});
test('Targets are percentages with one decimal place', () => {
  for (const value of [0, 7.5, 78.5, 100]) assert(validPercent(value));
  for (const value of [null, NaN, -0.1, 7.56, 100.1, Infinity, '']) assert(!validPercent(value));
});
