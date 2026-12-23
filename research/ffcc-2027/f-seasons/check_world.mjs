// Compares the synthetic player world with what the lab measured on real data. Usage: node check_world.mjs [worlds] [json of changed assumptions]
import { writeFileSync } from 'node:fs';
import { model, loadRaw } from './params.mjs';
import { World } from './world.mjs';
const n = +(process.argv[2] ?? 200), over = JSON.parse(process.argv[3] ?? '{}'), Y = 4, M = model(over), W = new World(M, Y), N = W.N, cons = M.consensusOfRank, POS = ['QB', 'RB', 'WR', 'TE'];
const add = (o, k, a, b) => { const x = o[k] ??= [0, 0, 0]; x[0] += a; x[1] += b; x[2]++; }, div = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, +(x[0] / x[1]).toFixed(3)]));
const keep = { 12: {}, 24: {} }, price = { 12: {}, 24: {} }, posKeep = {}, mix = { 12: [0, 0, 0, 0], 24: [0, 0, 0, 0], 50: [0, 0, 0, 0], 100: [0, 0, 0, 0], 150: [0, 0, 0, 0] }, pts = {}, slot = {}, gaps = { 12: [], 24: [] }, pair = { pts: [], v1: [], vetPts: {}, }, rookie = { 1: [0, 0], 2: [0, 0], 3: [0, 0], v12: [0, 0], v24: [0, 0] }, sept = {};
const t0 = performance.now(); let nm = 0;
for (let s = 0; s < n; s++) {
  W.generate(s); const live = (y, i) => (W.p2[y * N + i] > 0 ? 1 : 0), c1 = (y, i) => (W.r1[y * N + i] > 0 && W.p1[y * N + i] > 0 ? cons(W.r1[y * N + i]) : 0);
  for (let y = 0; y < Y - 1; y++) {
    const byRank = []; for (let i = 0; i < N; i++) if (W.p1[y * N + i] > 0) byRank[Math.round(W.r1[y * N + i]) - 1] = i;
    nm++; for (const k of Object.keys(mix)) for (let j = 0; j < +k; j++) mix[k][W.pos[byRank[j]]]++;
    for (let j = 0; j < 200; j++) {
      const i = byRank[j], a = y - W.born[i], e = y - W.first[i], q = W.pos[i], v = cons(j + 1), g = e === 0 ? 'rookie' : a < 23 ? 'u23' : a < 25 ? '23-24' : a < 27 ? '25-26' : a < 29 ? '27-28' : '29+';
      for (const h of [12, 24]) { const l = y + h / 12, w = c1(l, i), p = w ? W.p1[l * N + i] : 0; add(keep[h], g, w, v); add(keep[h], 'all', w, v); if (e >= 2) add(keep[h], 'yr3+', w, v); add(price[h], g, p, W.p1[y * N + i]); add(price[h], 'all', p, W.p1[y * N + i]); }
      const ag = a >= M.oldFrom[q] ? 'old' : a < M.youngBelow[q] ? 'young' : 'prime'; add(posKeep, `${POS[q]} ${ag}`, c1(y + 1, i), v); if (e > 0) add(sept, ag, W.p3[y * N + i] ? cons(M.rankOfPrice(W.p3[y * N + i])) : 0, cons(W.r2[y * N + i] || 400));
    }
    // equal price: neighbours in rank, three or more years apart; pairs of equal price later
    for (let j = 0; j < 100; j++) for (const d of [1, 2, 3]) {
      const a = byRank[j], b = byRank[j + d], A = y - W.born[a], B = y - W.born[b]; if (j > 0 && d === 1) for (const h of [12, 24]) { const l = y + h / 12, x = Math.max(300, c1(l, a)), z = Math.max(300, c1(l, b)); gaps[h].push(Math.abs(Math.log(x / z))); }
      if (Math.abs(A - B) < 3) continue; const [o, u] = A > B ? [a, b] : [b, a], P = (cons(j + 1) + cons(j + d + 1)) / 2, sum = (i) => { let t = 0; const k = (y * N + i) * 17; for (let w = 0; w < 17; w++) t += Math.max(0, W.pts[k + w] - (W.pts[k + w] > 0 ? M.replacement[W.pos[i]] : 0)); return t; }, full = (i) => { let t = 0; const k = (y * N + i) * 17; for (let w = 0; w < 17; w++) t += W.pts[k + w]; return t; };
      const row = [full(o) - full(u), (c1(y + 1, u) - c1(y + 1, o)) / P, W.first[u] === y ? 1 : 0, sum(o) - sum(u)]; pair.pts.push(row);
    }
    for (let k = 0; k < 24; k++) { // rookies against the veterans next to them
      const i = W.classOf[y * 72 + k], rk = Math.round(W.r1[y * N + i]); if (!(rk > 0)) continue;
      const vets = []; for (let d = -8; d <= 8; d++) { const x = byRank[rk - 1 + d]; if (x !== undefined && W.first[x] < y) vets.push(x); } if (!vets.length) continue;
      const tot = (yy, x) => { let t = 0; for (let w = 0; w < 17; w++) t += W.pts[(yy * N + x) * 17 + w] || 0; return t; }, mean = (f) => vets.reduce((a, x) => a + f(x), 0) / vets.length;
      for (const h of [0, 1, 2]) if (y + h < Y) { rookie[h + 1][0] += tot(y + h, i); rookie[h + 1][1] += mean((x) => tot(y + h, x)); }
      rookie.v12[0] += c1(y + 1, i); rookie.v12[1] += mean((x) => c1(y + 1, x)); rookie.v24[0] += c1(y + 2, i); rookie.v24[1] += mean((x) => c1(y + 2, x));
      if (k < 36) { const z = slot[k + 1] ??= [0, 0, 0, 0, 0, 0]; z[0]++; z[1] += cons(rk); z[2] += c1(y + 1, i); z[3] += c1(y + 2, i); }
    }
  }
}
// outcome groups as in c-picks/lib.py: best of the first three seasons by points a game (8 games or more) among the players of the position
const TIER = [[6, 24, 32], [8, 32, 48], [12, 44, 66], [4, 16, 24]], tiers = {}; for (let s = 0; s < n; s++) { W.generate(s); const best = new Int16Array(N).fill(999); for (let y = 0; y < Y; y++) { for (let q = 0; q < 4; q++) { const l = []; for (let j = 0; j < W.nAlive[y]; j++) { const i = W.alive[y * N + j]; if (W.pos[i] === q && W.games[y * N + i] >= 8) l.push(i); } l.sort((a, b) => W.obs[y * N + b] - W.obs[y * N + a]).forEach((i, k) => { if (y - W.first[i] < 3) best[i] = Math.min(best[i], k + 1); }); } } for (let y = 0; y + 3 <= Y; y++) for (let k = 0; k < 24; k++) { const i = W.classOf[y * 72 + k], t = TIER[W.pos[i]], z = tiers[k + 1] ??= [0, 0, 0, 0, 0]; z[0]++; z[best[i] <= t[0] ? 1 : best[i] <= t[1] ? 2 : best[i] <= t[2] ? 3 : 4]++; } }
const real = loadRaw().picks.superflex, med = (a) => { a.sort((x, y) => x - y); return +Math.exp(a[a.length >> 1]).toFixed(2); }, av = (a, f) => +(a.reduce((s, r) => s + f(r), 0) / a.length).toFixed(3), noR = pair.pts.filter((r) => !r[2]);
const res = { worlds: n, msPerWorld: +((performance.now() - t0) / n).toFixed(1), positionMix: Object.fromEntries(Object.entries(mix).map(([k, v]) => [k, v.map((x) => +(x / nm).toFixed(1))])), consensusKept12: div(keep[12]), consensusKept24: div(keep[24]), priceKept12: div(price[12]), priceKept24: div(price[24]), keptByPositionAndAge12: div(posKeep), augustToDeadline: div(sept),
  equalPriceOlderYounger: { olderPointsMore: av(pair.pts, (r) => r[0]), olderPointsAboveReplacementMore: av(pair.pts, (r) => r[3]), youngerWorthMoreAfterYear: av(pair.pts, (r) => r[1]), withoutRookies: [av(noR, (r) => r[0]), av(noR, (r) => r[1])], pairs: pair.pts.length }, medianGapOfEqualPairs: { 12: med(gaps[12]), 24: med(gaps[24]) },
  rookiesOverVeterans: Object.fromEntries(Object.entries(rookie).map(([k, x]) => [k, +(x[0] / x[1]).toFixed(2)])), rookieOutcomes: Object.fromEntries([1, 3, 6, 12, 24].map((k) => [k, { simulated: tiers[k].slice(1).map((x) => +(x / tiers[k][0]).toFixed(2)), real: [real[k - 1].pElite, real[k - 1].pStarter, real[k - 1].pUseful, real[k - 1].pBust].map((x) => +x.toFixed(2)) }])), rookieSlots: Object.fromEntries(Object.entries(slot).filter(([k]) => [1, 3, 6, 12, 18, 24].includes(+k)).map(([k, z]) => [k, [z[1] / z[0], z[2] / z[1], z[3] / z[1]].map((x) => +x.toFixed(2))])) };
if (process.argv[4]) writeFileSync(new URL(`results/${process.argv[4]}`, import.meta.url), JSON.stringify(res, null, 1)); if (!process.env.SHORT) console.log(JSON.stringify(res)); else console.log(process.env.SHORT, JSON.stringify([res.positionMix, res.consensusKept12, res.consensusKept24.all, res.consensusKept24['yr3+'], Object.values(res.equalPriceOlderYounger), Object.values(res.rookiesOverVeterans), res.medianGapOfEqualPairs]).replaceAll('"', ''));
