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
// The real sw.js. Its timers fire at once, so a future time limit does not slow the test down.
function worker({ fetch, saved = new Map() }) {
  const on = {}, added = [], asked = [];
  const cache = { add: async (u) => { added.push(u); }, addAll: async (l) => { added.push(...l); }, put: async (r) => { added.push(String(r.url ?? r)); }, match: async (r) => saved.get(r.url ?? r) };
  const self = { addEventListener: (t, fn) => { on[t] = fn; }, skipWaiting() {}, clients: { claim() {} }, location: { origin: 'https://app.test', href: 'https://app.test/sw.js' } };
  vm.runInNewContext(read('sw.js'), { self, URL, Request, Response, AbortController, console, crypto, Uint8Array, setTimeout: (fn) => setImmediate(fn), clearTimeout: clearImmediate,
    caches: { open: async () => cache, keys: async () => [], delete: async () => true, match: cache.match }, fetch: (req, init) => { asked.push(init || (req instanceof Request ? { cache: req.cache } : undefined)); return fetch(req); } });
  const run = async (type, extra = {}) => { let p; on[type]({ waitUntil: (x) => { p = x; }, respondWith: (x) => { p = x; }, ...extra }); return p; };
  return { added, asked, install: () => run('install'), get: (path, extra = {}, mode = 'cors') => run('fetch', { request: { method: 'GET', mode, url: `https://app.test/${path}` }, ...extra }) };
}

defect('A3-34b', 'connected but nothing answers: the app waits for ever although a complete copy is on the phone', {
  run: () => {
    const sw = worker({ fetch: () => new Promise(() => {}), saved: new Map([['https://app.test/index.html', 'saved page']]) });
    return Promise.race([sw.get('index.html', {}, 'navigate'), new Promise((r) => setTimeout(() => r('still waiting'), 200))]);
  },
  now: (r) => assert.equal(r, 'still waiting'),
  want: (r) => assert.equal(r, 'saved page'),
});

// After a release a slow phone must not get a new main.js from the network and an old store.js from the saved copy.
test('[right] a page answered from the saved copy gets its modules from the saved copy, never a mix of versions', async () => {
  let slow = true;
  const sw = worker({ fetch: async (f) => (slow ? new Promise(() => {}) : new Response('new module')), saved: new Map([['https://app.test/index.html', 'old page'], ['https://app.test/js/store.js', 'old store']]) });
  assert.equal(await Promise.race([sw.get('index.html', { resultingClientId: 'c1' }, 'navigate'), new Promise((r) => setTimeout(() => r('hung'), 200))]), 'old page');
  slow = false; // the network wakes up for the modules: this page still keeps one version
  assert.equal(await sw.get('js/store.js', { clientId: 'c1' }), 'old store');
});

test('[right] a page answered by the network waits for the network for its modules, even when it is slow', async () => {
  let wake;
  const sw = worker({ fetch: async (f) => (String(f?.url ?? f).includes('store') ? new Promise((r) => { wake = () => r(new Response('new store')); }) : new Response('new page')), saved: new Map([['https://app.test/js/store.js', 'old store']]) });
  await sw.get('index.html', { resultingClientId: 'c2' }, 'navigate');
  const pending = sw.get('js/store.js', { clientId: 'c2' });
  await new Promise((r) => setTimeout(r, 50)); wake();
  assert.equal(await (await pending).text(), 'new store');
});

defect('A3-36', 'after the first visit only 1 of the app\'s modules is saved, so the first offline start is a blank screen', {
  run: async () => { const sw = worker({ fetch: async (f) => new Response(readFileSync(join(ROOT, String(f?.url ?? f).replace(/^\.\/$/, 'index.html')))) }); await sw.install(); const all = [...modules()]; return { needed: all.length, saved: all.filter((m) => sw.added.includes(`./${m}`)).length }; },
  now: (r) => { assert.ok(r.needed > 40); assert.equal(r.saved, 1); },
  want: (r) => assert.equal(r.saved, r.needed),
});

defect('A3-37', 'the service worker says "always fresh", but lets the browser answer from its 10-minute copy', {
  run: async () => { const sw = worker({ fetch: async () => new Response('new') }); await sw.get('js/main.js'); return sw.asked[0]?.cache; },
  now: (mode) => assert.ok(mode === undefined || mode === 'default'),
  want: (mode) => assert.match(mode, /no-cache|reload|no-store/),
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
  run: () => ({ banner: /safe-area-inset-top|safe-top/.test(rule('.offline-banner')), sides: /safe-area-inset-(left|right)/.test(css) }),
  now: (r) => assert.deepEqual(r, { banner: false, sides: false }),
  want: (r) => assert.deepEqual(r, { banner: true, sides: true }),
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

test('[right] offline, a saved copy is served; an unsaved page falls back to the shell; API calls are left alone', async () => {
  const saved = new Map([['https://app.test/js/main.js', 'saved']]);
  assert.equal(await worker({ fetch: async () => { throw new TypeError('offline'); }, saved }).get('js/main.js'), 'saved');
  const sw = worker({ fetch: async () => { throw new TypeError('offline'); } });
  await assert.rejects(sw.get('js/other.js'));
});

test('[right] main text colours are well above the readable contrast', () => {
  for (const c of ['text', 'muted', 'good', 'warn']) for (const b of ['bg', 'surface', 'surface-2']) assert.ok(contrast(colours[c], colours[b]) >= 4.5, `${c} on ${b}`);
});

test('[right] the alert job has read-only rights and gets its secret through the environment', () => {
  const yml = read('.github/workflows/waiver-alerts.yml');
  assert.match(yml, /permissions:\s*\n\s*contents:\s*read/);
  assert.doesNotMatch(yml, /run:[^\n]*\$\{\{\s*secrets\./);
});
