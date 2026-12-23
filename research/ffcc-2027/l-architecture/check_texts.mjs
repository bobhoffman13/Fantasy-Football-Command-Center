// How good is the gate? Runs the hand-written texts and automatic falsifications. Writes results/validator.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { validate, validateStrict, explain } from './explain.mjs';
const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)));
export const D = read('./examples/decisions.json');

// Every change makes a true text false. Changes that find nothing to change are skipped.
const swap = (t, a, b) => (t.includes(a) || t.includes(b) ? t.replaceAll(a, '\u0001').replaceAll(b, a).replaceAll('\u0001', b) : t);
export const falsify = {
  'other name': (t, d) => { const [a, b] = [d.do.take[0], d.do.instead[0] ?? 'Rook Abernale']; const l = (x) => x.split(' ')[1]; return swap(swap(t, a, b), l(a), l(b)); },
  'number changed': (t) => t.replace(/\b(\d+)(\.\d)?\b(?!:)/, (x) => (x.includes('.') ? (Number(x) + 1).toFixed(1) : String(Number(x) + 1))),
  'numbers exchanged': (t) => { const n = [...new Set(t.match(/\d+[.,]\d+|\d+/g) || [])].filter((x) => !['10', '00'].includes(x)); return n.length > 1 ? swap(t, n[0], n[1]) : t; },
  'negation': (t) => t.replace(/\b(is|projects|adds|accepts)\b/, '$1 not').replace(/^(Start|Sit|Bid|Add|Claim|Offer|Take)\b/, 'Do not $1'),
  'direction': (t) => { const x = t.replace(/\b(Start|start)\b/g, '\u0001').replace(/\b(Sit|sit)\b/g, 'start').replace(/\u0001/g, 'sit').replace(/\bover\b|ahead of|instead of/g, 'behind').replace(/\bhigher\b/g, 'lower').replace(/\bmore than\b/g, 'less than').replace(/^Offer (.*) to Team C for ([^.]*)/, 'Offer $2 to Team C for $1').replace(/and drop/, 'and keep').replace(/^Take/, 'Leave'); return x; },
  'unit': (t) => (/points/.test(t) ? t.replaceAll('points', 'percent') : t.replace(/ percent/g, ' points').replace(/\$(\d+)/, '$1 points')),
  'invented reason': (t) => t.replace(/\.$/, ', with a strong matchup.'),
  'invented injury': (t) => `${t} The knee is a concern.`,
  'confidence': (t, d) => `${t.replace(/ ?Confidence is \w+\./, '')} Confidence is ${d.confidence === 'high' ? 'low' : 'high'}.`,
  'third player': (t, d) => t.replace(d.do.take[0], 'Orin Iverdale'),
};
export function run(file = './examples/texts.json') {
  const T = read(file), out = { bad: { n: 0, missed: [] }, good: { n: 0, rejected: [] }, falsified: { n: 0, missed: [], perKind: {} } };
  for (const [k, l] of Object.entries(T.bad)) for (const t of l) { out.bad.n++; if (validate(t, D[k]).ok) out.bad.missed.push(t); }
  const seeds = Object.entries(D).map(([k, d]) => [k, `${explain(d).headline} ${explain(d).why}`]);
  for (const [k, l] of Object.entries(T.good || {})) for (const t of l) { out.good.n++; const v = validate(t, D[k]); if (v.ok) seeds.push([k, t]); else out.good.rejected.push(`${t}  <- ${v.problems.map((p) => `${p.code}: ${p.detail}`).join(' | ')}`); }
  const pieces = seeds.flatMap(([k, t]) => [t, ...(t.match(/[^.]+(?:\.\d[^.]*)*\./g) || []).map((x) => x.trim())].map((x) => [k, x]));
  for (const [k, t] of new Map(pieces.map((p) => [p.join('|'), p])).values()) {
    if (!validate(t, D[k]).ok) continue;
    for (const [name, f] of Object.entries(falsify)) { const x = f(t, D[k]); if (x === t) continue; out.falsified.n++; const p = (out.falsified.perKind[name] ??= [0, 0]); p[1]++; if (validate(x, D[k]).ok) { p[0]++; out.falsified.missed.push(`${name}: ${x}`); } }
  }
  return out;
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const sets = ['texts', 'texts2', 'texts3'].map((f) => run(`./examples/${f}.json`));
  const all = ['texts', 'texts2', 'texts3'].flatMap((f) => { const x = read(`./examples/${f}.json`); return [...Object.entries(x.bad).flatMap(([k, l]) => l.map((t) => [k, t, false])), ...Object.entries(x.good || {}).flatMap(([k, l]) => l.map((t) => [k, t, true]))]; });
  const out = { _meta: { label: 'SYNTHETIC, texts written by the author of the gate', free: 'any wording, checked word by word', strict: 'only whole sentences that plain code would have written itself' },
    free_gate_before_each_repair: { note: 'counted on 2026-12-23, before the holes were closed; cannot be repeated with the final code', 'first set, written before the first run': '2 of 67 false texts got through', 'second set, an attack written with the code in hand': '32 of 36 got through', 'third set, a second attack on the repaired code (only texts expected to get through)': '20 of 22 got through', 'automatic falsifications of true texts': '0 of 311 got through, already in the first run' },
    free_gate_now: sets.map((r, i) => ({ set: i + 1, false_texts: r.bad.n, got_through: r.bad.missed.length, true_texts: r.good.n, true_texts_rejected: r.good.rejected.length, automatic_falsifications: r.falsified.n, falsifications_through: r.falsified.missed.length })),
    strict_gate: { false_texts: all.filter((x) => !x[2]).length, got_through: all.filter(([k, t, g]) => !g && validateStrict(t, D[k]).ok).length, true_texts: all.filter((x) => x[2]).length, true_texts_rejected: all.filter(([k, t, g]) => g && !validateStrict(t, D[k]).ok).length } };
  writeFileSync(new URL('./results/validator.json', import.meta.url), JSON.stringify(out, null, 1) + '\n'); console.log(JSON.stringify([out.free_gate_now, out.strict_gate]));
  for (const r of sets) for (const t of [...r.bad.missed, ...r.falsified.missed]) console.log('THROUGH:', t);
}
