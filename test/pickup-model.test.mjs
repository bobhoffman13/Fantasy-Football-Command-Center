// The pickup experiment (prototypes/pickups/model.mjs): the scenarios keep the answers the write-up quotes. Invented numbers only.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgePickup, todaysRule, SCENARIOS } from '../prototypes/pickups/model.mjs';

const EXPECT = {
  plain: ['add', 'add'], 'valuable-bench': ['add', 'keep'], 'final-week': ['keep', 'add'], 'playoffs-ahead': ['add', 'keep'],
  'rolling-priority': ['add', 'keep'], 'faab-cheap': ['add', 'add'], 'faab-expensive': ['add', 'keep'], 'add-keeps-value': ['keep', 'add'],
};

for (const s of SCENARIOS) {
  test(`${s.id}: today's rule and the model`, () => {
    assert.deepEqual([todaysRule(s), judgePickup(s).verdict], EXPECT[s.id]);
  });
}

test('a gain inside the projection noise is "close", not a firm add', () => {
  assert.equal(judgePickup({ gainNow: 0.8, weeksLeft: 0, noise: 1 }).verdict, 'close');
});

test('playoff weeks count more when weighted', () => {
  const s = { gainNow: 0, weeksLeft: 2, playoffFrom: 2, drop: { weekly: [10, 10], startShare: [1, 1] }, bench: { weekly: [5, 5] } };
  assert.equal(judgePickup({ ...s, playoffWeight: 1 }).parts.dropLater, 10);
  assert.equal(judgePickup({ ...s, playoffWeight: 2 }).parts.dropLater, 15);
});

test('explicit week weights replace the playoff rule: an eliminated team (all zero) sees no later value', () => {
  const s = { gainNow: 0, weeksLeft: 2, drop: { weekly: [10, 10], startShare: [1, 1] }, bench: { weekly: [5, 5] } };
  assert.equal(judgePickup({ ...s, weights: [0, 0] }).parts.dropLater, 0);
  assert.equal(judgePickup({ ...s, weights: [1, 3] }).parts.dropLater, 20);
});

test('keeper value is counted once, in the net', () => {
  const r = judgePickup({ gainNow: 2, weeksLeft: 0, keeper: { add: 0, drop: 15 } });
  assert.equal(r.net, -13);
  assert.equal(r.verdict, 'keep');
});
