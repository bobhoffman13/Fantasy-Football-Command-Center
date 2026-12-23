// Adversarial cases for the valuation engine. Controlled synthetic leagues: every team starts from the same average roster,
// so each test changes exactly one thing. Synthetic behaviour checks, not evidence about real football.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, picksFromParams } from './engine.mjs';
import { aging, picks, engineFor } from './params.mjs';
import { PRESETS } from '../shared/js/league.mjs';
import { makeLeague } from '../shared/js/fixtures.mjs';
import { randomTrades } from './bench/trades.mjs';

const SHAPE = { QB: [17.5, 14.5], RB: [14, 11.5, 8.5, 7, 5], WR: [14, 12, 10.5, 9, 7.5, 6], TE: [9.5, 6] }, SD = { QB: 7.2, RB: 6.8, WR: 6.6, TE: 5.5 };
let n = 0;
const mk = (pos, ppg, o = {}) => ({ id: o.id ?? `x${n++}`, name: 'Test Player', pos, positions: [pos], team: 'TST', bye: o.bye ?? 5 + (n % 10), age: o.age ?? 25, exp: 3, ppg, recPerGame: o.rec ?? (pos === 'QB' ? 0 : pos === 'RB' ? ppg * 0.22 : ppg * 0.46), sdWeek: SD[pos], seasonSd: 2.8, pActive: o.avail ?? 0.85, market: { superflex: o.price ?? Math.max(20, Math.round(420 * Math.max(0.1, ppg - 5))), oneQb: o.price ?? Math.max(20, Math.round(420 * Math.max(0.1, ppg - (pos === 'QB' ? 12 : 5)))) } });
// edit(teams) may push or replace players before the engine is built. boost[i] adds points per game to every starter of team i.
function world({ preset = 'dynastySfTep', edit = () => {}, boost = {}, bench = null, sims = 2500 } = {}) {
  n = 0; const league = structuredClone(PRESETS[preset]); if (bench !== null) league.roster_positions = league.roster_positions.filter((s) => s !== 'BN').concat(Array(bench).fill('BN'));
  const rosters = Array.from({ length: league.total_rosters }, (_, t) => Object.entries(SHAPE).flatMap(([pos, v]) => v.map((x) => mk(pos, x + (boost[t + 1] ?? 0))))), free = ['QB', 'RB', 'WR', 'TE'].flatMap((pos) => [0, 1, 2, 3].map((i) => mk(pos, { QB: 9, RB: 4.5, WR: 4.8, TE: 4 }[pos] - i * 0.3, { price: 15 })));
  edit(rosters); const players = [...rosters.flat(), ...free], byId = new Map(players.map((p) => [p.id, p]));
  const teams = rosters.map((r, i) => ({ rosterId: i + 1, players: r.map((p) => p.id), taxi: [], reserve: [], picks: [], strength: 100 + (boost[i + 1] ?? 0) * 9 })), season = 2027;
  const engine = createEngine({ league, universe: { players, byId }, teams, freeAgents: free.map((p) => p.id), aging, sims, seed: 3, pickValue: picks ? picksFromParams(picks, { league, teams, season }) : (k) => ({ price: 3000 / k.round, expected: 3300 / k.round, sd: 1500 }) });
  return { engine, league, teams, byId };
}

test('1. several mediocre players for one elite: equal price, worse lineup, and the pieces are worth less together than apart', () => {
  const elite = mk('WR', 20, { id: 'elite', price: 7500 }), parts = [mk('WR', 10.6, { id: 'm1', price: 2500, bye: 6 }), mk('RB', 10.2, { id: 'm2', price: 2500, bye: 8 }), mk('WR', 10.4, { id: 'm3', price: 2500, bye: 9 })];
  const { engine } = world({ edit: (r) => { r[0].push(elite); r[1].push(...parts); } });
  const t = engine.trade({ a: 1, b: 2, aGives: ['elite'], bGives: ['m1', 'm2', 'm3'] });
  assert.ok(Math.abs(t[1].market.value) < 120, 'price says even'); assert.ok(t[1].utility.lineupPerWeek < -2, `lineup ${t[1].utility.lineupPerWeek}`); assert.ok(t[1].utility.title < 0 && t[2].utility.title > 0);
  const joint = engine.evaluate(['m1', 'm2', 'm3'], 3).utility.lineupPerWeek, apart = ['m1', 'm2', 'm3'].reduce((s, id) => s + engine.evaluate(id, 3).utility.lineupPerWeek, 0); assert.ok(joint < apart - 0.3, `${joint} vs ${apart}`);
});

