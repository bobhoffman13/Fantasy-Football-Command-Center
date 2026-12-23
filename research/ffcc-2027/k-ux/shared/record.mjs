// Records a short phone walk-through of a concept as an iPhone-playable MP4 (H.264), sharp at 2x.
//   node shared/record.mjs <concept dir> <out.mp4> [--theme=dark|light]
// The walk comes from <concept>/walk.json: [{"go":"home"},{"tap":"css selector"},{"scroll":500},{"wait":900}, ...]; without that file it visits all seven screens.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
let pw; const req = createRequire(import.meta.url); try { pw = req('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const [dir, out] = process.argv.slice(2), theme = process.argv.find((a) => a.startsWith('--theme='))?.slice(8) ?? 'dark';
const file = join(dir, 'walk.json');
const walk = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8'))
  : ['home', 'next', 'team', 'trade', 'draft', 'player', 'lineup'].flatMap((s) => [{ go: s }, { wait: 1300 }, { scroll: 520 }, { wait: 900 }]);
const tmp = join(tmpdir(), `walk-${process.pid}`); mkdirSync(tmp, { recursive: true });
const b = await pw.chromium.launch(), c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme, hasTouch: true, isMobile: true });
const pg = await c.newPage(), cdp = await c.newCDPSession(pg), frames = []; const errors = []; pg.on('pageerror', (e) => errors.push(String(e)));
await pg.goto(pathToFileURL(resolve(dir, 'index.html')).href); await pg.waitForFunction('typeof window.__go === "function"');
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => { const f = join(tmp, `${String(frames.length).padStart(5, '0')}.jpg`); writeFileSync(f, Buffer.from(data, 'base64')); frames.push([f, metadata.timestamp]); cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); });
await pg.evaluate(() => window.__go('home')); await pg.waitForTimeout(500);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 780, maxHeight: 1688 });
const dot = ([x, y]) => pg.evaluate(([x, y]) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;left:${x - 22}px;top:${y - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(140,140,150,.45);border:2px solid rgba(255,255,255,.7);z-index:99999;pointer-events:none;transition:opacity .35s,transform .35s`; document.body.append(d); setTimeout(() => { d.style.opacity = 0; d.style.transform = 'scale(1.5)'; }, 160); setTimeout(() => d.remove(), 600); }, [x, y]);
for (const s of walk) {
  if (s.go) await pg.evaluate((n) => window.__go(n), s.go);
  if (s.tap) { const e = pg.locator(s.tap).first(); await e.scrollIntoViewIfNeeded(); const r = await e.boundingBox(); if (!r) throw new Error(`nothing to tap: ${s.tap}`); const at = [r.x + r.width / 2, r.y + r.height / 2]; await dot(at); await pg.waitForTimeout(180); await pg.touchscreen.tap(...at); }
  if (s.scroll != null) await pg.evaluate((y) => { const el = [...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 60 && /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.clientHeight > innerHeight / 2)[0] ?? document.scrollingElement; el.scrollBy({ top: y, behavior: 'smooth' }); }, s.scroll);
  await pg.waitForTimeout(s.wait ?? 700);
}
const end = Date.now() / 1000; await cdp.send('Page.stopScreencast'); await b.close();
if (!frames.length) throw new Error('no frames recorded');
const list = frames.map(([f, t], i) => `file '${f}'\nduration ${Math.min(6, Math.max(0.016, (frames[i + 1]?.[1] ?? Math.max(end, t + 1)) - t)).toFixed(3)}`).join('\n') + `\nfile '${frames.at(-1)[0]}'\n`; writeFileSync(join(tmp, 'list.txt'), list);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(tmp, 'list.txt'), '-vf', 'fps=30,scale=780:1688:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '27', '-preset', 'medium', '-threads', '2', '-movflags', '+faststart', resolve(out)]);
rmSync(tmp, { recursive: true }); console.log(JSON.stringify({ out, frames: frames.length, kb: Math.round(statSync(out).size / 1024), errors }));
