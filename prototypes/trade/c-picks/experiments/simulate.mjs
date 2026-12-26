// Synthetic-league experiment: how well does each pick valuation method (valuation.mjs A, B, C, D) predict the price of the slot a pick actually becomes?
// Everything is invented: random team strengths, random schedules, fixed seed. No real league, team or manager.
//   node prototypes/trade/c-picks/experiments/simulate.mjs            prints the tables of PICK-VALUATION.md (about 20 s)
//
// World (ASSUMPTION, calibrated, see calibrate()): true strength theta ~ N(0, 1); a weekly score is skill * theta + N(0, 1); the owner sees the roster as
// theta + tau * N(0, 1) before week 1 (the lab's "roster value"). 14 regular-season weeks, random pairings. After 3 games the lab ranks teams by record,
// the roster breaking ties (adapter.mjs strength), and uses picks.json's correlation for the weeks played (picks.mjs correlationAt).
// Target: the provider's tier price of the slot the pick becomes (FantasyCalc 2027 1st, superflex 12 half PPR, 2026-12-26), i.e. "what it would cost today
// if its slot were known". This isolates the slot question from the market's drift over time, which this experiment does not model.
import { readFileSync } from 'node:fs';
import { readMarket, rowsFor, methods } from '../valuation.mjs';
import { slotDistribution, normalCdf } from '../picks.mjs';

const PICKS = JSON.parse(readFileSync(new URL('../../shared/params/picks.json', import.meta.url)));
const DATA = JSON.parse(readFileSync(new URL('../data/fantasycalc-picks-2026-12-26.json', import.meta.url)));
export const ROWS = rowsFor(readMarket(DATA.settings['superflex-12-ppr0.5'], { n: 12 }), 2027, 1);
export const WORLD = { skill: 0.5, tau: 1.15, weeks: 14, label: 'ASSUMPTION, calibrated by calibrate() to the REAL correlations of picks.json (0.44 before week 1, 0.82 after week 9)' };
export const RULES = ['standings', 'potentialPoints', 'lottery', 'toilet'];

const sum = (a) => a.reduce((s, x) => s + x, 0);
const normalInv = (p) => { let a = -8, b = 8; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (normalCdf(m) < p) a = m; else b = m; } return (a + b) / 2; };
export function rng(seed) { let s = seed >>> 0; const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return { u, g: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) }; }
const shuffle = (a, R) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R.u() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const playoffTeams = (n) => (n <= 10 ? 4 : 6); // ASSUMPTION: common Sleeper set-ups

/** The lab's correlation for the next draft after w games (picks.mjs correlationAt, standings). */
export function modelR(w, rule = 'standings') {
  const look = PICKS.slotOutlook, base = look[rule === 'potentialPoints' ? 'potentialPoints' : 'standings'][0];
  if (!w) return base;
  const k = [[0, base], ...Object.entries(look.afterWeek).map(([a, r]) => [+a, r]).sort((a, b) => a[0] - b[0]), [14, 0.99]], i = k.findIndex(([x]) => x >= w); if (i < 0) return 0.99;
  const [w0, r0] = k[Math.max(0, i - 1)], [w1, r1] = k[i]; return w1 === w0 ? r1 : r0 + (r1 - r0) * (w - w0) / (w1 - w0);
}