test('1b. lineup value of a package never exceeds the sum of its parts (random leagues, no roster limit in play)', () => {
  const L = makeLeague('dynastySfDeep', { seed: 6 }); L.league.roster_positions = L.league.roster_positions.concat(Array(10).fill('BN')); const e = engineFor(L, { sims: 50 });
  for (let k = 0; k < 40; k++) { const t = L.teams[k % 12], o = L.teams[(k + 5) % 12], ids = [o.players[k % 9], o.players[(k + 4) % 9 + 9], o.players[(k + 2) % 7 + 1]].filter((x, i, a) => a.indexOf(x) === i); const v = (x) => e.evaluate(x, t.rosterId, { method: 'linear' }).utility.lineupPerWeek; assert.ok(v(ids) <= ids.reduce((s, x) => s + v(x), 0) + 1e-9); }
});

test('2. excess quarterbacks in Superflex: same price for everyone, but the fourth starter is worth a fraction of the second', () => {
  const star = mk('QB', 19, { id: 'star', price: 6000 }), { engine } = world({ edit: (r) => { r[0].splice(1, 1); r[1].push(mk('QB', 18.5), mk('QB', 18)); r[5].push(star); } });
  const thin = engine.evaluate('star', 1), rich = engine.evaluate('star', 2); assert.equal(thin.market.value, rich.market.value); assert.equal(thin.production.points, rich.production.points);
  assert.ok(rich.utility.lineupPerWeek < 0.35 * thin.utility.lineupPerWeek, `${rich.utility.lineupPerWeek} vs ${thin.utility.lineupPerWeek}`); assert.ok(rich.utility.title < thin.utility.title);
});

test('3. TE premium: added once, never added to the price, and a projection that already contains it is visibly inflated', () => {
  const te = (o) => mk('TE', 12, { id: 'te', rec: 5.5, price: 4000, ...o }), a = world({ edit: (r) => r[0].push(te()) }), b = world({ preset: 'dynastySfDeep', edit: (r) => r[0].push(te()) }), va = a.engine.evaluate('te', 1), vb = b.engine.evaluate('te', 1);
  assert.equal(va.production.ppg, 12 + 0.5 * 5.5); assert.equal(vb.production.ppg, 12); assert.equal(va.market.value, vb.market.value);
  a.byId.get('te').ppg = 14.75; const vd = createLike(a).evaluate('te', 1); assert.ok(vd.production.aboveReplacement > 1.25 * va.production.aboveReplacement && vd.utility.lineupPerWeek > va.utility.lineupPerWeek + 1.5, 'double counting must show');
  // in a full league the bonus raises a good tight end by about the bonus itself, less what the next tight end gains
  const L = makeLeague('dynastySfTep', { seed: 5 }), on = engineFor(L, { sims: 50 }); L.league.scoring_settings.bonus_rec_te = 0; const off = engineFor(L, { sims: 50 }), top = L.universe.players.filter((p) => p.pos === 'TE').sort((x, y) => y.ppg - x.ppg).slice(0, 10);
  const sum = (f) => top.reduce((s, p) => s + f(p), 0), net = sum((p) => p.ppg + 0.5 * p.recPerGame - on.replacement.TE - (p.ppg - off.replacement.TE)), gross = sum((p) => 0.5 * p.recPerGame); assert.ok(net > 0.4 * gross && net < 1.1 * gross, `${net} of ${gross}`);
});
const createLike = (w) => createEngine({ league: w.league, universe: { players: [...w.byId.values()], byId: w.byId }, teams: w.teams, freeAgents: [...w.byId.keys()].filter((id) => !w.teams.some((t) => t.players.includes(id))), aging, sims: 300, seed: 3 });

test('4. contender versus rebuilder: price, points and long-term value are the same, title gain is not', () => {
  const vet = mk('RB', 18, { id: 'vet', age: 29, price: 3000 }), kid = mk('WR', 8, { id: 'kid', age: 21, price: 3000 }), { engine } = world({ boost: { 1: 1.2, 2: -2.2 }, edit: (r) => { r[1].push(vet); r[0].push(kid); } });
  const c = engine.evaluate('vet', 1), base = engine.baseline(); assert.ok(base[1].title > 0.12 && base[2].title < 0.02);
  const t = engine.trade({ a: 1, b: 2, aGives: ['kid'], bGives: ['vet'] }); assert.ok(Math.abs(t[1].market.value) < 60); assert.ok(t[1].utility.title > 0.03, `contender ${t[1].utility.title}`); assert.ok(Math.abs(t[2].utility.title) < 0.02, `rebuilder ${t[2].utility.title}`);
  assert.ok(t[2].longTerm.price12 > 500 && t[1].longTerm.price12 < -500, 'the rebuilder gains what the contender gives up'); assert.equal(c.market.value, 3000);
});

test('5. ageing elite veterans: same points and utility today, much less left tomorrow', () => {
  for (const [pos, young, old] of [['RB', 22, 29], ['WR', 23, 31], ['TE', 23, 32], ['QB', 24, 37]]) {
    const y = mk(pos, 19, { id: 'young', age: young, price: 5000, bye: 7 }), o = mk(pos, 19, { id: 'old', age: old, price: 5000, bye: 7 }), { engine } = world({ sims: 400, edit: (r) => { r[4].push(y); r[5].push(o); } }), a = engine.evaluate('young', 1), b = engine.evaluate('old', 1);
    assert.equal(a.production.points, b.production.points); assert.equal(a.utility.title, b.utility.title); assert.ok(b.longTerm.price12 < 0.85 * a.longTerm.price12, `${pos} price ${b.longTerm.price12} vs ${a.longTerm.price12}`); assert.ok(b.longTerm.futureAboveReplacement < 0.85 * a.longTerm.futureAboveReplacement, `${pos} future`);
  }
});

