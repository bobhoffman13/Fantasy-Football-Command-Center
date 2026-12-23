// Chance to win one matchup, and the legal line-up with the highest chance to win it.
//
// Team totals are treated as normal: mean = sum of projections, variance = sum of player variances plus the measured
// correlations (quarterback with his own receivers, players of the same game). P(win) = Phi(mean difference / its sd).
// Search: "projection + lambda * risk" solved exactly for each lambda (greedy on the slot matroid), then every legal exchange of
// one or two players until nothing improves. weekly.test.mjs compares it with full enumeration.
//
// Verdict of the REAL test (REPORT.md, part 1): the gain is too small to act on. Use winProbability() for display and the
// highest projection for the line-up.
import { SLOT_ELIGIBILITY } from '../shared/js/league.mjs';

// Measured on 2020 to 2026 residuals (shared/params/weekly_dist.json, correlations.use). Pairs not listed are 0.
export const CORRELATION = {
  sameTeam: { 'QB-WR1': 0.36, 'QB-WR2': 0.34, 'QB-WR3': 0.26, 'QB-TE1': 0.28, 'QB-RB1': 0.09 },
  sameGame: { 'QB-QB': 0.18, 'QB-WR': 0.09, 'QB-TE': 0.07, 'QB-RB': 0.07 },
};
// Weekly spread around a projection, given that he plays (shared/params/weekly_dist.json version 2, half-PPR). K and DEF: exp_stream.
const SD = { QB: [5.453, 0.112], RB: [3.095, 0.34], WR: [3.125, 0.352], TE: [2.327, 0.422], K: [4.5, 0], DEF: [6, 0] };
export const spreadOf = (pos, proj) => { const [a, b] = SD[pos] || SD.WR; return a + b * Math.max(0, proj); };

export function normCdf(x) {                    // Hart / West, absolute error below 1e-14
  const a = Math.abs(x);
  if (a > 37) return x > 0 ? 1 : 0;
  const e = Math.exp(-a * a / 2);
  let c;
  if (a < 7.07106781186547) {
    const n = ((((((3.52624965998911e-2 * a + 0.700383064443688) * a + 6.37396220353165) * a + 33.912866078383) * a + 112.079291497871) * a + 221.213596169931) * a + 220.206867912376);
    const d = (((((((8.83883476483184e-2 * a + 1.75566716318264) * a + 16.064177579207) * a + 86.7807322029461) * a + 296.564248779674) * a + 637.333633378831) * a + 793.826512519948) * a + 440.413735824752);
    c = e * n / d;
  } else c = e / (a + 1 / (a + 2 / (a + 3 / (a + 4 / (a + 0.65))))) / 2.506628274631;
  return x > 0 ? 1 - c : c;
}

const positionsOf = (p) => p.positions || [p.pos];
const mainPos = (p) => p.pos || p.positions[0];

/** Mean and sd of a score when the player plays only with probability p (0 points otherwise). */
export function withPlayProbability(mean, sd, p) {
  const m = p * mean;
  return { mean: m, sd: Math.sqrt(Math.max(0, p * (sd * sd + mean * mean) - m * m)) };
}

/** Correlation of two players' surprises. depth = 1 for the team's best-projected player at his position, 2 for the next. */
export function correlation(a, b, table = CORRELATION) {
  const pa = mainPos(a), pb = mainPos(b);
  if ((pa !== 'QB' && pb !== 'QB') || !a.team || !b.team) return 0;
  const [q, o] = pa === 'QB' ? [a, b] : [b, a], po = mainPos(o);
  if (a.team === b.team) return table.sameTeam[`QB-${po}${o.depth || 1}`] || 0;
  return q.opp && q.opp === o.team ? table.sameGame[`QB-${po}`] || 0 : 0;
}

/** Mean and variance of a set of starters ({mean, sd, team, opp, pos, depth}). */
export function teamMoments(starters, table = CORRELATION) {
  let m = 0, v = 0;
  for (let i = 0; i < starters.length; i++) {
    m += starters[i].mean; v += starters[i].sd ** 2;
    for (let j = i + 1; j < starters.length; j++) v += 2 * correlation(starters[i], starters[j], table) * starters[i].sd * starters[j].sd;
  }
  return { mean: m, variance: Math.max(v, 0) };
}

/** P(my starters outscore his). lead = points already banked (mine minus his); leave players who are done out of both lists. */
export function winProbability(mine, his, { lead = 0, table = CORRELATION } = {}) {
  const a = teamMoments(mine, table), b = teamMoments(his, table);
  let cov = 0;
  for (const x of mine) for (const y of his) cov += correlation(x, y, table) * x.sd * y.sd;
  const v = a.variance + b.variance - 2 * cov, d = a.mean - b.mean + lead;
  return v > 1e-9 ? normCdf(d / Math.sqrt(v)) : d > 0 ? 1 : d < 0 ? 0 : 0.5;
}

// ------------------------------------------------------------------ legal sets of starters
export function slotMasks(players, slots) {
  return players.map((p) => slots.reduce((m, s, i) => (positionsOf(p).some((x) => (SLOT_ELIGIBILITY[s] || [s]).includes(x)) ? m | (1 << i) : m), 0));
}

