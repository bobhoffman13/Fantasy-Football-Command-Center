// Stress test of the pick forecast: seasons from worlds that DIFFER from the one simulate.mjs was calibrated in, scored with the UNCHANGED forecast.
// Everything is invented (random strengths, schedules, fixed seed); no real league, team or manager. Results are SYNTHETIC, not historical.
//   node prototypes/trade/c-picks/experiments/stress.mjs          prints the scenario table of STRESS.md (about 15 s)
//   node prototypes/trade/c-picks/experiments/stress.mjs json     the same summary as JSON
//
// The forecast is exactly the lab's: strength = record after 3 games plus the roster as tie-break (adapter.mjs, as in simulate.mjs), the standings r of
// picks.json for the weeks played (simulate.mjs modelR) or for the seasons ahead (slotOutlook.standings), slot chances from picks.mjs slotDistribution,
// prices from valuation.mjs methods on FantasyCalc's 2027 1st rows. Nothing is retuned per world: the lab does not know which world it is in.
// Target, as in simulate.mjs: the tier price of the slot the pick became, on today's rows.
import { readFileSync } from 'node:fs';
import { methods } from '../valuation.mjs';
import { slotDistribution, normalCdf } from '../picks.mjs';
import { ROWS, rng, modelR, playoffTeams, WORLD } from './simulate.mjs';

const PICKS = JSON.parse(readFileSync(new URL('../../shared/params/picks.json', import.meta.url)));
const sum = (a) => a.reduce((s, x) => s + x, 0), mean = (a) => sum(a) / a.length;
const normalInv = (p) => { let a = -8, b = 8; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (normalCdf(m) < p) a = m; else b = m; } return (a + b) / 2; };
const shuffle = (a, R) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R.u() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const hash = (s) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

/** The calibration world of simulate.mjs, plus switches that are all OFF here. Every scenario changes only what it names. */
export const BASE = { n: 12, playoffs: null, skill: WORLD.skill, tau: WORLD.tau, weeks: WORLD.weeks, noise: 'normal', df: null, varScale: 1, week: 0, ahead: 0,
  yearRho: 1, preCorr: 1, bias: null, events: [], lineup: [], order: 'standings', playoffBy: 'result' };

