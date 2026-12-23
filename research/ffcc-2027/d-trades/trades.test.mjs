// Run: node --test research/ffcc-2027/d-trades/trades.test.mjs   (synthetic leagues only)
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLeague, validateLeague } from '../shared/js/fixtures.mjs';
import { startingSlots, leaguePpg } from '../shared/js/league.mjs';
import { deskFor } from './node.mjs';
import * as T from './trades.mjs';

const { keyOf, twoTeam, sidesOf } = T, codes = (l) => l.map((x) => x.code), league = (k = 'dynastySfTep', seed = 4) => makeLeague(k, { seed });
const L = league(), D = deskFor(L, { me: 1, sims: 400 }), price = (a) => D.worth(a).price, roster = (id, pos) => D.team.get(id).players.map(D.who).filter((p) => !pos || p.pos === pos).sort((a, b) => price(b.id) - price(a.id)).map((p) => p.id);
const found = T.findTrades(D, { show: 8 });

test('every proposal is legal, passes the owner\'s goal test and gives the partner a reason', () => {
  assert.ok(found.length >= 5);
  for (const p of found) {
    assert.deepEqual(D.problems(p.trade), []); assert.ok(p.level >= 2); assert.ok(p.gain > 0); const n = p.trade.legs.map((l) => l.assets.length); assert.ok(n[0] >= 1 && n[1] >= 1 && n[0] <= 3 && n[1] <= 3 && n[0] + n[1] <= 5);
    const L2 = T.applyTrade(L, p.trade, D), own = T.ownersOf(L2.teams); assert.equal(own.size + L2.freeAgents.length, T.ownersOf(L.teams).size + L.freeAgents.length, 'no asset is lost or doubled');
    for (const t of L2.teams) assert.ok(t.players.length - t.taxi.length - t.reserve.length <= D.limit, 'roster limit holds after cuts');
  }
});
test('the four quantities stay apart and market value is zero-sum before cuts and pickups', () => {
  for (const p of found) { const s = Object.values(p.sides); assert.ok(Math.abs(s.reduce((x, e) => x + e.market.get - e.market.give, 0)) < 1e-6); for (const e of s) for (const k of ['market', 'production', 'utility', 'longTerm']) assert.ok(e[k]); assert.ok(!('total' in s[0]) && !('score' in s[0])); }
});
test('quick level and worded level are the same thing', () => {
  for (const p of found) for (const e of Object.values(p.sides)) { const w = D.plausibility(e), star = e.givesBest && e.pieces.gets > 1 ? -1 : e.getsBest && e.pieces.gives > 1 ? 1 : 0, cut = e.utility.cuts.reduce((s, c) => s + price(c), 0); const b = D.levelOf(D.priceEdge(e), e.utility.lineupPerWeek, e.longTerm.price12, Math.max(e.market.get, e.market.give), e.mode, star, cut, D.profile(e.rosterId).later); assert.equal(b & 3, w.level); assert.equal(w.words, D.WORDS[w.level]); }
});
test('star for a bundle of depth: the manager who owns the star should refuse', () => {
  const star = roster(2)[0], junk = roster(1).slice(-14, -11), t = twoTeam(1, 2, junk, [star]), e = D.evaluate(t, { method: 'linear' }); assert.equal(D.plausibility(e[2]).level, 0); assert.equal(D.judge(t, 'now'), null); assert.ok(!found.some((p) => p.trade.legs.some((l) => l.to === 1 && l.assets.includes(star)) && D.priceEdge(p.sides[p.partner]) < -Math.log(D.params.maxRatio.value)));
});
test('a trade that leaves a team without a legal line-up is stopped', () => {
  const R = league('redraftHalf', 4), d = deskFor(R, { me: 1, sims: 200 }), def = R.teams[1].players.filter((x) => d.who(x).pos === 'DEF'), wr = R.teams[0].players.find((x) => d.who(x).pos === 'WR'); assert.ok(codes(d.problems(twoTeam(1, 2, [wr], def))).includes('no-lineup'));
  const qbs = roster(3, 'QB'), wrs = roster(1, 'WR').slice(0, 3), few = { ...L, freeAgents: L.freeAgents.filter((x) => L.universe.byId.get(x).pos !== 'QB') }, d2 = deskFor(few, { me: 1, sims: 200 }); if (qbs.length <= 3) assert.ok(codes(d2.problems(twoTeam(1, 3, wrs.slice(0, qbs.length), qbs))).includes('no-lineup'));
});
test('ownership: traded picks, wrong owners, doubled assets, unknown assets', () => {
  const pick = L.teams[2].picks[0], mine = roster(1)[3]; assert.deepEqual(codes(D.problems(twoTeam(1, 2, [mine], [pick]))), ['pick-gone']);
  assert.deepEqual(codes(D.problems(twoTeam(1, 2, [mine], [roster(3)[2]]))), ['not-owner']); assert.ok(codes(D.problems(twoTeam(1, 2, [mine, mine], [roster(2)[2]]))).includes('twice')); assert.ok(codes(D.problems(twoTeam(1, 2, [mine], [L.freeAgents[0]]))).includes('not-owner'));
  assert.ok(codes(D.problems(twoTeam(1, 2, [mine], ['nobody']))).includes('no-player')); assert.ok(codes(D.problems(twoTeam(1, 2, [mine], [{ season: 2040, round: 1, origRosterId: 2 }]))).includes('pick-unknown')); assert.ok(codes(D.problems(twoTeam(1, 1, [mine], [roster(1)[4]]))).includes('shape')); assert.ok(codes(D.problems({ legs: [{ from: 1, to: 2, assets: [mine] }] })).includes('shape'));
});
test('the deadline, switched-off trading and used picks are respected', () => {
  const t = twoTeam(1, 2, [roster(1)[3]], [roster(2)[3]]), at = (set, o) => codes(deskFor({ ...L, league: { ...L.league, settings: { ...L.league.settings, ...set } } }, { me: 1, sims: 50, ...o }).problems(t));
  assert.deepEqual(at({ trade_deadline: 11 }, { week: 12 }), ['deadline']); assert.deepEqual(at({ trade_deadline: 11 }, { week: 11 }), []); assert.deepEqual(at({ trade_deadline: 99 }, { week: 15 }), []); assert.deepEqual(at({ trade_deadline: 0 }, { week: 15 }), []); assert.deepEqual(at({ trade_deadline: 11 }, { week: 12, inSeason: false }), []); assert.deepEqual(at({ disable_trades: 1 }, {}), ['trades-off']);
  const p = L.teams[1].picks.find((x) => x.season === L.season) ?? { ...L.teams[1].picks[0] }, d = deskFor(L, { me: 1, sims: 50, draftDone: true }); if (p.season === L.season) assert.ok(codes(d.problems(twoTeam(1, 2, [roster(1)[3]], [p]))).includes('pick-used'));
  assert.ok(codes(deskFor(league('redraftHalf'), { me: 1, sims: 50 }).problems(twoTeam(1, 2, [league('redraftHalf').teams[0].players[0]], [{ season: 2027, round: 1, origRosterId: 2 }]))).includes('no-picks'));
});
test('the same player in two proposals: marked as either-or, and the second is dead after the first', () => {
  const list = T.refine(D, found.slice(0, 5)), a = list.findIndex((p) => p.conflicts.length); assert.ok(a >= 0); const p = list[a], q = list[p.conflicts[0] - 1], L2 = T.applyTrade(L, p.trade, D); assert.ok(T.stillValid(L2, q.trade, D.opts).length > 0); assert.deepEqual(T.stillValid(L, q.trade, D.opts), []);
});
test('full rosters: forced cuts are named, charged and never silently ignored', () => {
  const t = twoTeam(1, 2, [roster(1)[2]], roster(2).slice(8, 11)), e = D.evaluate(t, { method: 'linear' }), free = D.limit - D.playable(D.team.get(1)).length; assert.ok(e[1].utility.cuts.length >= Math.max(0, 2 - free)); const cut = e[1].utility.cuts.reduce((s, c) => s + price(c), 0); assert.ok(e[1].market.net <= e[1].market.get - e[1].market.give - cut + 1e-6 + e[1].utility.pickups.reduce((s, c) => s + price(c), 0));
});
test('injured reserve and taxi: hidden players take an active spot, and an illegal roster is reported first', () => {
  const t2 = L.teams.find((t) => t.taxi.length && t.rosterId !== 1); if (t2) { const x = t2.taxi[0], t = twoTeam(1, t2.rosterId, [roster(1)[6]], [x]); assert.ok(!codes(D.problems(t)).includes('not-owner')); assert.ok(D.engine.rosterAfter(1, { add: [x], drop: [roster(1)[6]] }).ids.includes(x)); }
  const over = { ...L, teams: L.teams.map((t) => (t.rosterId === 2 ? { ...t, reserve: t.players.slice(0, 9) } : t)) }; assert.ok(codes(deskFor(over, { me: 1, sims: 50 }).problems(twoTeam(1, 2, [roster(1)[3]], [roster(2)[9]]))).includes('illegal-now'));
});
test('a rebuilder is not told that veterans for his future are a good idea', () => {
  const d = deskFor(L, { me: 1, sims: 200, modes: { 2: 'build' } }), old = roster(1).map(d.who).filter((p) => p.age >= 29).sort((a, b) => price(b.id) - price(a.id))[0]; if (!old) return;
  const picks = L.teams[1].picks.filter((p) => p.round === 1), near = [...picks, ...roster(2).filter((x) => d.who(x).age <= 24)].sort((a, b) => Math.abs(price(a) - price(old.id)) - Math.abs(price(b) - price(old.id)))[0], e = d.evaluate(twoTeam(1, 2, [old.id], [near]), { method: 'linear' }); if (price(near) >= price(old.id)) assert.ok(d.plausibility(e[2]).level <= 1);
});
test('a stronger title rival is reported', () => {
  const r = D.rivals(found[0].trade); assert.equal(r.changes.length, L.teams.length - 1); assert.ok(r.changes.every((c, i, l) => !i || l[i - 1].before >= c.before)); const total = r.changes.reduce((s, c) => s + c.change, 0) + D.evaluate(found[0].trade)[1].utility.title; assert.ok(Math.abs(total) < 0.02, 'title chances of the league still add up to one');
});
test('three-team cycles: every team gains and nothing is created', () => {
  for (const c of T.findCycles(D, { show: 3 })) { assert.equal(c.trade.legs.length, 3); assert.deepEqual(D.problems(c.trade), []); assert.ok(c.others.every((o) => o.level >= 2)); assert.equal(sidesOf(c.trade).size, 3); }
});
test('a sequence is conditional: the second step dies if the first did not happen', () => {
  for (const s of T.findSequences(D, found.slice(0, 2), { tries: 2 })) { assert.ok(s.first.gain > 0); const after = T.applyTrade(L, s.first.trade, D); assert.deepEqual(s.check(after), []); if (s.why.startsWith('uses')) assert.ok(s.check(L).length > 0); }
});
test('negotiation: the ladder runs from the owner\'s side to the partner\'s side and every step is legal', () => {
  let zones = 0;
  for (const [i, p] of found.slice(0, 6).entries()) { const n = T.negotiate(D, p, { others: found.slice(i + 1) }); if (!n.zone) { assert.ok(n.why); continue; } zones++; for (const x of [n.open, n.target, n.stop, n.more, n.other].filter(Boolean)) assert.deepEqual(D.problems(x.trade), []); assert.ok(n.open.his <= n.target.his + 1e-9 && n.target.his <= n.stop.his + 1e-9, 'each step gives him more'); assert.ok(n.open.keep >= n.target.keep - 1e-6 || n.open.his <= n.target.his); assert.ok(n.target.level >= 2 && n.stop.level >= 2); }
  assert.ok(zones >= 1);
});
test('own projections count only as far as they are trusted, and never change what the partner is assumed to think', () => {
  const x = roster(2, 'WR')[1], t = twoTeam(1, 2, [roster(1, 'QB')[1]], [x]), go = (k) => { const own = { [x]: D.who(x).ppg + 6 }, d = deskFor(L, { me: 1, sims: 50, views: { points: own }, params: { trust: { points: k, within: k } } }); return d.evaluate(t, { method: 'linear' }); }, [a, b, c] = [go(0), go(0.3), go(1)];
  assert.ok(Math.abs(a[1].opinion) < 1e-9); assert.ok(b[1].opinion > 0 && c[1].opinion > b[1].opinion); assert.ok(Math.abs(a[2].utility.lineupPerWeek - c[2].utility.lineupPerWeek) < 1e-9);
});
test('one weight for a whole position, a smaller one for the order inside it', () => {
  const wr = L.universe.players.filter((p) => p.pos === 'WR'), x = roster(1, 'WR')[0];
  assert.ok(D.params.trust.value.within < D.params.trust.value.points); const one = { ...Object.fromEntries(wr.map((p) => [p.id, p.ppg])), [x]: D.who(x).ppg + 6 }, all = Object.fromEntries(wr.map((p) => [p.id, p.ppg + 6]));
  const shift = (own) => { const d = deskFor(L, { me: 1, sims: 50, views: { points: own } }); return d.view(x).ppg - D.who(x).ppg; }, T1 = D.params.trust.value;
  assert.ok(Math.abs(shift(all) - 6 * T1.points) < 1e-9, 'all receivers higher: the weight of the position'); assert.ok(Math.abs(shift(one) - 6 * T1.within) < 0.1, 'one receiver higher: the weight inside the position');
});
test('direction of a trade: points flowing to the better team are the usual case, the reverse is not', () => {
  const ids = L.teams.map((t) => t.rosterId).sort((a, b) => D.pace(b) - D.pace(a)), side = (id, x) => ({ rosterId: id, utility: { lineupPerWeek: x } }), good = D.direction({ a: side(ids[0], 3), b: side(ids.at(-1), -3) }), bad = D.direction({ a: side(ids[0], -3), b: side(ids.at(-1), 3) }); assert.ok(good.often > 1 && bad.often < 1); assert.equal(D.pace(ids[0]), 1); assert.equal(D.pace(ids.at(-1)), 0);
  const R = { ...L, teams: L.teams.map((t) => ({ ...t, record: { ...t.record, wins: t.rosterId === 3 ? 7 : 2 } })) }, d = deskFor(R, { me: 1, week: 9, sims: 50 }); assert.ok(d.pace(3) > 0.8 && d.pace(4) < 0.3, 'the record counts once enough weeks are played');
});
test('parameters can be replaced and keep their source label', () => {
  const d = deskFor(L, { me: 1, sims: 50, params: { maxRatio: { value: 1.1, label: 'REAL', source: 'test' }, minPoints: 3 } }); assert.equal(d.params.maxRatio.value, 1.1); assert.equal(d.params.maxRatio.label, 'REAL'); assert.equal(d.params.minPoints.label, 'CALLER'); const strict = T.findTrades(d, { goals: ['now'], show: 12 }), loose = T.findTrades(deskFor(L, { me: 1, sims: 50 }), { goals: ['now'], show: 12 }); assert.ok(strict.length >= 1); assert.ok(loose.some((p) => p.gain < 3), 'the limit has something to keep out');
  assert.ok(strict.every((p) => p.gain >= 3 && d.priceEdge(p.sides[p.partner]) >= -Math.log(1.1) - 1e-9));
});
test('the quick line-up is exact when everybody always plays', async () => {
  const { optimalLineup } = await import('../shared/js/lineup.mjs'); const slots = startingSlots(L.league), kinds = ['QB', 'RB', 'WR', 'TE'], q = T.quickLineup(slots.filter((s) => !['K', 'DEF'].includes(s)), kinds.map((k) => [k]));
  for (const t of L.teams) { const pl = t.players.map(D.who).filter((p) => kinds.includes(p.pos)).sort((a, b) => leaguePpg(b, L.league) - leaguePpg(a, L.league)), base = { n: pl.length, v: pl.map((p) => leaguePpg(p, L.league)), s: pl.map(() => 1), k: pl.map((p) => kinds.indexOf(p.pos)) }; assert.ok(Math.abs(q(base, null, []) - optimalLineup(pl, slots.filter((s) => !['K', 'DEF'].includes(s)), (p) => leaguePpg(p, L.league)).total) < 1e-6); }
});
test('the fixtures themselves are legal leagues', () => { for (const k of ['dynastySfTep', 'redraftHalf']) assert.ok(validateLeague(league(k)) !== false); });

