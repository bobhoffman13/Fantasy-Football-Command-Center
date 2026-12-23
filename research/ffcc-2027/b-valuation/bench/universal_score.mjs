// PART 6, SYNTHETIC. If one additive score described every team's interest, its sign would match each side's utility and the two sides'
// gains would always cancel. How often is that false? node research/ffcc-2027/b-valuation/bench/universal_score.mjs
import { writeFileSync } from 'node:fs';
import { makeLeague } from '../../shared/js/fixtures.mjs';
import { engineFor } from '../params.mjs';
import { randomTrades } from './trades.mjs';

const PRE = ['dynastySfTep', 'dynastySfDeep', 'dynasty1QbTep', 'redraftSf'], SEEDS = [11, 12, 13, 14, 15, 16], N = 180, per = [], sgn = (x, e = 0) => (x > e ? 1 : x < -e ? -1 : 0);
for (const key of PRE) for (const seed of SEEDS) {
  const L = makeLeague(key, { seed }), e = engineFor(L, { sims: 1500 }), T = randomTrades(L, N, { seed, tol: 0.25 }), c = { sides: 0, disagree: 0, clear: 0, clearDisagree: 0, both: 0, neither: 0, priceLoserGains: 0, losers: 0, winNowLater: 0, trades: 0, priceRule: 0, priceN: 0, utilRule: 0, utilN: 0 };
  for (const t of T) {
    const r = e.trade(t, { method: 'linear' }), A = r[t.a], B = r[t.b], gap = Math.abs(t.va - t.vb) / Math.max(t.va, t.vb); c.trades++;
    const ua = sgn(A.utility.lineupPerWeek, 0.15), ub = sgn(B.utility.lineupPerWeek, 0.15); if (ua > 0 && ub > 0) c.both++; if (ua < 0 && ub < 0) c.neither++;
    if ((ua > 0 && B.longTerm.price12 > 0) || (ub > 0 && A.longTerm.price12 > 0)) c.winNowLater++;
    for (const [x, u, d] of [[A, ua, t.vb - t.va], [B, ub, t.va - t.vb]]) {
      if (d > 0) { c.priceRule += x.utility.title; c.priceN++; } if (u > 0) { c.utilRule += x.utility.title; c.utilN++; }
      if (gap < 0.03 || u === 0) continue; c.sides++; if (sgn(d) !== u) c.disagree++; if (gap >= 0.15) { c.clear++; if (sgn(d) !== u) c.clearDisagree++; } if (d < 0) { c.losers++; if (u > 0) c.priceLoserGains++; }
    }
  }
  // Same two assets, same price, twelve judges: which of the two would you rather add?
  let split = 0, pairs = 0; const pool = L.universe.players.filter((p) => ['QB', 'RB', 'WR', 'TE'].includes(p.pos)).map((p) => [p, p.market[key.includes('1Qb') ? 'oneQb' : 'superflex']]).filter(([, v]) => v > 1200).sort((x, y) => y[1] - x[1]);
  for (let i = 0; i + 1 < pool.length && pairs < 30; i += 2) {
    const [x, y] = [pool[i][0], pool[i + 1][0]], votes = L.teams.filter((t) => !t.players.includes(x.id) && !t.players.includes(y.id)).map((t) => sgn(e.evaluate(x.id, t.rosterId, { method: 'linear' }).utility.lineupPerWeek - e.evaluate(y.id, t.rosterId, { method: 'linear' }).utility.lineupPerWeek, 0.15)).filter(Boolean); pairs++;
    const up = votes.filter((v) => v > 0).length, share = Math.min(up, votes.length - up) / Math.max(1, votes.length); if (share >= 0.15) split++;
  }
  per.push({ key, seed, disagree: c.disagree / c.sides, disagreeClearPrice: c.clearDisagree / Math.max(1, c.clear), bothGainLineup: c.both / c.trades, bothLoseLineup: c.neither / c.trades, priceLoserGains: c.priceLoserGains / c.losers, oneWinsNowOtherGainsLater: L.league.type === 'dynasty' ? c.winNowLater / c.trades : NaN, titlePerTradeAcceptedOnPrice: 100 * c.priceRule / c.priceN, titlePerTradeAcceptedOnUtility: 100 * c.utilRule / c.utilN, teamsSplitOnEqualPair: split / pairs });
}
const T975 = { 5: 2.571, 17: 2.11, 23: 2.069 }, sm = (rows, k) => { const v = rows.map((r) => r[k]).filter((x) => x === x), n = v.length, m = v.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1)), h = (T975[n - 1] ?? 2.1) * sd / Math.sqrt(n); return { mean: +m.toFixed(3), ci: [+(m - h).toFixed(3), +(m + h).toFixed(3)], leagues: n }; };
const keys = Object.keys(per[0]).filter((k) => !['key', 'seed'].includes(k)), out = { all: Object.fromEntries(keys.map((k) => [k, sm(per, k)])), byPreset: Object.fromEntries(PRE.map((p) => [p, Object.fromEntries(keys.slice(0, 3).map((k) => [k, sm(per.filter((r) => r.key === p), k).mean]))])) };
writeFileSync(new URL('../results/universal_score.json', import.meta.url), JSON.stringify({ _meta: { label: 'SYNTHETIC', design: `${per.length} leagues, ${N} random trades each, price gap up to 25 percent; "disagree" uses sides with a price gap of 3 percent or more and a lineup change above 0.15 points a week`, interval: 't interval over leagues', keys: { disagree: 'share of trade sides where the sign of the price net and of the team utility differ', disagreeClearPrice: 'same, price gap 15 to 25 percent', bothGainLineup: 'both sides raise their expected lineup', oneWinsNowOtherGainsLater: 'one side raises its lineup while the other raises its expected 12-month price', titlePerTradeAccepted: 'average change in title odds (points) when a side accepts whenever that number is positive', teamsSplitOnEqualPair: 'pairs of neighbours in price where at least 15 percent of the teams prefer the other player' } }, ...out }, null, 1) + '\n');
console.log(JSON.stringify(out, null, 1));
