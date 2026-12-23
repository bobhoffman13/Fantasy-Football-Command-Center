// Point-in-time archive: append-only log + content-hashed blobs. No dependencies; the core runs in the
// browser and in Node 22 (Web Crypto, CompressionStream). Storage is a small backend object.
//
// Two rules make later backtests honest:
//   1. `at` is when WE saw the data. asOf() answers "what did we know then?" from `at` only.
//   2. Data saved after the fact is marked `late` and asOf() ignores it, unless it carries dated proof
//      (for example a git commit date) and the caller asks for it explicitly.
//
// Log entry: { v, writer, n, stream, key, at, hash, bytes, source, licence, effective?, late?, published?,
//              proof?, clock?, prev, self }   `prev` chains entries, `self` is the entry's own hash.

const sortKeys = (x) => (Array.isArray(x) ? x.map(sortKeys)
  : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortKeys(x[k])])) : x);
export const canonical = (x) => JSON.stringify(sortKeys(x));

export async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const gzip = (text) => pipe(new TextEncoder().encode(text), new CompressionStream('gzip'));
const gunzip = async (bytes) => new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip')));

const iso = (t) => { const d = new Date(t); if (Number.isNaN(d.getTime())) throw new Error(`not a time: ${t}`); return d.toISOString(); };
const isoWeek = (s) => { const d = new Date(s); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); return `${d.getUTCFullYear()}-${Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)}`; };
const order = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.writer === b.writer ? a.n - b.n : a.writer < b.writer ? -1 : 1);
const DATA = (e) => !e.stream.startsWith('_');