test('real prices: packages add up, picks and players on one scale, consensus untouched', async () => {
  const { realPrices, isPick } = await import('./desk.mjs'), { deskFor } = await import('./node.mjs'), { makeLeague } = await import('../shared/js/fixtures.mjs');
  const m = { priceCurve: { c: 12, a: { superflex: 1.333, oneQb: 1.498 } }, labelFactors: { averageTradedPlayer: { superflex: 1.2, oneQb: 1.18 }, 'QB, Superflex': { factor: 1.22 } }, acceptedInequality: { marketPrice: { 'players and picks': { q25: 1.14, q50: 1.34 } } } };
  const L = makeLeague('dynastySfTep', { seed: 3 }), r = realPrices(m, L.league), wr = { pos: 'WR', age: 24 }; assert.equal(Math.round(r.realPrice(10376, wr)), 10000); assert.ok(r.realPrice(5000, wr) < 5000 && r.realPrice(500, wr) > r.realPrice(400, wr)); assert.equal(r.realPrice(0, null), 0);
  const A = deskFor(L, { me: 1, sims: 50 }), B = deskFor(L, { me: 1, sims: 50, realPrice: r.realPrice, params: r.params }), pick = A.assetsOf(A.team.get(1)).find(isPick), v = A.worth(pick).price; assert.ok(v > 0); assert.ok(Math.abs(B.worth(pick).price - r.realPrice(v, null)) < 1e-6); const last = A.assetsOf(A.team.get(1)).filter(isPick).at(-1); assert.ok(B.worth(last).later / B.worth(last).price < A.worth(last).later / A.worth(last).price, 'the flatter curve of real trades lets a late pick grow less'); assert.ok(B.params.perPoint.value.contend < A.params.perPoint.value.contend); assert.equal(B.params.maxRatio.value ?? B.params.maxRatio, 1.34);
});
const plain = { trust: { age: 0, picks: 0 } }, twoSides = (d, t) => { const e = d.evaluate(t, { method: 'linear' }); return Object.values(e).filter((x) => x.rosterId); };
test('a price gap counts only as far as it lasts, for both sides, on every price scale; roster totals stay full', async () => {
  const { MARKET } = await import('../b-valuation/engine.mjs'); assert.equal(D.params.lasting.value, MARKET.lasting[0], 'one source for the share'); assert.equal(D.params.lasting.label, 'REAL');
  const w = roster(1, 'WR'), v = roster(2, 'WR'), t = twoTeam(1, 2, [w[1]], [v[0]]);
  for (const prices of [undefined, 'real']) { const d = deskFor(L, { me: 1, sims: 50, prices, params: plain }), gap = d.worth(v[0]).price - d.worth(w[1]).price; for (const e of twoSides(d, t)) assert.ok(Math.abs(e.longTerm.price12 - (e.rosterId === 1 ? 1 : -1) * d.params.lasting.value * gap) < 1e-6); }
  const [a, b] = [0.2, 0.9].map((k) => deskFor(L, { me: 1, sims: 50, params: { ...plain, lasting: k } })); assert.ok(Math.abs(a.profile(1).later - b.profile(1).later) < 1e-6, 'what a team owns does not depend on it'); assert.ok(Math.abs(b.evaluate(t)[1].longTerm.price12 / a.evaluate(t)[1].longTerm.price12 - 4.5) < 1e-6);
  const off = (a) => (D.worth(a).later - D.worth(a).gap) / D.worth(a).price; assert.ok(Math.abs(off(w[1]) - off(v[0])) < 1e-9 && off(w[1]) > 0.3, 'only the price part shrinks, by the same share for everybody; what we know about age and picks stays whole');
});
test('the search and the exact check use the same next-year value; a forced cut costs all of it', () => {
  for (const p of found) for (const e of Object.values(p.sides)) { const get = p.trade.legs.filter((l) => l.to === e.rosterId).flatMap((l) => l.assets), give = p.trade.legs.filter((l) => l.from === e.rosterId).flatMap((l) => l.assets), me = e.rosterId === 1, g = (a) => D.worth(a)[me ? 'gapMine' : 'gap'], l = (a) => D.worth(a)[me ? 'laterMine' : 'later']; assert.ok(Math.abs(e.longTerm.price12 - (get.reduce((s, a) => s + g(a), 0) - give.reduce((s, a) => s + g(a), 0) - e.utility.cuts.reduce((s, a) => s + l(a), 0) + (e.utility.pickups ?? []).reduce((s, a) => s + l(a), 0))) < 1e-6); }
});
test('any price list: only the order counts, not the scale; no star factor on the rank curve', () => {
  const sf = (p) => p.market.superflex, rated = L.universe.players.filter((p) => sf(p) > 0).sort((a, b) => sf(b) - sf(a)), A = Object.fromEntries(rated.map((p) => [p.id, sf(p)])), B = Object.fromEntries(rated.map((p) => [p.id, 3 + 40 * Math.log(1 + sf(p))])), C = [...new Set(rated.map((p) => p.id))];
  const go = (list) => { const d = deskFor(L, { me: 1, sims: 50, list }); return { d, text: T.findTrades(d, { show: 6 }).map((p) => JSON.stringify([p.trade, +p.gain.toFixed(6)])) }; }, a = go(A), b = go(B); assert.ok(a.text.length >= 4); assert.deepEqual(a.text, b.text);
  const ties = rated.some((p, i) => i && sf(p) === sf(rated[i - 1])); if (!ties) assert.deepEqual(go(C).text, a.text); assert.equal(a.d.params.starPremium.value.superflex[2], 1);
  const top = rated[0].id, r10 = rated[9].id; assert.ok(Math.abs(a.d.worth(top).price - 10000) < 1e-6); assert.ok(Math.abs(a.d.worth(r10).price - 10000 * (22 / 13) ** -1.333) < 1e-6);
  const swapped = [...C]; [swapped[0], swapped[9]] = [swapped[9], swapped[0]]; const s = deskFor(L, { me: 1, sims: 50, list: swapped }); assert.ok(Math.abs(s.worth(r10).price - 10000) < 1e-6, 'another order gives other prices');
  const pick = L.teams[1].picks[0], own = deskFor(L, { me: 1, sims: 50, list: { ...A, [`${pick.season}.${pick.round}`]: sf(rated[4]) + 1e-6 } }); assert.ok(Math.abs(own.worth(pick).price - 10000 * (17 / 13) ** -1.333) < 1, 'a pick in the list takes its place there'); assert.ok(a.d.worth(pick).price > 0, 'a pick that is not in the list keeps its usual place');
});
test('nothing is converted twice: the engine sees plain consensus prices, the desk puts players and picks through the price model once', async () => {
  const { realPrices } = await import('./desk.mjs'), { market } = await import('./node.mjs'), rp = realPrices(market, L.league).realPrice, d = deskFor(L, { me: 1, sims: 50, prices: 'real' }), pick = L.teams[1].picks[0], x = roster(2, 'WR')[0];
  assert.ok(Math.abs(d.worth(pick).price - rp(D.worth(pick).engine.market.value)) < 1e-6); assert.ok(Math.abs(d.worth(x).price - rp(D.who(x).market.superflex, D.who(x))) < 1e-6);
});
test('a pick board of c-picks can be passed in: its price counts today, the growth of the pick is kept', async () => {
  const { readFileSync } = await import('node:fs'), { createPicks, pricesFromTrades } = await import('../c-picks/picks.mjs'), { picks } = await import('../b-valuation/params.mjs'), m = JSON.parse(readFileSync(new URL('../r-real-leagues/markets/results/pick_prices.json', import.meta.url)));
  const at = (now) => { const b = createPicks({ params: picks, league: L.league, teams: L.teams, nextDraft: L.season + 1, prices: pricesFromTrades(m, { now }) }); return { b, d: deskFor(L, { me: 1, sims: 50, draftDone: true, pickValue: b.pickValue }) }; }, plainDesk = deskFor(L, { me: 1, sims: 50, draftDone: true }), first = L.teams[1].picks.find((p) => p.round === 1 && p.season === L.season + 1), autumn = at(`${L.season}-10-15`), spring = at(`${L.season + 1}-04-15`);
  for (const { b, d } of [autumn, spring]) { assert.ok(Math.abs(d.worth(first).price - b.pickValue(first).price) < 1e-6); assert.ok(Math.abs(d.worth(first).engine.longTerm.price12 / plainDesk.worth(first).engine.longTerm.price12 - 1) < 0.02); }
  assert.ok(spring.d.worth(first).price > 1.15 * autumn.d.worth(first).price, 'the same pick costs more just before the draft'); assert.ok(T.findTrades(spring.d, { show: 3 }).length > 0);
});

