// Private data in two places: a copy on the phone that notices damage, and a private GitHub repository as the lasting copy.
// The phone never waits for the repository: it works from its own copy and sends new records when it can.
//
// kv is the phone's key-value store: async get(key), set(key, value), delete(key), keys(). In the app that is the existing
// IndexedDB helper (js/lib/idb.js) plus one function for the keys.

export async function sha(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export class Problem extends Error { constructor(code, message) { super(message); this.code = code; } }

// ---- on the phone: two slots per key. A save writes over the older slot and reads it back; the newer one stays until that worked.
export function openStore(kv, { now = Date.now } = {}) {
  const slot = async (key, i) => {
    const r = await kv.get(`${key}#${i}`).catch(() => null);
    if (r == null) return null;
    const ok = typeof r === 'object' && typeof r.text === 'string' && Number.isInteger(r.n) && r.hash === await sha(`${r.n}|${r.savedAt}|${JSON.stringify(r.meta)}|${r.text}`);
    return ok ? { ...r, i } : { damaged: true, i };
  };
  const both = async (key) => (await Promise.all([slot(key, 0), slot(key, 1)])).filter(Boolean);

  // -> { value, meta, savedAt, state: 'ok' | 'older copy' | 'lost' | 'none' }
  async function load(key) {
    const all = await both(key), good = all.filter((r) => !r.damaged).sort((a, b) => b.n - a.n)[0];
    if (!good) return { value: null, meta: null, savedAt: null, state: all.length ? 'lost' : 'none' };
    return { value: JSON.parse(good.text), meta: good.meta, savedAt: good.savedAt, state: all.some((r) => r.damaged) ? 'older copy' : 'ok' };
  }
  async function save(key, value, meta = {}) {
    const all = await both(key), good = all.filter((r) => !r.damaged).sort((a, b) => b.n - a.n)[0];
    const t = (x) => (typeof x === 'number' ? x : Date.parse(x ?? '')), old = t(good?.meta?.at), at = t(meta.at);
    if (at < old && old <= now() + 6e5) return false;                             // an older answer that arrived late never replaces the newer one
    const i = good ? 1 - good.i : 0, n = (good?.n || 0) + 1, savedAt = now(), text = JSON.stringify(value);
    await kv.set(`${key}#${i}`, { n, savedAt, meta, text, hash: await sha(`${n}|${savedAt}|${JSON.stringify(meta)}|${text}`) });
    const back = await slot(key, i);
    if (!back || back.damaged || back.n !== n) throw new Problem('not saved', 'The phone did not keep this. Free some space, then try again.');
    const seen = await kv.get('last-seen').catch(() => 0);
    if (!(seen >= savedAt)) await kv.set('last-seen', savedAt);
    return true;
  }
  // Newest time this phone has written down. A clock that shows an earlier time is wrong.
  const lastSeen = async () => Number(await kv.get('last-seen').catch(() => 0)) || 0;
  const seen = (t) => kv.set('last-seen', t);                                    // the time of a web server is believed at once
  return { load, save, lastSeen, seen };
}

// ---- records that must not get lost (own decisions, uploaded lists). One record = one file that is never changed again.
export function openDiary(kv, { now = Date.now } = {}) {
  const list = async (state) => (await Promise.all((await kv.keys()).filter((k) => k.startsWith('diary/')).sort().map((k) => kv.get(k)))).filter((r) => r && (!state || r.state === state));
  async function add(folder, id, text) {
    if (!/^[a-z0-9-]+$/.test(folder) || !/^[\w.-]+$/.test(id)) throw new Problem('name', 'folder and id: letters, digits, dot and dash only');
    const path = `${folder}/${new Date(now()).toISOString().slice(0, 7)}/${id}-${(await sha(text)).slice(0, 8)}`, known = await kv.get(`diary/${folder}/${id}`);
    if (known?.text === text) return known;                                    // tapped twice
    const rec = { path, text, state: 'waiting', at: now() };
    await kv.set(`diary/${folder}/${id}`, rec);
    if ((await kv.get(`diary/${folder}/${id}`))?.text !== text) throw new Problem('not saved', 'The phone did not keep this note.');
    return rec;
  }
  // Sends what is waiting. The name contains the content, so sending twice cannot create a second or a different record.
  async function flush(remote) {
    const out = { sent: 0, waiting: 0, stopped: null };
    for (const key of (await kv.keys()).filter((k) => k.startsWith('diary/')).sort()) {
      const rec = await kv.get(key); if (!rec || rec.state !== 'waiting') continue;
      if (out.stopped) { out.waiting++; continue; }
      try { await remote.create(rec.path, rec.text); } catch (e) {
        // "Already there" and "I do not like this request" are the same number at GitHub. Only a look settles it.
        const there = e.code === 'exists' && await remote.read(rec.path).then((x) => x === rec.text, () => false);
        if (!there) { out.stopped = e.code === 'exists' ? 'refused' : e.code || 'unknown'; out.waiting++; continue; }
      }
      await kv.set(key, { ...rec, state: 'sent' }); out.sent++;
    }
    return out;
  }
  return { add, flush, list };
}

// ---- the private repository, through GitHub's contents interface. The key may touch this one repository only.
const SAY = {
  offline: 'No connection to GitHub.', key: 'GitHub refuses the key: expired, or not allowed for this repository. Make a new one and paste it in Setup.',
  missing: 'Not found: wrong repository name, or the key may not see it.', shape: 'This is not a GitHub key. Copy it again.', limit: 'GitHub asks to wait (too many requests).', down: 'GitHub has a problem right now.', exists: 'Already there.', busy: 'Another device is writing. Try again.',
};
const problem = (code) => new Problem(code, SAY[code]);
const base64 = (text) => { let s = ''; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s); };

export function githubFiles({ repo, key, fetch: get = globalThis.fetch, timeoutMs = 10000, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)) }) {
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo || '')) throw problem('missing');
  key = String(key ?? '').replace(/[\s\u200b-\u200f\u2060\ufeff]/g, '');             // pasted keys carry spaces and invisible characters
  async function call(path, init = {}) {
    if (path.split('/').some((x) => !x || x === '.' || x === '..')) throw problem('missing');
    if (!/^[\x21-\x7e]+$/.test(key)) throw problem('shape');
    let res;
    try {
      res = await get(`https://api.github.com/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`, {
        ...init, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs), headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github.raw+json', ...init.headers } });
    } catch { throw problem('offline'); }
    if (res.ok) return res;
    if (res.status === 429 || (res.status === 403 && res.headers?.get('x-ratelimit-remaining') === '0')) throw problem('limit');
    throw problem(res.status === 401 || res.status === 403 ? 'key' : res.status === 404 ? 'missing' : res.status === 409 ? 'busy' : res.status === 422 ? 'exists' : 'down');
  }
  return {
    read: async (path) => (await call(path)).text(),
    // Creates only. Without the old version's id GitHub refuses to overwrite, so a mistake here cannot destroy a record.
    create: async (path, text, message = `add ${path}`) => {
      for (let i = 0; ; i++) {
        try { await call(path, { method: 'PUT', body: JSON.stringify({ message, content: base64(text) }) }); return; } catch (e) { if (e.code !== 'busy' || i >= 3) throw e; await wait(300 * 2 ** i); }
      }
    },
  };
}
