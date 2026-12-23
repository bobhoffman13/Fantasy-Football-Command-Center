// Takes the pictures and videos of the gallery from the three finished concepts (npm-free: Playwright and ffmpeg are preinstalled).
//   node k-ux/gallery/shoot.mjs [--only=desk,broadcast,war-room] [--no-video]
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
let pw; const req = createRequire(import.meta.url); try { pw = req('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const here = dirname(fileURLToPath(import.meta.url)), ux = dirname(here), img = join(here, 'img'); mkdirSync(img, { recursive: true });
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',') ?? ['war-room', 'broadcast', 'desk'];
const SCREENS = ['home', 'next', 'lineup', 'team', 'trade', 'draft', 'player'];
// How to reach "a starter was just ruled out" in each concept, starting from its home screen.
const HURT = { 'war-room': "[data-act='scene'][data-id='scratch']", broadcast: '[data-k=moment]', desk: "[data-do='news']" };
const tmp = join(tmpdir(), `gallery-${process.pid}`); mkdirSync(tmp);
const b = await pw.chromium.launch(), errors = [];
for (const name of only) {
  for (const theme of ['dark', 'light']) {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const pg = await c.newPage(); pg.on('pageerror', (e) => errors.push(`${name} ${theme}: ${e}`));
    await pg.goto(pathToFileURL(join(ux, name, 'index.html')).href); await pg.waitForFunction('typeof window.__go === "function"'); await pg.waitForTimeout(900);
    const shot = async (key) => { const png = join(tmp, 'x.png'); await pg.screenshot({ path: png }); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-c:v', 'libwebp', '-quality', '82', join(img, `${name}-${key}-${theme}.webp`)]); };
    for (const s of SCREENS) { await pg.evaluate((n) => window.__go(n), s); await pg.waitForTimeout(500); await shot(s); }
    // A fresh start, as on the first visit: the designs remember the screen, the decisions and the moment shown.
    await pg.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch { /* none */ } }); await pg.goto('about:blank'); await pg.goto(pathToFileURL(join(ux, name, 'index.html')).href); await pg.waitForFunction('typeof window.__go === "function"'); await pg.waitForTimeout(900);
    await pg.locator(HURT[name]).first().click(); await pg.waitForTimeout(700); await pg.evaluate(() => { for (const e of [document.scrollingElement, ...document.querySelectorAll('*')]) if (e.scrollTop) e.scrollTop = 0; }); await pg.waitForTimeout(200); await shot('hurt');
    await c.close();
  }
  if (!process.argv.includes('--no-video')) console.log(execFileSync('node', [join(ux, 'shared/record.mjs'), join(ux, name), join(here, `${name}.mp4`)]).toString().trim());
}
await b.close(); rmSync(tmp, { recursive: true });
const kb = readdirSync(img).reduce((s, f) => s + statSync(join(img, f)).size, 0) / 1024;
console.log(JSON.stringify({ pictures: readdirSync(img).length, kb: Math.round(kb), errors }));
