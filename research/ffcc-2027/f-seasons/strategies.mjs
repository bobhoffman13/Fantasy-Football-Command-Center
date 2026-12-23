// Every strategy from a strong, a middling and a weak start in exactly the same worlds with exactly the same luck.
// Usage: node strategies.mjs <scenario> <first world> <worlds> [json over]. Writes one raw part to /tmp/f-seasons/parts (Float32, see FIELDS); aggregate.mjs joins them.
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { model } from './params.mjs'; import { World } from './world.mjs'; import { League } from './league.mjs'; import { make, NAMES } from './policies.mjs';
export const START = 2, YEARS = 5, STARTS = ['strong', 'middle', 'weak'], FIELDS = ['title', 'champion', 'playoffs', 'low', 'wins'], NF = FIELDS.length * YEARS + 7; // then assets after 3 and 5 years, trades, day-1 strength rank in year 1; at the start: assets, strength rank, share of value in young players and picks
export const SCENARIOS = { active: {}, passive: { rivalsTrade: false }, crowded: { rivals: 3, crowd: 0.05 }, patient: { over: { nextYearRatio: 0.8 } }, growth: { over: { nextYearRatio: 0.7 } }, oldEdge: { over: { rookieGrowth: 1.0 } }, once: { only: 1 }, casual: { casual: true } };
/** One world: all starts and strategies. Returns Float32Array [start][strategy][field]. */
export function runWorld(M, W, base, L, seed, sc, names = NAMES, starts = STARTS, branch = -1) {
  W.generate(seed, branch, START); const luck = League.luck(M, W, branch < 0 ? seed : seed + 7919 * (branch + 1)), out = new Float32Array(starts.length * names.length * NF); base.startup(seed); base.opt.rivalsTrade = sc.rivalsTrade ?? true; for (let y = 0; y < START; y++) { if (y) base.offseason(y); base.season(y); }
  for (let t = 0; t < base.T; t++) { const b = t * 64; for (let j = base.cnt[t] - 1; j >= 0; j--) if (!(W.p1[START * W.N + base.ros[b + j]] > 0)) base.drop(t, base.ros[b + j]); } const A0 = base.assets(START), youth = Array.from({ length: base.T }, (_, t) => { const l = base.list(base.LA, t, START, 0, 0); let a = 0, b = 0; for (let j = 0; j < l.n; j++) { b += l.p[j]; if (l.a[j] >= W.N || base.group(l.a[j], START) === 0) a += l.p[j]; } return a / b; }); base.strengths(START, W.m1); const byRank = []; base.rank.forEach((r, t) => { byRank[r] = t; });
  starts.forEach((st, a) => {
    const k = Math.floor(base.u(12, a, 0, 0) * (st === 'middle' ? 4 : 3)) + { strong: 0, middle: 4, weak: 9 }[st], t = byRank[k];
    names.forEach((nm, p) => {
      L.copyFrom(base); L.opt.rivalsTrade = base.opt.rivalsTrade; L.opt.crowd = sc.crowd ?? 0; L.opt.casual = !!sc.casual; L.skill[t] = 0; const own = make(START)[nm], later = make(START).balanced, pol = sc.only ? { plan: (l, x, y, ph) => (y - START < sc.only ? own : later).plan(l, x, y, ph) } : own; L.opt.policies[t] = pol; let n = 0;
      if (sc.rivals) for (const o of Array.from({ length: L.T }, (_, i) => i).filter((i) => i !== t).sort((x, z) => L.u(13, x, 0, 0) - L.u(13, z, 0, 0)).slice(0, sc.rivals)) L.opt.policies[o] = pol;
      const o = (a * names.length + p) * NF; L.log = []; out[o + 29] = A0[t]; out[o + 30] = k; out[o + 31] = youth[t]; for (let j = 0; j < YEARS; j++) { const y = START + j; if (j === 3) out[o + 25] = L.assets(y)[t]; L.offseason(y); L.season(y); L.replay(y, luck); out[o + j] = L.title[t]; out[o + 5 + j] = L.champion === t ? 1 : 0; out[o + 10 + j] = L.playoffs[t]; out[o + 15 + j] = L.low[t]; out[o + 20 + j] = L.xw[t]; if (j === 0) { let r = 0; for (let i = 0; i < L.T; i++) if (L.day1[i] > L.day1[t]) r++; out[o + 28] = r; } }
      out[o + 26] = L.assets(START + YEARS)[t]; for (const x of L.log) if (x.t === t) n++; out[o + 27] = n;
    });
  }); return out;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , name = 'active', first = 0, n = 50, over = '{}', tag = ''] = process.argv, sc = SCENARIOS[name], M = model({ ...(sc.over ?? {}), ...JSON.parse(over) }), W = new World(M, START + YEARS), base = new League(M, W), L = new League(M, W), all = new Float32Array(+n * 21 * NF), t0 = performance.now();
  for (let s = 0; s < +n; s++) all.set(runWorld(M, W, base, L, +first + s, sc), s * 21 * NF); mkdirSync('/tmp/f-seasons/parts', { recursive: true }); // about 0.3 s per world
  writeFileSync(`/tmp/f-seasons/parts/${name}${tag}_${first}_${n}.bin`, all); console.log(name + tag, first, n, `${((performance.now() - t0) / n).toFixed(0)} ms per world, ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`);
}
