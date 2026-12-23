// Point-in-time archive: append-only log + content-hashed blobs. No dependencies; the core runs in the
// browser and in Node 22 (Web Crypto, CompressionStream). Storage is a small backend object.
//
// Rules that keep later backtests honest and the data safe:
//   1. `at` is when WE saw the data. asOf() answers "what did we know then?" from `at` only.
//   2. Data saved after the fact is marked `late` and asOf() ignores it, unless it carries dated proof
//      (for example a git commit date) and the caller asks for it explicitly.
//   3. Damage never stops the archive from opening and never returns wrong data: a damaged version is skipped,
//      an older one is returned with exact:false, and verify() names the problem.
//   4. The fields v, writer, n, at, stream, key, prev, self keep their meaning for ever. Everything else may change
//      with a new `v`. An older program skips newer entries and says so; it never guesses.
//
// Log entry: { v, writer, n, stream, key, at, hash, bytes, source, licence, schema?, effective?, late?, published?,
//              proof?, clock?, skewMin?, prev, self }   `prev` chains entries, `self` is the entry's own hash.

export const FORMAT = 1;
const sortKeys = (x) => (Array.isArray(x) ? x.map(sortKeys)
  : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortKeys(x[k])])) : x);
export const canonical = (x) => JSON.stringify(sortKeys(x));

const utf8 = (text) => new TextEncoder().encode(text);
export async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', utf8(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const gzip = (bytes) => pipe(bytes, new CompressionStream('gzip'));
const gunzip = async (bytes) => new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip')));

// Short name for the column layout of a provider file. A different name next week means the provider changed the file.
export const headerSchema = async (csv) => `csv-${(await sha256(csv.split(/\r?\n/, 1)[0].trim().toLowerCase())).slice(0, 8)}`;

const DAY = 864e5;
const iso = (t) => { const d = new Date(t); if (Number.isNaN(d.getTime())) throw new Error(`not a time: ${t}`); return d.toISOString(); };
const isoWeek = (s) => { const d = new Date(s); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); return `${d.getUTCFullYear()}-${Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY + 1) / 7)}`; };
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byWriter = (a, b) => cmp(a.writer, b.writer) || a.n - b.n || cmp(a.self, b.self);
const order = (a, b) => cmp(a.at, b.at) || byWriter(a, b);
const isData = (e) => !e.stream.startsWith('_');
const knownAt = (e) => (e.late ? (e.proof && e.published) || null : e.at);          // when could the owner have known this?
const selfOf = ({ self, ...rest }) => sha256(canonical(rest));
const parse = (text) => { try { const e = JSON.parse(text); return e && typeof e.stream === 'string' && Number.isInteger(e.n) && e.writer && e.at && e.self ? e : null; } catch { return null; } };

