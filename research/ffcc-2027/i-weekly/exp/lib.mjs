// Small helpers shared by the experiments: reading the real weeks, intervals over seasons and over weeks, writing results.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { rng } from '../../shared/js/prng.mjs';
export const WORK = process.env.I_WORK || '/tmp/i-weekly';
export const read = (name) => JSON.parse(readFileSync(`${WORK}/${name}.json`, 'utf8'));
export function players(w) {
  const p = w.players;
  return p.pos.map((pos, i) => ({ id: i, pos, team: p.team[i], opp: p.opp[i], depth: p.depth[i], mean: p.proj[i], proj: p.proj[i], sd: p.sd[i], pts: p.pts[i], out: !!p.out[i],
    kickoff: p.kick[i] * 60000, status: p.q[i] ? 'Questionable' : '', practice: p.prac[i], news: 'sunday', rank: p.pr[i], own: p.own?.[i], hi: p.hi?.[i], lo: p.lo?.[i] }));
}
const T975 = [0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12];
export function seasonT(v) {
  const n = v.length, m = v.reduce((a, b) => a + b, 0) / n;
  if (n < 2) return { mean: m, lo: null, hi: null, seasons: n };
  const se = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1) / n), t = T975[Math.min(n - 1, 16)];
  return { mean: m, lo: m - t * se, hi: m + t * se, seasons: n, positiveSeasons: v.filter((x) => x > 0).length };
}
/** rows: [{season, week, n, s}] sums per week. Ratio of sums with intervals over seasons (t) and over weeks (bootstrap). */
export function ratioCi(rows, scale = 1, B = 2000) {
  const by = new Map();
  for (const r of rows) { const a = by.get(r.season) || [0, 0]; a[0] += r.s; a[1] += r.n; by.set(r.season, a); }
  const all = rows.reduce((a, r) => [a[0] + r.s, a[1] + r.n], [0, 0]);
  const out = by.size > 1 ? seasonT([...by.values()].filter((a) => a[1]).map((a) => scale * a[0] / a[1])) : { seasons: 1 };
  const u = rng(5), b = [];
  for (let k = 0; k < B; k++) { let s = 0, n = 0; for (let i = 0; i < rows.length; i++) { const r = rows[Math.floor(u() * rows.length)]; s += r.s; n += r.n; } if (n) b.push(scale * s / n); }
  b.sort((x, y) => x - y);
  return { ...out, pooled: scale * all[0] / all[1], weekLo: b[Math.floor(0.025 * b.length)], weekHi: b[Math.floor(0.975 * b.length)], n: all[1], weeks: rows.length };
}
const round = (o, k = 4) => (typeof o === 'number' ? (Number.isFinite(o) ? +o.toFixed(k) : null) : Array.isArray(o) ? o.map((x) => round(x, k)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([a, b]) => [a, round(b, k)])) : o);
export function save(name, obj) {
  const dir = new URL('../results/', import.meta.url); mkdirSync(dir, { recursive: true });
  writeFileSync(new URL(`${name}.json`, dir), `${JSON.stringify(round(obj), null, 1)}\n`);
}

/** Public roster shares lifted so that an average league holds as many players as a 12-team league with 14 such spots: 1 - (1 - share)^k, k per week. */
export function lift(S, SPOTS = 12 * 14, strict = false) {   // strict: the most widely held players are gone in every league, nobody good is ever left over
  return Array.from({ length: S.weeks }, (_, w) => {
    const o = S.own.map((r) => (r[w] == null ? null : Math.min(.999, r[w] / 100))), sum = (k) => o.reduce((a, x) => a + (x == null ? 0 : 1 - (1 - x) ** k), 0);
    if (strict) { const top = new Set(o.map((x, i) => [x ?? -1, i]).sort((a, b) => b[0] - a[0]).slice(0, SPOTS).map((x) => x[1])); return o.map((x, i) => (x == null ? null : top.has(i) ? 1.01 : 0)); }
    let lo = .2, hi = 60; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (sum(m) < SPOTS) lo = m; else hi = m; }
    return o.map((x) => (x == null ? null : 1 - (1 - x) ** lo));
  });
}
