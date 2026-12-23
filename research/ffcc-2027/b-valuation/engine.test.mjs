import test from 'node:test';
import assert from 'node:assert/strict';
import { lineupModel, cdf, seasonSimulator } from './engine.mjs';
import { engineFor } from './params.mjs';
import { optimalLineup } from '../shared/js/lineup.mjs';
import { PRESETS, startingSlots, activeRosterLimit } from '../shared/js/league.mjs';
import { makeLeague } from '../shared/js/fixtures.mjs';
import { rng } from '../shared/js/prng.mjs';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m ?? ''} ${a} vs ${b}`);

test('expected optimal lineup equals full enumeration of who is available, for random slots and multi-position players', () => {
  const r = rng(3), all = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'REC_FLEX', 'WRRB_FLEX'], any = (a) => a[Math.floor(r() * a.length)];
  for (let k = 0; k < 40; k++) {
    const slots = Array.from({ length: 2 + Math.floor(r() * 6) }, () => any(all));
    const players = Array.from({ length: 4 + Math.floor(r() * 6) }, (_, id) => { const pos = any(['QB', 'RB', 'WR', 'TE']); return { id, pos, positions: r() < 0.2 ? [...new Set([pos, any(['RB', 'WR', 'TE'])])] : [pos], v: 3 + 18 * r(), avail: 0.5 + 0.5 * r(), sd: 0, ssd: 0 }; });
    const m = lineupModel(slots, players.map((p) => p.positions)), got = m.moments(players.map((p) => ({ ...p, ...m.place(p.positions) })).sort((a, b) => b.v - a.v)); let mean = 0, sq = 0;
    for (let s = 0; s < 1 << players.length; s++) { let pr = 1; const on = players.filter((p, i) => { const y = s >> i & 1; pr *= y ? p.avail : 1 - p.avail; return y; }), t = optimalLineup(on, slots, (p) => p.v).total; mean += pr * t; sq += pr * t * t; }
    near(mean, got.mean, 1e-9); near(Math.sqrt(Math.max(0, sq - mean * mean)), got.sdWeek, 1e-6);
  }
});

test('season simulator: odds add up and stronger teams win more', () => {
  const s = seasonSimulator({ league: PRESETS.dynastySfTep, nTeams: 12, sims: 600, seed: 2 }), flat = (m) => ({ mean: Array(s.weeks).fill(m), sdWeek: Array(s.weeks).fill(24), sdSeason: Array(s.weeks).fill(8) });
  const o = s.run(Array.from({ length: 12 }, (_, i) => flat(105 + i))); near(o.reduce((a, x) => a + x.title, 0), 1, 1e-9); near(o.reduce((a, x) => a + x.playoffs, 0), 6, 1e-9); near(o.reduce((a, x) => a + x.wins, 0), 84, 1e-9); assert.ok(o[11].title > o[0].title);
  near(cdf(1.96), 0.975, 1e-4);
});

for (const key of Object.keys(PRESETS)) test(`${key}: legal rosters, no-op trades change nothing, four quantities stay separate`, () => {
  const L = makeLeague(key, { seed: 4 }), e = engineFor(L, { sims: 300 }), [t1, t2] = L.teams, top = (t, i) => t.players.map((x) => L.universe.byId.get(x)).sort((a, b) => b.ppg - a.ppg)[i].id;
  const same = e.trade({ a: 1, b: 2, aGives: [], bGives: [] }); for (const id of [1, 2]) { assert.equal(same[id].utility.title, 0); assert.equal(same[id].market.value, 0); }
  const r = e.trade({ a: 1, b: 2, aGives: [top(t1, 0), top(t1, 5), top(t1, 7)], bGives: [top(t2, 0)] }); assert.deepEqual(Object.keys(r[1]).sort(), ['longTerm', 'market', 'production', 'utility']);
  for (const t of [t1, t2]) { const a = e.rosterAfter(t.rosterId, t === t1 ? { add: [top(t2, 0)], drop: [top(t1, 0), top(t1, 5), top(t1, 7)] } : { add: [top(t1, 0), top(t1, 5), top(t1, 7)], drop: [top(t2, 0)] }); assert.ok(a.ids.length <= activeRosterLimit(L.league)); assert.equal(new Set(a.ids).size, a.ids.length); }
  const v = e.evaluate(top(t2, 0), 1); assert.ok(v.utility.lineupPerWeek > 0 && v.market.value > 0 && v.production.points > 0); assert.equal(v.total, undefined);
  assert.ok(startingSlots(L.league).length > 0);
});

test('exported line-up inputs reproduce the engine: entry, wire, playable', () => {
  const L = makeLeague('dynastySfTep', { seed: 2 }), e = engineFor(L, { sims: 50 }), ids = e.playable(3), list = ids.map(e.entry).concat(e.wire).sort((a, b) => b.v - a.v);
  near(e.model.moments(list).mean, Math.max(...e.weekly(ids).mean), 1e-9); assert.equal(e.playable(3).some((id) => L.teams[2].taxi.includes(id)), false);
});
