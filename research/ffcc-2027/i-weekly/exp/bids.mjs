// How to spend the waiver budget.   node exp/bids.mjs
// A REAL winning bids of 2020: an extra manager in each league must beat the winning bid, which is exactly the price to beat as long as nobody reacts.
// B REAL players 2021 to 2026, SYNTHETIC leagues: who is free and who is fought over follows the public roster shares, prices are drawn from the 2020 fit.
import { rng } from '../../shared/js/prng.mjs';
import { normCdf } from '../winprob.mjs';
import { LEVEL_SD, MISS } from './roster.mjs';
import { typicalPrice, chance, weeklyBids, PRICE } from '../bids.mjs';
import { planClaims, moneyWorth } from './planner.mjs';
import { read, seasonT, save, lift } from './lib.mjs';
const POS = ['QB', 'RB', 'WR', 'TE'], S7 = read('season'), S20 = S7.find((s) => s.season === 2020), LEAGUES = read('bids'), pdf = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
/** expected points above the free replacement line from this week on, before calibration */
const raw = (pos, ros, w, line) => { const [a, b] = LEVEL_SD[pos], sd = Math.max(.8, a + b * ros), z = (ros - line) / sd; return (18 - w) * (1 - MISS) * (sd * pdf(z) + (ros - line) * normCdf(z)); };
// calibration of that value on all players the experts list, each season against the others
const CAL = {};
for (const k of ['deep', 'shallow']) {
  const per = S7.map((S) => { let p = 0, r = 0; const f = k === 'deep' ? S.fd : S.fs; S.pos.forEach((pos, i) => { for (let w = 2; w <= 12; w += 2) if (S.ros[i][w - 1] != null && f[i][w - 1] != null && S.ros[i][w - 1] < S.line[k][pos] + 2.5) { p += raw(pos, S.ros[i][w - 1], w, S.line[k][pos]); r += f[i][w - 1]; } }); return { season: S.season, p, r }; });
  CAL[k] = { pooled: per.reduce((a, x) => a + x.r, 0) / per.reduce((a, x) => a + x.p, 0), bySeason: Object.fromEntries(per.map((x) => [x.season, x.r / x.p])), out: Object.fromEntries(per.map((x) => { const o = per.filter((y) => y !== x); return [x.season, o.reduce((a, y) => a + y.r, 0) / o.reduce((a, y) => a + y.p, 0)]; })) };
}
const value = (S, k, i, w) => (S.ros[i][w - 1] == null ? 0 : CAL[k].out[S.season] * raw(S.pos[i], S.ros[i][w - 1], w, S.line[k][S.pos[i]]));
const typical = (S, i, w) => typicalPrice({ pos: S.pos[i], ros: S.ros[i][w - 1], weeksLeft: 17 - w });
/** league -> opportunities per week: {i, v expected, m usual price of the rank, price to beat, gain later} */
function realLeague(L, _, __, lag = 0) {
  const k = L.deep ? 'deep' : 'shallow', f = L.deep ? S20.fd : S20.fs, W = Array.from({ length: 14 }, () => []);
  for (const [w, i, a] of L.bids) if (i >= 0 && S20.ros[i][w - 1 - lag] != null) W[w].push({ i, v: value(S20, k, i, w - lag) * (18 - w) / (18 - w + lag), m: typical(S20, i, w - lag), price: a, gain: f[i][w - 1] ?? 0 });
  return W;
}
function madeLeague(S, own, L) {
  const u = rng(31 * S.season + L), N = S.pos.length, dice = Array.from({ length: N }, () => u()), z = Array.from({ length: N }, () => { let s = 0; for (let k = 0; k < 12; k++) s += u(); return s - 6; }), W = Array.from({ length: 14 }, () => []);
  for (let w = 2; w <= 13; w++) for (let i = 0; i < N; i++) if (S.ros[i][w - 1] != null && (own[w - 2]?.[i] ?? 1.01) <= dice[i]) { const v = value(S, 'shallow', i, w), m = typical(S, i, w); if (v > .5) W[w].push({ i, v, m, price: (own[w - 1]?.[i] ?? 0) > dice[i] ? Math.min(100, Math.round(Math.exp(Math.log(1 + m) + PRICE.spread * z[i]) - 1)) : -1, gain: S.fs[i][w - 1] ?? 0 }); }
  return W;
}
/** worth of money: J[w][b] = expected points still to come with b% left, best single claim each week, chances from bids.mjs. No later result is used. */
function money(leagues) {
  const J = []; let next = new Float64Array(101);
  for (let w = 13; w >= 1; w--) {
    const ops = leagues.map((W) => W[w].slice().sort((a, b) => b.v - a.v)[0] || { v: 0, m: 0 }), cur = new Float64Array(101);
    for (const o of ops) { const c = Array.from({ length: 101 }, (_, x) => chance(x, o.m)); for (let b = 0; b <= 100; b++) { let best = next[b]; for (let x = 0; x <= b; x++) { const g = c[x] * (o.v + next[b - x]) + (1 - c[x]) * next[b]; if (g > best) best = g; } cur[b] += best / ops.length; } }
    J[w] = next = cur;
  }
  return Array.from({ length: 13 }, (_, k) => Array.from({ length: 11 }, (_, j) => Math.round(10 * J[k + 1][j * 10]) / 10));
}
const prop = (x) => (t) => t.map((o) => x * o.v / t[0].v);
const POLICY = {
  'nothing but 1% bids': (t) => t.map(() => 1), 'the usual price of his rank': (t) => t.map((o) => o.m), 'twice the usual price': (t) => t.map((o) => 2 * o.m),
  'even: money left / weeks left': (t, b, w) => prop(b / (14 - w))(t), 'early: a third of the budget in each of the first three weeks, then 1%': (t, b, w, k) => (k < 3 ? prop(34)(t) : t.map(() => 1)),
  'a quarter of what is left, every week': (t, b) => prop(b / 4)(t), 'half of what is left, every week': (t, b) => prop(b / 2)(t), 'three quarters of what is left, every week': (t, b) => prop(.75 * b)(t),
  'RULE: a third of what is left, every week': (t, b) => weeklyBids(t.map((o, i) => ({ id: i, worth: o.v })), { budget: b }).map((x) => x.bid), 'the rule, but only 1% if he is worth less than 10 points': (t, b) => prop(b / 3)(t).map((x, i) => (t[i].v < 10 ? 1 : x)),
  'half of what is left, only the best one': (t, b) => prop(b / 2)(t).slice(0, 1), 'half of what is left, order turned round': (t, b) => prop(b / 2)(t).reverse(), 'save for later: 1% to week 8, then even': (t, b, w) => (w <= 8 ? t.map(() => 1) : prop(b / (14 - w))(t)), 'adviser (exact plan)': null, 'adviser without backup claims': null };