// --- after the software review and the adapter: leagues the way Sleeper sends them ---
const desk = (l, o = {}) => deskFor(l, { me: 1, sims: 50, ...o }), typed = (settings, type) => ({ ...L, league: { ...L.league, type, settings: { ...L.league.settings, ...settings } } });
test('the league type is read from Sleeper\'s own field, and an unknown one is refused instead of run as redraft', () => {
  assert.equal(desk(typed({ type: 2 }, undefined)).dynasty, true); assert.equal(desk(typed({ type: 0 }, undefined)).dynasty, false); for (const type of [1, undefined]) assert.throws(() => desk(typed({ type }, undefined)), /not supported/);
});
test('seasons as text: a used pick stays used, and this year\'s first costs more than next year\'s before the draft', () => {
  const text = { ...L, season: String(L.season), teams: L.teams.map((t) => ({ ...t, picks: t.picks.map((p) => ({ ...p, season: String(p.season) })) })) }, first = (l, d) => l.teams[1].picks.find((p) => p.round === 1 && Number(p.season) === L.season + d);
  const go = (l, d, o) => codes(desk(l, o).problems(twoTeam(1, 2, [roster(1)[3]], [first(l, d)]))); assert.ok(go(text, 0, { draftDone: true }).includes('pick-used')); assert.deepEqual(go(text, 0, { draftDone: false }), []); assert.deepEqual(go(text, 1, { draftDone: true }), []);
  const before = desk(L), after = desk(L, { draftDone: true }), v = (d, k) => d.worth(first(L, k)).price; assert.ok(v(before, 1) < 0.75 * v(before, 0), 'waiting a year costs'); assert.equal(v(after, 0), 0); assert.ok(v(after, 1) > 1.3 * v(before, 1), 'after the draft the next one is the near one');
});
test('empty taxi and reserve lists arrive as null', () => { const l = { ...L, teams: L.teams.map((t) => ({ ...t, taxi: t.rosterId === 1 ? null : t.taxi, reserve: null })) }; assert.ok(Array.isArray(desk(l).problems(twoTeam(1, 2, [roster(1)[3]], [roster(2)[3]])))); assert.ok(T.findTrades(desk(l), { show: 2 }).length > 0); });
test('median games: eight wins after eight weeks is an average team, not a perfect one', () => {
  const rec = (median) => { const l = typed({ league_average_match: median }, 'dynasty'); return { ...l, teams: L.teams.map((t) => ({ ...t, record: { wins: 8, losses: 0, ties: 0 } })) }; }; assert.equal(desk(rec(0), { week: 9 }).pace(1), 1); assert.equal(desk(rec(1), { week: 9 }).pace(1), 0.5);
});
test('the real schedule is used: who has the easy one gains', () => {
  const n = L.teams.length, weeks = 14, byStrength = L.teams.map((t, i) => i).sort((a, b) => L.teams[a].strength - L.teams[b].strength), weak = byStrength[0], strong = byStrength[n - 1], mid = byStrength.slice(1, n - 1);
  const pairs = (list) => { const o = Array(n); for (let i = 0; i < list.length; i += 2) { o[list[i]] = list[i + 1]; o[list[i + 1]] = list[i]; } return o; }, me = mid[4], rest = mid.filter((x) => x !== me), plan = (foe, other) => Array.from({ length: weeks }, () => pairs([me, foe, other, rest[0], ...rest.slice(1)]));
  const wins = (schedule) => desk({ ...L, schedule }, { sims: 400 }).profile(L.teams[me].rosterId).playoffs; assert.ok(wins(plan(weak, strong)) > wins(plan(strong, weak)) + 0.15);
});
test('RB/WR and WR/RB are one kind, and a position the league does not start is none', async () => {
  const { kindsOf } = await import('../shared/js/league.mjs'), slots = startingSlots(L.league); assert.deepEqual(kindsOf({ pos: 'WR', positions: ['WR', 'RB'] }, slots), kindsOf({ pos: 'RB', positions: ['RB', 'WR'] }, slots)); assert.deepEqual(kindsOf({ pos: 'WR', positions: ['DB', 'WR'] }, slots), ['WR']); assert.deepEqual(kindsOf({ pos: 'K' }, slots.filter((s) => s !== 'K')), ['K']);
});
test('one rule for next year\'s value: the desk and the valuation engine say the same about a trade', () => {
  const e = desk(L), ask = (t) => { const [x, y] = t.legs, r = e.consensus.trade({ a: x.from, b: y.from, aGives: x.assets, bGives: y.assets }, { method: 'linear' }), s = e.evaluate(t, { method: 'linear' }); for (const id of [x.from, y.from]) assert.ok(Math.abs(r[id].longTerm.price12 - s[id].longTerm.price12) < 1, `${r[id].longTerm.price12} and ${s[id].longTerm.price12}`); };
  for (const p of found.slice(0, 6)) ask(p.trade); ask(twoTeam(1, 2, [roster(1)[0]], [roster(2)[1], roster(2)[4], L.teams[1].picks.find((p) => p.round === 1)]));
});
test('two pick engines, one answer: prices today and in one and two years agree', async () => {
  const { createPicks } = await import('../c-picks/picks.mjs'), { picksFromParams } = await import('../b-valuation/engine.mjs'), { picks } = await import('../b-valuation/params.mjs'); let worst = 0;
  for (const nextDraft of [L.season, L.season + 1]) { const a = createPicks({ params: picks, league: L.league, teams: L.teams, nextDraft }).pickValue, b = picksFromParams(picks, { league: L.league, teams: L.teams, season: L.season, nextDraft });
    for (const t of L.teams) for (const p of t.picks) { const x = a(p), y = b(p); if (p.season < nextDraft) { assert.equal(x.price, 0); assert.equal(y.price, 0); continue; } for (const k of ['price', 'expected', 'price12', 'price24']) worst = Math.max(worst, Math.abs(x[k] / y[k] - 1)); } }
  assert.ok(worst < 0.05, `they differ by up to ${(100 * worst).toFixed(1)}%`);
});

