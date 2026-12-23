// A release goes live while the server still hands out one old file. Real Chromium, about 25 seconds. No network.
//   node research/ffcc-2027/a-audit/combined/half-release.mjs <repaired app>      expected: "old" everywhere, then complete, then "new" everywhere
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright');
const one = process.argv[2], two = mkdtempSync(join(tmpdir(), 'ffcc-release-')), TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
cpSync(one, two, { recursive: true });
for (const f of ['js/lib/format.js', 'js/views/home.js']) writeFileSync(join(two, f), readFileSync(join(two, f), 'utf8') + '\nexport const RELEASE = 2;\n');
const sw = readFileSync(join(two, 'sw.js'), 'utf8'), files = [...sw.match(/const FILES = \[([^\]]*)\]/)[1].matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter(Boolean), h = createHash('sha256');
for (const f of files) h.update(readFileSync(join(two, f)));
writeFileSync(join(two, 'sw.js'), sw.replace(/VERSION = '[^']*'/, `VERSION = '${h.digest('hex').slice(0, 12)}'`));
let live = one, stale = true; const asked = [];
const server = createServer((q, a) => { const p = new URL(q.url, 'http://x').pathname, f = join(live === two && stale && p === '/js/lib/format.js' ? one : live, p === '/' ? 'index.html' : p); asked.push(p); if (!existsSync(f)) { a.writeHead(404); a.end(); return; } a.writeHead(200, { 'Content-Type': TYPE[extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); a.end(readFileSync(f)); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${server.address().port}/`;
const b = await chromium.launch(), ctx = await b.newContext(); await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
const state = (page) => page.evaluate(async () => { const rel = async (f) => (/RELEASE = 2/.test(await (await fetch(f)).text()) ? 'new' : 'old'); return `home.js ${await rel('/js/views/home.js')}, format.js ${await rel('/js/lib/format.js')}, saved ${(await caches.keys()).join()}`; });
let page = await ctx.newPage(); await page.goto(url); await page.evaluate(() => navigator.serviceWorker.ready); await wait(1500); console.log('version 1:', await state(page)); await page.close();
live = two; // the release goes live, one file still old
for (const n of [1, 2]) { asked.length = 0; page = await ctx.newPage(); await page.goto(url); await wait(4000); console.log(`half a release, launch ${n}:`, await state(page), '| sw.js asked', asked.filter((x) => x === '/sw.js').length, 'format.js asked', asked.filter((x) => x === '/js/lib/format.js').length); await page.close(); }
stale = false;
for (const n of [1, 2, 3]) { asked.length = 0; page = await ctx.newPage(); await page.goto(url); await wait(4000); console.log(`complete, launch ${n}:`, await state(page), '| sw.js asked', asked.filter((x) => x === '/sw.js').length); await page.close(); await wait(500); }
await b.close(); server.close(); rmSync(two, { recursive: true, force: true });
