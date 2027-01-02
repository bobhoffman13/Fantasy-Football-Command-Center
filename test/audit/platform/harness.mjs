// Runs the app's REAL modules in Node on a pretend phone: storage, network and visibility that a test
// can break on purpose. Nothing from the app is copied or changed. Synthetic data only.
//
//   const app = launch();                       // a fresh start of the app (own module memory, same storage)
//   const store = await app('store.js');
//   phone.routes = [[/\/rosters$/, () => json([])]];
//
// launch() twice = "closed and opened again" or "two tabs": both see the same localStorage and IndexedDB.
import { registerHooks } from 'node:module';

const APP = new URL('../../../js/', import.meta.url).href;
let instance = 0;
registerHooks({
  resolve(specifier, context, next) {
    const r = next(specifier, context);
    const m = /[?&]inst=(\d+)/.exec(context.parentURL || '');
    return m && r.url.startsWith(APP) && !r.url.includes('inst=') ? { ...r, url: `${r.url}?inst=${m[1]}` } : r;
  },
});
export function launch() {
  const id = ++instance;
  return (path) => import(`${APP}${path}?inst=${id}`);
}

const copy = (v) => (v === undefined ? undefined : structuredClone(v));
const oops = (name, message) => new DOMException(message, name);

globalThis.IDBKeyRange ||= { bound: (from, to) => ({ from, to }) };
// --- IndexedDB, only what js/lib/idb.js uses, with the failures the specification allows ----------------
class Request {
  fire(type) { this[`on${type}`]?.({ target: this, type }); }
}
class Transaction {
  constructor(conn) {
    if (conn.closed) throw oops('InvalidStateError', 'The database connection is closing.');
    this.idb = conn.idb; this.data = conn.idb.data; this.ops = []; this.error = null;
    setImmediate(() => this.run());
  }
  objectStore() {
    const op = (fn) => { const req = new Request(); this.ops.push([req, fn]); return req; };
    return {
      get: (k) => op(() => copy(this.data.get(k))),
      put: (v, k) => { const c = copy(v); return op(() => { this.data.set(k, c); }); },
      delete: (k) => op(() => { this.data.delete(k); }),
      getAllKeys: (range) => op(() => [...this.data.keys()].filter((k) => k >= range.from && k <= range.to)),
    };
  }
  run() {
    const before = new Map(this.data);
    for (const [req, fn] of this.ops) { req.result = fn(); req.fire('success'); }
    // Specification, "commit a transaction": a write that fails while committing ABORTS the transaction.
    // Only an `abort` event follows; there is no `error` event to listen for.
    if (JSON.stringify([...this.data]).length > this.idb.quota) {
      this.data.clear(); for (const [k, v] of before) this.data.set(k, v);
      this.error = oops('QuotaExceededError', 'The quota has been exceeded.');
      this.onabort?.({ target: this, type: 'abort' });
    } else this.oncomplete?.({ target: this, type: 'complete' });
  }
}
class Connection {
  constructor(idb) { this.idb = idb; this.closed = false; this.objectStoreNames = { contains: () => idb.hasStore }; idb.connections.add(this); }
  createObjectStore() { this.idb.hasStore = true; }
  transaction() { return new Transaction(this); }
  close() { this.closed = true; this.idb.connections.delete(this); }
}
export class FakeIndexedDB {
  constructor() { this.reset(); }
  reset() { this.data = new Map(); this.connections = new Set(); this.hasStore = false; this.quota = Infinity; this.failOpens = 0; }
  open() {
    const req = new Request();
    setImmediate(() => {
      if (this.failOpens > 0) { this.failOpens--; req.error = oops('UnknownError', 'Internal error opening the database.'); req.fire('error'); return; }
      req.result = new Connection(this);
      if (!this.hasStore) req.fire('upgradeneeded');
      req.fire('success');
    });
    return req;
  }
  deleteDatabase() {
    const req = new Request();
    setImmediate(() => {
      if (this.connections.size) { req.fire('blocked'); return; }
      this.data.clear(); this.hasStore = false; req.fire('success');
    });
    return req;
  }
  // What WebKit does to a suspended page: the server side goes away and every connection is closed.
  dropConnections() { for (const c of [...this.connections]) { c.closed = true; this.connections.delete(c); c.onclose?.({ type: 'close' }); } }
}

class FakeStorage {
  constructor() { this.reset(); }
  reset() { this.map = new Map(); this.quota = 5 * 1024 * 1024; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) {
    const size = [...this.map].reduce((s, [a, b]) => s + (a === k ? 0 : a.length + b.length), 0) + k.length + String(v).length;
    if (size > this.quota) throw oops('QuotaExceededError', 'The quota has been exceeded.');
    this.map.set(k, String(v));
  }
  removeItem(k) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

// --- the phone -------------------------------------------------------------------------------------------
export const json = (body, status = 200) => ({ status, body: JSON.stringify(body) });
export const text = (body, status = 200) => ({ status, body });
export const networkError = () => { throw new TypeError('Failed to fetch'); };

export const phone = {
  idb: new FakeIndexedDB(), storage: new FakeStorage(), online: true,
  routes: [],   // [regex, (url, init) => json(...) | text(...) | networkError() | Promise]
  calls: [],    // every URL the app asked for
  count(re) { return this.calls.filter((u) => re.test(u)).length; },
  wipe() { this.idb.reset(); this.storage.reset(); this.routes = []; this.calls = []; this.online = true; },
};

globalThis.window = globalThis;
globalThis.indexedDB = phone.idb;
Object.defineProperty(globalThis, 'localStorage', { value: phone.storage, configurable: true });
Object.defineProperty(globalThis, 'navigator', { value: { get onLine() { return phone.online; } }, configurable: true });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  phone.calls.push(u);
  const route = phone.routes.find(([re]) => re.test(u));
  if (!route) return new Response('no route in test', { status: 599 });
  const r = await route[1](u, init);
  return new Response(r.body, { status: r.status });
};

// Let promises and the pretend database finish. Real time, so it also works under mocked timers.
export async function settle(rounds = 25) {
  for (let i = 0; i < rounds; i++) await new Promise((r) => setImmediate(r));
}
// true when the promise has not finished after everything else has.
export async function hangs(promise) {
  let done = false;
  promise.then(() => { done = true; }, () => { done = true; });
  await settle(60);
  return !done;
}

export const MIN = 60 * 1000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
