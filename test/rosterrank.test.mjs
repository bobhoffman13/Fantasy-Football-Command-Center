// Roster stack rank + cut list: ordering, which free agents to add, who they replace,
// and the guards that keep a cut from breaking your lineup.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildCutBoard, requiredByPosition, sideBySide } from '../js/lib/rosterrank.js';

const P = (id, pos, rank) => ({ playerId: id, name: id, positions: [pos], rank });
const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'BN', 'BN']; // 10 spots

const roster = [
  P('qb1', 'QB', 5), P('rb1', 'RB', 10), P('rb2', 'RB', 60), P('wr1', 'WR', 20),
  P('wr2', 'WR', 90), P('wr3', 'WR', 180), P('te1', 'TE', 220), P('rb3', 'RB', 200),
  P('qb2', 'QB', 40), P('wr4', 'WR', 150),
];

const ids = (arr) => arr.map((p) => p.playerId);

test('roster is stack-ranked best-first with a per-position rank', () => {
  const { ranked } = buildCutBoard({ roster, freeAgents: [], rosterPositions: SLOTS });
  assert.deepEqual(ids(ranked), ['qb1', 'rb1', 'wr1', 'qb2', 'rb2', 'wr2', 'wr4', 'wr3', 'rb3', 'te1']);
  assert.equal(ranked[0].stackRank, 1);
  assert.equal(ranked.find((p) => p.playerId === 'wr3').posRank, 4, 'wr3 is your WR4');
});

test('best free agents replace your weakest players, only when ranked higher', () => {
  const fas = [P('fa1', 'WR', 100), P('fa2', 'RB', 170), P('fa3', 'WR', 400)];
  const { swaps, cutIds, freeAgents } = buildCutBoard({ roster, freeAgents: fas, rosterPositions: SLOTS });
  // te1 (220) is the worst but the only TE — protected, so rb3 (200) goes first.
  assert.deepEqual(swaps.map((s) => [s.add.playerId, s.drop.playerId, s.gain]), [['fa1', 'rb3', 100], ['fa2', 'wr3', 10]]);
  assert.deepEqual([...cutIds].sort(), ['rb3', 'wr3']);
  assert.equal(freeAgents.find((f) => f.playerId === 'fa1').wouldBe, 7, 'fa1 would be your 7th best player');
});

test('a free agent at the same position can replace your only player there', () => {
  const { swaps } = buildCutBoard({ roster, freeAgents: [P('fa_te', 'TE', 120)], rosterPositions: SLOTS });
  assert.equal(swaps[0].drop.playerId, 'te1');
});

test('taxi / IR players and unranked players are never cut', () => {
  const r = [...roster.slice(0, 8), P('taxi1', 'WR', 300), { ...P('k1', 'K', null) }, P('ghost', 'RB', null)];
  const keepIds = new Set(['taxi1']);
  const slots = [...SLOTS.slice(0, -1), 'K']; // 10 active spots, all full
  const { ranked, swaps } = buildCutBoard({ roster: r, freeAgents: [P('fa1', 'WR', 100), P('fa2', 'WR', 110)], rosterPositions: slots, keepIds });
  assert.equal(ranked.find((p) => p.playerId === 'taxi1').protected, 'Not in an active roster spot');
  assert.ok(ranked.find((p) => p.playerId === 'k1').protected);
  assert.ok(ranked.find((p) => p.playerId === 'ghost').protected);
  assert.deepEqual(swaps.map((s) => s.drop.playerId), ['rb3', 'wr3']);
});

test('open roster spots are filled first with no drop', () => {
  const short = roster.slice(0, 8); // 8 of 10 spots used
  const { swaps, openSpots } = buildCutBoard({ roster: short, freeAgents: [P('fa1', 'WR', 100), P('fa2', 'WR', 110), P('fa3', 'RB', 120)], rosterPositions: SLOTS });
  assert.equal(openSpots, 2);
  assert.deepEqual(swaps.map((s) => [s.add.playerId, s.drop?.playerId ?? null]), [['fa1', null], ['fa2', null], ['fa3', 'rb3']]);
});

test('bubble lists the weakest cuttable players not already on the cut list', () => {
  const { bubbleIds } = buildCutBoard({ roster, freeAgents: [P('fa1', 'WR', 100)], rosterPositions: SLOTS });
  assert.deepEqual([...bubbleIds], ['te1', 'wr3', 'wr4']);
});

test('whoever stands by for a questionable starter is cut last, never on the bubble, and when he has to go it is said', () => {
  const star = P('rb2', 'RB', 60), standBy = new Map([['rb3', star]]);
  const some = buildCutBoard({ roster, freeAgents: [P('fa1', 'WR', 100)], rosterPositions: SLOTS, standBy });
  assert.deepEqual(some.swaps.map((s) => [s.drop.playerId, s.standsFor]), [['wr3', null]], 'without him rb3 (200) goes before wr3 (180)');
  assert.ok(!some.bubbleIds.has('rb3'));
  const all = buildCutBoard({ roster, freeAgents: [P('fa1', 'WR', 100), P('fa2', 'WR', 101), P('fa3', 'WR', 102)], rosterPositions: SLOTS, standBy });
  assert.deepEqual(all.swaps.map((s) => [s.drop.playerId, s.standsFor?.playerId ?? null]), [['wr3', null], ['wr4', null], ['rb3', 'rb2']]);
  assert.equal(sideBySide(some, 1)[0].mine.playerId, 'te1');
  assert.ok(sideBySide(some, 5).every((x) => x.mine.playerId !== 'rb3' && x.mine.playerId !== 'qb1'), 'the comparison names the same ones');
});

test('requiredByPosition counts Superflex as a quarterback and ignores flex and bench slots', () => {
  assert.deepEqual(requiredByPosition(SLOTS), { QB: 2, RB: 2, WR: 2, TE: 1 });
});

test('side by side: your weakest cuttable players worst-first vs the best free agents', () => {
  const r = [...roster, P('taxi1', 'WR', 500)];
  const board = buildCutBoard({ roster: r, freeAgents: [P('fa2', 'RB', 230), P('fa1', 'WR', 100), P('fa3', 'TE', 300)], rosterPositions: SLOTS, keepIds: new Set(['taxi1']) });
  const rows = sideBySide(board, 2);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((x) => [x.mine.playerId, x.fa.playerId, x.upgrade]), [['te1', 'fa1', true], ['rb3', 'fa2', false]]);
});
