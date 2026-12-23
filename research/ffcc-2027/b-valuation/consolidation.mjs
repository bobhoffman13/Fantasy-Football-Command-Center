// PART 4 (SYNTHETIC). What must the side that gives up the star receive so that its title odds do not fall? node consolidation.mjs writes results/consolidation.json.
import { writeFileSync } from 'node:fs';
import { sideValue } from './engine.mjs';
import { setup, pickK } from './trades.mjs';

const round = (x, n = 2) => (Number.isFinite(x) ? +x.toFixed(n) : null), mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
// Trades of one star (top 12 in price) for 2 or 3 players of another team, price ratio 0.5 to 2.4.
function sample(key, leagues, { open = 0, opts = {}, per = 7, sims = 500 } = {}) {
  const rows = [];
  for (let seed = 1; seed <= leagues; seed++) {
    const S = setup(key, seed, { sims, ...opts }), { L, e, price, active, r } = S; if (open) for (let i = 0; i < open; i++) L.league.roster_positions.push('BN');
    const eng = open ? setup(key, seed, { sims, ...opts, league: L.league }).e : e, owner = new Map(L.teams.flatMap((t) => active(t).map((id) => [id, t]))), stars = [...owner.keys()].sort((a, b) => price(b) - price(a)).slice(0, 12);
    stars.forEach((star, rank) => { const v = price(star); for (const k of [2, 3]) for (let n = 0, tries = 0; n < per && tries < 400; tries++) {
      const A = owner.get(star), [B] = pickK(r, L.teams.filter((t) => t !== A), 1), pool = active(B).filter((id) => price(id) > 0 && price(id) <= 0.8 * v); if (pool.length < k) continue; const pack = pickK(r, pool, k), p = pack.map(price), q = p.reduce((s, x) => s + x, 0) / v; if (q < 0.5 || q > 2.4 || r() > Math.min(1, 0.25 + q / 2)) continue; n++;
      const t = eng.trade({ a: A.rosterId, b: B.rosterId, aGives: [star], bGives: pack }); rows.push({ key, seed, rank, k, v, p, q, a: t[A.rosterId].utility.title, b: t[B.rosterId].utility.title, la: t[A.rosterId].utility.lineupPerWeek, cuts: t[A.rosterId].utility.cuts.length });
    } });
  }
  return rows;
}
// Ratio at which the average change crosses zero: straight line through ratio bins, weighted by their size.
function crossing(rows, y = 'a', x = (d) => d.q) {
  const bin = new Map(); for (const d of rows) { const z = Math.round(x(d) * 5) / 5; if (z < 0.4 || z > 2.6) continue; if (!bin.has(z)) bin.set(z, []); bin.get(z).push(d[y]); }
  const pts = [...bin].filter(([, l]) => l.length >= 8).map(([z, l]) => [z, mean(l), l.length]); if (pts.length < 4) return NaN; const W = pts.reduce((s, q) => s + q[2], 0), mx = pts.reduce((s, q) => s + q[2] * q[0], 0) / W, my = pts.reduce((s, q) => s + q[2] * q[1], 0) / W, b = pts.reduce((s, q) => s + q[2] * (q[0] - mx) * (q[1] - my), 0) / pts.reduce((s, q) => s + q[2] * (q[0] - mx) ** 2, 0); return mx - my / b;
}
const jack = (rows, f) => { const ids = [...new Set(rows.map((d) => d.seed))], full = f(rows), v = ids.map((i) => f(rows.filter((d) => d.seed !== i))), m = mean(v), h = 2.2 * Math.sqrt((ids.length - 1) / ids.length * v.reduce((s, x) => s + (x - m) ** 2, 0)); return [round(full), round(full - h), round(full + h)]; };
const describe = (rows) => Object.fromEntries([2, 3].map((k) => { const d = rows.filter((x) => x.k === k), at = (lo, hi) => { const l = d.filter((x) => x.q >= lo && x.q < hi); return round(mean(l.map((x) => +(x.a > 0)))); }; return [`${k}-for-1`, { starSideNeeds: jack(d, (x) => crossing(x)), otherSideCanPay: jack(d, (x) => crossing(x, 'b')), starSideGainsAt: { '0.9-1.1': at(0.9, 1.1), '1.2-1.5': at(1.2, 1.5), '1.7-2.3': at(1.7, 2.3) }, trades: d.length }]; }));

