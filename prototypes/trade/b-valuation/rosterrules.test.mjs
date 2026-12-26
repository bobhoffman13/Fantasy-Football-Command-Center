// Injured reserve and taxi: who counts, who may stand where, who must be cut. Invented leagues only (fixtures.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLeague } from '../../../test/shared/js/fixtures.mjs';
import { activeRosterLimit } from '../../../test/shared/js/league.mjs';
import { engineFor } from './params.mjs';
import { irEligible, taxiEligible } from './rules.mjs';

const base = () => makeLeague('dynastySfTep', { seed: 5 });
// A copy of the league where team 1's best active player stands on injured reserve with the given mark and chance to play.
function withIR(mark = 'IR', pActive = 0.5, settings = {}) {
  const L = base(), t = L.teams[0], best = t.players.filter((id) => !t.taxi.includes(id) && !t.reserve.includes(id)).map((id) => L.universe.byId.get(id)).sort((a, b) => b.ppg - a.ppg)[0];
  const players = L.universe.players.map((p) => (p.id === best.id ? { ...p, status: mark, pActive } : p));
  const universe = { ...L.universe, players, byId: new Map(players.map((p) => [p.id, p])) };
  const teams = L.teams.map((x, i) => (i ? x : { ...x, reserve: [...x.reserve, best.id] }));
  return { L: { ...L, universe, teams, league: { ...L.league, settings: { ...L.league.settings, ...settings } } }, star: best.id };
}
const lineup = (E, id, move) => E.utility({ [id]: move }, { method: 'linear' })[id];

test('offseason: giving away a star who stands on injured reserve costs the giver, as much as if he stood on the active list', () => {
  const { L, star } = withIR('IR', 0.5), flat = { ...L, teams: L.teams.map((t) => ({ ...t, reserve: [] })) };
  const a = engineFor(L, { sims: 100, offseason: true }), b = engineFor(flat, { sims: 100, offseason: true });
  const cost = lineup(a, 1, { add: [], drop: [star] }).lineupPerWeek, ref = lineup(b, 1, { add: [], drop: [star] }).lineupPerWeek;
  assert.ok(cost < -0.3, `the giver loses points a week: ${cost}`); assert.ok(Math.abs(cost - ref) < 1e-9, 'same cost with or without the reserve list');
  assert.ok(a.playable(L.teams[0]).includes(star) && a.activeOf(L.teams[0]).includes(star), 'every reserve player is active again in the offseason');
});
test('in season: injured reserve is valued the same for the giver and the taker, outside the roster limit', () => {
  const { L, star } = withIR('IR', 0.6), without = { ...L, teams: L.teams.map((t, i) => (i ? t : { ...t, players: t.players.filter((x) => x !== star), reserve: t.reserve.filter((x) => x !== star) })) };
  const A = engineFor(L, { sims: 100 }), B = engineFor(without, { sims: 100 });
  const gives = lineup(A, 1, { add: [], drop: [star] }), gets = lineup(B, 1, { add: [star], drop: [] });
  assert.ok(gives.lineupPerWeek < -0.2, 'giving him away costs the giver something'); assert.ok(Math.abs(gives.lineupPerWeek + gets.lineupPerWeek) < 1e-9, `giver ${gives.lineupPerWeek}, taker ${gets.lineupPerWeek}`);
  assert.deepEqual(gives.cuts, []); assert.deepEqual(gets.cuts, [], 'he goes on injured reserve, so nobody is cut'); assert.deepEqual(gets.reserve, [star]);
  assert.ok(!A.activeOf(L.teams[0]).includes(star) && A.playable(L.teams[0]).includes(star));
});
test('a player who has no chance to play is worth nothing to either side in season', () => {
  const { L, star } = withIR('IR', 0), without = { ...L, teams: L.teams.map((t, i) => (i ? t : { ...t, players: t.players.filter((x) => x !== star), reserve: [] })) };
  assert.ok(Math.abs(lineup(engineFor(L, { sims: 100 }), 1, { drop: [star] }).lineupPerWeek) < 1e-9); assert.ok(Math.abs(lineup(engineFor(without, { sims: 100 }), 1, { add: [star] }).lineupPerWeek) < 1e-9);
});

