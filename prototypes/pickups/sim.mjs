// EXPERIMENT, not used by the app. A small, deterministic simulation of ONE pickup decision. Invented numbers only (synthetic).
//
// World: your lineup has `slots` marginal places (the flex-like spots a bench player could fill) plus a few more that open when your
// core starters are hurt or on bye. Every week the best AVAILABLE players fill them. The decision: add free agent A, dropping D.
// Value of "add" over "keep" = sum over remaining weeks of weight x (lineup with A instead of D) - (lineup with D), plus keeper
// points, minus the claim cost, all times the chance the claim wins. Everything is in weighted lineup points. The true means are
// hidden: rules see only projections (true mean + error). Every assumption is in the ASSUMPTIONS table below and in the doc.
//
// Rules compared (each is a function info -> add?):
//   rule1  today's: add if this week's projected gain >= 1
//   rule2  rule1 + (a) threshold 0.5 in the last week that still counts, + (b) keep a likely future starter unless gain >= 3
//   rule3  full model: expected gain now + later (inner simulation on shrunk projections) + keeper - claim cost > 0
//   ceiling  hindsight: adds only when the realised value is positive (an upper bound, not a rule anyone can follow)

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (r) => { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
export const hashSeed = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

export const VFULL = 30;      // ASSUMED: a whole FAAB budget, kept to the start of the season, is worth 30 weighted points
export const PRIO_PTS = 4;    // ASSUMED: the top rolling-waiver spot, kept to the start of the season, is worth 4 weighted points

// ASSUMPTIONS (every one is ASSUMED = invented round number, or JUDGEMENT = a modelling choice a person made).
export const ASSUMPTIONS = [
  ['Marginal lineup slots', '3 (superflex 4), plus one more per core starter out or on bye (6 core starters, 4%/week injury, 3 weeks, one bye each)', 'ASSUMED'],
  ['Slot-holder quality', 'true weekly mean ~ N(10, 1.2) per marginal starter; N(12, 2) in superflex', 'ASSUMED'],
  ['Free-agent level by league size', 'pool level = 8 - 0.5 x (size - 8): 8 / 7 / 6 / 5 for 8 / 10 / 12 / 14 (the best of 6 candidates is about 2.5 above it); bench mean 0.3 higher; free streamer floor 1.5 below the level', 'ASSUMED'],
  ['Free-agent candidates', '6 candidates ~ N(level, 2); the one with the best PROJECTION is the add (winner\'s curse emerges, not set)', 'ASSUMED'],
  ['Projection error', 'projection = true mean + N(0, 1.5) (2.2 in superflex); sd of true means 2.0 (bench 2.3), known to the full model for shrinkage', 'ASSUMED'],
  ['Lineup choice', 'each week the best AVAILABLE players by best ESTIMATE (projection shrunk toward its prior) play, scored at their TRUE mean (no hindsight lineup; real owners start by raw projection plus judgement); weekly point noise is left out, so figures are expected points, spread is across worlds', 'JUDGEMENT'],
  ['Injury / bye', 'players 2%/week, 3 weeks out; one bye each, uniform weeks 5-14; byes and current injuries known, future injuries not', 'ASSUMED'],
  ['Week weights', 'regular week 1; playoff week 2 x chance still alive (default 0.5); final 3 x chance alive (default 0.25); eliminated team 0', 'ASSUMED'],
  ['Claim cost: FAAB', 'bid x 30/budget x (weighted weeks left/15, max 1) / (0.3 + budget left share); zero when no counted week remains', 'ASSUMED'],
  ['Claim cost: rolling', 'priority share x 4 x (weighted weeks left/15, max 1); top spot = 1', 'ASSUMED'],
  ['Claim success', 'free agent 100%; waivers = scenario value; a failed claim costs nothing and changes nothing', 'ASSUMED'],
  ['Keeper value', 'multi-year points the add / drop carry past the season, added once, undiscounted; the full model sees it with N(0, 2) error', 'ASSUMED'],
  ['Re-adding later', 'none: one decision, no second chance to add the same player or re-claim the drop', 'JUDGEMENT'],
  ['Rank as the rules see it', 'the drop is the lowest-projected bench player; an injured player projects 0 this week; "likely future starter" = projected within 2 of the worst starter', 'JUDGEMENT'],
  ['Cost knowledge', 'the full model knows the claim cost exactly (real FAAB/priority worth would be an estimate: the biggest generosity to rule 3)', 'JUDGEMENT'],
  ['Points to wins', 'not modelled; a weighted point is not a win. For scale only: a team score has sd of roughly 25, so one point is about 1.5% of one win probability', 'ASSUMED'],
];

export const BASE = {
  leagueSize: 12, bench: 6, slots: 3, week: 6, lastWeek: 17, lastRegular: 14,
  wReg: 1, wPlayoff: 2, wFinal: 3, pAlive15: 0.5, pAlive17: 0.25,
  slotMean: 10, slotSd: 1.2, priorSd: 2, benchSd: 2.3, projErr: 1.5, nCand: 6, faShift: 0, candShift: 0,
  hazard: 0.02, dur: 3, coreN: 6, coreHazard: 0.04,
  claim: { kind: 'free' }, winProb: 1, waiverDelay: false,
  keeperAdd: 0, keeperDrop: 0, keeperErr: 2,
  drop: null,        // forced drop { mean, sd, outUntil, keeper } instead of the lowest-ranked bench player
  ir: null,          // an injured player parked on an IR slot { mean, outUntil } (not droppable)
  handcuff: false, leadHazard: 0.07, candBye: false,
};
const faLevel = (c) => 8 - 0.5 * (c.leagueSize - 8) + c.faShift;

export function weekWeights(c) {
  const w = [];
  for (let a = c.week; a <= c.lastWeek; a++) w.push(a <= c.lastRegular ? c.wReg : a < c.lastWeek ? c.wPlayoff * c.pAlive15 : c.wFinal * c.pAlive17);
  return w;
}

function mk(r, c, mean, sd, over = {}) {
  const mu = Math.max(0.5, mean + sd * gauss(r));
  const proj = Math.max(0, mu + c.projErr * gauss(r));
  const rel = (sd * sd) / (sd * sd + c.projErr * c.projErr);
  return { mu, proj, belief: Math.max(0, mean + rel * (proj - mean)), h: c.hazard, bye: 5 + Math.floor(r() * 10), forced: 0, ins: null, keeper: 0, ...over };
}
function sampleOut(r, forced, T, dur, h) {
  const o = new Array(T).fill(false);
  let until = forced;
  for (let i = 0; i < T; i++) {
    if (i < until) { o[i] = true; continue; }
    if (i > 0 && r() < h) { until = i + dur; o[i] = true; }
  }
  return o;
}
function sampleCore(r, c, T) {
  const arr = new Array(T).fill(0);
  for (let k = 0; k < c.coreN; k++) {
    const o = sampleOut(r, 0, T, c.dur, c.coreHazard), bye = 5 + Math.floor(r() * 10) - c.week;
    for (let i = 0; i < T; i++) if (o[i] || i === bye) arr[i]++;
  }
  arr[0] = 0;
  return arr;
}
const pick = (p, i, abs, key, ok) => (p[ok][i] || abs === p.bye) ? -1 : (p.ins && p.ins[ok][i] ? p[key + '2'] : p[key]);
// Who plays is chosen by `sel` (what you can see), the points counted are `score`. Truth: choose by the best estimate (shrunk projection), score by true mean.
function lineupSum(pool, i, abs, K, sel, score, ok) {
  const v = [];
  for (const p of pool) { const a = pick(p, i, abs, sel, ok); if (a >= 0) v.push([a, pick(p, i, abs, score, ok)]); }
  v.sort((x, y) => y[0] - x[0]);
  let s = 0;
  for (let j = 0; j < K && j < v.length; j++) s += v[j][1];
  return s;
}

export function buildWorld(r, c) {
  const T = c.lastWeek - c.week + 1, repl = faLevel(c) - 1.5;
  const W = Array.from({ length: c.slots }, () => mk(r, c, c.slotMean, c.slotSd));
  if (c.handcuff) W[0].h = c.leadHazard;
  const bench = Array.from({ length: c.bench }, () => mk(r, c, faLevel(c) + 0.3, c.benchSd));
  let D;
  if (c.drop) {
    const sd = c.drop.sd ?? c.benchSd;
    D = mk(r, c, c.drop.mean, sd, { forced: c.drop.outUntil ?? 0, keeper: c.drop.keeper ?? 0 });
    if (c.drop.outUntil) { D.mu = Math.max(0.5, c.drop.mean); D.proj = D.belief = D.mu; } // an injured returner: his post-return level is known here
    bench.pop();
  } else {
    bench.sort((a, b) => a.proj - b.proj); // rank = projection
    D = bench.shift();
    D.keeper = c.keeperDrop;
  }
  let A;
  if (c.handcuff) {
    A = mk(r, c, 4.5, 1, { mu2: 13, proj2: 13, belief2: 13, ins: W[0] });
  } else {
    const cands = Array.from({ length: c.nCand }, () => mk(r, c, faLevel(c) + c.candShift, c.priorSd));
    A = cands.reduce((b, x) => (x.proj > b.proj ? x : b));
  }
  A.keeper = c.keeperAdd;
  if (c.candBye) A.bye = c.week;
  let alt = null; // the next-worst bench player as the drop, with the forced drop kept (what a drop rule that skips him would do)
  if (c.drop && bench.length) { const sp = bench.reduce((b, x) => (x.proj < b.proj ? x : b)); alt = { D: sp, rest: [...W, ...bench.filter((x) => x !== sp), D] }; }
  const common = [...W, ...bench];
  if (c.ir) common.push(mk(r, c, c.ir.mean, 0.01, { forced: c.ir.outUntil, h: 0, mu: c.ir.mean, proj: c.ir.mean, belief: c.ir.mean }));
  for (let k = 0; k < c.slots + 4; k++) common.push({ mu: repl, proj: repl, belief: repl, h: 0, bye: -1, forced: 0, ins: null, keeper: 0 });
  const everyone = [...common, A, D];
  const draw = (rr, ok) => { for (const p of everyone) p[ok] = sampleOut(rr, p.forced, T, c.dur, p.h); };
  return { T, W, common, A, D, alt, draw, core: (rr) => sampleCore(rr, c, T) };
}

function gain(c, w, common, A, D, core, sel, score, ok, startI) {
  const P1 = [...common, A], P0 = [...common, D];
  let g = 0;
  for (let i = startI; i < w.length; i++) {
    if (!w[i]) continue;
    const abs = c.week + i, K = c.slots + core[i];
    g += w[i] * (lineupSum(P1, i, abs, K, sel, score, ok) - lineupSum(P0, i, abs, K, sel, score, ok));
  }
  return g;
}
export function claimCost(c, w) {
  const left = Math.min(1, w.slice(1).reduce((a, b) => a + b, 0) / 15), k = c.claim;
  if (k.kind === 'faab') return k.bid * (VFULL / k.budget) * left / (0.3 + k.remaining / k.budget);
  if (k.kind === 'rolling') return (k.prio ?? 1) * PRIO_PTS * left;
  return 0;
}

export function mkRule1(t = 1) { return (i) => i.gainNow >= t; }
export function mkRule2(o = {}) {
  const { tFinal = 0.5, t = 1, protectGap = 2, protectBelow = 3 } = o;
  return (i) => {
    const th = i.finalMeaningful ? tFinal : t;
    if (i.gainNow < th) return false;
    if (!i.finalMeaningful && i.dRank >= i.wMin - protectGap && i.gainNow < protectBelow) return false;
    return true;
  };
}
export const rule3 = (i) => { const a = i.net(), b = i.netAlt(); return Math.max(a, b) > 0 ? (b > a ? 'alt' : true) : false; };
export const rule3lite = (i) => i.netLite() > 0;
// rule 4 (extra, a candidate, NOT validated): redraft free-agent claims.
//   - if the drop is injured and expected back before the last counted week (or carries keeper value), use the next-worst bench player instead
//   - add if this week's gain is >= 1 (today's rule), OR (free claim, a later counted week exists) the add is projected `margin` above the drop.
// Rule 'always' adds every time, as a check on how much of rule 4's number is just eager adding.
export function mkRule4(o = {}) {
  const { margin = 2, t = 1 } = o;
  return (i) => {
    const x = i.dFlag ? i.alt : i;
    if (!x) return false;
    const ok = x.gainNow >= t || (i.freeClaim && i.weeksCounted > 1 && i.aProj - x.dProj >= margin);
    return ok ? (i.dFlag ? 'alt' : true) : false;
  };
}
export const always = () => true;
// flagged drop: injured and expected back before the last counted week (index of the week), or carrying keeper value
export const isFlagged = (outWeeks, keeper, lastCountedIdx) => (outWeeks > 0 && outWeeks < lastCountedIdx) || keeper > 0;
// rule 1 as production picks the drop: by SEASON rank, so an injured star is not the drop; the next-worst bench player is.
export const rule1p = (i) => { const x = i.prodAlt && i.alt ? i.alt : i; return x.gainNow >= 1 ? (x === i ? true : 'alt') : false; };

export function runScenario(over, o = {}) {
  const c = { ...BASE, ...over }, trials = o.trials ?? 1200, inner = o.inner ?? 24;
  const rules = o.rules ?? { rule1: mkRule1(), rule1p: rule1p, rule2: mkRule2(), always, rule3, rule3lite, rule4: mkRule4() };
  const names = [...Object.keys(rules), 'ceiling'];
  const r = rng(hashSeed(o.seed ?? c.id ?? 'x')), w = weekWeights(c);
  const finalMeaningful = w.filter((x) => x > 0).length === 1 && w[0] > 0;
  const vals = Object.fromEntries(names.map((n) => [n, []])), adds = Object.fromEntries(names.map((n) => [n, 0]));
  const cost = claimCost(c, w);
  const lastCounted = w.reduce((m, x, i) => (x > 0 ? i : m), -1);
  const r1 = mkRule1(), r2 = mkRule2();
  let differs = 0;
  for (let n = 0; n < trials; n++) {
    const world = buildWorld(r, c), { A, D, common } = world;
    world.draw(r, 'out');
    const core = world.core(r), startI = c.waiverDelay ? 1 : 0;
    const real = c.winProb * (gain(c, w, common, A, D, core, 'belief', 'mu', 'out', startI) + A.keeper - D.keeper - cost);
    const gainNow = lineupSum([...common, A], 0, c.week, c.slots, 'proj', 'proj', 'out') - lineupSum([...common, D], 0, c.week, c.slots, 'proj', 'proj', 'out');
    let real2 = null, altInfo = null;
    if (world.alt) {
      const { D: D2, rest } = world.alt;
      real2 = c.winProb * (gain(c, w, rest, A, D2, core, 'belief', 'mu', 'out', startI) + A.keeper - 0 - cost);
      altInfo = { gainNow: lineupSum([...rest, A], 0, c.week, c.slots, 'proj', 'proj', 'out') - lineupSum([...rest, D2], 0, c.week, c.slots, 'proj', 'proj', 'out'), dProj: D2.proj };
    }
    const wMin = Math.min(...world.W.map((p) => p.proj));
    let netCache = null, netAltCache = null;
    const inner_ = () => {
      let s1 = 0, s2 = 0;
      for (let k = 0; k < inner; k++) {
        world.draw(r, 'outB');
        const cr = world.core(r);
        s1 += gain(c, w, common, A, D, cr, 'belief', 'belief', 'outB', startI);
        if (world.alt) s2 += gain(c, w, world.alt.rest, A, world.alt.D, cr, 'belief', 'belief', 'outB', startI);
      }
      const kD = D.keeper + (D.keeper ? c.keeperErr * gauss(r) : 0);
      netCache = s1 / inner + A.keeper - kD - cost;
      netAltCache = world.alt ? s2 / inner + A.keeper - cost : -Infinity;
    };
    const info = {
      gainNow, finalMeaningful, wMin, freeClaim: c.claim.kind === 'free', weeksCounted: w.filter((x) => x > 0).length, dRank: D.out[0] ? 0 : D.proj, costNow: cost,
      aProj: A.proj, dProj: D.out[0] ? 0 : D.proj, dFlag: isFlagged(D.forced, D.keeper, lastCounted), alt: altInfo, prodAlt: !!c.drop?.outUntil,
      netLite: () => { // rule 3 without injuries, byes of the core, or shrinkage: only "A vs D over the remaining weeks on projections"
        const nop = (p) => { p.outL = Array.from({ length: world.T }, (_, i) => i < p.forced); };
        for (const p of [...common, A, D]) nop(p);
        const g = gain(c, w, common, A, D, new Array(world.T).fill(0), 'proj', 'proj', 'outL', startI);
        return g + A.keeper - (D.keeper ? D.keeper : 0) - cost;
      },
      net: () => { if (netCache === null) inner_(); return netCache; },
      netAlt: () => { if (netCache === null) inner_(); return netAltCache; },
    };
    if (r1(info) !== r2(info)) differs++;
    for (const nm of names) {
      const add = nm === 'ceiling' ? (Math.max(real, real2 ?? -1e9) > 0 ? (real2 !== null && real2 > real ? 'alt' : true) : false) : rules[nm](info);
      vals[nm].push(add === 'alt' ? real2 : add ? real : 0);
      if (add) adds[nm]++;
    }
  }
  const stat = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; const sd = Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); return { mean: m, sd, se: sd / Math.sqrt(a.length) }; };
  const out = { c, trials, rules: {}, diff: {}, vsRef: {}, r2Differs: differs / trials };
  if (o.ref) for (const nm of names) out.vsRef[nm] = stat(vals[nm].map((x, i) => x - vals[o.ref][i]));
  for (const nm of names) out.rules[nm] = { ...stat(vals[nm]), addRate: adds[nm] / trials };
  const pair = (a, b) => stat(vals[a].map((x, i) => x - vals[b][i]));
  if (names.includes('rule2')) out.diff.r2_r1 = pair('rule2', 'rule1');
  if (names.includes('rule4')) { out.diff.r4_r1 = pair('rule4', 'rule1'); out.diff.r4_r2 = pair('rule4', 'rule2'); out.diff.r3_r4 = pair('rule3', 'rule4'); }
  if (names.includes('rule3')) { out.diff.r3_r1 = pair('rule3', 'rule1'); if (names.includes('rule2')) out.diff.r3_r2 = pair('rule3', 'rule2'); }
  return out;
}

// "material": better by more than 2 standard errors of the paired difference AND by at least 0.1 weighted points
export const material = (d) => d.mean > 2 * d.se && d.mean > 0.1;
export function verdict(res) {
  const { r2_r1, r3_r1, r3_r2, r4_r2, r3_r4 } = res.diff;
  if (r3_r1.mean < -2 * r3_r1.se && r3_r1.mean < -0.1) return 'rule 3 loses to rule 1 (its inputs mislead)';
  if (!material(r3_r1) && !material(r2_r1)) return 'rule 1 enough';
  if (!material(r3_r2) && material(r2_r1)) return 'rule 2 enough';
  if (!material(r3_r1)) return 'rule 1 enough';
  if (r4_r2 && material(r4_r2) && !material(r3_r4)) return 'rule 4 enough';
  return 'full model needed';
}