export async function openArchive(backend, { writer, now = () => new Date(), upgrade = {} } = {}) {
  if (!/^[a-z0-9-]+$/.test(writer || '')) throw new Error('each device needs its own writer name (a-z, 0-9, -)');
  let entries, bySelf, gone, bad, torn, duplicates, stamp;

  async function load() {
    stamp = await backend.stamp(writer);
    entries = []; bySelf = new Map(); bad = []; torn = 0; duplicates = 0;
    for (const { file, line, text, complete } of await backend.readLines()) {
      const e = parse(text);
      if (!e) { if (complete) bad.push({ file, line, next: null }); else torn++; continue; }
      for (const b of bad) if (!b.next && b.file === file) b.next = e;
      if (bySelf.has(e.self)) { duplicates++; continue; }                            // the same line twice: a merge or a restored copy
      bySelf.set(e.self, e); entries.push(e);
    }
    entries.sort(order);
    gone = new Set(entries.flatMap((e) => e.removed || []));
  }
  await load();

  // One change at a time, in the order asked for.
  let queue = Promise.resolve();
  const serial = (fn) => { const p = queue.then(fn); queue = p.catch(() => {}); return p; };

  async function append(fields, serverDate) {
    if (await backend.stamp(writer) !== stamp) await load();                          // another program wrote under this name
    const last = entries.filter((e) => e.writer === writer).sort(byWriter).at(-1), local = new Date(now());
    const skewMin = serverDate ? Math.round((local - new Date(serverDate)) / 6e4) : 0, clock = iso(Math.abs(skewMin) > 10 ? serverDate : local);
    if (last && new Date(last.at) - new Date(clock) > DAY) throw new Error(`the clock says ${clock} but "${writer}" last saved at ${last.at}. Correct the clock or pass serverDate. If the last save was the wrong one, continue under a new writer name.`);
    // A clock that slips back a little must not reorder history: keep the order, note the raw clock.
    const at = last && clock < last.at ? last.at : clock;
    const e = { v: FORMAT, writer, n: (last?.n || 0) + 1, at, ...(at !== clock && { clock }), ...(Math.abs(skewMin) > 10 && { skewMin }), ...fields, prev: last?.self || null };
    e.self = await selfOf(e);
    await backend.append(writer, at.slice(0, 7), JSON.stringify(e));
    stamp = await backend.stamp(writer);
    entries.push(e); entries.sort(order); bySelf.set(e.self, e); for (const h of e.removed || []) gone.add(h);
    return e;
  }

  // The stored text of a version, or why it cannot be used.
  async function textOf(hash) {
    const b = await backend.getBlob(hash);
    if (!b) return { why: gone.has(hash) ? 'removed' : 'missing' };
    const text = await gunzip(b).catch(() => null);
    return text !== null && await sha256(text) === hash ? { text } : { why: 'damaged' };
  }
  const read = async (hash) => { const { text } = await textOf(hash); return text === undefined ? undefined : JSON.parse(text); };

  // Store a value. Unchanged content adds a log line ("checked, same") but no new blob. Pass `serverDate` (the HTTP Date
  // header of the response) when there is one, so a wrong computer clock cannot misdate history.
  const put = (stream, key, value, { source, licence, schema, effective, late = false, published, proof, serverDate } = {}) => serial(async () => {
    if (!source || !licence) throw new Error('source and licence are required, so exports can respect them');
    if (stream.startsWith('_')) throw new Error('streams starting with _ are reserved');
    if (published && !late) throw new Error('`published` is only for late data; live data is dated by when we saw it');
    const text = canonical(value), bytes = utf8(text), hash = await sha256(text), before = history(stream, key).at(-1);
    if ((await textOf(hash)).text !== text) await backend.putBlob(hash, await gzip(bytes));     // blob first; also replaces a damaged copy
    const entry = await append({ stream, key, hash, bytes: bytes.length, source, licence, ...(schema && { schema }), ...(effective && { effective }), ...(late && { late: true }), ...(published && { published: iso(published) }), ...(proof && { proof }) }, serverDate);
    return { entry, changed: before?.hash !== hash, schemaChanged: Boolean(before && before.schema !== schema) };
  });

  const history = (stream, key, { late = false } = {}) => entries.filter((e) => e.stream === stream && e.key === key && (late || !e.late));

  // What did we know at `when`? Returns null if nothing was known yet. exact=false means the version in force cannot be
  // used (`why`: removed, missing, damaged, newer format) and an older one is returned instead.
  async function asOf(stream, key, when, { allowDatedProof = false } = {}) {
    const t = iso(when), known = history(stream, key, { late: allowDatedProof }).filter((e) => knownAt(e) && knownAt(e) <= t).sort((a, b) => cmp(knownAt(a), knownAt(b)) || order(a, b));
    let why;
    for (const entry of known.reverse()) {
      const got = entry.v > FORMAT ? { why: 'newer format' } : await textOf(entry.hash);
      if (got.why) { why ||= got.why; continue; }
      let value = JSON.parse(got.text), { schema } = entry;
      for (let i = 0; upgrade[schema] && i < 50; i++) ({ schema, value } = upgrade[schema](value));   // old layouts are converted on reading, never rewritten
      const exact = !why || entry.hash === known[0].hash;
      return { value, schema, entry, ageDays: (new Date(t) - new Date(knownAt(entry))) / DAY, exact, ...(!exact && { why }) };
    }
    return null;
  }

  // "Unchanged" and "not checked" are different things: a dead download job looks fresh if you only store changes.
  function freshness(stream, key, when = now()) {
    const t = iso(when), h = history(stream, key).filter((e) => e.at <= t);
    if (!h.length) return { lastChecked: null, lastChanged: null, daysSinceChecked: Infinity, daysSinceChanged: Infinity };
    let c = h.length - 1; while (c > 0 && h[c - 1].hash === h[c].hash) c--;
    const days = (s) => (new Date(t) - new Date(s)) / DAY;
    return { lastChecked: h.at(-1).at, lastChanged: h[c].at, daysSinceChecked: days(h.at(-1).at), daysSinceChanged: days(h[c].at) };
  }

  // Optional (a season is only a few MB, so the default is to keep everything). After keepAllDays keep the last version of
  // each ISO week. A version used by a decision (`pinned`) and the newest version are never removed. The log is never rewritten.
  const thin = (stream, { keepAllDays, pinned = new Set() }) => serial(async () => {
    const cutoff = iso(new Date(now()) - keepAllDays * DAY), keep = new Set(pinned), lastOfWeek = new Map(), latest = new Map(), dated = (e) => knownAt(e) || e.at;
    for (const e of entries.filter((x) => isData(x) && x.hash).sort((a, b) => cmp(dated(a), dated(b)) || order(a, b))) {
      if (e.stream !== stream || dated(e) >= cutoff) keep.add(e.hash); else lastOfWeek.set(`${e.key}|${isoWeek(dated(e))}`, e.hash);
      if (e.stream === stream) latest.set(e.key, e.hash);
    }
    for (const h of [...lastOfWeek.values(), ...latest.values()]) keep.add(h);
    const removed = [];
    for (const h of new Set(entries.filter((e) => e.stream === stream && e.hash && !keep.has(e.hash)).map((e) => e.hash))) if (await backend.getBlob(h)) removed.push(h);
    if (removed.length) await append({ stream: '_thin', key: stream, removed });        // say it first, then do it: a crash in between loses nothing
    for (const h of removed) await backend.deleteBlob(h);
    return { removed: removed.length };
  });

  // Remove content on purpose (privacy, or a provider asks). The log keeps the hash and the reason, not the data.
  const purge = (hash, reason) => serial(async () => {
    if (!reason) throw new Error('a purge needs a reason');
    const e = await append({ stream: '_purge', key: hash, removed: [hash], reason });
    await backend.deleteBlob(hash);
    return e;
  });

  // problems = something was lost or altered. notes = untidy but harmless.
  // `heads` (from heads(), remembered on another device) also reveals entries cut off at the end, which a chain alone cannot.
  async function verify({ heads: remembered = {} } = {}) {
    const problems = [], notes = [], tips = new Map();
    for (const e of [...entries].sort(byWriter)) {
      const name = `${e.writer}#${e.n}`, before = e.prev && bySelf.get(e.prev);
      if (e.self !== await selfOf(e)) problems.push(`${name}: entry was edited`);
      if (e.n > 1 ? before?.n !== e.n - 1 || before.writer !== e.writer : e.prev !== null) problems.push(`${name}: chain broken (missing or reordered entry)`);
      if (tips.has(name)) notes.push(`${name}: two different entries with this number (two programs used the name "${e.writer}"); both are kept`);
      tips.set(name, e);
    }
    for (const b of bad) (!b.next || (b.next.prev && !bySelf.has(b.next.prev)) ? problems : notes).push(`${b.file} line ${b.line}: unreadable`);
    for (const [w, h] of Object.entries(remembered)) if (!bySelf.has(h.self)) problems.push(`${w}: entry #${h.n} existed before and is gone`);
    if (torn) notes.push(`${torn} half-written last line ignored (that save never finished)`);
    if (duplicates) notes.push(`${duplicates} repeated lines ignored`);
    const newer = entries.filter((e) => e.v > FORMAT).length; if (newer) notes.push(`${newer} entries in a newer format: update this program to read them`);
    for (const h of new Set(entries.filter((e) => isData(e) && e.v <= FORMAT).map((e) => e.hash))) {
      const { why } = await textOf(h);
      if (why && why !== 'removed') problems.push(`blob ${h.slice(0, 8)} is ${why}`);
    }
    return { ok: !problems.length, problems, notes, entries: entries.length };
  }
  const heads = () => Object.fromEntries([...entries].sort(byWriter).map((e) => [e.writer, { n: e.n, self: e.self }]));

  // Fill gaps from a second copy (the private repository, a backup, the phone). Only adds what is missing or damaged here.
  const repairFrom = (copy) => serial(async () => {
    let lines = 0, blobs = 0;
    for (const { text } of await copy.readLines()) {
      const e = parse(text);
      if (!e || bySelf.has(e.self) || e.self !== await selfOf(e)) continue;
      await backend.append(e.writer, e.at.slice(0, 7), text); bySelf.set(e.self, e); lines++;
    }
    await load();
    for (const h of new Set(entries.filter((e) => isData(e) && e.hash).map((e) => e.hash))) {
      const { why } = await textOf(h); if (!why || why === 'removed') continue;
      const b = await copy.getBlob(h); if (!b || await sha256(await gunzip(b).catch(() => '')) !== h) continue;
      await backend.putBlob(h, b); blobs++;
    }
    return { lines, blobs };
  });

  // Hashes every decision relied on, for thin({ pinned }). `inputs` may be one hash or a list
  // (the records of ../../n-accountability/ledger.mjs use one).
  async function pinnedInputs(stream = 'decision') {
    const out = new Set();
    for (const h of new Set(entries.filter((e) => e.stream === stream && e.hash).map((e) => e.hash))) for (const x of [(await read(h))?.inputs ?? []].flat()) out.add(x);
    return out;
  }
  // Only what the licence allows to leave the private store.
  const shareable = () => entries.filter((e) => isData(e) && !/^private/.test(e.licence));
  return { put, asOf, history, freshness, thin, purge, verify, heads, repairFrom, pinnedInputs, shareable, read, size: () => entries.length };
}

// Backend for tests and for reasoning about size.
//   readLines() -> [{ file, line, text, complete }]   stamp(writer) changes whenever that writer's log changed
//   append(writer, month, text)   getBlob/putBlob/deleteBlob(hash)   putBlob must be all-or-nothing and may overwrite
export function memoryBackend() {
  const log = [], blobs = new Map();
  return {
    log, blobs,
    readLines: async () => log.map((text, i) => ({ file: 'memory', line: i + 1, text, complete: true })),
    stamp: async () => log.length,
    append: async (_w, _m, line) => { log.push(line); },
    getBlob: async (h) => blobs.get(h) || null, putBlob: async (h, b) => { blobs.set(h, b); }, deleteBlob: async (h) => { blobs.delete(h); },
  };
}
