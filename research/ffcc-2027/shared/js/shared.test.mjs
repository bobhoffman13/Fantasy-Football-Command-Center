import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { rng, gammaMeanSd } from './prng.mjs';
import { PRESETS, startingSlots, SLOT_ELIGIBILITY, leaguePpg } from './league.mjs';
import { optimalLineup, makeLineupScorer } from './lineup.mjs';
import { makeUniverse, makeLeague, validateLeague } from './fixtures.mjs';

function bruteForce(players, slots) { // exhaustive over slot assignments
  let best = 0;
  const rec = (i, used, sum) => {
    if (i === slots.length) { best = Math.max(best, sum); return; }
    rec(i + 1, used, sum);
    players.forEach((p, k) => { if (!(used >> k & 1) && (p.positions).some((x) => (SLOT_ELIGIBILITY[slots[i]] || [slots[i]]).includes(x))) rec(i + 1, used | (1 << k), sum + p.value); });
  };
  rec(0, 0, 0);
  return best;
}

test('optimal lineup equals brute force for random slots, orders and multi-position players', () => {
  const r = rng(11), all = Object.keys(SLOT_ELIGIBILITY).filter((s) => s !== 'K' && s !== 'DEF');
  for (let k = 0; k < 400; k++) {
    const slots = Array.from({ length: 2 + Math.floor(r() * 4) }, () => all[Math.floor(r() * all.length)]);
    const players = Array.from({ length: 3 + Math.floor(r() * 5) }, (_, i) => {
      const pos = ['QB', 'RB', 'WR', 'TE'][Math.floor(r() * 4)];
      const positions = r() < 0.15 ? [pos, ['QB', 'RB', 'WR', 'TE'][Math.floor(r() * 4)]] : [pos];
      return { id: i, pos, positions, value: Math.round(r() * 250) / 10 + 0.01 };
    });
    const want = bruteForce(players, slots), got = optimalLineup(players, slots);
    assert.ok(Math.abs(want - got.total) < 1e-9, `${slots} want ${want} got ${got.total}`);
    const fast = makeLineupScorer(players, slots)(Float64Array.from(players, (p) => p.value));
    assert.ok(Math.abs(want - fast) < 1e-9);
    for (const s of got.starters) if (s.player) assert.ok(s.player.positions.some((x) => (SLOT_ELIGIBILITY[s.slot]).includes(x)));
  }
});

test('gamma sampler hits its mean and sd', () => {
  const r = rng(5); let s = 0, q = 0; const n = 60000;
  for (let i = 0; i < n; i++) { const x = gammaMeanSd(r, 12, 7); s += x; q += x * x; }
  assert.ok(Math.abs(s / n - 12) < 0.15); assert.ok(Math.abs(Math.sqrt(q / n - (s / n) ** 2) - 7) < 0.15);
});

test('every preset builds a legal league with one owner per asset, reproducibly', () => {
  for (const key of Object.keys(PRESETS)) for (const seed of [1, 2, 3]) {
    const L = makeLeague(key, { seed });
    assert.deepEqual(validateLeague(L), [], key);
    for (const t of L.teams) assert.deepEqual(optimalLineup(t.players.map((x) => L.universe.byId.get(x)), startingSlots(L.league), (p) => p.ppg).unfilled, [], `${key} ${t.name}`);
    assert.deepEqual(L.teams.map((t) => t.players), makeLeague(key, { seed }).teams.map((t) => t.players));
  }
});

test('TE premium is added exactly once and only to tight ends', () => {
  const te = { pos: 'TE', ppg: 10, recPerGame: 5 }, wr = { pos: 'WR', ppg: 10, recPerGame: 5 };
  assert.equal(leaguePpg(te, PRESETS.dynastySfTep), 12.5); assert.equal(leaguePpg(te, PRESETS.dynastySfDeep), 10); assert.equal(leaguePpg(wr, PRESETS.dynastySfTep), 10);
});

test('no synthetic name is a real player (runs only where the local id file exists)', (t) => {
  const f = `${process.env.FFCC_DATA || '/home/claude/data'}/dp/db_playerids.csv`;
  if (!existsSync(f)) return t.skip('no local id file');
  const txt = readFileSync(f, 'utf8').toLowerCase();
  for (const p of makeUniverse({ seed: 1 }).players) if (p.pos !== 'DEF') assert.ok(!txt.includes(p.name.toLowerCase()), p.name);
});