// ---- corrections after the football review (review/2-football.md)
test('a pick grows on the scale of its price: no round is counted at several times its price for next year', () => {
  const list = L.universe.players.filter((p) => p.market?.superflex > 0).sort((a, b) => b.market.superflex - a.market.superflex).map((p) => p.id), d = deskFor(L, { me: 1, sims: 50, list }), w = L.teams.flatMap((t) => t.picks).map((a) => d.worth(a)); assert.ok(w.length >= 36);
  for (const x of w) assert.ok(x.gap > 0 && x.gap < 1.3 * x.price, `${x.key}: ${Math.round(x.gap)} for next year at a price of ${Math.round(x.price)}`);
});
test('Superflex: no proposal leaves you or a partner with fewer than two starting quarterbacks, and going below three is said', () => {
  const start = new Set(L.universe.players.filter((p) => p.pos === 'QB').sort((a, b) => (b.pActive ?? 1) * b.ppg - (a.pActive ?? 1) * a.ppg).slice(0, 26).map((p) => p.id)), n = (ids) => ids.filter((id) => start.has(id)).length, men = (l) => l.filter((a) => !T.isPick(a)).map(keyOf);
  let shown = 0, sent = 0; for (const t of L.teams.slice(0, 6)) { const d = deskFor(L, { me: t.rosterId, sims: 50 }); for (const p of [...T.findTrades(d, { show: 6 }), ...T.findCycles(d, { show: 2 })]) { shown++;
    for (const [id, s] of Object.entries(p.sides)) { const was = n(d.playable(d.team.get(+id))), now = n(d.engine.rosterAfter(+id, { add: men(s.gets), drop: men(s.gives) }).ids); assert.ok(now >= Math.min(2, was), `${id}: ${was} to ${now}`); if (now < was) sent++;
      if (+id !== t.rosterId) continue; const w = p.warnings.filter((x) => x.code === 'quarterbacks'); assert.equal(w.length, now < 3 && now < was ? 1 : 0); if (w.length) assert.match(T.describe(d, p).join(' '), /starting quarterbacks? left/); } } }
  assert.ok(shown >= 10 && sent >= 3, `${shown} shown, ${sent} sides with fewer quarterbacks`);
});
test('rosters above the limit (after the rookie draft) still get proposals, and only additional cuts count', () => {
  const full = league('dynastySfTep', 4), act = (t) => t.players.filter((id) => !t.taxi.includes(id) && !t.reserve.includes(id)), limit = full.league.roster_positions.length;
  for (const t of full.teams.slice(0, 4)) while (act(t).length < limit + 4) t.players.push(full.freeAgents.pop()); // four teams have not cut yet
  const d = deskFor(full, { me: 1, sims: 60 }), l = T.findTrades(d, { show: 5 }); assert.ok(l.filter((p) => p.goal === 'now').length >= 3 && l.filter((p) => p.goal === 'later').length >= 3, `${l.length} proposals`);
  const price = (x) => d.worth(x).price, tot = (x) => x.reduce((a, b) => a + price(b), 0); let saves = 0;
  for (const p of l) { assert.equal(d.problems(p.trade).length, 0); for (const e of Object.values(p.sides)) { const u = e.utility, due = d.engine.due(e.rosterId); assert.equal(due.length, e.rosterId <= 4 ? 4 : 0); assert.ok(!u.cuts.some((c) => due.includes(c)), 'a cut that is due anyway is not charged'); saves += u.saved.length;
    assert.ok(Math.abs(e.market.net - (tot(e.gets) - tot(e.gives.filter((x) => !u.spare.includes(keyOf(x)))) - tot(u.cuts) + tot(u.saved) + tot(u.pickups))) < 1e-6); } }
  assert.ok(saves > 0, 'some deals save a player'); const p = T.refine(d, l).find((x) => x.sides[1].utility.saved.length); if (p) { assert.match(T.describe(d, p).join(' '), /whom you would have to cut otherwise/); assert.match(T.describeShort(d, p).join(' '), /Saves you/); }
});
test('must: every proposal contains the wanted player, or the one to sell, also after the improvement', () => {
  const d = deskFor(L, { me: 1, sims: 50 }), of = (p, id) => new Set(p.trade.legs.find((l) => l.from === id)?.assets.map(keyOf)), all = T.findTrades(d, { show: 30 });
  const his = all[0].head, partner = all[0].partner, mine = all[0].mine;
  const want = T.findTrades(d, { must: [his], show: 5, variants: 5 }); assert.ok(want.length, 'he was in a proposal before, so there is at least one'); assert.ok(want.every((p) => p.partner === partner && of(p, partner).has(his)));
  assert.ok(want[0].gain >= all[0].gain - 1e-9 || want.some((p) => p.key === all[0].key) || want[0].goal !== all[0].goal, 'nothing better was lost'); assert.equal(new Set(want.map((p) => p.key)).size, want.length, 'different offers');
  const sell = T.findTrades(d, { must: [mine], show: 8, repeat: 8 }); assert.ok(sell.length); assert.ok(sell.every((p) => of(p, 1).has(mine)));
  const both = T.findTrades(d, { must: [his, mine], show: 5, variants: 5 }); assert.ok(both.every((p) => of(p, partner).has(his) && of(p, 1).has(mine)));
  const other = L.teams.find((t) => t.rosterId !== 1 && t.rosterId !== partner).players[0]; assert.equal(T.findTrades(d, { must: [his, other] }).length, 0, 'two players of two different partners fit in no trade between two');
});

