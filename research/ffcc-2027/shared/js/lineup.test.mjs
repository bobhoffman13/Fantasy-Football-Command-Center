// The shared line-up core against brute force, with the inputs that broke it (independent software review). Synthetic.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { optimalLineup, makeLineupScorer } from './lineup.mjs';
import { rng } from './prng.mjs';
import { SLOT_ELIGIBILITY } from './league.mjs';

const fits = (slot, p) => (SLOT_ELIGIBILITY[slot] || [slot]).some((x) => (p.positions || [p.pos]).includes(x));
const brute = (players, slots, v) => { // best total over every legal assignment
  const go = (s, used) => (s === slots.length ? 0 : players.reduce((best, p, i) => (used.has(i) || !fits(slots[s], p) || !(v[i] > 0) ? best : Math.max(best, v[i] + go(s + 1, new Set(used).add(i)))), go(s + 1, used)));
  return go(0, new Set());
};
const POS = ['QB', 'RB', 'WR', 'TE', 'DL', 'LB'], SLOTS = ['QB', 'RB', 'WR', 'FLEX', 'SUPER_FLEX', 'DL', 'LB'];
const roster = (r, holes) => Array.from({ length: 8 }, () => { const a = POS[Math.floor(r() * 6)], b = POS[Math.floor(r() * 6)]; return { pos: a, positions: r() < 0.2 ? [a, b] : [a], value: r() < holes ? [NaN, undefined, null, -2, Infinity][Math.floor(r() * 5)] : Math.round(r() * 200) / 10 }; });

test('both searches equal brute force, also with missing, negative and infinite projections and unknown positions', () => {
  const r = rng(7);
  for (let k = 0; k < 250; k++) {
    const players = roster(r, k % 2 ? 0.25 : 0), slots = SLOTS.filter(() => r() < 0.7), v = players.map((p) => (Number.isFinite(p.value) ? p.value : 0)), want = brute(players, slots, v);
    assert.ok(Math.abs(optimalLineup(players, slots).total - want) < 1e-9, `optimalLineup, roster ${k}`);
    assert.ok(Math.abs(makeLineupScorer(players, slots)(players.map((p) => p.value)) - want) < 1e-9, `makeLineupScorer, roster ${k}`);
  }
});
test('a defense that is expected to lose points leaves the slot empty', () => {
  const out = optimalLineup([{ pos: 'QB', value: 21 }, { pos: 'DEF', value: -1.5 }], ['QB', 'DEF']); assert.equal(out.total, 21); assert.deepEqual(out.unfilled, ['DEF']);
});
test('starters chosen by projection, scored with real points; a missing real score counts as zero', () => {
  const score = makeLineupScorer([{ pos: 'RB' }, { pos: 'RB' }, { pos: 'WR' }], ['RB', 'WR']); assert.equal(score([5, 30, NaN], [12, 9, 11]), 5);
});
