// Calculation store: every derived number of world.v2.json is the result of a formula run through `calc()`, and carries a reference to it.
//   const h = calc('win.prob', { muA: S('...'), muB: ..., sdA, sdB });   // inputs may be V (a value with a source/calc reference) or plain
//   h.r            the raw result            h.at('p')  a V node for result.p     h.v  a V node for the whole result
// A V node placed anywhere in the world tree is replaced by its raw value in the JSON; its position and reference go to world.v2.calcs.json ("leaves").
// A reference is "src:<path in SOURCE>" or "calc:<id>#<path in the calc result>" (the path is empty for the whole result).
import { SOURCE } from './source.mjs';
import { FORMULAS } from './formulas.mjs';

export class V { constructor(v, ref) { this.v = v; this.ref = ref; } }
export const isV = (x) => x instanceof V;
// path segments are split on '.', except that a generated player id such as L1.086 stays one segment
const segs = (path) => { const t = path.split('.'), out = []; for (let i = 0; i < t.length; i++) { if (/^L\d$/.test(t[i]) && /^\d{3}$/.test(t[i + 1] ?? '') && (out[out.length - 1] === 'players' || out.length === 0)) { out.push(`${t[i]}.${t[i + 1]}`); i++; } else out.push(t[i]); } return out; };
const getPath = (o, path) => (path === '' ? o : segs(path).reduce((a, k) => (a == null ? undefined : a[k]), o));
export const S = (path) => { const v = getPath(SOURCE, path); if (v === undefined) throw new Error(`no source value at ${path}`); return new V(v, `src:${path}`); };

// strips V from an input tree; refs: json pointer inside the input -> reference
function plain(x, ptr, refs) {
  if (isV(x)) { refs[ptr] = x.ref; return x.v; }
  if (Array.isArray(x)) return x.map((y, i) => plain(y, `${ptr}/${i}`, refs));
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, plain(y, `${ptr}/${k}`, refs)]));
  return x;
}

export function createStore() {
  const calcs = []; const byKey = new Map();
  async function calc(formula, inputs, env = {}) {
    const def = FORMULAS[formula]; if (!def) throw new Error(`unknown formula ${formula}`);
    const refs = {}, raw = plain(inputs, '', refs), key = formula + JSON.stringify(raw);
    let entry = byKey.get(key);
    if (!entry) {
      const result = JSON.parse(JSON.stringify(await def.run(raw, env))); // JSON-clean, so the stored result is exactly what a reader sees
      entry = { id: `c${String(calcs.length + 1).padStart(4, '0')}`, formula, inputs: raw, refs, result }; calcs.push(entry); byKey.set(key, entry);
    } else Object.assign(entry.refs, refs);
    return { id: entry.id, r: entry.result, at: (p) => { const v = getPath(entry.result, p); if (v === undefined) throw new Error(`${formula}: no result at ${p}`); return new V(v, `calc:${entry.id}#${p}`); }, v: new V(entry.result, `calc:${entry.id}#`) };
  }
  return { calc, calcs };
}

// replaces V nodes by values; returns { json, leaves } where leaves maps a json pointer to a reference
export function finalize(tree) {
  const leaves = {};
  const walk = (x, ptr) => {
    if (isV(x)) { leaves[ptr] = x.ref; return x.v; }
    if (Array.isArray(x)) return x.map((y, i) => walk(y, `${ptr}/${i}`));
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y, `${ptr}/${k.replace(/~/g, '~0').replace(/\//g, '~1')}`)]));
    return x;
  };
  return { json: walk(tree, ''), leaves };
}
export const pointer = (obj, ptr) => (ptr === '' ? obj : ptr.slice(1).split('/').map((k) => k.replace(/~1/g, '/').replace(/~0/g, '~')).reduce((a, k) => (a == null ? undefined : a[k]), obj));
export const resolveRef = (ref, calcsById) => {
  if (ref.startsWith('src:')) return getPath(SOURCE, ref.slice(4));
  const m = /^calc:(c\d+)#(.*)$/.exec(ref); if (!m) throw new Error(`bad reference ${ref}`);
  return getPath(calcsById.get(m[1]).result, m[2]);
};