const sc = (group, name, change) => ({ group, name, change, world: { ...BASE, ...change } });
/** Named scenarios; `change` is what differs from the calibration world (printed). */
export const SCENARIOS = [
  sc('reference', 'calibration world, week 0', {}),
  sc('reference', 'calibration world, week 8', { week: 8 }),
  // weekly score noise
  sc('noise', 'Student-t (3 df) weekly noise, same variance, week 0', { noise: 't', df: 3 }),
  sc('noise', 'weekly variance 1.5x, week 0', { varScale: 1.5 }),
  sc('noise', 'weekly variance 2x, week 0', { varScale: 2 }),
  sc('noise', 'Student-t (3 df) and variance 2x, week 0', { noise: 't', df: 3, varScale: 2 }),
  sc('noise', 'weekly variance 1.5x, week 8', { varScale: 1.5, week: 8 }),
  sc('noise', 'Student-t (3 df) and variance 2x, week 8', { noise: 't', df: 3, varScale: 2, week: 8 }),
  // strength that changes during the season
  sc('strength moves', 'injury shocks: 3 random teams -1.0 sd at week 5, week 0', { events: [{ kind: 'shock', week: 5, who: 'random', count: 3, delta: -1 }] }),
  sc('strength moves', 'rebuilders improve: 4 weakest +0.1 sd per week, week 0', { events: [{ kind: 'drift', from: 1, who: 'bottom', count: 4, delta: 0.1 }] }),
  sc('strength moves', 'contender collapse: 2 strongest -2.0 sd at week 9, week 0', { events: [{ kind: 'shock', week: 9, who: 'top', count: 2, delta: -2 }] }),
  sc('strength moves', 'contender collapse: 2 strongest -2.0 sd at week 9, week 8', { week: 8, events: [{ kind: 'shock', week: 9, who: 'top', count: 2, delta: -2 }] }),
  sc('strength moves', 'random walk: every team +0.25 sd x N(0,1) per week, week 0', { events: [{ kind: 'walk', from: 1, sd: 0.25 }] }),
  sc('strength moves', 'random walk: every team +0.25 sd x N(0,1) per week, week 8', { week: 8, events: [{ kind: 'walk', from: 1, sd: 0.25 }] }),
  // strength estimated with error (week 0: from week 3 on the record outweighs the roster)
  sc('rating error', 'noisier rating: roster error 1.6 (calibrated 1.15), week 0', { tau: 1.6 }),
  sc('rating error', 'much noisier rating: roster error 2.3, week 0', { tau: 2.3 }),
  sc('rating error', 'value overrates old rosters (bias +1 x age, age uncorrelated with strength), week 0', { bias: { b: 1, rho: 0 } }),
  sc('rating error', 'value overrates old rosters, old rosters are the strong ones (age corr 0.5), week 0', { bias: { b: 1, rho: 0.5 } }),
  sc('rating error', 'value underrates old contenders (bias -1 x age, age corr 0.5 with strength), week 0', { bias: { b: -1, rho: 0.5 } }),
  // lineup behaviour late in the season
  sc('behaviour', 'tanking: 4 worst by record from week 10 play 1.5 sd weaker, week 0', { lineup: [{ from: 10, who: 'bottom', count: 4, delta: -1.5 }] }),
  sc('behaviour', 'tanking: 4 worst by record from week 10 play 1.5 sd weaker, week 8', { week: 8, lineup: [{ from: 10, who: 'bottom', count: 4, delta: -1.5 }] }),
  sc('behaviour', 'opposite: 4 worst play +0.5 sd harder, 2 best coast -0.5 sd from week 10, week 8', { week: 8, lineup: [{ from: 10, who: 'bottom', count: 4, delta: 0.5 }, { from: 10, who: 'top', count: 2, delta: -0.5 }] }),
  // draft order rules other than the assumed reverse standings + playoff result
  sc('order rule', 'non-playoff teams by reverse max PF, week 0', { order: 'maxpf' }),
  sc('order rule', 'non-playoff teams by reverse max PF, week 8', { order: 'maxpf', week: 8 }),
  sc('order rule', 'lottery among non-playoff teams, worst most tickets, week 0', { order: 'lottery' }),
  sc('order rule', 'lottery among non-playoff teams, worst most tickets, week 8', { order: 'lottery', week: 8 }),
  sc('order rule', 'lottery among non-playoff teams, equal odds, week 8', { order: 'lotteryEqual', week: 8 }),
  sc('order rule', 'playoff teams by record instead of playoff finish, week 8', { playoffBy: 'record', week: 8 }),
  sc('order rule', 'consolation bracket decides (winner picks first), week 0', { order: 'toilet' }),
  sc('order rule', 'consolation bracket decides (winner picks first), week 8', { order: 'toilet', week: 8 }),
  // league size and playoff size
  sc('league size', '8 teams, 4 playoff teams, week 0', { n: 8 }),
  sc('league size', '10 teams, 4 playoff teams, week 0', { n: 10 }),
  sc('league size', '14 teams, 6 playoff teams, week 0', { n: 14 }),
  sc('league size', '12 teams, 4 playoff teams (assumed 6), week 0', { playoffs: 4 }),
  sc('league size', '12 teams, 4 playoff teams (assumed 6), week 8', { playoffs: 4, week: 8 }),
  sc('league size', '10 teams, 6 playoff teams (assumed 4), week 8', { n: 10, playoffs: 6, week: 8 }),
  // forecast horizon
  sc('horizon', 'calibration world, week 4', { week: 4 }),
  sc('horizon', 'calibration world, week 12', { week: 12 }),
  sc('horizon', 'offseason, next year\'s draft decided a season later (1 ahead), year-to-year strength corr 0.65', { ahead: 1, yearRho: 0.65 }),
  sc('horizon', 'offseason, 2 seasons ahead, year-to-year strength corr 0.65', { ahead: 2, yearRho: 0.65 }),
  sc('horizon', 'offseason, 1 ahead, fast turnover: year-to-year corr 0.35', { ahead: 1, yearRho: 0.35 }),
  sc('horizon', 'offseason, 2 ahead, fast turnover: year-to-year corr 0.35', { ahead: 2, yearRho: 0.35 }),
  // adversarial: the preseason roster says almost nothing about this season
  sc('adversarial', 'preseason strength corr 0.2 with the season, week 0', { preCorr: 0.2, tau: 0.3 }),
  sc('adversarial', 'preseason strength corr 0.2 with the season, week 4', { preCorr: 0.2, tau: 0.3, week: 4 }),
  sc('adversarial', 'preseason strength corr 0.2 with the season, week 8', { preCorr: 0.2, tau: 0.3, week: 8 }),
];

