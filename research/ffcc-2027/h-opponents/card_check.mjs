// SYNTHETIC: managers with a known truth. Does the card come closer to it than the raw record and than "everybody is average"? Does its range hold 80%?
//   node research/ffcc-2027/h-opponents/card_check.mjs     writes results/card_check.json
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { scoutLeague } from './opponents.mjs';
import { fake } from './synth.mjs';

export function check(leagues) {
  const T = {}; let n = 0, given = 0, right = 0, two = 0, twoLoud = 0; for (const k of ['trades', 'pickups']) T[k] = { in: 0, e: [0, 0, 0] };
  for (let seed = 1; seed <= leagues; seed++) {
    const { input, truth } = fake({ seed, months: 9, weeks: 9 });
    for (const c of scoutLeague(input).cards) { n++; for (const k of ['trades', 'pickups']) {
      const h = c.habits[k], t = truth[k][c.rosterId - 1], raw = h.average > 0 ? h.seen / h.average : 1, loud = h.level === 'more' || h.level === 'less';
      T[k].in += t >= h.low - 0.05 && t <= h.high + 0.05; [h.times, raw, 1].forEach((v, i) => { T[k].e[i] += (v - t) ** 2; });
      if (loud) { given++; right += h.level === 'more' ? t > 1 : t < 1; } if (k === 'trades' && h.seen === 2) { two++; twoLoud += loud; }
    } }
  }
  const out = {}; for (const k of ['trades', 'pickups']) out[k] = { truthInsideRange: +(T[k].in / n).toFixed(3), error: { card: +(T[k].e[0] / n).toFixed(3), raw: +(T[k].e[1] / n).toFixed(3), average: +(T[k].e[2] / n).toFixed(3) } };
  return { ...out, labels: { given, right: +(right / given).toFixed(3) }, managersWithTwoTrades: { n: two, calledSpecial: twoLoud }, managers: n };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const c = { _meta: { label: 'SYNTHETIC', note: '9 months of trades, 9 weeks of pick-ups; error = mean squared distance to the true multiple of the average rival' }, ...check(400) }; writeFileSync(new URL('./results/card_check.json', import.meta.url), JSON.stringify(c, null, 1) + '\n'); console.log(JSON.stringify(c)); }
