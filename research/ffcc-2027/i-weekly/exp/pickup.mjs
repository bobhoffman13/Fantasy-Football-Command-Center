// REAL weeks, three questions on the same dealt rosters:   node exp/pickup.mjs deal_sf | deal_1qb
// 1 folklore: a clear underdog starts "ceilings" (best expert rank), a clear favourite "floors" (worst expert rank)
// 2 one-week pickup: the free agent who lifts this week's line-up most, promised against real points
// 3 blocking: adding a player only so that the opponent cannot
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { read, players, ratioCi, save } from './lib.mjs';
const name = process.argv[2] || 'deal_1qb', D = read(name), slots = D.slots, SLOPE = name === 'deal_sf' ? 1.2 : 1.3, W = [];
// free = held by nobody in this league AND rostered in few public leagues that morning (from 2021 on)
const FREE = name === 'deal_sf' ? 15 : 50;
const tot = (s, f) => s.reduce((a, p) => a + p[f], 0), best = (t, v = (p) => p.proj) => optimalLineup(t, slots, v).starters.map((s) => s.player).filter(Boolean);
let shareBlockBig = 0, nBlock = 0, hist = [];
for (const w of D.weeks) {
  if (w.season === 2020) continue;
  const P = players(w), z = { n: 0, folk: 0, folkN: 0, folkPts: 0, folkDiffer: 0, m: 0, prom: 0, real: 0, prom2: 0, real2: 0, used: 0, block: 0, blockReal: 0, own: 0 };
  for (let L = 0; L * 12 < w.teams.length; L++) {
    const T = w.teams.slice(L * 12, L * 12 + 12).map((t) => t.map((i) => P[i])), S = T.map((t) => best(t));
    const held = new Set(w.teams.slice(L * 12, L * 12 + 12).flat());
    const fa = ['QB', 'RB', 'WR', 'TE'].flatMap((pos) => P.filter((p) => p.pos === pos && !held.has(p.id) && p.pr !== 999 && p.own >= 0 && p.own < FREE).sort((a, b) => b.proj - a.proj).slice(0, 4));
    for (let t = 0; t < 12; t++) for (let k = 1; k <= 11; k++) {
      const o = (t + k) % 12, d = tot(S[t], 'proj') - tot(S[o], 'proj'); z.n++;
      if (Math.abs(d) < 10) continue;
      const alt = best(T[t], (p) => 0.5 * p.proj + 0.5 * (d < 0 ? p.hi : p.lo)), h = tot(S[o], 'pts'), a = tot(S[t], 'pts'), b = tot(alt, 'pts'), v = (x) => (x > h ? 1 : x < h ? 0 : .5);
      z.folkN++; z.folk += v(b) - v(a); z.folkPts += b - a; if (alt.some((p) => !S[t].includes(p))) z.folkDiffer++;
    }
    for (let t = 0; t < 12; t++) {
      const base = tot(S[t], 'proj'), g = fa.map((f) => { const s = best([...T[t], f]); return { f, s, d: tot(s, 'proj') - base }; }).sort((a, b) => b.d - a.d);
      z.m++; if (!g.length || g[0].d <= 0) continue;
      const sec = g[1] && g[1].d > 0 ? g[1] : { d: 0, s: S[t] }, a = tot(S[t], 'pts');
      z.used++; z.prom += g[0].d; z.real += tot(g[0].s, 'pts') - a; z.prom2 += sec.d; z.real2 += tot(sec.s, 'pts') - a;
      z.block += g[0].d - sec.d; z.blockReal += tot(g[0].s, 'pts') - tot(sec.s, 'pts'); nBlock++; if ((g[0].d - sec.d) * SLOPE >= 1) shareBlockBig++; hist.push(g[0].d - sec.d);
    }
  }
  W.push({ season: w.season, week: w.week, z });
}
const ci = (s, n, k = 1) => ratioCi(W.map((x) => ({ season: x.season, week: x.week, n: x.z[n], s: x.z[s] })), k), share = (s, n) => W.reduce((a, x) => a + x.z[s], 0) / W.reduce((a, x) => a + x.z[n], 0);
hist.sort((a, b) => a - b);
const R = { folklore: { rule: 'projected 10 or more behind: half projection, half points at the best expert rank; 10 or more ahead: worst expert rank', shareOfMatchups: share('folkN', 'n'), shareLineupsDiffer: share('folkDiffer', 'folkN'), winPctPointsPerMatchup: ci('folk', 'folkN', 100), pointsPerMatchup: ci('folkPts', 'folkN'), winsPerSeason: ci('folk', 'n', 14) },
  pickup: { shareOfWeeksWithAnUpgrade: share('used', 'm'), promisedPointsPerWeek: ci('prom', 'm'), realPointsPerWeek: ci('real', 'm'), secondBestPromised: ci('prom2', 'm'), secondBestReal: ci('real2', 'm') },
  block: { promisedPointsTakenFromOpponent: ci('block', 'm'), realPointsTakenFromOpponent: ci('blockReal', 'm'), median: hist[hist.length >> 1], p90: hist[Math.floor(.9 * hist.length)], p99: hist[Math.floor(.99 * hist.length)], shareWorthOneWinPctPoint: shareBlockBig / (12 * W.reduce((a, x) => a + x.z.m, 0) / 12), slope: SLOPE } };
save(`pickup_${name}`, { _meta: { label: 'REAL players, expert ranks and points; SYNTHETIC rosters dealt from dated consensus; nobody else claims the free agent (upper bound)', free: `not on a roster of the league and rostered in under ${FREE}% of public leagues that morning`, units: 'points per team and week unless named' }, ...R });
const f = (c) => `${c.mean.toFixed(3)} [${c.lo.toFixed(3)}, ${c.hi.toFixed(3)}] ${c.positiveSeasons}/${c.seasons}`;
console.log(name, 'folklore differ', R.folklore.shareLineupsDiffer.toFixed(2), 'of', R.folklore.shareOfMatchups.toFixed(2), 'win pp', f(R.folklore.winPctPointsPerMatchup), 'pts', f(R.folklore.pointsPerMatchup), 'wins', f(R.folklore.winsPerSeason));
console.log('  pickup share', R.pickup.shareOfWeeksWithAnUpgrade.toFixed(2), 'promised', f(R.pickup.promisedPointsPerWeek), 'real', f(R.pickup.realPointsPerWeek), '2nd', f(R.pickup.secondBestReal));
console.log('  block promised', f(R.block.promisedPointsTakenFromOpponent), 'real', f(R.block.realPointsTakenFromOpponent), 'med/p90/p99', R.block.median.toFixed(2), R.block.p90.toFixed(2), R.block.p99.toFixed(2), 'share>=1pp', R.block.shareWorthOneWinPctPoint.toFixed(3));
