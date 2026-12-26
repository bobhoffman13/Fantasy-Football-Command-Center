// PART 3 (proof + SYNTHETIC measurement). Can one number per player judge a trade? node scalar.mjs writes results/scalar.json.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PRESETS } from '../../../test/shared/js/league.mjs';
import { createEngine } from './engine.mjs';
import { setup, pickK, SHAPES } from './trades.mjs';

// Smallest counterexample. Four teams, line-up QB + RB. A has two quarterbacks, B two running backs.
export function counterexample() {
  const league = { type: 'redraft', roster_positions: ['QB', 'RB', 'BN'], scoring_settings: { rec: 0.5 }, settings: { playoff_week_start: 15, playoff_teams: 2, num_teams: 4 } }, raw = { A: [['QB', 20], ['QB', 19], ['RB', 6]], B: [['RB', 16], ['RB', 15], ['QB', 10]], C: [['QB', 18], ['RB', 13], ['RB', 5]], D: [['QB', 17], ['RB', 13], ['RB', 5]] };
  const players = [], teams = Object.entries(raw).map(([name, l], i) => ({ rosterId: i + 1, name, taxi: [], reserve: [], picks: [], players: l.map(([pos, ppg], j) => { const id = `${name}${j}`; players.push({ id, pos, positions: [pos], ppg, recPerGame: 0, sdWeek: 6, seasonSd: 0, pActive: 1, bye: null, market: { oneQb: 100 * ppg, superflex: 100 * ppg } }); return id; }) }));
  const e = createEngine({ league, universe: { players }, teams, sims: 4000 }), r = e.trade({ a: 1, b: 2, aGives: ['A1'], bGives: ['B1'] }), b = e.baseline();
  return { trade: 'A gives its second quarterback (19 points) for B\'s second running back (15 points)', lineup: { A: [b[1].lineup, b[1].lineup + r[1].utility.lineupPerWeek], B: [b[2].lineup, b[2].lineup + r[2].utility.lineupPerWeek] }, title: { A: [b[1].title, b[1].title + r[1].utility.title], B: [b[2].title, b[2].title + r[2].utility.title] }, othersLose: -(r[1].utility.title + r[2].utility.title), priceScore: { A: r[1].market.value, B: r[2].market.value } };
}

const BINS = [[0, 0.05], [0.05, 0.15], [0.15, 0.3], [0.3, 0.5], [0.5, 1]], round = (x, n = 3) => (Number.isFinite(x) ? +x.toFixed(n) : null), mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
// 95 percent interval over leagues (each synthetic league is one independent unit).
const over = (rows, f) => { const by = new Map(); for (const x of rows) { if (!by.has(x.league)) by.set(x.league, []); by.get(x.league).push(x); } const v = [...by.values()].map(f).filter(Number.isFinite), m = mean(v), h = 1.96 * Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1) / v.length); return [round(m), round(m - h), round(m + h)]; };

export function measure({ leagues = 10, trades = 50, sims = 1000 } = {}) {
  const rows = [];
  for (const key of Object.keys(PRESETS)) for (let seed = 1; seed <= leagues; seed++) {
    const { L, e, price, active, r } = setup(key, seed, { sims });
    for (let n = 0, tries = 0; n < trades && tries < 5000; tries++) {
      const [A, B] = pickK(r, L.teams, 2), [k, m] = SHAPES[Math.floor(r() * 4)], pool = (t) => active(t).filter((id) => price(id) > 0).sort((x, y) => price(y) - price(x)).slice(0, 18), pa = pool(A), pb = pool(B); if (pa.length < k || pb.length < m) continue;
      const g = pickK(r, pa, k), t = pickK(r, pb, m), pg = g.reduce((s, x) => s + price(x), 0), pt = t.reduce((s, x) => s + price(x), 0), gap = 1 - Math.min(pg, pt) / Math.max(pg, pt); if (gap > 0.7) continue; n++;
      const q = e.trade({ a: A.rosterId, b: B.rosterId, aGives: g, bGives: t }), sides = [q[A.rosterId], q[B.rosterId]], row = { league: `${key}-${seed}`, key, gap, shape: `${k}-${m}`, title: sides.map((s) => s.utility.title), noise: sides.map((s) => s.utility.titleNoise) };
      row.scores = { 'price, plain sum': [pt - pg, pg - pt], 'price after forced cuts and pickups': sides.map((s) => s.market.value), 'points above replacement': sides.map((s) => s.production.aboveReplacement), 'lineup points of this team (not a scalar)': sides.map((s) => s.utility.lineupPerWeek) }; rows.push(row);
    }
  }
  return rows;
}