/** One season: returns per team { theta, seen, snapshots: { [w]: strength }, slot } (slot 1 = first pick). */
export function season(n, R, { rule = 'standings', skill = WORLD.skill, tau = WORLD.tau, weeks = WORLD.weeks, at = [0, 3, 6, 9, 12, 14] } = {}) {
  const T = Array.from({ length: n }, (_, i) => ({ i, theta: R.g(), wins: 0, pf: 0, pp: 0, snap: {} }));
  for (const t of T) t.seen = t.theta + tau * R.g();
  const seenMax = Math.max(...T.map((t) => Math.exp(0.3 * t.seen))), score = (t) => skill * t.theta + R.g();
  const snap = (w) => { for (const t of T) t.snap[w] = (w >= 3 ? 10 * t.wins / w : 0) + Math.exp(0.3 * t.seen) / seenMax; }; // adapter.mjs strength
  if (at.includes(0)) snap(0);
  for (let w = 1; w <= weeks; w++) {
    const o = shuffle([...T], R);
    for (let j = 0; j + 1 < n; j += 2) { const a = score(o[j]), b = score(o[j + 1]); o[j].pf += a; o[j + 1].pf += b; o[j].pp += a + Math.abs(0.5 * R.g()); o[j + 1].pp += b + Math.abs(0.5 * R.g()); (a > b ? o[j] : o[j + 1]).wins++; }
    if (at.includes(w)) snap(w);
  }
  const P = playoffTeams(n), standing = [...T].sort((a, b) => b.wins - a.wins || b.pf - a.pf), playoff = standing.slice(0, P), out = standing.slice(P), game = (a, b) => (score(a) > score(b) ? [a, b] : [b, a]);
  // playoffs: losers of earlier rounds pick earlier, worse seed first; the champion picks last
  const seeds = playoff, lost = [];
  let alive;
  if (P === 6) { const [w1, l1] = game(seeds[2], seeds[5]), [w2, l2] = game(seeds[3], seeds[4]); lost.push([l1, l2]); const rest = [w1, w2].sort((a, b) => seeds.indexOf(b) - seeds.indexOf(a)); alive = [[seeds[0], rest[0]], [seeds[1], rest[1]]]; }
  else alive = [[seeds[0], seeds[3]], [seeds[1], seeds[2]]];
  const semis = alive.map(([a, b]) => game(a, b)); lost.push(semis.map((x) => x[1])); const [champ, runner] = game(semis[0][0], semis[1][0]); lost.push([runner]);
  const playoffOrder = [...lost.flatMap((g) => g.sort((a, b) => seeds.indexOf(b) - seeds.indexOf(a))), champ];
  let order;
  if (rule === 'standings') order = [...[...out].reverse(), ...playoffOrder];
  else if (rule === 'potentialPoints') order = [...T].sort((a, b) => a.pp - b.pp);
  else if (rule === 'lottery') { const pool = [...out].reverse(), drawn = []; let wts = pool.map((_, k) => pool.length - k); while (pool.length) { let x = R.u() * sum(wts), k = 0; while (x > wts[k]) x -= wts[k++]; drawn.push(pool.splice(k, 1)[0]); wts.splice(k, 1); } order = [...drawn, ...playoffOrder]; } // ASSUMPTION: worst team most tickets
  else if (rule === 'toilet') { const c = out.map((t) => ({ t, w: 0 })); for (let g = 0; g < 3; g++) { const o = shuffle([...c], R); for (let j = 0; j + 1 < o.length; j += 2) (score(o[j].t) > score(o[j + 1].t) ? o[j] : o[j + 1]).w++; } order = [...c.sort((a, b) => b.w - a.w || a.t.wins - b.t.wins).map((x) => x.t), ...playoffOrder]; } // consolation winner picks first
  else throw new Error(`unknown rule ${rule}`);
  order.forEach((t, k) => { t.slot = k + 1; });
  return T;
}

const ZCACHE = new Map();
/** Slot chances of the team at strength position i (0 = weakest) for correlation r, same as projectLeague without ties. */
function dist(n, i, r) { const key = `${n}:${r.toFixed(4)}`; if (!ZCACHE.has(key)) { const z = Array.from({ length: n }, (_, k) => normalInv((k + 0.5) / n)); ZCACHE.set(key, z.map((_, k) => slotDistribution(z, k, Math.min(0.995, r)))); } return ZCACHE.get(key)[i]; }
const tierPrice = (slot, n) => ROWS.tiers[slot <= n / 3 ? 'early' : slot <= 2 * n / 3 ? 'mid' : 'late'];

