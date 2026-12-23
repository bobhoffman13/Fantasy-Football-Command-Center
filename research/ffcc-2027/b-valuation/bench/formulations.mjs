// SYNTHETIC. Which way of turning a roster change into "team utility" is accurate enough, and what does it cost?
// Truth = refsim.mjs (player-level seasons with learning managers, injury spells, skewed scores) with many simulations.
// node research/ffcc-2027/b-valuation/bench/formulations.mjs [simsOfTheReference]
import { writeFileSync } from 'node:fs';
import { makeLeague } from '../../shared/js/fixtures.mjs';
import { startingSlots, leaguePpg } from '../../shared/js/league.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { engineFor } from '../params.mjs';
import { cdf } from '../engine.mjs';
import { referenceSim } from './refsim.mjs';
import { randomTrades } from './trades.mjs';

const REF = Number(process.argv[2]) || 12000, CASES = [['dynastySfTep', 1], ['dynastySfTep', 2], ['dynastySfDeep', 3], ['dynasty1QbTep', 4], ['redraftSf', 5]], N = 48;
const rank = (a) => { const o = a.map((x, i) => [x, i]).sort((x, y) => x[0] - y[0]), r = []; o.forEach(([, i], k) => { r[i] = k; }); return r; };
const corr = (a, b) => { const m = (x) => x.reduce((s, v) => s + v, 0) / x.length, ma = m(a), mb = m(b); let p = 0, qa = 0, qb = 0; a.forEach((x, i) => { p += (x - ma) * (b[i] - mb); qa += (x - ma) ** 2; qb += (b[i] - mb) ** 2; }); return p / Math.sqrt(qa * qb); };

// Closed-form odds: normal game results, a normal cut line for the playoffs, average playoff opponents. No random numbers at all.
const NODES = [[-2.857, 0.01126], [-1.356, 0.22208], [0, 0.53333], [1.356, 0.22208], [2.857, 0.01126]];
function analyticOdds(stats, reg, P) {
  const rounds = Math.ceil(Math.log2(P)), n = stats.length, avg = stats.map((s) => [s.mean.slice(0, reg).reduce((a, b) => a + b, 0) / reg, s.sdWeek[0], s.sdSeason[0]]);
  const p = avg.map(([m, sw, ss], t) => NODES.map(([z]) => { let q = 0; avg.forEach(([mj, swj, ssj], j) => { if (j !== t) q += cdf((m + ss * z - mj) / Math.hypot(sw, swj, ssj)); }); return q / (n - 1); }));
  const above = (c, t, k) => cdf((reg * p[t][k] - c) / Math.sqrt(reg * p[t][k] * (1 - p[t][k]) + 0.08)), line = (places) => { let lo = 0, hi = reg; for (let i = 0; i < 24; i++) { const c = (lo + hi) / 2; let s = 0; for (let t = 0; t < n; t++) NODES.forEach(([, w], k) => { s += w * above(c, t, k); }); if (s > places) lo = c; else hi = c; } return lo; };
  const cut = line(P), top = P === 6 ? line(2) : null, make = avg.map((_, t) => NODES.map((_, k) => above(cut, t, k))), wt = make.map((m) => NODES.reduce((s, [, w], k) => s + w * m[k], 0));
  const title = avg.map(([m, sw, ss], t) => NODES.reduce((s, [z, w], k) => { let q = 0, W = 0; avg.forEach(([mj, swj, ssj], j) => { if (j !== t) { q += wt[j] * cdf((m + ss * z - mj) / Math.hypot(sw, swj, ssj)); W += wt[j]; } }); const g = q / W, bye = top === null ? 0 : Math.min(1, above(top, t, k) / Math.max(1e-9, make[t][k])); return s + w * make[t][k] * g ** (rounds - 1) * (top === null ? g : bye + (1 - bye) * g); }, 0));
  const tot = title.reduce((a, b) => a + b, 0); return title.map((x) => x / tot);
}