test('players and picks marked untouchable are neither offered nor asked for', () => {
  const keys = found[0].trade.legs.flatMap((l) => l.assets.map(keyOf)), d = deskFor(L, { me: 1, sims: 50, untouchable: keys }), l = T.findTrades(d, { show: 8 }); assert.ok(l.length); for (const p of l) for (const g of p.trade.legs) for (const a of g.assets) assert.ok(!keys.includes(keyOf(a)));
});
test('what a point may cost stays the same all season: paying less late cost the middle 1.3 points a week on real players', () => {
  const at = (week) => deskFor(L, { me: 1, sims: 50, week }).params; for (const k of ['perPoint', 'spend']) assert.deepEqual(at(12)[k].value, at(1)[k].value);
});
test('a proposal says what its numbers leave out: last step of a negotiation, out until the end, paying with the own first in a lost year', () => {
  const out = L.teams[1].players.map((id) => L.universe.byId.get(id)).sort((a, b) => b.market.superflex - a.market.superflex)[0].id, hurt = L.universe.players.map((p) => (p.id === out ? { ...p, outWeeks: 9 } : p)), M = { ...L, universe: { ...L.universe, players: hurt, byId: new Map(hurt.map((p) => [p.id, p])) } }, d = deskFor(M, { me: 1, sims: 50, week: 9, inSeason: true, modes: { 1: 'build' } });
  const own = L.teams[0].picks.find((p) => p.round === 1 && p.origRosterId === 1), say = (S, X) => d.warn(T.twoTeam(1, 2, S, X), 'now', d.evaluate(T.twoTeam(1, 2, S, X), { method: 'linear' })[1], null).map((w) => w.code), top = L.teams[0].players.map((id) => L.universe.byId.get(id)).sort((a, b) => b.market.superflex - a.market.superflex)[0].id, last = L.teams[1].players.at(-1);
  assert.ok(say([own], [out]).includes('away')); assert.ok(say([own], [last]).includes('window')); assert.ok(say([top], [last]).includes('price')); assert.ok(!say([L.teams[0].players.at(-1)], [last]).includes('window'));
  assert.ok(!deskFor(M, { me: 1, sims: 50, week: 1, inSeason: false }).warn(T.twoTeam(1, 2, [own], [out]), 'now', d.evaluate(T.twoTeam(1, 2, [own], [out]), { method: 'linear' })[1], null).some((w) => w.code === 'away'));
});
test('a gain in next-year value too small to matter is not shown', () => {
  for (const t of L.teams.slice(0, 5)) { const d = deskFor(L, { me: t.rosterId, sims: 50 }); for (const p of T.findTrades(d, { goals: ['later'], show: 8 })) assert.ok(p.gain >= 150 - 1e-9, `${p.gain}`); }
});
test('the simpler version of a deal has fewer pieces, keeps both main pieces, the reason to say yes and three quarters of the gain', () => {
  let n = 0; for (const t of L.teams.slice(0, 6)) { const d = deskFor(L, { me: t.rosterId, sims: 50 }), men = (p) => p.trade.legs.flatMap((l) => l.assets).length; for (const p of T.findTrades(d, { show: 5 })) { const q = T.simpler(d, p); if (!q) continue; n++; assert.ok(men(q) < men(p)); assert.ok(q.gain >= 0.75 * p.gain - 1e-9); assert.ok(q.level >= p.level); assert.ok(!d.problems(q.trade).length); const keys = q.trade.legs.flatMap((l) => l.assets.map(keyOf)); assert.ok(keys.includes(p.head) && keys.includes(p.mine)); } }
  assert.ok(n >= 5, `${n}`);
});
test('two lines for a phone: short, and nothing important is left out without a word', () => {
  const words = (l) => l.join(' ').split(/\s+/).length, seen = { price: 0, quarterbacks: 0, notes: 0, three: 0 };
  for (const seed of [1, 2, 4]) for (const me of [1, 5]) {
    const d = deskFor(makeLeague('dynastySfTep', { seed }), { me, sims: 60 }), l = [...T.refine(d, T.findTrades(d)), ...T.refine(d, T.findCycles(d, { show: 1 }))];
    for (const p of l) {
      const s = T.describeShort(d, p), all = s.join(' '), has = (c) => p.warnings.some((w) => w.code === c), rest = p.warnings.filter((w) => !['price', 'quarterbacks'].includes(w.code)).length + (p.sides[me].utility.cuts.length ? 1 : 0) + (p.conflicts?.length ? 1 : 0) + (T.describe(d, p).some((l) => l.startsWith('Careful: ')) ? 1 : 0), paper = p.sides[me].utility.lineupPerWeek;
      assert.equal(s.length, 2); assert.ok(words(s) <= 60 && words(s) < words(T.describe(d, p)) / 2, all); assert.doesNotMatch(all, /undefined|NaN/); assert.doesNotMatch(all, /\bchance\b|probab|likely/i);
      const said = Number(s[1].match(/^([+-]\d+\.\d) points a week/)[1]); assert.ok(Math.abs(said - paper * (paper >= 0.5 ? d.params.arrives.value : 1)) < 0.06, 'what usually arrives, not the paper gain');
      assert.equal(/ask for more first/.test(all), has('price')); assert.equal(/Leaves you/.test(all), has('quarterbacks')); assert.equal(/\d+ notes?\./.test(all), rest > 0); if (rest) assert.match(all, new RegExp(`${rest} note`));
      for (const o of p.others) assert.ok(all.includes(d.team.get(o.rosterId).name)); for (const leg of p.trade.legs.filter((x) => x.from === me || x.to === me)) for (const a of leg.assets) assert.ok(all.includes(T.isPick(a) ? String(a.season) : d.who(T.keyOf(a)).name));
      seen.price += has('price'); seen.quarterbacks += has('quarterbacks'); seen.notes += rest > 0; seen.three += p.others.length > 1;
    }
  }
  for (const [k, n] of Object.entries(seen)) assert.ok(n > 0, k);
});