test('which injury marks may go on injured reserve follows the league flags', () => {
  const lg = (s) => ({ settings: s }), p = (status) => ({ status });
  assert.ok(irEligible(p('IR'), lg({}))); assert.ok(irEligible(p('PUP'), lg({}))); assert.ok(!irEligible(p('Questionable'), lg({ reserve_allow_out: 1 }))); assert.ok(!irEligible(p(null), lg({})));
  for (const [mark, flag] of [['Out', 'reserve_allow_out'], ['Doubtful', 'reserve_allow_doubtful'], ['Sus', 'reserve_allow_sus'], ['NA', 'reserve_allow_na'], ['DNR', 'reserve_allow_dnr'], ['COV', 'reserve_allow_cov']]) { assert.ok(!irEligible(p(mark), lg({ [flag]: 0 })), mark); assert.ok(irEligible(p(mark), lg({ [flag]: 1 })), mark); }
});
test('taxi eligibility: veterans only if the league allows them, otherwise fewer years of experience than taxi_years', () => {
  const lg = (s) => ({ settings: { taxi_slots: 4, ...s } });
  assert.ok(taxiEligible({ exp: 9 }, lg({ taxi_allow_vets: 1 }))); assert.ok(taxiEligible({ exp: 0 }, lg({ taxi_allow_vets: 0, taxi_years: 1 }))); assert.ok(!taxiEligible({ exp: 1 }, lg({ taxi_allow_vets: 0, taxi_years: 1 })));
  assert.ok(taxiEligible({ exp: 2 }, lg({ taxi_allow_vets: 0, taxi_years: 3 }))); assert.ok(!taxiEligible({ exp: null }, lg({ taxi_years: 3 }))); assert.ok(!taxiEligible({ exp: 0 }, { settings: { taxi_slots: 0, taxi_allow_vets: 1 } }));
});