const rows = [], cost = {}, time = (k, n, f) => { const t = performance.now(), v = f(); (cost[k] ||= []).push((performance.now() - t) / n); return v; };
for (const [key, seed] of CASES) {
  const L = makeLeague(key, { seed }), P = (id) => L.universe.byId.get(id), slots = startingSlots(L.league), T = randomTrades(L, N, { seed, tol: 0.4 }), e = engineFor(L, { sims: 1500 }), e300 = engineFor(L, { sims: 300, seed: 7 }), e6000 = engineFor(L, { sims: 6000, seed: 9 });
  for (const x of [e, e300, e6000]) { x.baseline(); L.teams.forEach((t) => x.leverage(t.rosterId)); }
  const active = L.teams.map((t) => e.playable(t.rosterId)), wire = Object.fromEntries(e.wire.map((w) => [w.id.slice(5), w.v]));
  const after = T.map((t) => [e.rosterAfter(t.a, { add: t.bGives, drop: t.aGives }), e.rosterAfter(t.b, { add: t.aGives, drop: t.bGives })]);
  const variants = T.map((t, i) => ({ teams: [t.ai, t.bi], ids: after[i].map((x) => x.ids) })), base = L.teams.map((t) => e.weekly(e.playable(t.rosterId))), reg = e.sim.reg, PT = L.league.settings.playoff_teams;
  const t0 = performance.now(), ref = referenceSim({ league: L.league, universe: L.universe, rosters: active, variants, wire, sims: REF, seed }); console.log(key, seed, 'reference', ((performance.now() - t0) / 1000).toFixed(0), 's; title odds engine vs reference corr', corr(Object.values(e.baseline()).map((x) => x.title), ref.title).toFixed(3));
  const small = time('player-level simulation, 200 seasons', N, () => referenceSim({ league: L.league, universe: L.universe, rosters: active, variants, wire, sims: 200, seed: seed + 100 }));
  const naive = (ids) => optimalLineup(ids.map(P), slots, (p) => leaguePpg(p, L.league)).total;
  T.forEach((t, i) => {
    const both = (r, f) => [f(r[t.a]), f(r[t.b])], lin = time('expected lineup x odds slope (engine linear)', 1, () => e.trade({ a: t.a, b: t.b, aGives: t.aGives, bGives: t.bGives }, { method: 'linear' })), sea = time('expected lineup + 1500 simulated seasons (engine season)', 1, () => e.trade({ a: t.a, b: t.b, aGives: t.aGives, bGives: t.bGives }));
    const s3 = time('expected lineup + 300 simulated seasons', 1, () => e300.trade({ a: t.a, b: t.b, aGives: t.aGives, bGives: t.bGives })), s6 = time('expected lineup + 6000 simulated seasons', 1, () => e6000.trade({ a: t.a, b: t.b, aGives: t.aGives, bGives: t.bGives }));
    const nv = time('healthy lineup, no byes or injuries', 1, () => [0, 1].map((k) => naive(after[i][k].ids) - naive(active[k ? t.bi : t.ai])));
    const an = time('expected lineup + closed-form odds', 1, () => { const st = base.slice(); st[t.ai] = e.weekly(after[i][0].ids); st[t.bi] = e.weekly(after[i][1].ids); const q0 = analyticOdds(base, reg, PT), q = analyticOdds(st, reg, PT); return [q[t.ai] - q0[t.ai], q[t.bi] - q0[t.bi]]; });
    for (const k of [0, 1]) rows.push({ league: `${key}-${seed}`, ref: ref.variants[i].title[k], se: ref.variants[i].se[k], refPoints: ref.variants[i].points[k], price: both(lin, (x) => x.market.value)[k], vor: both(lin, (x) => x.production.aboveReplacement)[k], naive: nv[k], linear: both(lin, (x) => x.utility.title)[k], lineup: both(lin, (x) => x.utility.lineupPerWeek)[k], analytic: an[k], season1500: both(sea, (x) => x.utility.title)[k], season300: both(s3, (x) => x.utility.title)[k], season6000: both(s6, (x) => x.utility.title)[k], player200: small.variants[i].title[k] });
  });
}
const NAMES = { price: 'summed market price', vor: 'summed value over replacement', naive: 'healthy lineup, no byes or injuries', linear: 'expected lineup x odds slope (engine linear)', analytic: 'expected lineup + closed-form odds', season300: 'expected lineup + 300 simulated seasons', season1500: 'expected lineup + 1500 simulated seasons (engine season)', season6000: 'expected lineup + 6000 simulated seasons', player200: 'player-level simulation, 200 seasons' };
const clear = rows.filter((r) => Math.abs(r.ref) > 2 * r.se && Math.abs(r.ref) > 0.003), leagues = [...new Set(rows.map((r) => r.league))], out = {}, med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const stat = (f) => { const v = leagues.map((l) => f(rows.filter((r) => r.league === l), clear.filter((r) => r.league === l))), m = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)); return { mean: +m.toFixed(4), ci: [+(m - 2.776 * sd / Math.sqrt(v.length)).toFixed(4), +(m + 2.776 * sd / Math.sqrt(v.length)).toFixed(4)] }; };
for (const [k, name] of Object.entries(NAMES)) {
  const o = out[name] = { rankCorrelation: stat((a) => corr(rank(a.map((r) => r[k])), rank(a.map((r) => r.ref)))), signCorrect: stat((_, c) => c.filter((r) => Math.sign(r[k]) === Math.sign(r.ref)).length / c.length), msPerTrade: cost[name] ? +med(cost[name]).toFixed(3) : 0 };
  if (!['price', 'vor', 'naive'].includes(k)) o.rmseTitlePoints = stat((a) => 100 * Math.sqrt(a.reduce((s, r) => s + (r[k] - r.ref) ** 2, 0) / a.length));
  console.log(name.padEnd(58), 'rho', o.rankCorrelation.mean, 'sign', o.signCorrect.mean, 'rmse', o.rmseTitlePoints?.mean ?? '-', 'ms', o.msPerTrade);
}
const bias = stat((a) => a.reduce((s, r) => s + r.lineup, 0) / a.length - a.reduce((s, r) => s + r.refPoints, 0) / a.length), slope = stat((a) => corr(a.map((r) => r.lineup), a.map((r) => r.refPoints)));
writeFileSync(new URL('../results/formulations.json', import.meta.url), JSON.stringify({ _meta: { label: 'SYNTHETIC', truth: `player-level season simulation, ${REF} seasons per league (learning managers, injury spells, gamma scores)`, leagues, sides: rows.length, sidesWithClearTruth: clear.length, interval: 't interval over the 5 leagues', note: 'the truth shares projections with the engine, so this measures approximation error only, not forecast error (see trades_real.json for real outcomes)', medianReferenceSe: +med(rows.map((r) => r.se)).toFixed(4), lineupPointsCorrelation: slope, lineupPointsBias: bias }, methods: out }, null, 1) + '\n');
console.log('lineup points corr', slope, 'bias', bias, 'clear sides', clear.length, '/', rows.length);