// Formulas in use: which one makes "fair by the formula" and "title odds unchanged" the same thing in every kind of league?
const FORMULAS = { 'plain sum': [{ kind: 'sum' }], 'flat tax per extra player': Array.from({ length: 27 }, (_, i) => ({ kind: 'flatTax', value: round(-0.2 + 0.025 * i, 3) })), 'power law': Array.from({ length: 29 }, (_, i) => ({ kind: 'power', value: round(0.8 + 0.05 * i, 3) })), 'roster-spot cost': Array.from({ length: 26 }, (_, i) => ({ kind: 'rosterSpot', value: -500 + 100 * i })), 'premium on the best asset': Array.from({ length: 27 }, (_, i) => ({ kind: 'bestAsset', value: round(-0.2 + 0.05 * i, 3) })) };
function compare(rows) {
  const group = (d) => `${d.key} ${d.k}-for-1 ${Math.max(...d.p) / d.p.reduce((s, x) => s + x, 0) > (d.k === 2 ? 0.62 : 0.47) ? 'lopsided' : 'even'}`, names = [...new Set(rows.map(group))].sort(), z = (rule) => (d) => sideValue(d.p, [d.v], rule) / sideValue([d.v], d.p, rule), parity = (l, rule) => names.map((g) => crossing(l.filter((d) => group(d) === g), 'a', z(rule))), loss = (l, rule) => { const v = parity(l, rule).filter((x) => x > 0.3 && x < 4).map((x) => Math.log(x) ** 2); return v.length < names.length / 2 ? 9 : Math.sqrt(mean(v)); };
  const seeds = [...new Set(rows.map((d) => d.seed))], half = (h) => rows.filter((d) => seeds.indexOf(d.seed) % 2 === h);
  return Object.fromEntries(Object.entries(FORMULAS).map(([nm, grid]) => { const best = (l) => grid.reduce((x, y) => (loss(l, y) < loss(l, x) ? y : x)), out = [0, 1].map((h) => loss(half(1 - h), best(half(h)))), b = best(rows); return [nm, { bestSetting: b.value ?? 0, errorSameLeagues: round(loss(rows, b), 3), errorUnseenLeagues: round(mean(out), 3), parity: Object.fromEntries(names.map((g, i) => [g, round(parity(rows, b)[i])])) }]; }));
}
const t0 = performance.now(), dyn = ['dynastySfTep', 'dynastySfDeep', 'dynasty1QbTep'], red = ['redraftHalf', 'redraftSf'], all = Object.fromEntries([...dyn, ...red].map((k) => [k, sample(k, 12)])), out = { byPreset: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, describe(v)])) };
out.fullBench_vs_openSpots = { fullBench: out.byPreset.dynastySfTep, threeOpenSpots: describe(sample('dynastySfTep', 12, { open: 3 })) }; out.withInSeasonLearning = describe(sample('dynastySfTep', 12, { opts: { learning: 12 } }));
out.formulas = { dynasty: compare(dyn.flatMap((k) => all[k])), redraft: compare(red.flatMap((k) => all[k])) };
for (const [k, v] of Object.entries(out)) { console.log(k); for (const [a, b] of Object.entries(v)) console.log('  ', a, JSON.stringify(b)); } console.log(((performance.now() - t0) / 1000).toFixed(0), 's');
writeFileSync(new URL('results/consolidation.json', import.meta.url), JSON.stringify({ _meta: { label: 'SYNTHETIC', what: 'a top-12 player for 2 or 3 players of one other team; ratio = summed price of the package / price of the star; starSideNeeds = ratio at which the title odds of the side giving the star do not change on average, otherSideCanPay = the same for the other side', cells: '[estimate, 95% low, high], leave one league out, 12 leagues per preset', prices: 'dynasty: synthetic consensus price on the DynastyProcess curve; redraft: points above replacement', formulas: 'error = typical distance (log scale, about percent) between fair by the formula and unchanged title odds, over preset x size x shape; settings chosen on half of the leagues and tested on the other half', command: 'node research/ffcc-2027/b-valuation/consolidation.mjs' }, ...out }, null, 1) + '\n');
