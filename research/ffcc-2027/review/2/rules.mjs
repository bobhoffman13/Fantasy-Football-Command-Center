// Small checks of single rules. No names. node review/2/rules.mjs
import { readFileSync } from 'node:fs';
import { params } from '../../adapter/run.mjs';
import { sleeperApp } from '../../adapter/sleeper.mjs';
import { toLab } from '../../adapter/adapter.mjs';
import { build, desk, world, findTrades, isPick, keyOf } from './league.mjs';
import { deskFor } from '../../d-trades/node.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';
const mean = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length), median = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
// 1. "Sell firsts in January": what the same firsts cost after the NFL Draft, from the lab's own file of real trades
const prices = JSON.parse(readFileSync(new URL('../../r-real-leagues/markets/results/pick_prices.json', import.meta.url)));
for (const f of ['superflex', 'oneQb']) { const s = prices[f].knownSlot.slice(0, 12), at = (k, u, a = 0, b = 12) => mean(s.slice(a, b).map((x) => x[k][u])), jan = prices[f].nextYear[1].find((x) => x.period.startsWith('January'));
  console.log(`1. ${f}: a first sold in January or February ${jan.consensusValue} (market scale ${jan.marketPrice}); known slots January to March ${at('janToMar', 'consensusValue').toFixed(0)} (${at('janToMar', 'marketPrice').toFixed(0)}); after the NFL Draft ${at('afterNflDraft', 'consensusValue').toFixed(0)} (${at('afterNflDraft', 'marketPrice').toFixed(0)}). By slot, market scale, after / January to March: ` + [[0, 4], [4, 8], [8, 12]].map(([a, b]) => `${a + 1}-${b}: ${(at('afterNflDraft', 'marketPrice', a, b) / at('janToMar', 'marketPrice', a, b)).toFixed(2)}`).join(', ')); }
// 2. What a point may cost does not know how many weeks are left
for (const week of [2, 12]) { const lab = toLab(sleeperApp('dynastySfTep', { seed: 1, week }).app, params), D = deskFor(lab, { ...lab.desk, sims: 60 }); console.log(`2. week ${week}: ${17 - week + 1} weeks left with the play-offs; a point a week may cost ${Object.entries(D.params.perPoint.value).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ')}; a trade may cost ${Object.values(D.params.spend.value).map((x) => 100 * x + '%').join(' / ')} of the roster`); }
// 3. Are the proposals legal? Own check: owner, size, every slot filled. 4. The stubborn owner: what do the partners' OWN lists say about the same trades?
let n = 0, bad = 0, under = 0, now = 0; const seen = { rest: [], own: [] }, curve = (r) => ((r + 12) / 13) ** -1.333;
for (const [y, seed] of [[2024, 1], [2025, 2], [2026, 1], [2026, 3]]) { const B = build(world(y), { seed, stage: 'week9' }); for (let me = 1; me <= 12; me++) { const { D } = desk(B, { me, sims: 100 }); for (const x of findTrades(D, { show: 5 })) { n++; if (x.goal === 'now') { now++; if (x.gain < 2) under++; }
  for (const leg of x.trade.legs) { const t = D.team.get(leg.from), other = x.trade.legs.find((l) => l !== leg), out = new Set(leg.assets.map(keyOf)), after = D.engine.rosterAfter(leg.from, { add: other.assets.filter((a) => !isPick(a)).map(keyOf), drop: leg.assets.filter((a) => !isPick(a)).map(keyOf) }).ids, full = optimalLineup(after.map((i) => ({ id: i, pos: B.P[i].pos, positions: [B.P[i].pos], v: 1 })), B.slots, (p) => p.v).starters.filter((s) => s.player).length; if (after.length > 25 || full < B.slots.length || !leg.assets.every((a) => (isPick(a) ? t.picks.some((p) => keyOf(p) === keyOf(a)) : t.players.includes(keyOf(a)))) || out.size !== leg.assets.length) bad++; }
  const m = B.taste.get(x.partner), eye = (a) => (isPick(a) ? D.worth(a).price : 10000 * curve((B.dyn.get(keyOf(a)) ?? 400) * (m.get(keyOf(a)) ?? 1))), s = x.sides[x.partner]; seen[x.partner === 12 ? 'own' : 'rest'].push([s.market.ratio, s.gets.map(eye).reduce((a, b) => a + b, 0) / s.gives.map(eye).reduce((a, b) => a + b, 0)]); } } }
console.log(`3. ${n} proposals, ${bad} illegal by an own check. Of ${now} win-now proposals ${under} promise under two points, the lab's own limit for "better" or "worse"`);
for (const [k, l] of Object.entries(seen)) console.log(`4. partner ${k === 'own' ? 'with a list far from the market' : 'close to the market'}: ${l.length} proposals, he gets ${median(l.map((x) => x[0])).toFixed(2)} times what he gives at market price, ${median(l.map((x) => x[1])).toFixed(2)} times by his own list; ${Math.round(100 * mean(l.map((x) => x[1] < 1 / 1.32)))}% are beyond the desk's own limit by his list`);