/** Runs `leagues` seasons and scores every method at every snapshot. Returns one row per week played. */
export function evaluate({ n = 12, rule = 'standings', leagues = 2000, seed = 20261226, at = [0, 3, 6, 9, 12, 14], world = {} } = {}) {
  const R = rng(seed + n * 101 + RULES.indexOf(rule) * 7), acc = Object.fromEntries(at.map((w) => [w, []]));
  for (let l = 0; l < leagues; l++) {
    const T = season(n, R, { rule, at, ...world });
    for (const w of at) {
      const pos = [...T].sort((a, b) => a.snap[w] - b.snap[w]), r = modelR(w, rule);
      pos.forEach((t, i) => { const p = dist(n, i, r), m = methods(ROWS, { p, n }); acc[w].push({ i, slot: t.slot, V: tierPrice(t.slot, n), m, p }); });
    }
  }
  return at.map((w) => summarise(acc[w], n, w, modelR(w, rule)));
}

const GRID = Array.from({ length: 40 }, (_, k) => Math.min(0.99, 0.025 * (k + 1)));
function summarise(rows, n, w, r) {
  const keys = ['A', 'B', 'C', 'D', 'Dmult'], third = (i) => (i < n / 3 ? 'weakest' : i < 2 * n / 3 ? 'middle' : 'strongest'), out = { w, modelR: r, count: rows.length, meanV: sum(rows.map((x) => x.V)) / rows.length };
  // shift: each method's league-wide mean error. It is an identity (generic minus equal mix for A, 0 for B), so RMSE is also given with it removed:
  // what is left is the part of the error that comes from telling weak from strong teams apart
  const shift = Object.fromEntries(keys.map((k) => [k, sum(rows.map((x) => x.m[k] - x.V)) / rows.length]));
  const stat = (list) => Object.fromEntries(keys.map((k) => { const e = list.map((x) => x.m[k] - x.V); return [k, { bias: sum(e) / e.length, rmse: Math.sqrt(sum(e.map((x) => x * x)) / e.length), rmseShifted: Math.sqrt(sum(e.map((x) => (x - shift[k]) ** 2)) / e.length), biasShifted: sum(e) / e.length - shift[k] }]; }));
  out.all = stat(rows); out.byStrength = Object.fromEntries(['weakest', 'middle', 'strongest'].map((g) => [g, stat(rows.filter((x) => third(x.i) === g))]));
  out.realisedBy = Object.fromEntries(['weakest', 'middle', 'strongest'].map((g) => { const l = rows.filter((x) => third(x.i) === g); return [g, { V: sum(l.map((x) => x.V)) / l.length, slot: sum(l.map((x) => x.slot)) / l.length, expectedSlot: sum(l.map((x) => x.m.expectedSlot)) / l.length }]; }));
  const G = ROWS.generic, dx = rows.map((x) => x.m.B - G), dy = rows.map((x) => x.V - G);
  out.cUnbiased = sum(dy) / sum(dx); out.cMse = sum(dx.map((x, k) => x * dy[k])) / sum(dx.map((x) => x * x));
  const mB = sum(rows.map((x) => x.m.B)) / rows.length, mV = out.meanV; out.slopeVonB = sum(rows.map((x) => (x.m.B - mB) * (x.V - mV))) / sum(rows.map((x) => (x.m.B - mB) ** 2));
  const strongest = rows.filter((x) => x.i === n - 1); out.strongestEarly = { model: sum(strongest.map((x) => sum(x.p.slice(0, Math.floor(n / 3))))) / strongest.length, realised: strongest.filter((x) => x.slot <= n / 3).length / strongest.length };
  const weakest = rows.filter((x) => x.i === 0); out.weakestEarly = { model: sum(weakest.map((x) => sum(x.p.slice(0, Math.floor(n / 3))))) / weakest.length, realised: weakest.filter((x) => x.slot <= n / 3).length / weakest.length };
  // the correlation that fits the realised slots best (log loss over a grid): what r should have been
  let best = null; for (const g of GRID) { const ll = -sum(rows.map((x) => Math.log(Math.max(1e-12, dist(n, x.i, g)[x.slot - 1])))) / rows.length; if (!best || ll < best.ll) best = { r: g, ll }; }
  out.fittedR = best.r; out.logLossModel = -sum(rows.map((x) => Math.log(Math.max(1e-12, x.p[x.slot - 1])))) / rows.length; out.logLossFitted = best.ll;
  out.confidence = sum(rows.map((x) => x.m.confidence)) / rows.length;
  return out;
}

