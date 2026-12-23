// Review 6. How long does the app take to open on a phone, today, repaired, and with the engines?   node review/6/start.mjs [repeats]     about 3 minutes
// Preinstalled Chromium, processor slowed 4 times. A small HTTP/2 server plays GitHub Pages: compressed files, every file asked for again the next day.
// The slow link and the delay are made in the server, so they also hold for the service worker. Sleeper and FantasyCalc are cut off: this is the app's own part only.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createSecureServer } from 'node:http2';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
const { chromium } = createRequire(import.meta.url)('playwright');
const LAB = join(dirname(fileURLToPath(import.meta.url)), '../..'), APP = join(LAB, '../..'), T = mkdtempSync(join(tmpdir(), 'r6-start-')), repeats = +(process.argv[2] ?? 3);
const sh = (c, cwd = T) => execSync(c, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

// the versions of the app
for (const v of ['today', 'repaired', 'engines']) mkdirSync(join(T, v));
sh(`git -C '${APP}' archive HEAD -- . ':!research' | tar x -C '${T}/today'`);
cpSync(join(T, 'today'), join(T, 'repaired'), { recursive: true });
sh(`node '${LAB}/a-audit/core/invented-fixtures.mjs' . && git apply '${LAB}/a-audit/combined/repairs.patch' && git apply '${LAB}/a-audit/combined/offline.patch'`, join(T, 'repaired'));
cpSync(join(T, 'today'), join(T, 'engines'), { recursive: true });
const programs = ['adapter/adapter.mjs', 'adapter/scoring.mjs', 'adapter/gate.mjs', 'shared/js/league.mjs', 'shared/js/lineup.mjs', 'shared/js/prng.mjs', 'b-valuation/engine.mjs', 'c-picks/picks.mjs', 'd-trades/desk.mjs', 'd-trades/trades.mjs', 'g-draft/draft.mjs', 'i-weekly/weekly.mjs', 'i-weekly/winprob.mjs', 'j-data/ladder.mjs', 'l-architecture/freshness.mjs', 'n-accountability/ledger.mjs'];
const numbers = ['base', 'aging', 'picks', 'weekly_dist'].map((f) => `shared/params/${f}.json`).concat('r-real-leagues/markets/results/pick_prices.json');
for (const f of [...programs, ...numbers]) { mkdirSync(join(T, 'engines/lab', dirname(f)), { recursive: true }); cpSync(join(LAB, f), join(T, 'engines/lab', f)); }
writeFileSync(join(T, 'engines/js/engines.js'), programs.map((f) => `import '../lab/${f}';`).join('\n') + `\nexport const ready = Promise.all(${JSON.stringify(numbers)}.map((f) => fetch(new URL('../lab/' + f, import.meta.url)).then((r) => r.json())));\n`);
cpSync(join(T, 'engines'), join(T, 'engines-later'), { recursive: true });
writeFileSync(join(T, 'engines/js/main.js'), `import './engines.js';\n` + readFileSync(join(T, 'engines/js/main.js'), 'utf8'));

// the server with a shared, slow link
sh(`openssl req -x509 -newkey rsa:2048 -nodes -keyout k.pem -out c.pem -days 2 -subj /CN=localhost`);
let link = { mbit: 1.6, delay: 150 }, free = 0, sent = 0, asked = 0, root = '';
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = createSecureServer({ key: readFileSync(join(T, 'k.pem')), cert: readFileSync(join(T, 'c.pem')), allowHTTP1: true }, (req, res) => {
  let p = join(T, root, decodeURIComponent(req.url.split('?')[0])); if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  const raw = readFileSync(p), tag = `"${createHash('md5').update(raw).digest('hex')}"`, same = req.headers['if-none-match'] === tag, body = same ? Buffer.alloc(0) : /png$/.test(p) ? raw : gzipSync(raw);
  const bytes = body.length + 120, now = Date.now(); asked++; sent += bytes; free = Math.max(free, now + link.delay) + bytes * 8 / (link.mbit * 1000);
  setTimeout(() => { res.writeHead(same ? 304 : 200, { 'content-type': MIME[extname(p)] ?? 'text/plain', etag: tag, 'cache-control': 'no-cache', ...(!same && !/png$/.test(p) ? { 'content-encoding': 'gzip' } : {}) }); res.end(body); }, free - now);
});
await new Promise((ok) => server.listen(0, ok)); const url = `https://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--ignore-certificate-errors'] }), median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
async function launch(context, after) {
  const page = await context.newPage(), cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); free = sent = asked = 0;
  await page.goto(url, { waitUntil: 'commit' }); await page.waitForFunction(() => (document.querySelector('#app')?.innerText ?? '').length > 40, null, { polling: 50, timeout: 60000 });
  const r = { ms: await page.evaluate(() => performance.now()), files: asked, kb: sent / 1024 }; if (after) r.after = await after(page); if (after === undefined) await page.evaluate(() => Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(ok, 20000))])); // first visit: wait until the phone has saved the files
  await page.waitForTimeout(after === undefined ? 1500 : 300); await page.close(); return r;
}
const out = [];
for (const [name, l] of [['slow mobile (1.6 Mbit, 150 ms)', { mbit: 1.6, delay: 150 }], ['good mobile (20 Mbit, 50 ms)', { mbit: 20, delay: 50 }]]) for (const v of ['today', 'repaired', 'engines', 'engines-later']) {
  link = l; root = v; const first = [], next = [], load = [];
  for (let i = 0; i < repeats; i++) {
    const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await context.route((u) => u.hostname !== 'localhost', (r) => r.abort());
    first.push(await launch(context)); await new Promise((ok) => setTimeout(ok, 1500));
    next.push(await launch(context, v === 'engines-later' ? (page) => page.evaluate(async () => { const t = performance.now(); await (await import('/js/engines.js')).ready; return performance.now() - t; }) : null)); if (next.at(-1).after) load.push(next.at(-1).after); await context.close();
  }
  const m = (a, k) => median(a.map((x) => x[k])); out.push({ link: name, version: v, 'first visit s': +(m(first, 'ms') / 1000).toFixed(1), files: m(first, 'files'), KB: Math.round(m(first, 'kb')), 'next day s': +(m(next, 'ms') / 1000).toFixed(1), 'files asked': m(next, 'files'), ...(load.length ? { 'engines on demand s': +(median(load) / 1000).toFixed(1) } : {}) });
}
console.table(out); await browser.close(); server.close(); rmSync(T, { recursive: true, force: true }); process.exit(0);
