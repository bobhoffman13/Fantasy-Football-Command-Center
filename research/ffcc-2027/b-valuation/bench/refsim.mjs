// SYNTHETIC reference: a player-by-player season simulator, much slower than the engine and richer than its assumptions.
//   season form  each player's true level is drawn once per season around the projection (seasonSd)
//   absences     injuries come in spells (4 weeks on average) with the same total availability
//   scores       weekly gamma draws, so big games are skewed
//   managers     start players on a forecast that LEARNS: (K x projection + points so far) / (K + games), K measured on 2020-2025 data
// Every alternative roster is scored on the same draws (common random numbers).
import { startingSlots, leaguePpg, SLOT_ELIGIBILITY } from '../../shared/js/league.mjs';
import { rng, hashSeed, normal, gammaMeanSd } from '../../shared/js/prng.mjs';
import { roundRobin } from '../engine.mjs';

const K = { QB: 8, RB: 4, WR: 7, TE: 6, K: 20, DEF: 20 }, POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'], SPELL = 0.25;

export function referenceSim({ league, universe, rosters, variants, wire, sims, seed }) {
  // rosters: arrays of player ids per team. variants: [{ teams: [i, j], ids: [idsOfI, idsOfJ] }]
  const slots = startingSlots(league), need = POS.map((p) => slots.filter((s) => s === p).length), flex = slots.filter((s) => SLOT_ELIGIBILITY[s]?.length === 3).length, sf = slots.filter((s) => s === 'SUPER_FLEX').length, n = rosters.length;
  const start = league.settings.playoff_week_start, P = league.settings.playoff_teams, rounds = Math.ceil(Math.log2(P)), reg = start - 1, W = reg + rounds, median = !!league.settings.league_average_match;
  const used = [...new Set([...rosters.flat(), ...variants.flatMap((v) => v.ids.flat())])], at = new Map(used.map((id, i) => [id, i])), pl = used.map((id) => universe.byId.get(id)), M = pl.length;
  const code = Uint8Array.from(pl, (p) => POS.indexOf(p.pos)), proj = Float64Array.from(pl, (p) => leaguePpg(p, league)), fc = new Float64Array(M * W), pt = new Float64Array(M * W), wv = POS.map((p) => wire[p] ?? 0);
  const D = 12, tf = new Float64Array(6 * D), tp = new Float64Array(6 * D);
  function lineup(team, w) { // exact for nested slots
    for (let k = 0; k < 6; k++) for (let m = 0; m < D; m++) { tf[k * D + m] = wv[k] - 1e-6; tp[k * D + m] = wv[k]; }
    for (let q = 0; q < team.length; q++) {
      const i = team[q], v = fc[i * W + w], b = code[i] * D; if (v <= tf[b + D - 1]) continue; let m = D - 1;
      while (m > 0 && tf[b + m - 1] < v) { tf[b + m] = tf[b + m - 1]; tp[b + m] = tp[b + m - 1]; m--; }
      tf[b + m] = v; tp[b + m] = pt[i * W + w];
    }
    let t = 0; const u = need.slice(); for (let k = 0; k < 6; k++) for (let m = 0; m < need[k]; m++) t += tp[k * D + m];
    for (let s = 0; s < flex + sf; s++) { let best = -1, bv = -1; for (let k = s < flex ? 1 : 0; k < 4; k++) if (u[k] < D && tf[k * D + u[k]] > bv) { bv = tf[k * D + u[k]]; best = k; } t += tp[best * D + u[best]]; u[best]++; }
    return t;
  }
  const idx = rosters.map((r) => Int32Array.from(r, (id) => at.get(id))), vidx = variants.map((v) => v.ids.map((r) => Int32Array.from(r, (id) => at.get(id))));
  const base = new Float64Array(n * W), r = rng(hashSeed('ref', seed)), wins = new Float64Array(n), pts = new Float64Array(n), order = [...Array(n).keys()];
  const champion = (sc, opp) => {
    wins.fill(0); pts.fill(0);
    for (let w = 0; w < reg; w++) { for (let t = 0; t < n; t++) { const x = sc(t, w); pts[t] += x; if (x > sc(opp[w][t], w)) wins[t]++; } if (median) { const a = []; for (let t = 0; t < n; t++) a.push(sc(t, w)); const m = a.slice().sort((x, y) => x - y)[n / 2]; for (let t = 0; t < n; t++) if (a[t] >= m) wins[t]++; } }
    order.sort((x, y) => wins[y] - wins[x] || pts[y] - pts[x]);
    let br = (P === 6 ? [0, -1, 3, 4, 1, -1, 2, 5] : [0, 3, 1, 2]).map((i) => (i < 0 ? -1 : order[i]));
    for (let w = reg; br.length > 1; w++) { const nx = []; for (let i = 0; i < br.length; i += 2) nx.push(br[i + 1] < 0 ? br[i] : sc(br[i], w) >= sc(br[i + 1], w) ? br[i] : br[i + 1]); br = nx; }
    return br[0];
  };
  const out = { title0: new Float64Array(n), points0: new Float64Array(n), wins0: new Float64Array(n), v: variants.map(() => ({ title: [0, 0], diff2: [0, 0], points: [0, 0], wins: [0, 0] })) };
  for (let s = 0; s < sims; s++) {
    for (let i = 0; i < M; i++) {
      const p = pl[i], a = p.pActive, level = Math.max(0.3, proj[i] + p.seasonSd * normal(r)), out1 = SPELL * (1 - a) / a; let on = r() < a, sum = 0, g = 0; const kk = K[p.pos];
      for (let w = 0; w < W; w++) { if (w) on = on ? r() >= out1 : r() < SPELL; const x = gammaMeanSd(r, level, p.sdWeek), play = on && p.bye !== w + 1; fc[i * W + w] = play ? (kk * proj[i] + sum) / (kk + g) : -1; pt[i * W + w] = play ? x : 0; if (play) { sum += x; g++; } }
    }
    const opp = roundRobin(n, reg, r); for (let t = 0; t < n; t++) { let q = 0; for (let w = 0; w < W; w++) { base[t * W + w] = lineup(idx[t], w); if (w < reg) q += base[t * W + w]; } out.points0[t] += q / reg; }
    const c0 = champion((t, w) => base[t * W + w], opp), w0 = wins.slice(); out.title0[c0]++; for (let t = 0; t < n; t++) out.wins0[t] += w0[t];
    variants.forEach((v, j) => {
      const [a, b] = v.teams, sa = new Float64Array(W), sb = new Float64Array(W); for (let w = 0; w < W; w++) { sa[w] = lineup(vidx[j][0], w); sb[w] = b === undefined ? 0 : lineup(vidx[j][1], w); }
      const c = champion((t, w) => (t === a ? sa[w] : t === b ? sb[w] : base[t * W + w]), opp), o = out.v[j];
      v.teams.forEach((t, k) => { const d = (c === t ? 1 : 0) - (c0 === t ? 1 : 0), x = k ? sb : sa; o.title[k] += d; o.diff2[k] += d * d; let q = 0; for (let w = 0; w < reg; w++) q += x[w] - base[t * W + w]; o.points[k] += q / reg; o.wins[k] += wins[t] - w0[t]; });
    });
  }
  const m = (x) => x / sims; return { title: Array.from(out.title0, m), points: Array.from(out.points0, m), wins: Array.from(out.wins0, m), variants: out.v.map((o) => ({ title: o.title.map(m), se: o.title.map((x, k) => Math.sqrt(Math.max(0, o.diff2[k] / sims - (x / sims) ** 2) / sims)), points: o.points.map(m), wins: o.wins.map(m) })) };
}
