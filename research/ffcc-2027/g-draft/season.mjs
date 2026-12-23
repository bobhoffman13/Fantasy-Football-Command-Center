/** REAL seasons for the simulator (Node only). Reads the files py/extract.py leaves OUTSIDE the repository and scores rosters week by week. */
import { readFileSync } from 'node:fs';
import { PI, OPEN } from './draft.mjs';
import { rng } from '../shared/js/prng.mjs';

const DATA = process.env.FFCC_DRAFT_TMP || '/tmp/g-draft', read = (u) => JSON.parse(readFileSync(new URL(u, import.meta.url)));
export const CURVES = read('params/curves.json'), WEEKLY = read('../shared/params/weekly_dist.json').pos;
export const FORMATS = {
  '12one': { teams: 12, sf: 0, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'], rounds: 15, po: 6 }, '10one': { teams: 10, sf: 0, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'], rounds: 15, po: 4 },
  '12sf': { teams: 12, sf: 1, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'K', 'DEF'], rounds: 16, po: 6 }, '10sf': { teams: 10, sf: 1, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'K', 'DEF'], rounds: 16, po: 4 },
};
export const leagueOf = (f, ppr = 0.5) => ({ total_rosters: f.teams, roster_positions: [...f.slots, ...Array(6).fill('BN')], scoring_settings: { rec: ppr } });

export function loadSeason(year) {
  const m = JSON.parse(readFileSync(`${DATA}/data/season_${year}.json`)), b = readFileSync(`${DATA}/data/season_${year}.bin`), f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = m.players.length, A = {};
  m.arrays.forEach((k, i) => { A[k] = f.subarray(i * 17 * n, (i + 1) * 17 * n); });
  const pos = Int8Array.from(m.players.map((p) => PI[p.pos])), pre = m.players.map((p) => p.pecr ?? 999);
  // weeks without a page for a position: the preseason order stands in (see py/extract.py for the weeks concerned)
  for (let w = 0; w < 17; w++) for (let p = 0; p < 6; p++) { let any = false; for (let i = 0; i < n; i++) if (pos[i] === p && A.wrank[w * n + i] > 0) { any = true; break; } if (!any) [...pre.keys()].filter((i) => pos[i] === p && pre[i] < 999).sort((a, c) => pre[a] - pre[c]).forEach((i, k) => { A.wrank[w * n + i] = k + 1; }); }
  return { year, n, players: m.players, pos, pre, ...A, last: m.lastWeek, reg: year < 2021 ? 13 : 14, usable: year < 2021 ? 16 : Math.min(17, m.lastWeek) };
}
/** The list everybody looks at: overall consensus, one row per player. */
export function listOf(s, sf) {
  const k = sf ? 'sf_ecr' : 'one_ecr', d = sf ? 'sf_sd' : 'one_sd', o = s.players.map((p, i) => ({ i, v: p[k] ?? (sf && PI[p.pos] > 3 && p.one_ecr != null ? p.one_ecr + 14 : null) })).filter((x) => x.v != null).sort((a, b) => a.v - b.v);   // the Superflex page has no kickers and defences: 1QB rank plus the quarterbacks that moved up
  return o.map((x, r) => { const p = s.players[x.i]; return { id: String(x.i), src: x.i, name: p.name, pos: p.pos, team: p.team, bye: p.bye, rank: r + 1, posRank: p.pecr ?? undefined, spread: p[d] ?? 5, best: p[sf ? 'sf_best' : 'one_best'], worst: p[sf ? 'sf_worst' : 'one_worst'] }; });
}
const curveTab = (ppr) => ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'].map((p) => { const w = WEEKLY[p], a = new Float64Array(400); for (let r = 1; r < 400; r++) { if (!w?.pointsByWeeklyRank) { a[r] = Math.max(1, (p === 'K' ? 9 : 9.3) - (p === 'K' ? 0.07 : 0.13) * r); continue; } const L = w.pointsByWeeklyRank, R = w.receptionsByWeeklyRank || [], j = Math.min(r, L.length) - 1; a[r] = Math.max(0.2, (L[j] + (ppr - 0.5) * (R[Math.min(j, R.length - 1)] || 0)) * Math.exp(-0.03 * Math.max(0, r - L.length))); } return a; });
const TABS = {};

/** Points of every team in every week. rosters: arrays of player numbers. Starters by dated weekly consensus among players who were active; an empty or weak
 *  spot can be filled by a free agent: the average of the undrafted players ranked lo-th to hi-th that week. who/donor map a player to another season (resampling). */
