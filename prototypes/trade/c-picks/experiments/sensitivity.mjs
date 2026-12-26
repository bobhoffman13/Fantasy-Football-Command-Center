// How each method moves with r (or weeks played), tier prices, the generic row and the yearly ratio, for the weakest, middle and strongest of 12 teams.
//   node prototypes/trade/c-picks/experiments/sensitivity.mjs
import { readMarket, rowsFor, methods, projectLeague, valuePick } from '../valuation.mjs';
import { DATA } from './gap.mjs';
import { modelR } from './simulate.mjs';

const n = 12, teams = Array.from({ length: n }, (_, i) => ({ rosterId: i + 1, strength: i })), WHO = [['weakest', 1], ['middle', 6], ['strongest', 12]];
const base = readMarket(DATA.settings['superflex-12-ppr0.5'], { n }), f = (x) => Math.round(x).toLocaleString('en-US');
const line = (label, rows, r) => { const P = projectLeague(teams, { r, n }); return `${label} | ` + WHO.map(([, id]) => { const m = methods(rows, { p: P.get(id), n }); return `${f(m.A)} / ${f(m.B)} / ${f(m.C)} / ${f(m.D)}`; }).join(' | '); };

export function tables() {
  const out = [], R = rowsFor(base, 2027, 1);
  out.push('### By correlation r (A / B / C / D), 2027 1st\n\n| r | weakest | middle | strongest |\n|---|---|---|---|');
  for (const r of [0, 0.2, 0.44, 0.66, 0.82, 0.95]) out.push('| ' + line(r, R, r) + ' |');
  out.push('\n### By games played (the lab\'s r for each, standings)\n\n| games (r) | weakest | middle | strongest |\n|---|---|---|---|');
  for (const w of [0, 3, 6, 9, 12, 14]) out.push('| ' + line(`${w} (${modelR(w).toFixed(2)})`, R, modelR(w)) + ' |');
  out.push('\n### Tier and generic prices moved, r 0.44\n\n| change | weakest | middle | strongest |\n|---|---|---|---|');
  for (const [label, ch] of [['as read', {}], ['Early +20%', { early: 1.2 }], ['Early -20%', { early: 0.8 }], ['Late +10%', { late: 1.1 }], ['generic +10%', { generic: 1.1 }], ['generic -10%', { generic: 0.9 }], ['generic = equal mix (no gap)', { generic: (R.tiers.early + R.tiers.mid + R.tiers.late) / 3 / R.generic }]]) {
    const rows = { ...R, generic: R.generic * (ch.generic ?? 1), tiers: { early: R.tiers.early * (ch.early ?? 1), mid: R.tiers.mid, late: R.tiers.late * (ch.late ?? 1) } };
    out.push('| ' + line(label, rows, 0.44) + ' |');
  }
  out.push('\n### Yearly ratio for a season the provider does not list (2030 1st, from the 2029 row), D for the middle team\n\n| ratio used | 2029 row | 2030 value |\n|---|---|---|');
  for (const q of [0.8, 0.83, 0.9]) { const m = JSON.parse(JSON.stringify(base)); for (const s of Object.keys(m)) if (s !== '2029') delete m[s]; // one listed season only: the ratio cannot come from the provider
    const v = valuePick({ market: m, pick: { season: 2030, round: 1, origRosterId: 6 }, n, projection: projectLeague(teams, { r: 0, n }), mode: 'middle' }), own = m[2029][1].generic;
    out.push(`| ${q} (table ${q === 0.83 ? 'default' : 'changed'}) | ${f(own)} | ${q === 0.83 ? f(v.methods.D) : f(own * q)} |`); }
  return out.join('\n');
}
if (import.meta.url === `file://${process.argv[1]}`) console.log(tables());