function play(name, W, table) {
  let b = 100, gain = 0, won = 0, k = 0; const mine = new Set();
  for (let w = 1; w <= 13; w++) {
    const t = W[w].filter((o) => !mine.has(o.i)).sort((x, y) => y.v - x.v).slice(0, name === 'adviser without backup claims' ? 1 : 3).filter((o) => o.v > .5);
    if (!t.length) continue;
    let bids;
    if (POLICY[name]) bids = POLICY[name](t, b, w, k).map((x, i) => ({ i, bid: Math.min(b, Math.max(0, Math.round(x))) }));
    else { const later = (x) => moneyWorth(w + 1, x, table); bids = planClaims(t.map((o, i) => ({ id: i, worth: o.v, chance: (x) => chance(x, o.m) })), { budget: b, cost: (x) => later(b) - later(b - x) }).claims.map((c) => ({ i: c.id, bid: c.bid })); }
    k++;
    for (const c of bids.sort((x, y) => y.bid - x.bid)) { const o = t[c.i]; if (c.bid > o.price || (c.bid === o.price && (o.i + w) % 2)) { b -= c.bid; gain += o.gain; won++; mine.add(o.i); break; } }
  }
  return { gain, won, spent: 100 - b };
}
const bootstrap = (v, B = 1000) => { const u = rng(5), m = Array.from({ length: B }, () => { let s = 0; for (let i = 0; i < v.length; i++) s += v[Math.floor(u() * v.length)]; return s / v.length; }).sort((a, b) => a - b); return { mean: mean(v), lo: m[Math.floor(.025 * B)], hi: m[Math.floor(.975 * B)], n: v.length }; };
const own = new Map(S7.map((S) => [S.season, S.season >= 2021 ? lift(S) : null])), deep = LEAGUES.filter((l) => l.deep), flat = LEAGUES.filter((l) => !l.deep), odd = (a) => a.filter((_, i) => i % 2), even = (a) => a.filter((_, i) => i % 2 === 0);
const made = (S, from, to) => Array.from({ length: to - from }, (_, j) => madeLeague(S, own.get(S.season), from + j)), later = S7.filter((s) => s.season >= 2021);
const TABLE = { deep: money(odd(deep).map(realLeague)), shallow: money(later.flatMap((S) => made(S, 100, 120))) };
const out = { calibration: CAL, worthOfMoney: TABLE, real2020: {}, seasons2021to2026: {} };
for (const [nm, set, tab] of [['deep dynasty leagues (24 or more roster spots)', even(deep), TABLE.deep], ['leagues with smaller rosters', flat, TABLE.shallow]]) {
  const Ls = set.map(realLeague), managers = Ls.map((W) => W.flat().reduce((a, o) => a + o.gain, 0) / 12), res = {};
  for (const p in POLICY) { const r = Ls.map((W) => play(p, W, tab)); res[p] = { points: bootstrap(r.map((x) => x.gain)), players: mean(r.map((x) => x.won)), spent: mean(r.map((x) => x.spent)) }; }
  const old = {}; for (const p of ['nothing but 1% bids', 'even: money left / weeks left', 'RULE: a third of what is left, every week', 'half of what is left, every week', 'save for later: 1% to week 8, then even', 'adviser (exact plan)']) old[p] = bootstrap(set.map((L) => play(p, realLeague(L, 0, 0, 1), tab).gain));
  out.real2020[nm] = { withLastWeeksRanks: old, leagues: Ls.length, averageRealManager: bootstrap(managers), policies: res };
}
const per = {}; for (const S of later) { const Ls = made(S, 0, 40); for (const p in POLICY) (per[p] ??= []).push((() => { const r = Ls.map((W) => play(p, W, TABLE.shallow)); return { gain: mean(r.map((x) => x.gain)), won: mean(r.map((x) => x.won)), spent: mean(r.map((x) => x.spent)) }; })()); }
for (const p in POLICY) out.seasons2021to2026[p] = { points: seasonT(per[p].map((x) => x.gain)), ruleMinusThis: seasonT(per[p].map((x, i) => per['RULE: a third of what is left, every week'][i].gain - x.gain)), players: mean(per[p].map((x) => x.won)), spent: mean(per[p].map((x) => x.spent)) };
save('bid_policies', { _meta: { label: 'A: REAL winning bids 2020, REAL points. B: REAL players and points, SYNTHETIC leagues and prices', units: 'points above a free replacement over the rest of the season, one roster spot a week, drops free', note: 'one season in A: its intervals cover leagues, not seasons' }, ...out });
const g = (c) => `${c.mean.toFixed(1)} [${c.lo.toFixed(1)}, ${c.hi.toFixed(1)}]`;
for (const k in CAL) console.log('calibration', k, CAL[k].pooled.toFixed(2), Object.values(CAL[k].bySeason).map((x) => x.toFixed(2)).join(' '));
for (const nm in out.real2020) { const r = out.real2020[nm]; console.log(nm, r.leagues, 'real manager', g(r.averageRealManager)); for (const p in r.policies) console.log('   ', p.padEnd(74), g(r.policies[p].points), 'won', r.policies[p].players.toFixed(1), 'spent', r.policies[p].spent.toFixed(0)); }
for (const nm in out.real2020) console.log('ranks one week old', Object.entries(out.real2020[nm].withLastWeeksRanks).map(([k, v]) => k.slice(0, 12) + ' ' + g(v)).join(' | '));
for (const p in POLICY) { const r = out.seasons2021to2026[p]; console.log('  2021-26', p.padEnd(74), g(r.points), 'rule minus', g(r.ruleMinusThis), 'won', r.players.toFixed(1), 'spent', r.spent.toFixed(0)); }
