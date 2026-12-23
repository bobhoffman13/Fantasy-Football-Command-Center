// Weekly engine: who starts, win chance, late swaps, Questionable players, waiver claims.
// Plain ES module, no dependencies outside the lab's shared modules. The evidence for every rule is in REPORT.md.
//
//   const W = makeWeeklyEngine(weeklyDist)                          // shared/params/weekly_dist.json
//   W.lineup({ players, slots, opponent })                          // starters by slot, win chance, close calls, swap plan
//   W.waivers({ targets, drops, budget, runsLeft, maxAdds })        // ordered claims with drops and a bid range
//
// Player: { id, pos, positions?, team, opp, depth?, proj, sd?, pPlay?, status?, practice?, kickoff?, slot?, points? }
//   proj     points he is projected to score IF HE PLAYS, in this league's scoring (TE premium already added, once)
//   status   'Questionable' | 'Doubtful' | 'Out' ...; pPlay overrides the chance derived from it
//   kickoff  epoch milliseconds (needed for late swaps only)
//   slot     index of the slot he is already locked in; points = his final points once the game is over
import { SLOT_ELIGIBILITY } from '../shared/js/league.mjs';
import { optimalLineup } from '../shared/js/lineup.mjs';

export const MIN = 60000;
const NEWS_LEAD = 90 * MIN;                 // inactive lists come out about 90 minutes before kickoff
const SURPRISE = 0.01;                      // chance that a player without any tag is suddenly out
const OTHER = { K: { sd: 4.2, skew: 0.3 }, DEF: { sd: 6.0, skew: 0.9 } };

const accepts = (slot, p) => { const ok = SLOT_ELIGIBILITY[slot] || [slot]; return p.positions ? p.positions.some((x) => ok.includes(x)) : ok.includes(p.pos); };
const breadth = (slot) => (SLOT_ELIGIBILITY[slot] || [slot]).length;

// ---------------------------------------------------------------- probability
export function cdf(z) {                    // standard normal, absolute error below 1e-7
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const q = Math.exp(-z * z / 2) * 0.3989422804 * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - q : q;
}
// P(X > 0) for a variable with this mean, sd and skew: Wilson-Hilferty, i.e. a normal corrected for fantasy points' long right tail.
export function pPositive(mean, sd, skew = 0) {
  if (!(sd > 1e-9)) return mean > 0 ? 1 : mean < 0 ? 0 : 0.5;
  const k = -mean / sd;
  if (Math.abs(skew) < 1e-4) return 1 - cdf(k);
  const t = 1 + skew * k / 2;
  if (t <= 0) return skew > 0 ? 1 : 0;
  return 1 - cdf(6 / skew * (Math.cbrt(t) - 1) + skew / 6);
}

export const COIN_FLIP = 0.55;              // below this a start/sit call is a coin flip (n-accountability: 52.5% within 3 rank spots)
export const callLabel = (p) => (Math.max(p, 1 - p) < COIN_FLIP ? 'coin flip' : Math.max(p, 1 - p) < 0.65 ? 'lean' : 'clear');

// ---------------------------------------------------------------- slot order for late swaps
// Same starters, same projected points: seat them so that the slots frozen by early kickoffs are the narrow ones.
// Cost of player i in slot s = breadth(s) x (expected number of later surprises among the starters). Exact: dynamic program over slot subsets.
export function flexOrder(starters, slots, chanceOf = (p) => p.pPlay ?? 1) {
  const n = slots.length, order = starters.slice().sort((a, b) => (a.kickoff ?? 0) - (b.kickoff ?? 0));
  const risk = order.map((p) => order.reduce((s, q) => s + ((q.kickoff ?? 0) - NEWS_LEAD > (p.kickoff ?? 0) ? 1 - chanceOf(q) + SURPRISE : 0), 0) + 1e-6 * (order.length - order.indexOf(p)));
  let layer = new Map([[0, [0, null]]]);    // used-slot mask -> [cost, trail]
  order.forEach((p, i) => {
    const next = new Map();
    for (const [mask, [cost, trail]] of layer) for (let s = 0; s < n; s++) {
      if (mask >> s & 1 || !accepts(slots[s], p) || (p.slot != null && p.slot !== s)) continue;
      const m = mask | 1 << s, c = cost + breadth(slots[s]) * risk[i], old = next.get(m);
      if (!old || c < old[0] - 1e-12) next.set(m, [c, { s, p, trail }]);
    }
    layer = next;
  });
  let best = null;
  for (const v of layer.values()) if (!best || v[0] < best[0]) best = v;
  if (!best) return null;                   // these starters do not fit these slots
  const seat = new Array(n).fill(null);
  for (let t = best[1]; t; t = t.trail) seat[t.s] = t.p;
  return slots.map((slot, i) => ({ slot, player: seat[i] }));
}