test('6. unknown future pick slots: a spread, not a guess, and never a change to this season', () => {
  const { engine, league, teams } = world({ boost: { 1: 2, 2: -2 }, sims: 200 }), pv = picksFromParams(picks, { league, teams, season: 2027 }), mkp = (o) => ({ season: 2027, round: 1, origRosterId: 1, ownerRosterId: 1, ...o });
  const good = pv(mkp({ origRosterId: 1 })), bad = pv(mkp({ origRosterId: 2 })), known = pv(mkp({ slot: 1 })), last = pv(mkp({ slot: 12 })); assert.ok(bad.price > 1.3 * good.price, 'a weak team\'s first is worth more'); assert.ok(known.price > bad.price && good.price > last.price, 'unknown slots stay inside the range of the round');
  const far = [1, 2].map((o) => pv(mkp({ season: 2029, origRosterId: o }))); assert.ok(Math.abs(far[0].price / far[1].price - 1) < 1e-9, 'two years out nobody knows the order'); assert.ok(far[0].sd / far[0].price > known.sd / known.price, 'more uncertain'); assert.ok(far[0].price < bad.price);
  assert.ok(known.price12 / known.price > 1 && known.price12 / known.price < 1.6, 'a used pick grows like recent classes'); assert.ok(Math.abs(far[0].price12 / far[0].price - 1 / 0.85) < 0.08 && known.expected !== known.price12, 'a later pick only comes a year closer');
  const v = engine.evaluate(mkp(), 1); assert.equal(v.utility.title, 0); assert.equal(v.production.points, 0); assert.ok(v.market.value > 0 && v.longTerm.price12 > 0);
});

test('7. shallow versus deep rosters: the same depth package helps less when it forces cuts of useful players', () => {
  const parts = () => [mk('WR', 11, { id: 'p1', price: 2000, bye: 7 }), mk('RB', 11, { id: 'p2', price: 2000, bye: 9 }), mk('TE', 9.5, { id: 'p3', price: 1500, bye: 11 })], go = (bench) => { const { engine } = world({ bench, sims: 400, edit: (r) => r[4].push(...parts()) }); return engine.evaluate(['p1', 'p2', 'p3'], 1); };
  const deep = go(15), shallow = go(5); assert.equal(deep.utility.cuts.length, 0); assert.equal(shallow.utility.cuts.length, 3); assert.ok(shallow.utility.lineupPerWeek <= deep.utility.lineupPerWeek + 1e-9);
});

test('8. packages that force valuable cuts: the cut is chosen, reported and charged', () => {
  const { engine, byId } = world({ bench: 5, sims: 400, edit: (r) => { r[0] = r[0].map((p) => ({ ...p, market: { superflex: Math.max(900, p.market.superflex), oneQb: 900 } })); r[0].push(mk('WR', 17, { id: 'big', price: 6000 })); r[0].splice(4, 1); r[1].push(mk('WR', 11, { id: 'a', price: 2000 }), mk('RB', 11, { id: 'b', price: 2000 }), mk('WR', 10, { id: 'c', price: 2000 })); r[1].splice(4, 3); } });
  const t = engine.trade({ a: 1, b: 2, aGives: ['big'], bGives: ['a', 'b', 'c'] }), cuts = t[1].utility.cuts; assert.equal(cuts.length, 2); const lost = cuts.reduce((s, id) => s + byId.get(id).market.superflex, 0); assert.ok(lost >= 1800); assert.ok(Math.abs(t[1].market.value - (6000 - 6000 - lost)) < 1e-6, 'equal price on paper, minus the players dropped'); assert.equal(t[2].utility.cuts.length, 0);
});

test('9. nobody gains from nothing: price nets of the two sides cancel except for cuts and pickups; title odds always sum to one', () => {
  const L = makeLeague('dynastySfTep', { seed: 9 }), e = engineFor(L, { sims: 200 }); for (const t of randomTrades(L, 24, { seed: 9 })) { const r = e.trade(t, { method: 'linear' }), P = (l) => l.reduce((s, id) => s + L.universe.byId.get(id).market.superflex, 0), adj = [t.a, t.b].reduce((s, id) => s + P(r[id].utility.pickups) - P(r[id].utility.cuts), 0); assert.ok(Math.abs(r[t.a].market.value + r[t.b].market.value - adj) < 1e-6); }
  assert.ok(Math.abs(Object.values(e.baseline()).reduce((s, x) => s + x.title, 0) - 1) < 1e-9);
});
