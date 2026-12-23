import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPicks, slotDistribution, pricesFromTable, pricesFromNames, pricesFromTrades, normalCdf } from './picks.mjs';
import { picksFromParams } from '../b-valuation/engine.mjs';
import { PRESETS } from '../shared/js/league.mjs';
import { makeLeague, marketValue } from '../shared/js/fixtures.mjs';

const params = JSON.parse(readFileSync(new URL('../shared/params/picks.json', import.meta.url)));
const lg = (n, sf = true) => ({ total_rosters: n, roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', ...(sf ? ['SUPER_FLEX'] : []), 'BN'], scoring_settings: {} });
const squad = (n) => Array.from({ length: n }, (_, i) => ({ rosterId: i + 1, strength: 100 + i })); // team 1 is the worst
const board = (o = {}) => createPicks({ params, league: lg(o.n ?? 12, o.sf ?? true), teams: squad(o.n ?? 12), nextDraft: 2027, ...o });
const near = (a, b, t = 1e-6) => assert.ok(Math.abs(a - b) <= t, `${a} is not ${b}`);
const total = (a) => a.reduce((s, x) => s + x, 0);

test('parameter file: keys other engines read, 48 falling rows, probabilities that add up, values inside the scale', () => {
  for (const f of ['superflex', 'oneQb']) {
    assert.equal(params[f].length, 48);
    params[f].forEach((r, i) => {
      for (const k of ['slot', 'expectedValue', 'consensusAtDraft', 'sd', 'lo95', 'hi95', 'pElite', 'pStarter', 'pUseful', 'pBust']) assert.ok(Number.isFinite(r[k]), `${f} ${i} ${k}`);
      near(r.pElite + r.pStarter + r.pUseful + r.pBust, 1, 0.0021); assert.ok(r.lo95 <= r.expectedValue && r.expectedValue <= r.hi95 && r.expectedValue < 10137);
      if (i) for (const k of ['expectedValue', 'consensusAtDraft']) assert.ok(r[k] <= params[f][i - 1][k], `${f} ${k} rises at slot ${i + 1}`);
    });
  }
  assert.ok(params.discount.perYear > 0 && params.discount.perYear <= 1);
});
test('known slots read the table by overall pick number in every league size', () => {
  for (const [n, round, slot, overall] of [[12, 1, 1, 1], [12, 2, 3, 15], [10, 2, 1, 11], [14, 1, 14, 14], [8, 3, 8, 24], [16, 3, 16, 48]]) {
    const e = board({ n }).evaluate({ season: 2027, round, slot, origRosterId: 1 }); near(e.worth, params.superflex[overall - 1].expectedValue); near(e.price, params.superflex[overall - 1].consensusAtDraft); assert.deepEqual(e.assumed, []);
  }
});
test('round 5 is continued past the table, falls, stays positive and says so', () => {
  const b = board(), v = [48, 49, 60, 80].map((s) => b.atSlot(s)); for (let i = 1; i < v.length; i++) assert.ok(v[i].expectedValue < v[i - 1].expectedValue && v[i].expectedValue > 0 && v[i].extrapolated);
  near(v[3].pElite + v[3].pStarter + v[3].pUseful + v[3].pBust, 1, 1e-9); assert.ok(b.evaluate({ season: 2027, round: 5, origRosterId: 3 }).assumed.some((x) => x.includes('continued')));
});
test('slot chances: sum to one, exact order when strength is certain, even when it says nothing, wider further out', () => {
  const z = [-1.4, -0.6, 0, 0.6, 1.4];
  for (const r of [0, 0.35, 0.75, 1]) for (let i = 0; i < 5; i++) near(total(slotDistribution(z, i, r)), 1, 1e-6);
  assert.ok(slotDistribution(z, 0, 1)[0] > 0.999 && slotDistribution(z, 3, 1)[3] > 0.999); slotDistribution(z, 1, 0).forEach((p) => near(p, 0.2, 1e-3));
  for (let k = 0; k < 5; k++) near(total(z.map((_, i) => slotDistribution(z, i, 0.6)[k])), 1, 2e-3); // every slot belongs to exactly one team
  const b = board(), s = (season) => b.evaluate({ season, round: 1, origRosterId: 1 }); assert.ok(s(2027).expectedSlot < s(2028).expectedSlot && s(2028).expectedSlot < s(2029).expectedSlot); near(s(2030).expectedSlot, 6.5, 1e-9);
  assert.ok(s(2027).outlook.early > s(2028).outlook.early); near(total(Object.values(s(2028).outlook)), 1, 1e-6);
});
test('the order becomes clearer as the season goes on; both order rules work; an unknown rule is refused', () => {
  const at = (o) => board(o).evaluate({ season: 2027, round: 1, origRosterId: 1 }).expectedSlot, s = [0, 1, 3, 6, 9, 12, 14, 18].map((weeksPlayed) => at({ weeksPlayed })); for (let i = 1; i < s.length; i++) assert.ok(s[i] <= s[i - 1] + 1e-9, `${s}`);
  assert.ok(s.at(-1) < 1.3); assert.ok(at({ orderBy: 'potentialPoints' }) < at({})); assert.throws(() => board({ orderBy: 'coin flip' })); const next = (weeksPlayed) => board({ weeksPlayed }).evaluate({ season: 2028, round: 1, origRosterId: 1 }).expectedSlot; near(next(0), next(9), 1e-9);
});
test('a traded pick follows the ORIGINAL owner, not the team that holds it', () => {
  const b = board(), bad = b.evaluate({ season: 2027, round: 1, origRosterId: 1, ownerRosterId: 12 }), good = b.evaluate({ season: 2027, round: 1, origRosterId: 12, ownerRosterId: 1 });
  assert.ok(bad.worth > 1.5 * good.worth); near(bad.worth, b.evaluate({ season: 2027, round: 1, origRosterId: 1, ownerRosterId: 1 }).worth);
});
test('an unknown original owner gives every slot the same chance', () => near(board().evaluate({ season: 2027, round: 1, origRosterId: 99 }).expectedSlot, 6.5, 1e-9));
test('a used pick is worth nothing and says why', () => {
  for (const p of [{ season: 2026, round: 1, origRosterId: 1 }, { season: 2027, round: 1, slot: 2, origRosterId: 1, used: true }]) { const e = board().evaluate(p); assert.equal(e.worth, 0); assert.equal(e.status, 'used'); assert.match(e.text, /already been used/); }
});
test('impossible picks are refused', () => { assert.throws(() => board({ n: 10 }).evaluate({ season: 2027, round: 1, slot: 11 })); assert.throws(() => board().evaluate({ season: 2027, round: 0 })); });
test('waiting costs the discount factor per year and is marked as assumed', () => {
  const b = board({ correlation: [0, 0, 0, 0] }), a = b.evaluate({ season: 2027, round: 2, origRosterId: 1 }), c = b.evaluate({ season: 2029, round: 2, origRosterId: 1 }); near(c.worth / a.worth, params.discount.perYear ** 2, 1e-9);
  if (params.discount.evidence === 'ASSUMED') assert.ok(c.assumed.includes('price of waiting') && !a.assumed.includes('price of waiting'));
});
test('price and worth never mix: no price source means no price and no verdict', () => {
  const p = { season: 2027, round: 1, slot: 4, origRosterId: 4 }, none = board().evaluate(p); assert.equal(none.market, null); assert.equal(none.gap, null); assert.equal(none.clear, false); assert.match(none.text, /No trade price/);
  const T = (k) => pricesFromTable({ source: 'test', superflex: { bySlot: Object.fromEntries(params.superflex.map((r) => [r.slot, r.expectedValue * k])) } });
  const cheap = board({ prices: T(0.5) }).evaluate(p), fair = board({ prices: T(0.95) }).evaluate(p), dear = board({ prices: T(2) }).evaluate(p);
  for (const e of [cheap, fair, dear]) near(e.worth, none.worth); near(cheap.gap, 1, 1e-9); assert.ok(cheap.clear && /Cheap/.test(cheap.text) && dear.clear && /Expensive/.test(dear.text) && !fair.clear && /fairly priced/.test(fair.text));
  const other = structuredClone(params); other.superflex.forEach((r) => { r.expectedValue *= 1.3; }); near(board({ params: other, prices: T(0.5) }).evaluate(p).market, cheap.market); // changing our opinion does not change the price
});
test('price tables: early, middle and late are mixed by slot chances; perYear and month apply; gaps in a table give null', () => {
  const t = { source: 't', superflex: { byRound: { 1: { early: 6000, mid: 4000, late: 2000 }, 2: { any: 900 } }, perYear: 0.8, byMonth: { 5: 1.1 } } }, P = (o) => board({ correlation: [0, 0, 0, 0], prices: pricesFromTable(t, o) });
  near(P().evaluate({ season: 2027, round: 1, origRosterId: 1 }).market, 4000, 1e-6); near(P().evaluate({ season: 2028, round: 2, origRosterId: 1 }).market, 720, 1e-6); near(P({ month: 5 }).evaluate({ season: 2027, round: 2, origRosterId: 1 }).market, 990, 1e-6);
  assert.equal(P().evaluate({ season: 2027, round: 3, origRosterId: 1 }).market, null); assert.equal(board({ sf: false, prices: pricesFromTable(t) }).evaluate({ season: 2027, round: 1, origRosterId: 1 }).market, null);
});
test('prices of real trades: the time of year and the original owner change them, far picks and unknown rounds have none', () => {
  const m = JSON.parse(readFileSync(new URL('../r-real-leagues/markets/results/pick_prices.json', import.meta.url))), first = (now, o = {}, pick = {}) => board({ nextDraft: 2028, prices: pricesFromTrades(m, { now, ...o }) }).evaluate({ season: 2028, round: 1, origRosterId: 6, ...pick }).market;
  const summer = first('2027-07-15'), winter = first('2028-01-20'); assert.ok(winter > 1.4 * summer && winter < 2.2 * summer, `${summer} ${winter}`);
  const by = { ownerStrength: (id) => (id - 1) / 11 }, gap = (now) => first(now, by, { origRosterId: 12 }) / first(now, by, { origRosterId: 1 }); near(gap('2027-07-15'), m.originalOwner.marchToAugust.factor, 1e-9); near(gap('2028-01-20'), m.originalOwner.seasonFinished.factor, 1e-9);
  assert.equal(first('2027-07-15', {}, { season: 2029 }), null); assert.equal(first('2027-07-15', {}, { round: 5 }), null);
  near(first('2028-05-10', {}, { slot: 1 }), m.superflex.knownSlot[0].afterNflDraft.consensusValue, 1e-9); assert.ok(first('2028-05-10') > winter);
});
test('live lists: pick names are read, everything else is skipped, future years are not discounted twice', () => {
  const pr = pricesFromNames([{ name: '2027 Pick 1.05', value: 3000 }, { name: '2027 1st', value: 4100 }, { name: '2027 Early 2nd', value: 1000 }, { name: '2027 Mid 2nd', value: 800 }, { name: '2027 Late 2nd', value: 600 }, { name: '2028 1st', value: 3500 }, { name: 'Some Player', value: 9000 }, { name: '2028 2nd', value: NaN }], { source: 'live', format: 'superflex' });
  const b = board({ prices: pr, correlation: [0, 0, 0, 0] }); assert.equal(pr.used, 6); near(b.evaluate({ season: 2027, round: 1, slot: 5 }).market, 3000); near(b.evaluate({ season: 2027, round: 1, origRosterId: 2 }).market, 4100);
  near(b.evaluate({ season: 2027, round: 2, origRosterId: 2 }).market, 800, 1e-6); near(b.evaluate({ season: 2028, round: 1, origRosterId: 2 }).market, 3500); assert.equal(b.evaluate({ season: 2028, round: 2, origRosterId: 2 }).market, null);
});
test('equivalent players: nearest first, inside the band, by the values of this format', () => {
  const L = makeLeague(Object.keys(PRESETS)[0], { seed: 3 }), b = createPicks({ params, league: L.league, teams: L.teams, nextDraft: L.season }), all = L.universe.players.filter((p) => p.market), r = b.equivalents({ season: L.season, round: 1, slot: 3, origRosterId: 1 }, all, { priceOf: (p) => marketValue(p, L.league) });
  assert.ok(r.players.length > 0 && r.players.length <= 3); for (let i = 1; i < r.players.length; i++) assert.ok(Math.abs(r.players[i].difference) >= Math.abs(r.players[i - 1].difference)); if (r.near) assert.ok(r.players.every((x) => Math.abs(x.difference) <= 0.15));
  const far = b.equivalents({ season: L.season, round: 1, slot: 1, origRosterId: 1 }, [{ id: 'x', market: { superflex: 10, oneQb: 10 } }]); assert.equal(far.near, false); assert.equal(far.players.length, 1); assert.deepEqual(b.equivalents({ season: 2000, round: 1 }, all).players, []);
});
test('still there: matches the Python model, falls with the slot, first pick is certain', () => {
  for (const f of ['superflex', 'oneQb']) { const b = board({ sf: f === 'superflex' }); for (const [ref, rank, slot, p] of params.availability.check[f]) near(b.stillThere(rank, slot, { reference: ref }), p, 2e-3); for (let s = 2; s < 40; s++) assert.ok(b.stillThere(8, s + 1) <= b.stillThere(8, s)); assert.equal(b.stillThere(1, 1), 1); }
});
test('moving up: free for the same slot, never worth more than the chance that he is gone', () => {
  const b = board(), same = b.moveUp({ from: 6, to: 6 }); near(same.cost, 0); near(same.maxPay, 0); const m = b.moveUp({ from: 8, to: 3, targetRank: 3, assets: [{ id: 'a', value: 500 }, { id: 'b', value: 1700 }] });
  assert.ok(m.cost > 0 && m.maxPay < m.cost && m.worthIt === false && m.closestAssets.length === 2); // at consensus value a move up can never pay
  const love = b.moveUp({ from: 8, to: 3, targetRank: 3, targetValue: 9000 }); assert.ok(love.maxPay > m.maxPay && love.worthIt); assert.ok(b.moveUp({ from: 8, to: 3, targetRank: 20, targetValue: 9000 }).maxPay < love.maxPay); assert.ok(b.moveUp({ from: 3, to: 8 }).cost < 0);
});
test('bands contain the average, widen with an unknown slot, and one year later is wider than draft day', () => {
  const b = board(), known = b.evaluate({ season: 2027, round: 1, slot: 6 }), open = b.evaluate({ season: 2029, round: 1, origRosterId: 6 }), w = (x) => Math.log(x.p90 / x.p10);
  for (const sf of [true, false]) assert.ok(board({ sf }).evaluate({ season: 2027, round: 1, slot: 1 }).band.draftDay.p90 <= params.scaleTop); // nobody is worth more than the best player
  assert.ok(known.band.draftDay.p10 < known.worth && known.worth < known.band.draftDay.p90); assert.ok(w(open.band.draftDay) > w(known.band.draftDay)); assert.ok(w(known.band.afterOneYear) > w(known.band.draftDay)); assert.ok(open.sd > 0);
});
test('fits the valuation engine: same shape and same number at a known slot', () => {
  const league = lg(12), teams = squad(12), mine = createPicks({ params, league, teams, nextDraft: 2027 }).pickValue, theirs = picksFromParams(params, { league, teams, season: 2027, nextDraft: 2027 }), p = { season: 2027, round: 2, slot: 7, origRosterId: 3 };
  for (const k of ['price', 'expected', 'sd', 'years', 'price12', 'price24']) near(mine(p)[k], theirs(p)[k], 1e-6);
});
test('browser-safe: no Node modules in the engine', () => { assert.doesNotMatch(readFileSync(new URL('./picks.mjs', import.meta.url), 'utf8'), /node:|require\(|process\./); near(normalCdf(1.96), 0.975, 1e-4); });
test('equivalent players work without any option (an option called valueOf would silently pick up the inherited one)', () => {
  const r = board().equivalents({ season: 2027, round: 1, slot: 1, origRosterId: 1 }, [{ id: 'a', market: { superflex: 7000, oneQb: 1 } }, { id: 'b', market: { superflex: 1, oneQb: 7000 } }]); assert.equal(r.players[0].player.id, 'a'); assert.ok(r.near);
});
test('draft-day check: compares within the position, ignores the top three and handles undrafted players', () => {
  const R = Array.from({ length: 12 }, (_, i) => ({ id: i, pos: i % 2 ? 'WR' : 'RB', rank: i + 1, nflPick: 10 * (i + 1) })); R[8].nflPick = 12; R[9].nflPick = null; const c = board().capitalCheck(R);
  assert.equal(c.length, 9); assert.equal(c[0].id, 8); assert.equal(c[0].signal, 'NFL likes him more'); assert.equal(c.at(-1).id, 9); assert.equal(c.at(-1).signal, 'NFL likes him less');
  assert.deepEqual(board().capitalCheck([]), []); assert.equal(board().capitalCheck(R.map((r) => ({ ...r, nflPick: r.nflPick && r.nflPick / 2 })))[0].id, 8);
});