/** Weekly noise with variance varScale. Student-t is scaled to the same variance as N(0,1) before varScale. */
function noiseOf(W, R) {
  const k = Math.sqrt(W.varScale);
  if (W.noise !== 't') return () => k * R.g();
  const s = Math.sqrt((W.df - 2) / W.df);
  return () => { let c = 0; for (let i = 0; i < W.df; i++) c += R.g() ** 2; return k * s * R.g() / Math.sqrt(c / W.df); };
}
const pickTeams = (T, who, count, key, R) => (who === 'random' ? shuffle([...T], R) : [...T].sort((a, b) => (who === 'top' ? key(b) - key(a) : key(a) - key(b)))).slice(0, count);

/** One season in world W. Returns the teams with { snap (the lab's strength at W.week), slot (1 = first pick) }. */
export function season(W, R) {
  const n = W.n, P = W.playoffs ?? playoffTeams(n), noise = noiseOf(W, R);
  const T = Array.from({ length: n }, (_, i) => ({ i, pre: R.g(), wins: 0, pf: 0, pp: 0, off: 0 }));
  for (const t of T) {
    t.age = W.bias ? W.bias.rho * t.pre + Math.sqrt(1 - W.bias.rho ** 2) * R.g() : 0;
    t.seen = t.pre + W.tau * R.g() + (W.bias ? W.bias.b * t.age : 0);
    const k = W.yearRho ** W.ahead * W.preCorr; t.theta = k * t.pre + Math.sqrt(1 - k * k) * R.g(); // the strength of the season that decides the draft
  }
  const seenMax = Math.max(...T.map((t) => Math.exp(0.3 * t.seen)));
  const snap = (w) => { for (const t of T) t.snap = (w >= 3 ? 10 * t.wins / w : 0) + Math.exp(0.3 * t.seen) / seenMax; }; // adapter.mjs strength, as simulate.mjs
  const record = (t) => t.wins + t.pf * 1e-6, raw = (t) => W.skill * t.theta + noise();
  if (W.week === 0) snap(0);
  const drifting = new Map();
  for (let w = 1; w <= W.weeks; w++) {
    for (const e of W.events) {
      if (e.kind === 'shock' && e.week === w) for (const t of pickTeams(T, e.who, e.count, (x) => x.theta, R)) t.theta += e.delta;
      if (e.kind === 'drift' && w === e.from) drifting.set(e, new Set(pickTeams(T, e.who, e.count, (x) => x.theta, R)));
      if (e.kind === 'drift' && w >= e.from) for (const t of drifting.get(e)) t.theta += e.delta;
      if (e.kind === 'walk' && w >= e.from) for (const t of T) t.theta += e.sd * R.g();
    }
    for (const l of W.lineup) if (w === l.from) for (const t of pickTeams(T, l.who, l.count, record, R)) t.off += l.delta; // decided once, on the record so far
    const o = shuffle([...T], R);
    for (let j = 0; j + 1 < n; j += 2) {
      const ra = raw(o[j]), rb = raw(o[j + 1]), a = ra + W.skill * o[j].off, b = rb + W.skill * o[j + 1].off; // a benched line-up loses points, not potential points
      o[j].pf += a; o[j + 1].pf += b; o[j].pp += ra + Math.abs(0.5 * R.g()); o[j + 1].pp += rb + Math.abs(0.5 * R.g()); (a > b ? o[j] : o[j + 1]).wins++;
    }
    if (w === W.week) snap(w);
  }
  const score = (t) => W.skill * t.theta + noise(), game = (a, b) => (score(a) > score(b) ? [a, b] : [b, a]);
  const seeds = [...T].sort((a, b) => b.wins - a.wins || b.pf - a.pf), playoff = seeds.slice(0, P), out = seeds.slice(P);
  let playoffOrder;
  if (W.playoffBy === 'record') playoffOrder = [...playoff].reverse();
  else { // simulate.mjs: losers of earlier rounds pick earlier, worse seed first; the champion picks last
    const lost = []; let alive;
    if (P === 6) { const [w1, l1] = game(playoff[2], playoff[5]), [w2, l2] = game(playoff[3], playoff[4]); lost.push([l1, l2]); const rest = [w1, w2].sort((a, b) => playoff.indexOf(b) - playoff.indexOf(a)); alive = [[playoff[0], rest[0]], [playoff[1], rest[1]]]; }
    else alive = [[playoff[0], playoff[3]], [playoff[1], playoff[2]]];
    const semis = alive.map(([a, b]) => game(a, b)); lost.push(semis.map((x) => x[1])); const [champ, runner] = game(semis[0][0], semis[1][0]); lost.push([runner]);
    playoffOrder = [...lost.flatMap((g) => g.sort((a, b) => playoff.indexOf(b) - playoff.indexOf(a))), champ];
  }
  let early;
  if (W.order === 'standings') early = [...out].reverse();
  else if (W.order === 'maxpf') early = [...out].sort((a, b) => a.pp - b.pp);
  else if (W.order === 'lottery' || W.order === 'lotteryEqual') {
    const pool = [...out].reverse(), wts = pool.map((_, k) => (W.order === 'lottery' ? pool.length - k : 1)); early = [];
    while (pool.length) { let x = R.u() * sum(wts), k = 0; while (k < wts.length - 1 && x > wts[k]) x -= wts[k++]; early.push(pool.splice(k, 1)[0]); wts.splice(k, 1); }
  } else if (W.order === 'toilet') { // simulate.mjs: three rounds of random pairings, most wins picks first
    const c = out.map((t) => ({ t, w: 0 })); for (let g = 0; g < 3; g++) { const o = shuffle([...c], R); for (let j = 0; j + 1 < o.length; j += 2) (score(o[j].t) > score(o[j + 1].t) ? o[j] : o[j + 1]).w++; }
    early = c.sort((a, b) => b.w - a.w || a.t.wins - b.t.wins).map((x) => x.t);
  } else throw new Error(`unknown order ${W.order}`);
  [...early, ...playoffOrder].forEach((t, k) => { t.slot = k + 1; });
  return T;
}