export async function openArchive(backend, { writer, now = () => new Date() } = {}) {
  if (!/^[a-z0-9-]+$/.test(writer || '')) throw new Error('each device needs its own writer name (a-z, 0-9, -)');
  const entries = (await backend.readLog()).sort(order);
  const own = () => entries.filter((e) => e.writer === writer).sort((a, b) => a.n - b.n).at(-1) || null;

  async function append(fields) {
    const last = own(), clock = iso(now());
    // A clock that jumped back must not reorder history: keep the order, note the raw clock.
    const at = last && clock < last.at ? last.at : clock;
    const e = { v: 1, writer, n: (last?.n || 0) + 1, at, ...(at !== clock && { clock }), ...fields, prev: last?.self || null };
    e.self = await sha256(canonical(e));
    await backend.append(writer, at.slice(0, 7), JSON.stringify(e));
    entries.push(e); entries.sort(order);
    return e;
  }

  // Store a value. Unchanged content adds a log line ("checked, same") but no new blob.
  async function put(stream, key, value, { source, licence, effective, late = false, published, proof } = {}) {
    if (!source || !licence) throw new Error('source and licence are required, so exports can respect them');
    if (stream.startsWith('_')) throw new Error('streams starting with _ are reserved');
    if (published && !late) throw new Error('`published` is only for late data; live data is dated by when we saw it');
    const text = canonical(value), hash = await sha256(text), before = history(stream, key).at(-1);
    if (!(await backend.hasBlob(hash))) await backend.putBlob(hash, await gzip(text));       // blob first: a crash leaves only a harmless orphan
    const entry = await append({ stream, key, hash, bytes: text.length, source, licence, ...(effective && { effective }), ...(late && { late: true }), ...(published && { published: iso(published) }), ...(proof && { proof }) });
    return { entry, changed: before?.hash !== hash };
  }

  const read = async (hash) => { const b = await backend.getBlob(hash); return b ? JSON.parse(await gunzip(b)) : undefined; };
  const history = (stream, key, { late = false } = {}) => entries.filter((e) => e.stream === stream && e.key === key && (late || !e.late));

  // What did we know at `when`? Returns null if nothing was known yet.
  // exact=false means the version in force was thinned out and an older kept version is returned instead.
  async function asOf(stream, key, when, { allowDatedProof = false } = {}) {
    const t = iso(when), all = history(stream, key, { late: allowDatedProof });
    const knownAt = (e) => (e.late ? (e.proof && e.published) || null : e.at);
    const known = all.filter((e) => knownAt(e) && knownAt(e) <= t).sort((a, b) => (knownAt(a) < knownAt(b) ? -1 : knownAt(a) > knownAt(b) ? 1 : order(a, b)));
    for (let i = known.length - 1; i >= 0; i--) {
      const value = await read(known[i].hash);
      if (value !== undefined) return { value, entry: known[i], ageDays: (new Date(t) - new Date(knownAt(known[i]))) / 864e5, exact: known[i].hash === known.at(-1).hash };
    }
    return null;
  }

  // "Unchanged" and "not checked" are different things: a dead download job looks fresh if you only store changes.
  function freshness(stream, key, when = now()) {
    const t = iso(when), h = history(stream, key).filter((e) => e.at <= t);
    if (!h.length) return { lastChecked: null, lastChanged: null, daysSinceChecked: Infinity, daysSinceChanged: Infinity };
    let c = h.length - 1; while (c > 0 && h[c - 1].hash === h[c].hash) c--;
    const days = (s) => (new Date(t) - new Date(s)) / 864e5;
    return { lastChecked: h.at(-1).at, lastChanged: h[c].at, daysSinceChecked: days(h.at(-1).at), daysSinceChanged: days(h[c].at) };
  }

  // Retention: after keepAllDays keep the last version of each ISO week. A version used by a decision
  // (its hash appears in a decision's `inputs`) is never thinned. The log itself is never rewritten.
  async function thin(stream, { keepAllDays, pinned = new Set() }) {
    const cutoff = iso(new Date(now()) - keepAllDays * 864e5), keep = new Set(pinned), lastOfWeek = new Map(), latest = new Map();
    for (const e of entries.filter(DATA)) {
      if (e.stream !== stream || e.at >= cutoff) { keep.add(e.hash); continue; }
      lastOfWeek.set(`${e.key}|${isoWeek(e.at)}`, e.hash);
    }
    for (const e of entries.filter(DATA)) if (e.stream === stream) latest.set(e.key, e.hash);
    for (const h of [...lastOfWeek.values(), ...latest.values()]) keep.add(h);
    const gone = [...new Set(entries.filter((e) => e.stream === stream && !keep.has(e.hash)).map((e) => e.hash))], removed = [];
    for (const h of gone) if (await backend.hasBlob(h)) { await backend.deleteBlob(h); removed.push(h); }
    if (removed.length) await append({ stream: '_thin', key: stream, removed });
    return { removed: removed.length };
  }

  // Remove content on purpose (privacy, or a provider asks). The log keeps the hash and the reason, not the data.
  async function purge(hash, reason) {
    if (!reason) throw new Error('a purge needs a reason');
    await backend.deleteBlob(hash);
    return append({ stream: '_purge', key: hash, removed: [hash], reason });
  }

  async function verify() {
    const problems = [], gone = new Set(entries.filter((e) => e.removed).flatMap((e) => e.removed)), chain = new Map();
    for (const e of [...entries].sort((a, b) => (a.writer === b.writer ? a.n - b.n : a.writer < b.writer ? -1 : 1))) {
      const { self, ...rest } = e, last = chain.get(e.writer);
      if (self !== await sha256(canonical(rest))) problems.push(`${e.writer}#${e.n}: entry was edited`);
      if ((last?.n || 0) + 1 !== e.n || (last?.self || null) !== e.prev) problems.push(`${e.writer}#${e.n}: chain broken (missing or reordered entry)`);
      chain.set(e.writer, e);
    }
    for (const h of new Set(entries.filter(DATA).map((e) => e.hash))) {
      const b = await backend.getBlob(h);
      if (!b) { if (!gone.has(h)) problems.push(`blob ${h.slice(0, 8)} is missing`); continue; }
      if (await sha256(await gunzip(b).catch(() => '')) !== h) problems.push(`blob ${h.slice(0, 8)} is corrupt`);
    }
    return { ok: !problems.length, problems, entries: entries.length };
  }

  // Hashes every decision relied on, for thin({ pinned }). `inputs` may be one hash or a list
  // (the records of ../../n-accountability/ledger.mjs use one).
  async function pinnedInputs(stream = 'decision') {
    const out = new Set();
    for (const h of new Set(entries.filter((e) => e.stream === stream).map((e) => e.hash))) for (const x of [(await read(h))?.inputs ?? []].flat()) out.add(x);
    return out;
  }
  // Only what the licence allows to leave the private store.
  const shareable = () => entries.filter((e) => DATA(e) && !/^private/.test(e.licence));
  return { put, asOf, history, freshness, thin, purge, verify, pinnedInputs, shareable, read, size: () => entries.length };
}

// Backend for tests and for reasoning about size.
export function memoryBackend() {
  const log = [], blobs = new Map();
  return {
    log, blobs,
    readLog: async () => log.map((l) => JSON.parse(l)), append: async (_w, _m, line) => { log.push(line); },
    hasBlob: async (h) => blobs.has(h), getBlob: async (h) => blobs.get(h) || null,
    putBlob: async (h, b) => { if (!blobs.has(h)) blobs.set(h, b); }, deleteBlob: async (h) => { blobs.delete(h); },
  };
}