// A team at the roster limit that receives an injured player: injured reserve takes him only if the league allows that mark and a spot is free.
function full(settings, mark) {
  const L = base(), limit = activeRosterLimit(L.league), t = L.teams[0], other = L.teams[1], give = other.players.filter((id) => !other.taxi.includes(id) && !other.reserve.includes(id))[0];
  const players = L.universe.players.map((p) => (p.id === give ? { ...p, status: mark, pActive: 0.5 } : p));
  const universe = { ...L.universe, players, byId: new Map(players.map((p) => [p.id, p])) };
  const active = t.players.filter((id) => !t.taxi.includes(id) && !t.reserve.includes(id)); assert.equal(active.length, limit, 'team 1 stands at the limit');
  return { E: engineFor({ ...L, universe, teams: L.teams.map((x) => (x === t ? { ...x, reserve: [] } : x)), league: { ...L.league, settings: { ...L.league.settings, ...settings } } }, { sims: 100 }), give };
}
test('a received injured player goes on injured reserve when the league allows his mark, otherwise somebody must be cut', () => {
  const ok = full({ reserve_allow_out: 1, reserve_slots: 3 }, 'Out'), a = ok.E.rosterAfter(1, { add: [ok.give] });
  assert.deepEqual(a.reserve, [ok.give]); assert.deepEqual(a.cuts, []); assert.equal(a.active.length, activeRosterLimit(base().league));
  const no = full({ reserve_allow_out: 0, reserve_slots: 3 }, 'Out'), b = no.E.rosterAfter(1, { add: [no.give] });
  assert.deepEqual(b.reserve, []); assert.equal(b.cuts.length + b.taxi.length, 1, 'one player has to leave the active list');
  const nofree = full({ reserve_allow_out: 1, reserve_slots: 0 }, 'Out'), c = nofree.E.rosterAfter(1, { add: [nofree.give] }); assert.equal(c.cuts.length + c.taxi.length, 1);
});
test('over the limit, an eligible player moves to taxi instead of being cut; an ineligible one is cut', () => {
  const build = (s) => { // team 1 at the limit with an empty taxi squad; its cheapest player is a rookie, everybody else a veteran
    const L = base(), me = L.teams[0], other = L.teams[1], give = other.players.filter((id) => !other.taxi.includes(id) && !other.reserve.includes(id)).map((id) => L.universe.byId.get(id)).sort((a, b) => b.ppg - a.ppg)[0].id;
    const mine = me.players.filter((id) => !me.taxi.includes(id) && !me.reserve.includes(id)), rookie = mine.map((id) => L.universe.byId.get(id)).sort((a, b) => a.ppg - b.ppg)[0].id;
    const players = L.universe.players.map((p) => (p.id === rookie ? { ...p, exp: 0 } : mine.includes(p.id) ? { ...p, exp: 5 } : p)), universe = { ...L.universe, players, byId: new Map(players.map((p) => [p.id, p])) };
    const teams = L.teams.map((x) => (x === me ? { ...x, players: mine.concat(x.reserve), taxi: [] } : x));
    return { E: engineFor({ ...L, universe, teams, league: { ...L.league, settings: { ...L.league.settings, taxi_slots: 4, ...s } } }, { sims: 100 }), give, rookie };
  };
  const a = build({ taxi_allow_vets: 0, taxi_years: 1 }), r = a.E.rosterAfter(1, { add: [a.give] });
  assert.deepEqual(r.taxi, [a.rookie], 'the rookie may go to taxi and keeps his place in the league'); assert.deepEqual(r.cuts, []);
  const b = build({ taxi_slots: 0, taxi_allow_vets: 0 }), s = b.E.rosterAfter(1, { add: [b.give] }); assert.deepEqual(s.taxi, []); assert.equal(s.cuts.length, 1, 'no taxi squad: a cut');
  const c = build({ taxi_allow_vets: 0, taxi_years: 1 }).E, vet = c.rosterAfter(1, { add: [] }); assert.deepEqual(vet.cuts, [], 'at the limit nobody has to go');
});
test('a move to taxi that is due anyway (roster above the limit before any trade) is not charged to the trade', () => {
  const L = base(), me = L.teams[0], extra = L.teams[1].players.filter((id) => !L.teams[1].taxi.includes(id))[0], mine = me.players.filter((id) => !me.taxi.includes(id) && !me.reserve.includes(id));
  const players = L.universe.players.map((p) => (p.id === extra ? { ...p, exp: 0, ppg: 0.5 } : { ...p, exp: p.id === extra ? 0 : 6 })), universe = { ...L.universe, players, byId: new Map(players.map((p) => [p.id, p])) };
  const teams = L.teams.map((x) => (x === me ? { ...x, players: [...mine, ...x.reserve, extra], taxi: [] } : x.rosterId === 2 ? { ...x, players: x.players.filter((id) => id !== extra), taxi: x.taxi.filter((id) => id !== extra) } : x));
  const E = engineFor({ ...L, universe, teams, league: { ...L.league, settings: { ...L.league.settings, taxi_slots: 4, taxi_allow_vets: 0, taxi_years: 1 } } }, { sims: 100 });
  assert.equal(mine.length, activeRosterLimit(L.league)); assert.deepEqual(E.dueTaxi(1), [extra], 'the rookie goes to taxi anyway'); assert.deepEqual(E.due(1), []);
  const u = lineup(E, 1, { add: [], drop: [mine.at(-1)] }); assert.deepEqual(u.taxi, [], 'not a cost of this trade'); assert.deepEqual(u.cuts, []);
});
