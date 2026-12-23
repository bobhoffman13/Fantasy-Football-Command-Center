// Does a league without any special strategy behave like the real leagues that R2 measured? Usage: node credibility.mjs [leagues] [json over] [output file]
import { writeFileSync } from 'node:fs';
import { model, loadRaw } from './params.mjs';
import { World, WEEKS } from './world.mjs';
import { League } from './league.mjs';
import { cdf } from './model.mjs';
import { mean, sd, cov, corr, round } from './stats.mjs';
const n = +(process.argv[2] ?? 200), M = model(JSON.parse(process.argv[3] ?? '{}')), Y = 7, FROM = 1, W = new World(M, Y), L = new League(M, W), T = L.T, seed0 = +(process.env.SEED ?? 0), rows = [], WSD = 25;
let trades = 0, adds = 0;
for (let s = 0; s < n; s++) {
  W.generate(seed0 + s); L.startup(seed0 + s); const hist = [];
  for (let y = 0; y < Y; y++) {
    if (y > 0) L.offseason(y); L.season(y); if (y >= FROM) adds += mean([...L.adds]) / (Y - FROM); const h = { wins: [...L.wins], pf: [...L.pf].map((x) => x / 14), ap: [...L.ap], day1: [...L.day1], mu: [...L.muReg], fin: [...L.finish], champ: L.champion };
    const part = (a, b, f) => Array.from({ length: T }, (_, t) => { let q = 0; for (let w = a; w < b; w++) for (let k = 0; k < T; k++) q += f(L.pts[t * WEEKS + w], L.pts[k * WEEKS + w]) / (T - 1) / (b - a); return q; }); const beat = (x, z) => (x > z ? 1 : 0);
    h.a1 = part(0, 7, beat); h.a2 = part(7, 14, beat); h.p9 = part(0, 9, beat); h.eap = h.mu.map((m) => h.mu.reduce((q, k) => q + cdf((m - k) / WSD / Math.SQRT2), -0.5) / (T - 1)); hist.push(h);
    if (y === 0) L.trades = 0;
  }
  trades += L.trades / (Y - 1); rows.push(hist);
}
const z = (a) => { const m = mean(a), s = sd(a) || 1; return a.map((x) => (x - m) / s); }, dev = (a) => { const m = mean(a); return a.map((x) => x - m); }, rk = (a) => { const o = a.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]), r = []; o.forEach((x, k) => { r[x[1]] = k; }); return r; };
const pairs = (f, g, lag) => { const a = [], b = []; for (const h of rows) for (let y = FROM; y + lag < Y; y++) { a.push(...dev(f(h[y]))); b.push(...dev(g(h[y + lag]))); } return corr(a, b); };
const terc = (f, lag = 1) => { const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], six = [0, 0, 0], c = [0, 0, 0]; for (const h of rows) for (let y = FROM; y + lag < Y; y++) { const a = rk(f(h[y])), b = rk(f(h[y + lag])); for (let t = 0; t < T; t++) { const x = Math.floor(a[t] / 4); m[x][Math.floor(b[t] / 4)]++; six[x] += b[t] < 6 ? 1 : 0; c[x]++; } } return { m: m.map((r, i) => r.map((x) => x / c[i])), six: six.map((x, i) => x / c[i]) }; };
const all = (f) => { const o = []; for (const h of rows) for (let y = FROM; y < Y; y++) o.push(...f(h[y])); return o; }, rec = (h) => h.wins.map((w, i) => w + h.pf[i] / 1e4), R = terc(rec), A = terc((h) => h.ap), after9 = (() => { let a = 0, b = 0, c = 0, d = 0, m = 0; for (const h of rows) for (let y = FROM; y < Y; y++) { const x = rk(h[y].p9), e = rk(rec(h[y])); for (let t = 0; t < T; t++) if (x[t] >= 8) { m++; a += e[t] >= 8 ? 1 : 0; b += e[t] < 6 ? 1 : 0; } else if (x[t] < 4) c += e[t] < 6 ? 1 : 0; } return [a / m, b / m, c / m]; })();
// share of the differences in wins (and points) that each source explains: covariance with the total
const wins = all((h) => dev(h.wins)), ap = all((h) => dev(h.ap.map((x) => 14 * x))), eap = all((h) => dev(h.eap.map((x) => 14 * x))), pf = all((h) => dev(h.pf)), mu = all((h) => dev(h.mu)), d1 = all((h) => dev(h.day1)), fit = (y) => { const b = cov(d1, y) / cov(d1, d1); return d1.map((x) => b * x); }, sh = (part, tot) => cov(part, tot) / cov(tot, tot), sub = (a, b) => a.map((x, i) => x - b[i]), f1 = fit(eap), f2 = fit(mu);
const champ = (lag) => { let a = 0, m = 0; for (const h of rows) for (let y = FROM; y + lag < Y; y++) { m++; a += h[y].champ === h[y + lag].champ ? 1 : 0; } return a / m; }, P = loadRaw().persistence;
const res = { label: 'SYNTHETIC league against REAL league statistics (R2)', leagues: n, seasons: `${FROM + 1} to ${Y}`, simulated: {
  allPlayNextYear: pairs((h) => h.ap, (h) => h.ap, 1), pointsNextYear: pairs((h) => h.pf, (h) => h.pf, 1), winsNextYear: pairs((h) => h.wins, (h) => h.wins, 1), rosterStrengthNextYear: pairs((h) => h.day1, (h) => h.day1, 1), allPlayByLag: [1, 2, 3, 4, 5].map((l) => pairs((h) => h.ap, (h) => h.ap, l)), trueLevelByLag: [1, 2, 3, 4, 5].map((l) => pairs((h) => h.mu, (h) => h.mu, l)),
  recordBottomFour: { staysBottomFour: R.m[2][2], reachesTopFour: R.m[2][0], topSix: R.six[2] }, recordTopFour: { staysTopFour: R.m[0][0], fallsToBottomFour: R.m[0][2], topSix: R.six[0] }, middleTopSix: R.six[1], allPlayBottomFour: { stays: A.m[2][2], reachesTopFour: A.m[2][0] }, allPlayTopFour: { stays: A.m[0][0], falls: A.m[0][2] }, bottomFourInTopSixAfterYears: [1, 2, 3].map((l) => terc(rec, l).six[2]),
  halfSeasonReliability: corr(all((h) => dev(h.a1)), all((h) => dev(h.a2))), dayOneRosterToAllPlay: corr(d1, ap), afterWeek9: { bottomFourStay: after9[0], bottomFourReachTopSix: after9[1], topFourInTopSix: after9[2] },
  teamSdOverMean: mean(rows.flatMap((h) => h.slice(FROM).map((x) => sd(x.pf) / mean(x.pf)))), dayOneSd: sd(d1), dayOneSdByYear: Array.from({ length: Y }, (_, y) => mean(rows.map((h) => sd(h[y].day1)))), trueSd: sd(mu), meanPoints: mean(all((h) => h.pf)), weeklySd: null, winsSplit: { dayOneRoster: sh(f1, wins), rosterOutlookSinceDayOne: sh(sub(eap, f1), wins), scoringLuck: sh(sub(ap, eap), wins), scheduleLuck: sh(sub(wins, ap), wins) }, pointsSplit: { dayOneRoster: sh(f2, pf), sinceDayOne: sh(sub(mu, f2), pf), scoringLuck: sh(sub(pf, mu), pf) },
  championRepeats: [1, 2, 3].map(champ), tradesPerLeagueYear: trades / n, addsPerTeam: adds / n } };
const o = round(res); if (process.argv[4]) writeFileSync(new URL(`results/${process.argv[4]}`, import.meta.url), JSON.stringify(o, null, 1)); console.log(JSON.stringify(o.simulated).replaceAll('"', ''));
