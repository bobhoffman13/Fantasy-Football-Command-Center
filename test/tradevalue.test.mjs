// Trade value helpers: consensus overlay with TE-premium scaling, and market arbitrage.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { describeWithValue, computeArbitrage } from '../js/lib/tradevalue.js';

const playersMap = {
  a: { first_name: 'Ann', last_name: 'Qb', full_name: 'Ann Qb', position: 'QB', fantasy_positions: ['QB'], team: 'KC' },
  t: { first_name: 'Tim', last_name: 'Ender', full_name: 'Tim Ender', position: 'TE', fantasy_positions: ['TE'], team: 'DAL' },
};
const rankingLookup = new Map([
  ['a', { rank: 3, score: 9, lifetimeValue: 5000, lifetimeValueChange: 40 }],
  ['t', { rank: 20, score: 5, lifetimeValue: 2000 }],
]);
const ctx = { players: playersMap, rankingLookup, nflState: { display_week: 5 }, riskMode: 'start' };
const consensus = new Map([['a', { value: 8000, overallRank: 2 }], ['t', { value: 4000, overallRank: 30 }]]);

test('describeWithValue overlays ranking fields and consensus', () => {
  const p = describeWithValue('a', ctx, consensus);
  assert.equal(p.playerId, 'a');
  assert.equal(p.rank, 3);
  assert.equal(p.lifetimeValue, 5000);
  assert.deepEqual(p.consensus, { value: 8000, overallRank: 2 });
  assert.equal(p.consensusValueAdj, 8000, 'non-TE is not scaled');
});

test('TE premium factor scales only tight ends', () => {
  assert.equal(describeWithValue('t', ctx, consensus, 1.25).consensusValueAdj, 5000);
  assert.equal(describeWithValue('a', ctx, consensus, 1.25).consensusValueAdj, 8000);
  assert.equal(describeWithValue('t', ctx, consensus).consensusValueAdj, 4000, 'default factor is 1');
});

test('missing consensus (null map or unknown id) leaves value fields null', () => {
  const none = describeWithValue('a', ctx, null);
  assert.equal(none.consensus, null);
  assert.equal(none.consensusValueAdj, null);
  assert.equal(describeWithValue('a', ctx, new Map()).consensusValueAdj, null);
});

test('consensus lookup coerces the id to a string key', () => {
  const numericCtx = { ...ctx, players: { 7: playersMap.a }, rankingLookup: new Map() };
  assert.equal(describeWithValue(7, numericCtx, new Map([['7', { value: 10 }]])).consensus.value, 10);
});

const mk = (id, lv, pub) => ({ playerId: id, lifetimeValue: lv, consensusValueAdj: pub });

test('arbitrage: positive delta means you rank a player above the market', () => {
  const pool = [mk('a', 500, 100), mk('b', 400, 200), mk('c', 300, 300), mk('d', 200, 400), mk('e', 100, 500)];
  const thr = computeArbitrage(pool);
  assert.deepEqual(Object.fromEntries(pool.map((p) => [p.playerId, p.arbDelta])), { a: 4, b: 2, c: 0, d: -2, e: -4 });
  assert.equal(thr, 5, 'threshold floors at 5 spots');
});

test('arbitrage: too few rated players returns Infinity and clears stale deltas', () => {
  const pool = [mk('a', 500, 100), mk('b', 400, 200), mk('c', 300, 300)];
  pool[0].arbDelta = 99;
  assert.equal(computeArbitrage(pool), Infinity);
  assert.ok(pool.every((p) => p.arbDelta === null));
});

test('arbitrage: players missing either value are excluded and get null', () => {
  const pool = [mk('a', 500, 100), mk('b', 400, 200), mk('c', 300, 300), mk('d', 200, 400), mk('x', null, 999), mk('y', 999, null)];
  computeArbitrage(pool);
  assert.equal(pool.find((p) => p.playerId === 'x').arbDelta, null);
  assert.equal(pool.find((p) => p.playerId === 'y').arbDelta, null);
  assert.deepEqual(pool.slice(0, 4).map((p) => p.arbDelta), [3, 1, -1, -3], 'ranks are within the rated pool only');
});

test('arbitrage: threshold scales with pool size (5% of rated, at least 5)', () => {
  const big = Array.from({ length: 200 }, (_, i) => mk(`p${i}`, 1000 - i, 1000 - i));
  assert.equal(computeArbitrage(big), 10);
  assert.ok(big.every((p) => p.arbDelta === 0), 'identical orderings agree');
});

test('arbitrage: a zero Lifetime Value still counts as rated', () => {
  const pool = [mk('a', 0, 10), mk('b', 5, 5), mk('c', 6, 4), mk('d', 7, 3)];
  computeArbitrage(pool);
  assert.notEqual(pool[0].arbDelta, null);
});