/** Grid search for the two world constants against the REAL correlations (picks.json): 0.44 before week 1, 0.82 after week 9. */
export function calibrate({ leagues = 800, seed = 7 } = {}) {
  const res = [];
  for (const skill of [0.34, 0.38, 0.42, 0.46, 0.5]) for (const tau of [0.75, 0.85, 0.95, 1.05, 1.15]) {
    const e = evaluate({ n: 12, leagues, seed, at: [0, 3, 6, 9], world: { skill, tau } }), f = Object.fromEntries(e.map((x) => [x.w, x.fittedR]));
    res.push({ skill, tau, r0: f[0], r3: f[3], r6: f[6], r9: f[9], err: (f[0] - 0.4381) ** 2 + (f[9] - 0.8217) ** 2 });
  }
  return res.sort((a, b) => a.err - b.err);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const f = (x) => Math.round(x).toLocaleString('en-US'), arg = process.argv[2];
  if (arg === 'calibrate') { for (const c of calibrate().slice(0, 6)) console.log(JSON.stringify(c)); process.exit(0); }
  console.log(`World: ${JSON.stringify(WORLD)}; target prices ${JSON.stringify(ROWS.tiers)}, generic ${ROWS.generic}`);
  for (const n of [10, 12, 14]) for (const rule of RULES) {
    if (n !== 12 && rule !== 'standings') continue;
    const e = evaluate({ n, rule, leagues: n === 12 && rule === 'standings' ? 4000 : 2000 });
    console.log(`\n== ${n} teams, ${rule} ==`);
    console.log('games | model r | fitted r | mean conf | bias A / B / C / D / Dmult | RMSE A / B / C / D / Dmult | slope V on B | c unbiased | c MSE | strongest P(early) model / real | weakest P(early) model / real');
    for (const x of e) console.log([x.w, x.modelR.toFixed(2), x.fittedR.toFixed(2), x.confidence.toFixed(2), ['A', 'B', 'C', 'D', 'Dmult'].map((k) => f(x.all[k].bias)).join(' / '), ['A', 'B', 'C', 'D', 'Dmult'].map((k) => f(x.all[k].rmse)).join(' / '), x.slopeVonB.toFixed(2), x.cUnbiased.toFixed(2), x.cMse.toFixed(2), `${x.strongestEarly.model.toFixed(3)} / ${x.strongestEarly.realised.toFixed(3)}`, `${x.weakestEarly.model.toFixed(3)} / ${x.weakestEarly.realised.toFixed(3)}`].join(' | '));
    console.log('games | RMSE with the league-wide shift removed A / B / C / D | B bias weakest / middle / strongest third | realised minus expected slot weakest / middle / strongest | A bias minus shift weakest / strongest');
    for (const x of e) console.log([x.w, ['A', 'B', 'C', 'D'].map((k) => f(x.all[k].rmseShifted)).join(' / '), ['weakest', 'middle', 'strongest'].map((g) => f(x.byStrength[g].B.bias)).join(' / '),
      ['weakest', 'middle', 'strongest'].map((g) => (x.realisedBy[g].slot - x.realisedBy[g].expectedSlot).toFixed(2)).join(' / '), `${f(x.byStrength.weakest.A.biasShifted)} / ${f(x.byStrength.strongest.A.biasShifted)}`].join(' | '));
  }
}