export function summarise(rows) {
  const flat = rows.flatMap((x) => [0, 1].map((i) => ({ ...x, u: x.title[i], real: Math.abs(x.title[i]) > 2 * x.noise[i], s: Object.fromEntries(Object.entries(x.scores).map(([k, v]) => [k, v[i]])) }))).filter((x) => x.real), names = Object.keys(rows[0].scores), wrong = (k) => (l) => mean(l.map((x) => +(Math.sign(x.s[k]) !== Math.sign(x.u))));
  const both = (l) => mean(l.map((x) => +(x.title[0] > 2 * x.noise[0] && x.title[1] > 2 * x.noise[1]))), lose = (l) => mean(l.map((x) => +(x.title[0] < -2 * x.noise[0] && x.title[1] < -2 * x.noise[1]))), presets = [...new Set(rows.map((x) => x.key))];
  return {
    wrongSignByScore: Object.fromEntries(names.map((k) => [k, over(flat, wrong(k))])),
    byPreset: Object.fromEntries(presets.map((p) => [p, { priceWrongSign: over(flat.filter((x) => x.key === p), wrong(names[0])), bothGainTitleOdds: over(rows.filter((x) => x.key === p), both), bothLose: over(rows.filter((x) => x.key === p), lose), trades: rows.filter((x) => x.key === p).length }])),
    allPresets: { bothGainTitleOdds: over(rows, both), bothLose: over(rows, lose), trades: rows.length, sidesWithRealChange: flat.length },
    byPriceGap: Object.fromEntries(BINS.map(([a, b]) => { const l = flat.filter((x) => x.gap >= a && x.gap < b), t = rows.filter((x) => x.gap >= a && x.gap < b); return [`${100 * a}-${100 * b}%`, { priceWrongSign: over(l, wrong(names[0])), aboveReplacementWrongSign: over(l, wrong(names[2])), bothGain: over(t, both), meanAbsTitleChange: round(mean(l.map((x) => Math.abs(x.u))), 4), sides: l.length }]; })),
    byShape: Object.fromEntries([...new Set(rows.map((x) => x.shape))].map((s) => [s, { priceWrongSign: over(flat.filter((x) => x.shape === s), wrong(names[0])), bothGain: over(rows.filter((x) => x.shape === s), both) }])),
  };
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const c = counterexample(), t0 = performance.now(), s = summarise(measure()); console.log(JSON.stringify(c)); for (const [k, v] of Object.entries(s)) { console.log(k); for (const [a, b] of Object.entries(v)) console.log('  ', a, JSON.stringify(b)); } console.log(((performance.now() - t0) / 1000).toFixed(0), 's');
  writeFileSync(new URL('results/scalar.json', import.meta.url), JSON.stringify({ _meta: { label: 'proof plus SYNTHETIC', what: 'random trades of 1-1, 2-1, 3-1, 2-2 players among the 18 most valuable of two random teams, price gap up to 70%; share of trade sides where the score has the other sign than the change of title odds', cells: '[mean, 95% low, high] over synthetic leagues', counted: 'only sides whose title change exceeds two standard errors of the simulation', command: 'node research/ffcc-2027/b-valuation/scalar.mjs' }, counterexample: c, ...s }, null, 1) + '\n');
}