/** The lab's correlation for this forecast: weeks played this season, or seasons ahead from the off-season (picks.mjs correlationAt, standings). */
export const labR = (W, shrink = 1) => shrink * (W.ahead > 0 ? PICKS.slotOutlook.standings[Math.min(W.ahead, PICKS.slotOutlook.standings.length - 1)] : modelR(W.week, 'standings'));
const ZC = new Map();
function dist(n, i, r) { const key = `${n}:${r.toFixed(5)}`; if (!ZC.has(key)) { const z = Array.from({ length: n }, (_, k) => normalInv((k + 0.5) / n)); ZC.set(key, z.map((_, k) => (r > 0 ? slotDistribution(z, k, Math.min(0.995, r)) : new Array(n).fill(1 / n)))); } return ZC.get(key)[i]; }
const tierPrice = (slot, n) => ROWS.tiers[slot <= n / 3 ? 'early' : slot <= 2 * n / 3 ? 'mid' : 'late'];
/** Central range of a slot distribution: first slot with cdf >= lo, first with cdf >= hi, and the probability the forecast itself puts inside. */
function range(p, lo, hi) { let c = 0, a = null, b = null; const cdf = p.map((x) => (c += x)); for (let k = 0; k < p.length; k++) { if (a === null && cdf[k] >= lo - 1e-12) a = k + 1; if (b === null && cdf[k] >= hi - 1e-12) b = k + 1; } return { a, b, stated: cdf[b - 1] - (a > 1 ? cdf[a - 2] : 0) }; }

