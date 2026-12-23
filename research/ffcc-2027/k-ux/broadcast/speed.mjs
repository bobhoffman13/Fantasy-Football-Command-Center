// First visit to every screen in a fresh page at 4x CPU throttling: fastest, median and slowest of N loads, in ms. node speed.mjs [N] [other.html ...]
import { createRequire } from 'node:module';
let pw; const req = createRequire(import.meta.url); try { pw = req('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const N = +process.argv[2] || 6, files = [new URL('./index.html', import.meta.url).pathname, ...process.argv.slice(3)], S = ['home', 'next', 'team', 'trade', 'draft', 'player', 'lineup'], b = await pw.chromium.launch(), res = files.map(() => []);
for (let i = 0; i < N; i++) for (const [k, f] of files.entries()) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), pg = await c.newPage(), cdp = await c.newCDPSession(pg); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await pg.goto('file://' + f); await pg.waitForFunction('typeof window.__go === "function"'); const r = { load: await pg.evaluate(() => Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd)) };
  for (const s of S) r[s] = Math.round(await pg.evaluate((n) => { const t = performance.now(); window.__go(n); document.body.offsetHeight; return performance.now() - t; }, s)); res[k].push(r); await c.close();
}
await b.close(); const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
files.forEach((f, k) => console.log(f.split('/').pop(), ['load', ...S].map((s) => `${s} ${q(res[k].map((r) => r[s]), 0)}/${q(res[k].map((r) => r[s]), .5)}/${q(res[k].map((r) => r[s]), 1)}`).join('  ')));
