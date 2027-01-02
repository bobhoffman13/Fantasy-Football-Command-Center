// The service worker and the page's own files, without a browser: sw.js runs in a sandbox, styles.css is read as text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { defect } from '../defect.mjs';

const ROOT = new URL('../../../', import.meta.url).pathname;
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const css = read('css/styles.css');

// Every module the app loads at start.
function modules(file = 'js/main.js', seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const m of read(file).matchAll(/^\s*(?:import|export)\b[^'"]*?from\s+['"](\.[^'"]+)['"]/gm)) modules(join(dirname(file), m[1]), seen);
  return seen;
}
// The real sw.js, with a cache as a browser has it. `saved`: what the copy of this release already holds.
function worker({ fetch, saved = {} }) {
  const on = {}, asked = [], caches = new Map(), at = (r) => new URL(r.url ?? r, 'https://app.test/').href;
  const name = `ffcc-${read('sw.js').match(/^const RELEASE = '(\w+)'/m)[1]}`;
  const open = (n) => { if (!caches.has(n)) caches.set(n, new Map()); const m = caches.get(n); return { put: async (r, res) => { m.set(at(r), res); }, match: async (r) => m.get(at(r)) }; };
  for (const [path, data] of Object.entries(saved)) open(name).put(path, data);
  const self = { addEventListener: (t, fn) => { on[t] = fn; }, skipWaiting() {}, clients: { claim() {} }, location: { origin: 'https://app.test', href: 'https://app.test/sw.js' } };
  vm.runInNewContext(read('sw.js'), { self, URL, Request, Response, console, setTimeout: (fn) => setImmediate(fn), clearTimeout: clearImmediate,
    caches: { open: async (n) => open(n), keys: async () => [...caches.keys()], delete: async (n) => caches.delete(n), has: async (n) => caches.has(n),
      match: async (r, { cacheName } = {}) => caches.get(cacheName)?.get(at(r)) }, fetch: (req, init) => { asked.push({ url: at(req), ...init }); return fetch(req, init); } });
  const run = async (type, extra = {}) => { let p; on[type]({ waitUntil: (x) => { p = x; }, respondWith: (x) => { p = x; }, ...extra }); return p; };
  return { asked, name, caches, saved: () => [...(caches.get(name)?.keys() || [])], install: () => run('install'), activate: () => run('activate'),
    get: (path, method = 'GET') => run('fetch', { request: { method, mode: 'cors', url: new URL(path, 'https://app.test/').href } }) };
}
const site = (change = {}) => async (f) => { const path = String(f?.url ?? f); return change[path] ? change[path]() : new Response(readFileSync(join(ROOT, path))); };

defect('A3-34b', 'connected but nothing answers: the app waits for ever although a complete copy is on the phone', {
  run: () => {
    const sw = worker({ fetch: () => new Promise(() => {}), saved: { './js/main.js': 'saved copy' } });
    return Promise.race([sw.get('js/main.js'), new Promise((r) => setTimeout(() => r('still waiting'), 200))]);
  },
  want: (r) => assert.equal(r, 'saved copy'),
});

defect('A3-36', 'after the first visit only 1 of the app\'s modules is saved, so the first offline start is a blank screen', {
  run: async () => { const sw = worker({ fetch: site() }); await sw.install(); const all = [...modules()]; return { needed: all.length, saved: all.filter((m) => sw.saved().includes(`https://app.test/${m}`)).length }; },
  want: (r) => { assert.ok(r.needed > 40); assert.equal(r.saved, r.needed); },
});

defect('A3-37', 'the service worker says "always fresh", but lets the browser answer from its 10-minute copy', {
  run: async () => { const sw = worker({ fetch: site() }); await sw.install(); return sw.asked; },
  want: (asked) => { assert.ok(asked.length > 40); for (const a of asked) { assert.match(a.cache, /no-cache|reload|no-store/, a.url); assert.match(a.integrity, /^sha256-/, a.url); } },
});

test('[release] one file missing, refused by its fingerprint or cut off: nothing of that release is kept', async () => {
  for (const bad of [() => new Response('no', { status: 404 }), () => { throw new TypeError('integrity mismatch'); }]) {
    const sw = worker({ fetch: site({ './js/store.js': bad }) });
    await assert.rejects(sw.install());
    assert.equal(sw.caches.has(sw.name), false);
  }
});

test('[release] a failed load of the release that is in use leaves its copy alone', async () => {
  const sw = worker({ fetch: site({ './js/store.js': () => new Response('no', { status: 404 }) }), saved: { './js/main.js': 'in use' } });
  await assert.rejects(sw.install());
  assert.equal(sw.caches.has(sw.name), true);
});

test('[release] a file asked for after the copy was removed comes from the site, and does not make the copy again', async () => {
  const sw = worker({ fetch: async () => 'from the site' });
  assert.equal(await sw.get('js/main.js'), 'from the site');
  assert.deepEqual([...sw.caches.keys()], []);
});

test('[release] taking over removes the copies of other releases and nothing of other apps on the same address', async () => {
  const sw = worker({ fetch: site() });
  for (const n of ['ffcc-v1', 'ffcc-0123456789', 'another-app']) sw.caches.set(n, new Map());
  await sw.install(); await sw.activate();
  assert.deepEqual([...sw.caches.keys()].sort(), ['another-app', sw.name]);
});

// --- styles ------------------------------------------------------------------------------------------------
const colours = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const rule = (selector) => css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`))?.[1] || '';

defect('A3-41', 'the small buttons that carry the weekly work are lower than the 44 points a thumb needs', {
  run: () => ['.btn-sm', '.plan-x', '.chip', '.subnav-tab', '.header-sleeper'].map((s) => [s, Number(rule(s).match(/(?:min-)?height:\s*(\d+)px/)?.[1])]),
  now: (r) => assert.ok(r.every(([, h]) => h < 44), JSON.stringify(r)),
  want: (r) => assert.ok(r.every(([, h]) => h >= 44), JSON.stringify(r)),
});

defect('A3-42', 'text of 10 and 11 pixels on labels, badges and the tab bar', {
  run: () => [...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].filter((m) => Number(m[1]) < 12).length,
  now: (n) => assert.ok(n >= 5, `${n} rules`),
  want: (n) => assert.equal(n, 0),
});

defect('A3-43', 'the dim grey used for low-ranked players is below the readable contrast on every background', {
  run: () => ['bg', 'surface', 'surface-2'].map((b) => +contrast(colours.low, colours[b]).toFixed(2)),
  now: (r) => assert.ok(r.every((x) => x < 4.5), r.join()),
  want: (r) => assert.ok(r.every((x) => x >= 4.5), r.join()),
});

defect('A3-44', 'on an iPhone with a notch the offline warning sits behind the clock, and nothing leaves room for the notch sideways', {
  // The warning is now the strip above the tab bar: clear of the clock, and as far up as the tab bar reaches on a phone with a home bar.
  run: () => ({ strip: /bottom:[^;]*safe-bottom/.test(rule('.strip')), sides: /safe-area-inset-(left|right)/.test(css) }),
  want: (r) => assert.deepEqual(r, { strip: true, sides: true }),
});

defect('A3-46', 'movement is not reduced for people who asked their phone for less motion', {
  run: () => ({ moves: /(^|[\s;{])(animation|transition):/.test(css), reduced: /prefers-reduced-motion/.test(css) }),
  now: (r) => assert.deepEqual(r, { moves: true, reduced: false }),
  want: (r) => assert.ok(!r.moves || r.reduced),
});

defect('A3-54', 'a very long name without spaces stretches the page sideways', {
  run: () => /overflow-wrap:\s*(anywhere|break-word)|word-break:\s*(break-word|break-all)/.test(rule('body') + rule('.card')),
  now: (wraps) => assert.equal(wraps, false),
  want: (wraps) => assert.equal(wraps, true),
});

defect('A3-49', 'the name index of all players is built again for every rankings file (the longest freeze when a plan opens)', {
  run: async () => {
    const { buildRankingLookup } = await import(join(ROOT, 'js/lib/match.js'));
    let passes = 0;
    const all = new Proxy({ 1: { player_id: '1', full_name: 'Syn One', position: 'WR', fantasy_positions: ['WR'], team: 'DET', active: true } }, { ownKeys: (t) => { passes++; return Reflect.ownKeys(t); } });
    for (let file = 0; file < 3; file++) buildRankingLookup([{ rank: 1, name: 'Syn One', pos: 'WR' }], all);
    return passes;
  },
  now: (n) => assert.ok(n >= 3, `${n} passes`),
  want: (n) => assert.equal(n, 1),
});

defect('A3-24', 'three test files are not marked as invented', {
  // The CSVs cannot carry a marker line (the app's reader would take it as data), so each one is declared in test/fixtures/README.md;
  // test/fixtures-synthetic.test.mjs checks the content itself.
  run: () => { const notes = read('test/fixtures/README.md'); return readdirSync(join(ROOT, 'test/fixtures')).filter((f) => f.endsWith('.csv')).filter((f) => !new RegExp(`^\\| ${f.replace('.', '\\.')} \\| synthetic`, 'mi').test(notes)).map((f) => read(`test/fixtures/${f}`).trim().split('\n').length - 1); },
  now: (rows) => { assert.equal(rows.length, 3); assert.equal(rows.reduce((a, b) => a + b), 278); },
  want: (rows) => assert.equal(rows.length, 0),
});

// --- right today: must stay right ---------------------------------------------------------------------

test('[right] names from files and from Sleeper cannot become code: text is always inserted as text', () => {
  const files = [...modules()].map((f) => [f, read(f)]);
  const sinks = files.flatMap(([f, t]) => [...t.matchAll(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|srcdoc/g)].map(() => f));
  assert.deepEqual(sinks, ['js/lib/dom.js']);
  assert.deepEqual(files.filter(([f, t]) => f !== 'js/lib/dom.js' && /[{,]\s*html:/.test(t)).map(([f]) => f), [], 'nobody uses the one door that exists');
});

test('[right] offline, a saved copy is served, also for the address without a file name; a file that is missing in it comes from the network; other calls are left alone', async () => {
  const offline = async () => { throw new TypeError('offline'); };
  const sw = worker({ fetch: offline, saved: { './js/main.js': 'saved', './index.html': 'page' } });
  assert.equal(await sw.get('js/main.js'), 'saved');
  assert.equal(await sw.get(''), 'page');
  await assert.rejects(sw.get('js/store.js'));
  assert.equal(await worker({ fetch: async () => 'from the site' }).get('js/store.js'), 'from the site');
  for (const other of ['https://api.sleeper.app/v1/state/nfl', 'js/unknown.js', 'sw.js', 'companion/readme.md']) assert.equal(await sw.get(other), undefined, other);
  assert.equal(await sw.get('js/main.js', 'POST'), undefined);
});

test('[right] main text colours are well above the readable contrast', () => {
  for (const c of ['text', 'muted', 'good', 'warn']) for (const b of ['bg', 'surface', 'surface-2']) assert.ok(contrast(colours[c], colours[b]) >= 4.5, `${c} on ${b}`);
});

test('[right] the alert job has read-only rights and gets its secret through the environment', () => {
  const yml = read('.github/workflows/waiver-alerts.yml');
  assert.match(yml, /permissions:\s*\n\s*contents:\s*read/);
  assert.doesNotMatch(yml, /run:[^\n]*\$\{\{\s*secrets\./);
});
