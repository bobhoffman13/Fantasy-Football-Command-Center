// The price of a title chance now in title chances later: one single trade at market price plus friction, then nothing more, against no trade in the same world.
// Every team of a league is the trader once. Rivals do not trade among themselves here, so that one baseline serves all twelve.
// Usage: node exchange.mjs <first world> <worlds> [json over] [tag]. Raw parts go to /tmp/f-seasons/parts; exchange_table.mjs reads them.
import { writeFileSync, mkdirSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
import { model } from './params.mjs'; import { World } from './world.mjs'; import { League } from './league.mjs';
export const VARIANTS = ['mayOldToYoung', 'mayYoungToOld', 'deadlineFirstToOld', 'deadlineOldToFirst'], S = 2, YR = 5, F = 6 + YR * 2 + VARIANTS.length * (1 + YR * 2); // see `put`
/** The best single trade of this kind for team t, or null. */
export function find(L, t, y, kind) {
  const { W, M, T } = L, N = W.N, phase = kind.startsWith('may') ? 0 : 1, val = phase ? W.m3 : W.m1, O = y * N, f = 1 + M.friction, s0 = L.line(t, val, O), mine = L.list(L.LA, t, y, phase, 350), A = []; let g = -1, gv = -1;
  for (let j = 0; j < mine.n; j++) { const a = mine.a[j], pl = a < N, loss = pl ? s0 - L.line(t, val, O, a) : 0, grp = pl ? L.group(a, y) : -1; let v = -1;
    if (kind === 'mayOldToYoung' || kind === 'deadlineOldToFirst') { if (pl && grp === 2 && loss > 0.4) v = mine.p[j]; } else if (kind === 'mayYoungToOld') { if (pl && grp === 0 && loss < 1) v = mine.p[j]; } else if (!pl && ((a - N) / (4 * T) | 0) === y + 1 && (((a - N) / T) | 0) % 4 === 0) v = mine.p[j];
    if (v > gv) { gv = v; g = a; } } if (g < 0) return null;
  const max = gv / f; let best = null, bv = 0;
  for (let o = 0; o < T; o++) { if (o === t) continue; const th = L.list(L.LB, o, y, phase, 300); for (let j = 0; j < th.n; j++) { const a = th.a[j], p = th.p[j], pl = a < N; if (p > max || p < max / 1.25 || L.u(14, a, y * 2 + phase, o) >= M.block) continue; let v = 0;
    if (kind === 'mayOldToYoung') { if (pl && L.group(a, y) === 0) v = p; } else if (kind === 'deadlineOldToFirst') { if (!pl && ((a - N) / (4 * T) | 0) === y + 1 && (((a - N) / T) | 0) % 4 === 0) v = p; } else if (pl && L.group(a, y) === 2) v = L.line(t, val, O, g < N ? g : -1, -1, -1, a) - s0; if (v > bv) { bv = v; best = { o, give: g, get: a, pg: gv, pr: p }; } } }
  return best;
}
export function run(M, W, base, L, seed) {
  W.generate(seed); const T = M.nTeams, luck = League.luck(M, W, seed), out = new Float32Array(T * F).fill(NaN); base.startup(seed); base.opt.rivalsTrade = true; for (let y = 0; y < S; y++) { if (y) base.offseason(y); base.season(y); }
  const play = (hook) => { L.copyFrom(base); L.skill.fill(0); L.opt.rivalsTrade = false; L.opt.hook = hook; const r = []; for (let y = S; y < S + YR; y++) { L.offseason(y); L.season(y); if (y === S) { L.replay(y, luck, 11); r.push([[...L.title], [...L.playoffs]]); } L.replay(y, luck); r.push([[...L.title], [...L.playoffs]]); } return r; }; // r[0] = season 1 as seen from the deadline
  let info = null; const b = play((l, y, ph) => { if (y !== S) return; if (ph === 0) info = { r: [...l.rank], z: z([...l.str]) }; else { info.w = rk([...l.wins].map((x, i) => x + l.pf[i] / 1e5)); info.z2 = z([...l.str]); } });
  for (let t = 0; t < T; t++) {
    const o = t * F; out.set([info.r[t], info.z[t], info.w[t], info.z2[t], b[0][0][t], b[0][1][t]], o); for (let j = 0; j < YR; j++) { out[o + 6 + j] = b[j + 1][0][t]; out[o + 6 + YR + j] = b[j + 1][1][t]; }
    VARIANTS.forEach((k, v) => { let done = null; const ph0 = k.startsWith('may') ? 0 : 1, c = o + 6 + YR * 2 + v * (1 + YR * 2), first = ph0 ? 0 : 1; const r = play((l, y, ph) => { if (y === S && ph === ph0) { const x = find(l, t, y, k); if (x) { l.move(x.give, t, x.o); l.move(x.get, x.o, t); done = x; } } }); if (!done) return;
      out[c] = done.pr; for (let j = 0; j < YR; j++) { const q = j === 0 ? first : j + 1; out[c + 1 + j] = r[q][0][t] - b[q][0][t]; out[c + 1 + YR + j] = r[q][1][t] - b[q][1][t]; } });
  } return out;
}
const z = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length, s = Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) || 1; return a.map((x) => (x - m) / s); }, rk = (a) => a.map((x) => a.filter((y) => y > x).length);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , first = 0, n = 10, over = '{}', tag = ''] = process.argv, M = model(JSON.parse(over)), W = new World(M, S + YR), base = new League(M, W), L = new League(M, W), T = M.nTeams, all = new Float32Array(+n * T * F), t0 = performance.now();
  for (let s = 0; s < +n; s++) all.set(run(M, W, base, L, 200000 + +first + s), s * T * F); mkdirSync('/tmp/f-seasons/parts', { recursive: true }); writeFileSync(`/tmp/f-seasons/parts/x${tag}_${first}_${n}.bin`, all); console.log('exchange', tag, first, n, `${((performance.now() - t0) / n).toFixed(0)} ms per world`);
}
