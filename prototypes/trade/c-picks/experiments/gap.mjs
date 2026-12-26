// Internal consistency of the provider's pick rows (MARKET, FantasyCalc, read once on 2026-12-26) and of our own projection (MEASURED, deterministic).
//   node prototypes/trade/c-picks/experiments/gap.mjs            prints the tables used in PICK-VALUATION.md
import { readFileSync } from 'node:fs';
import { readMarket, methods, rowsFor, projectLeague, slotInfo } from '../valuation.mjs';

export const DATA = JSON.parse(readFileSync(new URL('../data/fantasycalc-picks-2026-12-26.json', import.meta.url)));

/** Gap of the generic row against the tier rows, one season and round. */
export function gapOf(r) {
  const { early: E, mid: M, late: L, generic: G } = r, mean = (E + M + L) / 3, geo = Math.cbrt(E * M * L);
  return { G, E, M, L, mean, k: G / mean, geoRatio: G / geo, between: L < G && G < M, // where G sits between Late (0) and Mid (1)
    posLateMid: (G - L) / (M - L), wEarlyMid: (G - L) / (E + M - 2 * L) }; // equal weight w on Early and on Mid, 1 - 2w on Late, that reproduces G
}

/** Correlation r at which a team's projected price (B) falls to the generic row; position 0 = weakest of n, n - 1 = strongest. */
export function rForGeneric(rows, n, position) {
  const b = (r) => methods(rows, { p: projectLeague(Array.from({ length: n }, (_, i) => ({ rosterId: i, strength: i })), { r, n }).get(position), n }).B;
  if (b(0.995) > rows.generic) return null;
  let lo = 0.001, hi = 0.995; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (b(m) > rows.generic) lo = m; else hi = m; } return (lo + hi) / 2;
}

export function report() {
  const out = { gaps: [], trend: [], headline: {}, rNeeded: {}, convexity: {}, strongestEarly: {} };
  for (const [key, rows] of Object.entries(DATA.settings)) {
    const m = readMarket(rows, { n: 12 });
    for (const season of Object.keys(m)) for (const round of Object.keys(m[season])) { const r = m[season][round]; if ([r.early, r.mid, r.late, r.generic].every((x) => x > 0)) out.gaps.push({ key, season: +season, round: +round, ...gapOf(r) }); }
    const t = Object.fromEntries(rows.filter((r) => r.name.startsWith('2027 1st')).map((r) => [r.name, r]));
    out.trend.push({ key, ...Object.fromEntries(Object.entries(t).map(([k, r]) => [k, { now: r.value, d30: r.trend30Day, pct: r.trend30Day / (r.value - r.trend30Day) }])) });
  }
  const m = readMarket(DATA.settings['superflex-12-ppr0.5'], { n: 12 }), rows = rowsFor(m, 2027, 1), teams = Array.from({ length: 12 }, (_, i) => ({ rosterId: i, strength: i }));
  for (const r of [0.44, 0.66, 0.82, 0.99]) {
    const P = projectLeague(teams, { r, n: 12 });
    out.headline[r] = Object.fromEntries([['weakest', 0], ['middle', 5], ['strongest', 11]].map(([k, i]) => [k, methods(rows, { p: P.get(i), n: 12 })]));
    out.strongestEarly[r] = P.get(11).slice(0, 4).reduce((s, x) => s + x, 0);
  }
  out.rNeeded = { strongest: rForGeneric(rows, 12, 11), second: rForGeneric(rows, 12, 10), third: rForGeneric(rows, 12, 9) };
  // convexity: middle team, expected price over its slot chances against the price of its expected slot
  const P = projectLeague(teams, { r: 0.44, n: 12 }), mid = P.get(5), info = slotInfo(mid), T = (s) => rows.tiers[s <= 4 ? 'early' : s <= 8 ? 'mid' : 'late'];
  out.convexity = { expectedSlot: info.mean, priceAtExpectedSlot: T(Math.round(info.mean)), expectedPrice: methods(rows, { p: mid, n: 12 }).B };
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = report(), f = (x) => Math.round(x).toLocaleString('en-US');
  console.log('setting | season | round | E | M | generic | L | equal mix | k = G / mix | G / geometric | between L and M | G position L->M | weight on E and on M');
  for (const g of r.gaps) console.log([g.key, g.season, g.round, f(g.E), f(g.M), f(g.G), f(g.L), f(g.mean), g.k.toFixed(3), g.geoRatio.toFixed(3), g.between, g.posLateMid.toFixed(2), g.wEarlyMid.toFixed(3)].join(' | '));
  console.log('\n30-day trend of the 2027 1st rows'); for (const t of r.trend) console.log(t.key, Object.entries(t).filter(([k]) => k !== 'key').map(([k, v]) => `${k} ${v.d30 >= 0 ? '+' : ''}${v.d30} (${(100 * v.pct).toFixed(1)}%)`).join(', '));
  console.log('\nHeadline, superflex 12 half PPR, 2027 1st'); for (const [rr, h] of Object.entries(r.headline)) console.log(`r ${rr}:`, Object.entries(h).map(([k, v]) => `${k} A ${f(v.A)} B ${f(v.B)} C ${f(v.C)} D ${f(v.D)} Dmult ${f(v.Dmult)} conf ${v.confidence.toFixed(2)}`).join(' / '));
  console.log('\nr at which the projected price falls to the generic row:', JSON.stringify(r.rNeeded));
  console.log('Strongest team, chance of an Early pick (1-4):', JSON.stringify(Object.fromEntries(Object.entries(r.strongestEarly).map(([k, v]) => [k, +v.toFixed(3)]))));
  console.log('Upside share q paid for an unknown slot (D):', methods(rowsFor(readMarket(DATA.settings['superflex-12-ppr0.5'], { n: 12 }), 2027, 1), { n: 12 }).q.toFixed(3));
  console.log('Convexity, middle team at r 0.44:', JSON.stringify(r.convexity));
}