export function makeWeeklyEngine(dist) {
  const D = dist.pos, C = dist.correlations.use, A = dist.availability;

  // -------------------------------------------------------------- one player
  // Chance to play. `startable` = still ranked as a starter on Sunday morning, which already says most of what the tag means (REAL: 83% v 61%).
  function chance(p) {
    if (p.points != null) return 1;
    if (p.pPlay != null) return p.pPlay;
    if (p.status === 'Questionable') return p.practice ? A.pPlay.Questionable[p.practice] ?? 0.68 : 0.83;
    if (p.status === 'Doubtful') return A.pPlay.Doubtful;
    return p.status && p.status !== 'Active' ? 0 : 1;
  }
  const ev = (p) => (p.points != null ? p.points : p.proj * chance(p));
  const spread = (p) => p.sd ?? (D[p.pos] ? D[p.pos].sd.intercept + D[p.pos].sd.slope * p.proj : (OTHER[p.pos] || OTHER.K).sd);
  function moments(p) {                     // mean, variance, third central moment, "can still score" sd
    if (p.points != null) return [p.points, 0, 0, 0];
    const a = chance(p), s = spread(p), g = p.skew ?? (D[p.pos] ? D[p.pos].shape.skew : (OTHER[p.pos] || OTHER.K).skew), x = p.proj;
    const m = a * x, m2 = a * (s * s + x * x), m3 = a * (g * s ** 3 + 3 * x * s * s + x ** 3);
    return [m, m2 - m * m, m3 - 3 * m * m2 + 2 * m ** 3, a * s];
  }
  function rho(p, q) {                      // measured correlations; pairs whose interval includes zero are zero
    if (p.team == null || q.team == null) return 0;
    const [a, b] = q.pos === 'QB' || q.pos === 'DEF' ? [q, p] : [p, q];
    if (p.team === q.team) {
      if (a.pos !== 'QB' || b.pos === 'QB') return 0;
      if (b.pos === 'WR') return C.sameTeam[`QB-WR${Math.min(3, b.depth || 2)}`];
      return (b.depth || 1) > 1 ? 0 : b.pos === 'TE' ? C.sameTeam['QB-TE1'] : b.pos === 'RB' ? C.sameTeam['QB-RB1'] : 0;
    }
    if (p.opp !== q.team) return 0;
    if (a.pos === 'DEF' || b.pos === 'DEF') return C.vsOpposingDefence[a.pos === 'DEF' ? b.pos : a.pos] || 0;
    return a.pos !== 'QB' ? 0 : b.pos === 'QB' ? C.sameGame['QB-oppQB'] : b.pos === 'WR' ? C.sameGame['QB-oppWR'] : 0;
  }
  const cov = (p, q, sp, sq) => (sp && sq ? rho(p, q) * sp * sq : 0);

  // -------------------------------------------------------------- win chance
  function versus(mine, theirs) {
    const m = mine.map(moments), t = theirs.map(moments);
    let mean = 0, v = 0, k = 0;
    m.forEach((x, i) => { mean += x[0]; v += x[1]; k += x[2]; for (let j = 0; j < i; j++) v += 2 * cov(mine[i], mine[j], x[3], m[j][3]); theirs.forEach((q, j) => { v -= 2 * cov(mine[i], q, x[3], t[j][3]); }); });
    t.forEach((x, i) => { mean -= x[0]; v += x[1]; k -= x[2]; for (let j = 0; j < i; j++) v += 2 * cov(theirs[i], theirs[j], x[3], t[j][3]); });
    const sd = Math.sqrt(Math.max(v, 0));
    return { margin: mean, sd, p: pPositive(mean, sd, sd ? k / sd ** 3 : 0) };
  }

  // Every legal set of starters whose expected points are within maxLoss of the best one. Legal sets are the bases of a transversal
  // matroid, so each of them can be reached from the best set by single swaps that never leave the range: the search is complete.
  function nearBest(players, slots, maxLoss, limit = 20000) {
    const fixed = players.filter((p) => p.slot != null), F = fixed.length, open = slots.filter((_, i) => !fixed.some((p) => p.slot === i));
    const pool = [...fixed, ...players.filter((p) => p.slot == null && ev(p) > 0)], v = pool.map(ev);
    const mask = pool.map((p) => open.reduce((m, s, i) => m | (accepts(s, p) ? 1 << i : 0), 0));
    const kinds = [...new Set(mask.slice(F))], kind = mask.map((x) => kinds.indexOf(x)), memo = new Map();
    const fits = (count) => {               // can this many players of each kind be seated in the open slots?
      const key = kinds.length > 10 ? count.join() : count.reduce((a, c) => a * 32 + c, 0);
      if (!memo.has(key)) {
        const at = new Array(open.length).fill(-1);
        const place = (k, seen) => { for (let s = 0; s < open.length; s++) if (kinds[k] >> s & 1 && !seen[s]) { seen[s] = 1; if (at[s] < 0 || place(at[s], seen)) { at[s] = k; return true; } } return false; };
        memo.set(key, count.every((c, k) => { for (let i = 0; i < c; i++) if (!place(k, [])) return false; return true; }));
      }
      return memo.get(key);
    };
    const start = pool.slice(0, F).map((_, i) => i), cnt = kinds.map(() => 0);
    for (const i of pool.map((_, j) => j).slice(F).sort((a, b) => v[b] - v[a])) { cnt[kind[i]]++; if (fits(cnt)) start.push(i); else cnt[kind[i]]--; }
    const id = pool.length > 52 ? (set) => set.slice().sort((a, b) => a - b).join() : (set) => set.reduce((a, i) => a + 2 ** i, 0);
    const seen = new Set([id(start)]), out = [{ set: start, loss: 0 }];
    let exact = true;
    for (let h = 0; h < out.length; h++) {
      const { set, loss } = out[h], inside = new Uint8Array(pool.length), c = kinds.map(() => 0);
      for (const i of set) { inside[i] = 1; if (i >= F) c[kind[i]]++; }
      for (let a = F; a < set.length; a++) for (let j = F; j < pool.length; j++) {
        const l = loss + v[set[a]] - v[j], from = kind[set[a]], to = kind[j];
        if (inside[j] || l > maxLoss + 1e-9) continue;
        if (to !== from) { c[from]--; c[to]++; const ok = fits(c); c[from]++; c[to]--; if (!ok) continue; }
        const next = set.slice(); next[a] = j;
        const key = id(next);
        if (seen.has(key)) continue;
        if (out.length >= limit) { exact = false; continue; }
        seen.add(key); out.push({ set: next, loss: l });
      }
    }
    return { pool, list: out, exact };
  }

  // The set of starters with the highest win chance against this opponent. Exact under the model (all sets that could win are checked).
  function bestForWin(players, slots, opponent, { maxLoss = null } = {}) {
    const base = nearBest(players, slots, 0), { pool } = base, m = pool.map(moments), t = opponent.map(moments), n = pool.length;
    let mB = 0, vB = 0, kB = 0;
    t.forEach((x, i) => { mB += x[0]; vB += x[1]; kB += x[2]; for (let j = 0; j < i; j++) vB += 2 * cov(opponent[i], opponent[j], x[3], t[j][3]); });
    const cross = pool.map((p, i) => opponent.reduce((s, q, j) => s + cov(p, q, m[i][3], t[j][3]), 0));
    const pair = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) pair[i * n + j] = pair[j * n + i] = cov(pool[i], pool[j], m[i][3], m[j][3]);
    const score = (set) => {
      let mean = -mB, v = vB, k = -kB;
      for (let a = 0; a < set.length; a++) { const i = set[a]; mean += m[i][0]; v += m[i][1] - 2 * cross[i]; k += m[i][2]; for (let b = 0; b < a; b++) v += 2 * pair[i * n + set[b]]; }
      const sd = Math.sqrt(Math.max(v, 1e-9));
      return [pPositive(mean, sd, k / sd ** 3), mean, sd];
    };
    const first = base.list[0], [p0, margin] = score(first.set);
    if (maxLoss == null) {                  // how many projected points could any legal set give up and still win more often?
      const K = first.set.length, sum = (arr, from) => arr.slice().sort((a, b) => b - a).slice(...(from < 0 ? [-K] : [0, K])).reduce((a, b) => a + b, 0);
      const plus = m.map((x, i) => x[1] - 2 * cross[i] + pair.subarray(i * n, i * n + n).reduce((a, c) => a + Math.max(0, c), 0)), minus = m.map((x, i) => x[1] - 2 * cross[i] + pair.subarray(i * n, i * n + n).reduce((a, c) => a + Math.min(0, c), 0));
      const hi = Math.sqrt(Math.max(vB + sum(plus, 0), 1)), lo = Math.sqrt(Math.max(vB + sum(minus, -1), 1)), k3 = m.map((x) => x[2]), kHi = sum(k3, 0) - kB, kLo = sum(k3, -1) - kB;
      maxLoss = 0;
      while (maxLoss < 60 && Math.max(...[hi, lo].flatMap((s) => [kHi, kLo].map((k) => pPositive(margin - maxLoss - 0.25, s, Math.max(-2, Math.min(2, k / s ** 3)))))) > p0) maxLoss += 0.25;
      maxLoss += 0.25;
    }
    const near = maxLoss > 0 ? nearBest(players, slots, maxLoss) : base;
    let best = { set: first.set, p: p0, loss: 0 };
    for (const c of near.list) { const [p] = score(c.set); if (p > best.p + 1e-9) best = { set: c.set, p, loss: c.loss }; }
    const pick = (set) => set.map((i) => near.pool[i]);
    return { projection: { starters: pick(first.set), p: p0, margin }, win: { starters: pick(best.set), p: best.p, loss: best.loss }, differs: best.loss > 1e-9 || best.p > p0 + 1e-9, checked: near.list.length, exact: near.exact, maxLoss };
  }

  return { chance, ev, spread, moments, rho, versus, nearBest, bestForWin };
}