/** Bipartite matching, one player at a time. add(i) seats player i if a legal arrangement exists (others may move). */
export function matcher(masks, nSlots) {
  const at = new Int16Array(nSlots).fill(-1);
  let seen = 0;
  const place = (i) => {
    for (let s = 0; s < nSlots; s++) {
      if ((seen >> s) & 1 || !((masks[i] >> s) & 1)) continue;
      seen |= 1 << s;
      if (at[s] < 0 || place(at[s])) { at[s] = i; return true; }
    }
    return false;
  };
  return { at, add: (i) => { seen = 0; return place(i); }, clear: () => at.fill(-1) };
}
const isLegal = (set, masks, S) => { const m = matcher(masks, S); return set.every((i) => m.add(i)); };
function greedySet(order, masks, S) {
  const m = matcher(masks, S), out = [];
  for (const i of order) { if (out.length === S) break; if (m.add(i)) out.push(i); }
  return out;
}

const LAMBDAS = [-0.12, -0.08, -0.05, -0.03, -0.02, -0.01, 0.01, 0.02, 0.03, 0.05, 0.08, 0.12, 0.2, 0.35];

/**
 * players: my usable players {mean, sd, pos|positions, team, opp, depth}; opponent: his starters, same fields.
 * Returns the plain line-up (highest projection, exact) and the one with the highest chance to win.
 */
export function maxWin(players, slots, opponent, { lead = 0, table = CORRELATION } = {}) {
  const n = players.length, S = slots.length, masks = slotMasks(players, slots);
  const use = [];
  for (let i = 0; i < n; i++) if (Number.isFinite(players[i].mean) && masks[i]) use.push(i);
  const C = new Float64Array(n * n), risk = new Float64Array(n), him = new Float64Array(n);
  for (const i of use) {
    const p = players[i];
    for (const y of opponent) him[i] += correlation(p, y, table) * p.sd * y.sd;
    for (const j of use) C[i * n + j] = i === j ? p.sd ** 2 : correlation(p, players[j], table) * p.sd * players[j].sd;
    risk[i] = p.sd ** 2 - 2 * him[i];           // what he adds to the variance of the difference, own pairs apart
  }
  const his = teamMoments(opponent, table), base = lead - his.mean;
  const moments = (set) => {
    let m = base, v = his.variance;
    for (let a = 0; a < set.length; a++) { m += players[set[a]].mean; v += risk[set[a]]; for (let b = a + 1; b < set.length; b++) v += 2 * C[set[a] * n + set[b]]; }
    return [m, v];
  };
  const z = (m, v) => m / Math.sqrt(Math.max(v, 1e-9));
  const plain = greedySet([...use].sort((a, b) => players[b].mean - players[a].mean), masks, S);
  const z0 = z(...moments(plain));
  let best = plain, bz = z0;
  const val = new Float64Array(n);
  for (const lam of LAMBDAS) {
    for (const i of use) val[i] = players[i].mean + lam * risk[i];
    const set = greedySet([...use].sort((a, b) => val[b] - val[a]), masks, S);
    if (set.length < plain.length) continue;
    const q = z(...moments(set));
    if (q > bz + 1e-12) { best = set; bz = q; }
  }
  const R = new Float64Array(n);
  for (;;) {                                    // exchanges, O(1) each with running covariance sums
    const [m, v] = moments(best), K = best.length, inside = new Set(best), out = use.filter((i) => !inside.has(i));
    for (const i of use) { let s = 0; for (const k of best) if (k !== i) s += C[i * n + k]; R[i] = s; }
    let next = null, nz = bz + 1e-12;
    const off = (a) => -risk[a] - 2 * R[a], on = (j) => risk[j] + 2 * R[j];
    for (let x = 0; x < K; x++) for (const j of out) {
      const a = best[x], q = z(m - players[a].mean + players[j].mean, v + off(a) + on(j) - 2 * C[j * n + a]);
      if (q > nz) { const t = best.slice(); t[x] = j; if (isLegal(t, masks, S)) { next = t; nz = q; } }
    }
    if (!next) for (let x = 0; x < K; x++) for (let y = x + 1; y < K; y++) {
      const a = best[x], b = best[y], m2 = m - players[a].mean - players[b].mean, v2 = v + off(a) + off(b) + 2 * C[a * n + b];
      for (let g = 0; g < out.length; g++) for (let h = g + 1; h < out.length; h++) {
        const i = out[g], j = out[h];
        const q = z(m2 + players[i].mean + players[j].mean, v2 + on(i) + on(j) - 2 * (C[i * n + a] + C[i * n + b] + C[j * n + a] + C[j * n + b]) + 2 * C[i * n + j]);
        if (q > nz) { const t = best.slice(); t[x] = i; t[y] = j; if (isLegal(t, masks, S)) { next = t; nz = q; } }
      }
    }
    if (!next) break;
    best = next; bz = nz;
  }
  const show = (set, q) => ({ players: set.map((i) => players[i]), mean: set.reduce((s, i) => s + players[i].mean, 0), pWin: normCdf(q) });
  const A = show(plain, z0), B = show(best, bz), keep = new Set(plain);
  return { plain: A, win: B, gain: B.pWin - A.pWin, pointsGivenUp: A.mean - B.mean, changes: best.filter((i) => !keep.has(i)).length };
}

/** Every legal full line-up (tests only). */
export function enumerateLineups(players, slots) {
  const masks = slotMasks(players, slots), S = slots.length, n = players.length, out = [];
  const full = greedySet([...Array(n).keys()], masks, S).length;
  const rec = (start, set) => {
    if (set.length === full) { out.push(set.map((i) => players[i])); return; }
    for (let i = start; i <= n - (full - set.length); i++) { set.push(i); if (isLegal(set, masks, S)) rec(i + 1, set); set.pop(); }
  };
  rec(0, []);
  return out;
}
