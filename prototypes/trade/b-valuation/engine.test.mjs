import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lineupModel, cdf, seasonSimulator, roundRobin, sideValue, MARKET } from './engine.mjs';
import { engineFor } from './params.mjs';
import { counterexample } from './scalar.mjs';
import { optimalLineup } from '../../../test/shared/js/lineup.mjs';
import { PRESETS, startingSlots, activeRosterLimit } from '../../../test/shared/js/league.mjs';
import { makeLeague } from '../../../test/shared/js/fixtures.mjs';
import { rng } from '../../../test/shared/js/prng.mjs';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m ?? ''} ${a} vs ${b}`), flat = (s, m, sd = 24, ssd = 8) => ({ mean: Array(s.weeks).fill(m), sdWeek: Array(s.weeks).fill(sd), sdSeason: Array(s.weeks).fill(ssd) });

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

test('season simulator: odds add up, stronger teams win more, equal teams get equal odds, any play-off size', () => {
  for (const P of [2, 4, 5, 6, 7, 8]) for (const type of [0, 1, 2]) {
    const league = { settings: { playoff_week_start: 15, playoff_teams: P, playoff_round_type: type } }, s = seasonSimulator({ league, nTeams: 12, sims: 400, seed: 2 }), o = s.run(Array.from({ length: 12 }, (_, i) => flat(s, 105 + i)));
    near(o.reduce((a, x) => a + x.title, 0), 1, 1e-9, `title ${P}`); near(o.reduce((a, x) => a + x.playoffs, 0), P, 1e-9); near(o.reduce((a, x) => a + x.wins, 0), 84, 1e-9); assert.ok(o[11].title > o[0].title);
  }
  const s = seasonSimulator({ league: PRESETS.dynastySfTep, nTeams: 12, sims: 20000, seed: 5 }); for (const x of s.run(Array.from({ length: 12 }, () => flat(s, 110)))) near(x.title, 1 / 12, 0.006); near(cdf(1.96), 0.975, 1e-4);
});

test('exact bracket agrees with the textbook answer for four teams, and running twice gives the same bits', () => {
  const league = { settings: { playoff_week_start: 1, playoff_teams: 4 } }, s = seasonSimulator({ league, nTeams: 4, sims: 1, records: [4, 3, 2, 1] }), m = [120, 110, 100, 90], st = m.map((x) => flat(s, x, 20, 0)), w = (a, b) => cdf((m[a] - m[b]) / Math.sqrt(800)), o = s.run(st);
  near(o[0].title, w(0, 3) * (w(1, 2) * w(0, 1) + w(2, 1) * w(0, 2)), 1e-9); near(o[3].title, w(3, 0) * (w(1, 2) * w(3, 1) + w(2, 1) * w(3, 2)), 1e-9); assert.deepEqual(s.run(st), o);
});

test('schedule: everybody plays once a week, also with an odd number of teams', () => {
  for (const n of [8, 10, 11, 12, 14]) { const w = roundRobin(n, 2 * n, rng(1)); for (const opp of w) { const rest = [...opp].filter((x, i) => x === i).length; assert.equal(rest, n % 2); [...opp].forEach((x, i) => assert.equal(opp[x], i)); } }
});

for (const key of Object.keys(PRESETS)) test(`${key}: legal rosters, no-op trades change nothing, four quantities stay separate`, () => {
  const L = makeLeague(key, { seed: 4 }), e = engineFor(L, { sims: 300 }), [t1, t2] = L.teams, top = (t, i) => t.players.map((x) => L.universe.byId.get(x)).sort((a, b) => b.ppg - a.ppg)[i].id;
  const same = e.trade({ a: 1, b: 2, aGives: [], bGives: [] }); for (const id of [1, 2]) { assert.equal(same[id].utility.title, 0); assert.equal(same[id].market.value, 0); }
  const r = e.trade({ a: 1, b: 2, aGives: [top(t1, 0), top(t1, 5), top(t1, 7)], bGives: [top(t2, 0)] }); assert.deepEqual(Object.keys(r[1]).sort(), ['longTerm', 'market', 'production', 'utility']);
  for (const t of [t1, t2]) { const a = e.rosterAfter(t.rosterId, t === t1 ? { add: [top(t2, 0)], drop: [top(t1, 0), top(t1, 5), top(t1, 7)] } : { add: [top(t1, 0), top(t1, 5), top(t1, 7)], drop: [top(t2, 0)] }); assert.ok(a.ids.length <= activeRosterLimit(L.league)); assert.equal(new Set(a.ids).size, a.ids.length); }
  const v = e.evaluate(top(t2, 0), 1); assert.ok(v.utility.lineupPerWeek > 0 && v.market.value > 0 && v.production.points > 0 && v.market.low < v.market.value && v.market.high > v.market.value); assert.equal(v.total, undefined);
  assert.deepEqual(engineFor(L, { sims: 300 }).trade({ a: 1, b: 2, aGives: [top(t1, 0)], bGives: [top(t2, 1)] }), engineFor(L, { sims: 300 }).trade({ a: 1, b: 2, aGives: [top(t1, 0)], bGives: [top(t2, 1)] })); assert.ok(startingSlots(L.league).length > 0);
});

test('above the roster limit: judged like the same team after the cuts that are due anyway', () => {
  const L = makeLeague('dynastySfTep', { seed: 4 }), limit = activeRosterLimit(L.league), t1 = L.teams[0], active = (t) => t.players.filter((id) => !t.taxi.includes(id) && !t.reserve.includes(id));
  while (active(t1).length < limit + 3) t1.players.push(L.freeAgents.pop()); const e = engineFor(L, { sims: 300 }), due = e.due(1); assert.equal(due.length, 3); assert.deepEqual(e.due(2), []);
  const cut = { ...L, teams: L.teams.map((t) => (t === t1 ? { ...t, players: t.players.filter((id) => !due.includes(id)) } : t)) }, f = engineFor(cut, { sims: 300 }); // the same league, cuts already made
  assert.deepEqual(e.baseline(), f.baseline(), 'the same title chances before any trade');
  // receivers only, so that the bench needs the same positions before and after
  const val = (id) => e.evaluate(id, 3).market.value, wr = (t) => active(t).filter((id) => L.universe.byId.get(id).pos === 'WR' && !due.includes(id)).sort((a, b) => val(b) - val(a)), [A, B, C] = wr(t1), [X, Y, Z] = wr(L.teams[1]);
  const go = (engine, gives, gets) => engine.trade({ a: 1, b: 2, aGives: gives, bGives: gets })[1], extra = (x) => [x.utility.cuts.length, x.utility.saved.length, x.utility.spare.length, x.utility.pickups.length];
  const one = go(e, [A], [X]), same = go(f, [A], [X]); assert.deepEqual(extra(one), [0, 0, 0, 0], 'one for one costs no additional player');
  for (const k of ['lineupPerWeek', 'wins', 'playoffs', 'title']) near(one.utility[k], same.utility[k], 1e-12, k); near(one.market.value, same.market.value, 1e-9); near(one.longTerm.price12, same.longTerm.price12, 0.01 * val(A), 'next year');
  const spare = go(e, [A, due[0]], [X]); assert.deepEqual(spare.utility.spare, [due[0]]); for (const [x, y] of [[spare.market.value, one.market.value], [spare.longTerm.price12, one.longTerm.price12], [spare.utility.lineupPerWeek, one.utility.lineupPerWeek]]) near(x, y, 1e-9, 'a player who has to go anyway costs nothing');
  const two = go(e, [B, C], [X]); assert.deepEqual(extra(two), [0, 1, 0, 0]); near(two.market.value, val(X) - val(B) - val(C) + val(two.utility.saved[0]), 1e-9, 'two for one saves a player');
  const more = go(e, [A], [Y, Z]); assert.deepEqual(extra(more), [1, 0, 0, 0]); near(more.market.value, val(Y) + val(Z) - val(A) - val(more.utility.cuts[0]), 1e-9, 'one for two costs one more');
});

test('learning during the season never lowers a lineup and leaves a no-op trade at zero', () => {
  const L = makeLeague('dynastySfTep', { seed: 2 }), a = engineFor(L, { sims: 100 }).baseline(), g = engineFor(L, { sims: 100, learning: 12 }), b = g.baseline(); for (const id of Object.keys(a)) assert.ok(b[id].lineup > a[id].lineup); assert.equal(g.trade({ a: 1, b: 2 })[1].utility.lineupPerWeek, 0);
});

test('package rules: known answers, and the market model can be replaced', () => {
  near(sideValue([3000, 2000], [5000], { kind: 'flatTax', value: 0.1 }), 4500, 1e-9); near(sideValue([3000, 2000], [5000], { kind: 'rosterSpot', value: 300 }), 4700, 1e-9); near(sideValue([3000, 4000], [5000], { kind: 'power', value: 2 }), 5000, 1e-9); near(sideValue([5000], [3000, 2000], { kind: 'bestAsset', value: 0.2 }), 6000, 1e-9); assert.equal(sideValue([1, 2], [3]), 3);
  const L = makeLeague('dynastySfTep', { seed: 2 }), id = L.teams[0].players[0], x = engineFor(L, { sims: 50 }).evaluate(id, 2).market.value, y = engineFor(L, { sims: 50, market: { ...MARKET, label: 'test', curve: (v) => v / 2 } }).evaluate(id, 2).market; near(y.value, x / 2, 1e-9); assert.equal(y.source, 'test');
});

test('reality option: only the stated share of a predicted change arrives, for the exact and the quick method', () => {
  const L = makeLeague('dynastySfTep', { seed: 2 }), [t1, t2] = L.teams, m = { a: 1, b: 2, aGives: [t1.players[0], t1.players[1]], bGives: [t2.players[0]] }, full = engineFor(L, { sims: 200 }), part = engineFor(L, { sims: 200, reality: 0.8 });
  for (const method of ['season', 'linear']) for (const id of [1, 2]) { const x = full.trade(m, { method })[id].utility, y = part.trade(m, { method })[id].utility; near(y.lineupPerWeek, 0.8 * x.lineupPerWeek, 1e-9); assert.ok(Math.abs(y.title) <= Math.abs(x.title) + 1e-12); }
  assert.deepEqual(part.baseline(), full.baseline());
});

test('picks follow the same price curve as players', () => {
  const L = makeLeague('dynastySfTep', { seed: 2 }), pick = { season: L.season + 1, round: 1, origRosterId: 3 }, v = (curve) => engineFor(L, { sims: 50, market: { ...MARKET, curve } }).evaluate(pick, 2);
  const x = v((p) => p), y = v((p) => p ** 1.2 / 5); near(y.market.value, x.market.value ** 1.2 / 5, 1e-6); near(y.longTerm.price12, x.longTerm.price12 ** 1.2 / 5, 1e-6);
});
test('a paper gain shrinks in the long-term view, for both sides and in both directions; ageing does not', () => {
  const L = makeLeague('dynastySfTep', { seed: 2 }), [t1, t2] = L.teams, m = { a: 1, b: 2, aGives: [t1.players[2]], bGives: [t2.players[1]] }, full = engineFor(L, { sims: 50, market: { ...MARKET, lasting: [1, 1] } }).trade(m), part = engineFor(L, { sims: 50 }).trade(m);
  for (const id of [1, 2]) { const paper = full[id].market.received - full[id].market.given; near(part[id].longTerm.price12, full[id].longTerm.price12 - 0.53 * paper, 1e-6); near(part[id].longTerm.price24, full[id].longTerm.price24 - 0.66 * paper, 1e-6); }
  near(part[1].longTerm.price12, -part[2].longTerm.price12, 1e-6);
});
test('one score cannot judge both sides: the counterexample holds', () => {
  const c = counterexample(); assert.ok(c.title.A[1] - c.title.A[0] > 0.2 && c.title.B[1] - c.title.B[0] > 0.2); assert.equal(c.priceScore.A, -c.priceScore.B);
});

test('the engine runs in a browser: no Node modules, no file access', () => { const s = readFileSync(new URL('engine.mjs', import.meta.url), 'utf8'); assert.ok(!/from 'node:|require\(|process\./.test(s)); });

// --- after the software review and the adapter ---
test('after the first play-off week the engine refuses instead of letting beaten teams play again; points so far break ties', () => {
  const L = makeLeague('dynastySfTep', { seed: 4 }), start = L.league.settings.playoff_week_start; assert.throws(() => engineFor(L, { week: start + 1, sims: 50 }), /play-offs/);
  const same = { ...L, teams: L.teams.map((t, i) => ({ ...t, record: { wins: 7, losses: 7, ties: 0 }, pointsFor: 1500 + 10 * i })) }, odds = Object.values(engineFor(same, { week: start, sims: 200 }).baseline()).map((o) => Math.round(o.playoffs)); // the regular season is over: seeds follow from the points
  assert.deepEqual(odds, L.teams.map((_, i) => (i >= L.teams.length - L.league.settings.playoff_teams ? 1 : 0)));
  const tie = { ...L, teams: L.teams.map((t, i) => ({ ...t, record: { wins: 7, losses: 6, ties: i === 0 ? 1 : 0 }, pointsFor: 1500 })) }; assert.equal(engineFor(tie, { week: start, sims: 50 }).baseline()[1].playoffs, 1, 'a tie counts half a win');
});
test('a used pick is worth nothing, and an open one of this season comes first', () => {
  const L = makeLeague('dynastySfTep', { seed: 4 }), at = (l) => engineFor(l, { sims: 50 }), v = (e, y) => e.evaluate({ season: y, round: 1, origRosterId: 3 }, 1, { method: 'linear' }).market.value, open = at(L), done = at({ ...L, teams: L.teams.map((t) => ({ ...t, picks: t.picks.filter((p) => p.season > L.season) })) });
  assert.ok(v(open, L.season) > 1.3 * v(open, L.season + 1)); assert.equal(v(done, L.season), 0); assert.ok(v(done, L.season + 1) > 1.3 * v(open, L.season + 1)); assert.equal(v(done, String(L.season)), 0);
});