export function scoreTeams(s, rosters, f, { ppr = 0.5, lo = 3, hi = 8, donor = null } = {}) {
  const tab = TABS[ppr] ??= curveTab(ppr), T = rosters.length, src = donor?.season || s, W = src.usable, out = new Float64Array(T * W), taken = new Set(rosters.flat()), map = donor?.map, n = src.n;
  const order = f.slots.map((x) => OPEN[x].reduce((m, p) => m | (1 << PI[p]), 0)).sort((a, b) => bits(a) - bits(b)), L = order.length;
  const free = []; for (let p = 0; p < 6; p++) free.push([]); for (let i = 0; i < s.n; i++) if (!taken.has(i) && (!map || map[i] >= 0)) free[s.pos[i]].push(i);
  const px = new Float64Array(40), pp = new Int8Array(40), py = new Float64Array(40), fx = new Float64Array(6), fy = new Float64Array(6);
  for (let w = 0; w < W; w++) {
    const o = w * n; for (let p = 0; p < 6; p++) {
      const c = []; for (const i of free[p]) { const j = map ? map[i] : i, r = src.wrank[o + j]; if (r > 0 && r < 100 && src.act[o + j] > 0) c.push([r, j]); } c.sort((a, b) => a[0] - b[0]);
      let a = 0, b = 0, k = 0; for (let z = lo - 1; z < Math.min(hi, c.length); z++) { a += tab[p][Math.min(399, Math.round(c[z][0]))]; b += src.pts[o + c[z][1]] + (ppr - 0.5) * src.rec[o + c[z][1]]; k++; } fx[p] = k ? a / k : 0; fy[p] = k ? b / k : 0;
    }
    for (let t = 0; t < T; t++) {
      let m = 0; for (const i of rosters[t]) { const j = map ? map[i] : i; if (j < 0) continue; const r = src.wrank[o + j]; if (!(src.act[o + j] > 0)) continue; px[m] = r > 0 ? tab[s.pos[i]][Math.min(399, Math.round(r))] : 0.3; pp[m] = s.pos[i]; py[m++] = src.pts[o + j] + (ppr - 0.5) * src.rec[o + j]; }
      let sum = 0; for (let l = 0; l < L; l++) { let b = -1, bx = -1, bw = -1; for (let i = 0; i < m; i++) if ((order[l] >> pp[i]) & 1 && px[i] > bx) { bx = px[i]; b = i; } for (let p = 0; p < 6; p++) if ((order[l] >> p) & 1 && fx[p] > bx) { bx = fx[p]; bw = p; } if (bw >= 0) sum += fy[bw]; else if (b >= 0) { sum += py[b]; px[b] = -1; } }
      out[t * W + w] = sum;
    }
  }
  return out;
}
const bits = (x) => { let c = 0; while (x) { c += x & 1; x >>= 1; } return c; };

/** Points per week, all-play win rate, play-off and title chance of one team (random schedules averaged out). */
export function outcome(pts, T, W, seat, { reg, po, seed = 1, sims = 40 }) {
  const R = Math.min(reg, W); let sum = 0, win = 0; for (let w = 0; w < R; w++) { const x = pts[seat * W + w]; sum += x; for (let t = 0; t < T; t++) if (t !== seat) { const y = pts[t * W + w]; win += x > y ? 1 : x === y ? 0.5 : 0; } }
  const r = { points: sum / R, allPlay: win / (R * (T - 1)) }; if (W < reg + 3 || !sims) return r;
  const g = rng(seed), tot = Array.from({ length: T }, (_, t) => { let a = 0; for (let w = 0; w < R; w++) a += pts[t * W + w]; return a; }), P = (t, w) => pts[t * W + w]; let inn = 0, champ = 0;
  for (let k = 0; k < sims; k++) {
    const wins = new Float64Array(T), c = [...Array(T).keys()]; for (let i = T - 1; i > 0; i--) { const j = Math.floor(g() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; }
    for (let w = 0; w < R; w++) { for (let i = 0; i < T / 2; i++) { const a = c[i], b = c[T - 1 - i]; if (P(a, w) >= P(b, w)) wins[a]++; else wins[b]++; } c.splice(1, 0, c.pop()); }
    const sd = [...Array(T).keys()].sort((a, b) => wins[b] - wins[a] || tot[b] - tot[a]).slice(0, po); if (!sd.includes(seat)) continue; inn++;
    const play = (a, b, w) => (P(a, w) >= P(b, w) ? a : b); let four = sd; if (po === 6) { const x = play(sd[2], sd[5], R), y = play(sd[3], sd[4], R), low = sd.indexOf(x) > sd.indexOf(y) ? x : y; four = [sd[0], sd[1], low === x ? y : x, low]; }
    const u = play(four[0], four[3], R + 1), v = play(four[1], four[2], R + 1); if (play(u, v, R + 2) === seat) champ++;
  }
  r.playoffs = inn / sims; r.title = champ / sims; return r;
}
/** Resampling: every player of this season's board gets the whole real season of somebody with a similar positional rank from another year. */
export function donorMap(s, d, g) {
  const by = [0, 1, 2, 3, 4, 5].map((p) => [...Array(d.n).keys()].filter((i) => d.pos[i] === p && d.pre[i] < 999).sort((a, b) => d.pre[a] - d.pre[b])), map = new Int32Array(s.n).fill(-1);
  for (let p = 0; p < 6; p++) { const mine = [...Array(s.n).keys()].filter((i) => s.pos[i] === p && s.pre[i] < 999).sort((a, b) => s.pre[a] - s.pre[b]), keys = by[p].map((_, r) => r + (g() - 0.5) * (2 + 0.35 * r)), perm = [...keys.keys()].sort((a, b) => keys[a] - keys[b]); mine.forEach((i, r) => { if (r < perm.length) map[i] = by[p][perm[r]]; }); }
  return map;
}