/** Safeguards measured, never applied in valuation.mjs: S1 shrinks r by 0.85 everywhere (the ratio of best-fit to lab r under the other order rules at 9 games, PICK-VALUATION.md 4.3: 0.68 to 0.73 against 0.82); S2 also falls back to A (r 0) for picks 2+ seasons ahead. */
export const SAFEGUARDS = { S1: { label: 'r x 0.85', r: (W) => labR(W, 0.85) }, S2: { label: 'r x 0.85, and A (r 0) from 2 seasons ahead', r: (W) => (W.ahead >= 2 ? 0 : labR(W, 0.85)) } };

/** Scores one scenario. Definitions shared with simulate.mjs: target V, value RMSE, RMSE with the league-wide shift removed. New ones are marked NEW. */
export function runScenario(s, { leagues = 1000, seed = 20261227 } = {}) {
  const W = s.world, n = W.n, R = rng(seed ^ hash(s.name)), r = labR(W), U = (ROWS.tiers.early + ROWS.tiers.mid + ROWS.tiers.late) / 3, mid = (n + 1) / 2;
  const rows = [], seasons = [];
  for (let l = 0; l < leagues; l++) {
    const T = season(W, R), pos = [...T].sort((a, b) => a.snap - b.snap), here = [];
    pos.forEach((t, i) => {
      const p = dist(n, i, r), m = methods(ROWS, { p, n }), V = tierPrice(t.slot, n), c = m.confidence;
      const safe = Object.fromEntries(Object.entries(SAFEGUARDS).map(([k, g]) => { const q = dist(n, i, g.r(W)); return [k, { p: q, B: methods(ROWS, { p: q, n }).B, E: sum(q.map((x, j) => x * (j + 1))) }]; }));
      const x = { i, slot: t.slot, V, m, slotA: mid, slotB: m.expectedSlot, slotC: c * m.expectedSlot + (1 - c) * mid, r80: range(p, 0.1, 0.9), r50: range(p, 0.25, 0.75), safe };
      rows.push(x); here.push(x);
    });
    seasons.push({ B: sum(here.map((x) => Math.abs(x.m.B - x.V))), A: sum(here.map((x) => Math.abs(x.m.A - x.V))), U: sum(here.map((x) => Math.abs(U - x.V))),
      S1: sum(here.map((x) => Math.abs(x.safe.S1.B - x.V))), S2: sum(here.map((x) => Math.abs(x.safe.S2.B - x.V))) });
  }
  const r1 = (x) => Math.round(x * 1000) / 1000, r0 = (x) => Math.round(x);
  const value = (f) => { const e = rows.map((x) => f(x) - x.V), sh = mean(e); return { mae: r0(mean(e.map(Math.abs))), rmse: r0(Math.sqrt(mean(e.map((d) => d * d)))), rmseShifted: r0(Math.sqrt(mean(e.map((d) => (d - sh) ** 2)))) }; };
  const slot = (f) => ({ mae: r1(mean(rows.map((x) => Math.abs(f(x) - x.slot)))), within2: r1(mean(rows.map((x) => (Math.abs(f(x) - x.slot) <= 2 ? 1 : 0)))) });
  const cover = (k) => ({ stated: r1(mean(rows.map((x) => x[k].stated))), realised: r1(mean(rows.map((x) => (x.slot >= x[k].a && x.slot <= x[k].b ? 1 : 0)))) });
  const safeCover = (k, lo, hi) => { const g = rows.map((x) => range(x.safe[k].p, lo, hi)); return { stated: r1(mean(g.map((y) => y.stated))), realised: r1(mean(rows.map((x, j) => (x.slot >= g[j].a && x.slot <= g[j].b ? 1 : 0)))) }; };
  const beats = (k, a = 'B') => r1(mean(seasons.map((x) => (x[a] < x[k] ? 1 : x[a] === x[k] ? 0.5 : 0))));
  const group = (lo, hi) => { const g = rows.filter((x) => x.i >= lo && x.i < hi); return r0(mean(g.map((x) => x.m.B - x.V))); };
  return {
    group: s.group, name: s.name, change: s.change, n, labR: r1(r), leagues,
    slot: { A: slot((x) => x.slotA), B: slot((x) => x.slotB), C: slot((x) => x.slotC) }, // NEW: A's slot = the middle slot, C's = the mean of c x B's chances + (1 - c) x uniform; D has no slot
    rangeB: { p80: cover('r80'), p50: cover('r50') }, // NEW: central ranges of B's slot chances; stated = the chance B itself puts inside (slots are whole numbers)
    value: { A: value((x) => x.m.A), B: value((x) => x.m.B), C: value((x) => x.m.C), D: value((x) => x.m.D) },
    bBias: { weakestThird: group(0, n / 3), strongestThird: group((2 * n) / 3, n) }, // simulate.mjs 4.1: B bias within strength groups
    bBeatsA: { raw: beats('A'), shiftRemoved: beats('U') }, // NEW: share of seasons where B's summed absolute value error is below A's (raw), or below the equal mix (A with its constant shift removed)
    safeguards: Object.fromEntries(Object.keys(SAFEGUARDS).map((k) => [k, { p80: safeCover(k, 0.1, 0.9), p50: safeCover(k, 0.25, 0.75), value: value((x) => x.safe[k].B), beatsA: beats('U', k), beatsB: beats('B', k) }])),
  };
}

