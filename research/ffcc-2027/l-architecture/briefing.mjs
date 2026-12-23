// The connection to an assistant such as R2D2: one JSON file out, small JSON files back. No server, no key inside, no way to act.
import { explain } from './explain.mjs';

// The part of JSON Schema that the two files use. An unknown keyword is an error, so a rule can never be ignored in silence.
const KNOWN = new Set('$schema $id $defs $ref title type additionalProperties required properties const enum pattern minLength maxLength minItems maxItems items format anyOf'.split(' '));
export function check(schema, value, root = schema, path = 'file') {
  const out = [], no = (why) => out.push(`${path}: ${why}`), type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  for (const k of Object.keys(schema)) if (!KNOWN.has(k)) throw new Error(`schema keyword ${k} is not supported`);
  if (schema.$ref) return check(root.$defs[schema.$ref.split('/').at(-1)], value, root, path);
  if (schema.anyOf) return schema.anyOf.some((s) => !check(s, value, root, path).length) ? [] : [`${path}: fits none of the allowed forms`];
  if ('const' in schema && value !== schema.const) no(`must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) no(`must be one of ${schema.enum.join(', ')}`);
  if (schema.type && type !== schema.type) { no(`must be ${schema.type}`); return out; }
  if (type === 'string') {
    if (value.length < (schema.minLength ?? 0) || value.length > (schema.maxLength ?? Infinity)) no('wrong length');
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) no('wrong form');
    if (schema.format === 'date-time' && !(/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value)))) no('must be a time with a zone');
  }
  if (type === 'array') { if (value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? Infinity)) no('wrong number of entries'); if (schema.items) value.forEach((v, i) => out.push(...check(schema.items, v, root, `${path}[${i}]`))); }
  if (type === 'object') {
    for (const k of schema.required || []) if (!Object.hasOwn(value, k)) no(`${k} is missing`);
    for (const [k, v] of Object.entries(value)) if (Object.hasOwn(schema.properties || {}, k)) out.push(...check(schema.properties[k], v, root, `${path}.${k}`)); else if (schema.additionalProperties === false) no(`${k} is not allowed`);
  }
  return out;
}

const SECRET = /github_pat_|gh[pousr]_[A-Za-z0-9]{10}|sk-[a-z]{2,}-|AIza[\w-]{10}|xox[a-z]-|eyJ[\w-]{10,}\.|-----BEGIN|\bBearer\s+\S{8}/;
export function problems(briefing, schema) {
  const out = check(schema, briefing); if (out.length) return out;
  const text = JSON.stringify(briefing), ids = briefing.decisions.map((d) => d.id), t = (x) => Date.parse(x);
  if (text.length > 64000) out.push('file: larger than 64 kB');
  if (SECRET.test(text)) out.push('file: looks like it contains a key');
  if (new Set(ids).size !== ids.length) out.push('file: two decisions with the same id');
  if (t(briefing.validUntil) <= t(briefing.madeAt) || t(briefing.validUntil) - t(briefing.madeAt) > 2 * 864e5) out.push('file: must be valid for more than nothing and at most two days');
  return out;
}

// Decisions in the order of their deadlines. The first option is what the app advises, the last one is always "change nothing".
export function build(decisions, inputs, { now, id, hours = 24, options = {} }) {
  const first = Math.min(...decisions.map((d) => (d.by ? Date.parse(d.by) : Infinity)).filter((x) => x > now), now + hours * 36e5);
  return { format: 'ffcc-briefing', version: 1, id, madeAt: new Date(now).toISOString(), validUntil: new Date(first).toISOString(), inputs: inputs.map((i) => ({ what: i.kind, verdict: i.verdict, says: i.text })),
    decisions: decisions.filter((d) => !d.by || Date.parse(d.by) > now).sort((a, b) => (Date.parse(a.by) || Infinity) - (Date.parse(b.by) || Infinity)).map((d) => { const e = explain(d); return { id: d.id, kind: d.kind, league: d.league, headline: e.headline, why: e.why, by: d.by, confidence: d.confidence, warnings: e.warnings, options: [{ id: 'advice', text: e.headline }, ...(options[d.id] || []), { id: 'nothing', text: 'Change nothing.' }] }; }) };
}

// What came back. The result is only something to show: text, and at most the name of an option the app had offered itself.
export function readProposals(files, briefing, schema, { now }) {
  const shown = [], refused = [], seen = new Set();
  for (const p of files.slice(0, 50)) {
    const why = check(schema, p), d = briefing.decisions.find((x) => x.id === p?.decision);
    if (!why.length) {
      if (seen.has(p.id)) why.push('already read'); if (p.briefing !== briefing.id || now > Date.parse(briefing.validUntil)) why.push('answers an old briefing'); else if (!d) why.push('unknown decision');
      if (p.kind === 'option' && d && !d.options.some((o) => o.id === p.option)) why.push('the app did not offer this option');
      if (p.kind !== 'option' && !p.text) why.push('no text');
      if (Date.parse(p.at) > now + 6e5) why.push('dated in the future');
    }
    if (why.length) refused.push({ id: p?.id ?? null, why }); else { seen.add(p.id); shown.push({ decision: d.id, from: p.from, kind: p.kind, option: p.kind === 'option' ? d.options.find((o) => o.id === p.option).text : null, text: p.text ?? '' }); }
  }
  return { shown, refused };
}

// For the $0 way: copy, then paste into the assistant you already use.
export const asText = (b) => [`Briefing ${b.id}, made ${b.madeAt}, valid until ${b.validUntil}. Numbers and advice come from the app; do not change them. You can explain, ask and compare, you cannot act.`,
  ...b.inputs.map((i) => `Input ${i.what}: ${i.verdict}. ${i.says}`), ...b.decisions.map((d) => `- [${d.id}] ${d.league}: ${d.headline} ${d.why} ${d.by ? `Deadline ${d.by}.` : 'No deadline.'}${d.warnings.length ? ` Warnings: ${d.warnings.join(' ')}` : ''}`)].join('\n');
