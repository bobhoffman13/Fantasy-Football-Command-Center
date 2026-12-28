// Field-level difference between two world files, for CHANGES-v2.1.md. Objects are compared key by key; an array of the same length element by element;
// an array whose length changed is reported as one entry with its whole old and new value (indexes would shift otherwise).
// Each entry: { path (JSON pointer), kind: 'changed' | 'added' | 'removed' | 'replaced', old, new }.
export const esc = (k) => String(k).replace(/~/g, '~0').replace(/\//g, '~1');
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);

export function diffWorlds(a, b, ptr = '', out = []) {
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) { out.push({ path: ptr, kind: 'replaced', old: a, new: b }); return out; }
    a.forEach((x, i) => diffWorlds(x, b[i], `${ptr}/${i}`, out));
    return out;
  }
  if (isObj(a) && isObj(b)) {
    for (const k of Object.keys(a)) if (k in b) diffWorlds(a[k], b[k], `${ptr}/${esc(k)}`, out); else out.push({ path: `${ptr}/${esc(k)}`, kind: 'removed', old: a[k] });
    for (const k of Object.keys(b)) if (!(k in a)) out.push({ path: `${ptr}/${esc(k)}`, kind: 'added', new: b[k] });
    return out;
  }
  if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ path: ptr, kind: 'changed', old: a, new: b });
  return out;
}

// number of scalar leaves (null included) of a tree
export const leafCount = (x) => (Array.isArray(x) ? x.reduce((s, y) => s + leafCount(y), 0) : isObj(x) ? Object.values(x).reduce((s, y) => s + leafCount(y), 0) : 1);