export function run({ leagues = 1000, seed = 20261227, only = null } = {}) {
  return SCENARIOS.filter((s) => !only || only.includes(s.name)).map((s) => runScenario(s, { leagues, seed }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const res = run();
  if (process.argv[2] === 'json') { console.log(JSON.stringify(res, null, 1)); process.exit(0); }
  const f = (x) => Math.round(x).toLocaleString('en-US'), pc = (x) => `${Math.round(100 * x)}`;
  console.log(`SYNTHETIC. Calibration world: ${JSON.stringify(BASE)}. Target tiers ${JSON.stringify(ROWS.tiers)}, generic ${ROWS.generic}. ${res[0].leagues} leagues per scenario.`);
  console.log('| scenario (what differs) | lab r | slot MAE A / B / C | within 2 A / B / C % | B 80% range stated / held % | B 50% stated / held % | value MAE A / B / C / D | value RMSE shift removed A / B / C / D | B bias weakest / strongest third | B beats A per season raw / shift removed % | S1: 80% / 50% held of stated %, RMSE B shift removed, beats A % | S2: same |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const x of res) console.log(`| ${x.name} | ${x.labR.toFixed(2)} | ${['A', 'B', 'C'].map((k) => x.slot[k].mae.toFixed(2)).join(' / ')} | ${['A', 'B', 'C'].map((k) => pc(x.slot[k].within2)).join(' / ')} | ${pc(x.rangeB.p80.stated)} / ${pc(x.rangeB.p80.realised)} | ${pc(x.rangeB.p50.stated)} / ${pc(x.rangeB.p50.realised)} | ${['A', 'B', 'C', 'D'].map((k) => f(x.value[k].mae)).join(' / ')} | ${['A', 'B', 'C', 'D'].map((k) => f(x.value[k].rmseShifted)).join(' / ')} | ${f(x.bBias.weakestThird)} / ${f(x.bBias.strongestThird)} | ${pc(x.bBeatsA.raw)} / ${pc(x.bBeatsA.shiftRemoved)} | ${['S1', 'S2'].map((k) => `${pc(x.safeguards[k].p80.realised)} of ${pc(x.safeguards[k].p80.stated)}, ${pc(x.safeguards[k].p50.realised)} of ${pc(x.safeguards[k].p50.stated)}, ${f(x.safeguards[k].value.rmseShifted)}, ${pc(x.safeguards[k].beatsA)}`).join(' | ')} |`);
}
