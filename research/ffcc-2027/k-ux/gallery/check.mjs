// Opens the gallery at phone and desktop size, uses it like a person would, and reports errors, sideways scrolling and small targets.
//   node k-ux/gallery/check.mjs [outdir]
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
let pw; const req = createRequire(import.meta.url); try { pw = req('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const here = dirname(fileURLToPath(import.meta.url)), out = process.argv[2], url = pathToFileURL(join(here, '..', 'index.html')).href; if (out) mkdirSync(out, { recursive: true });
const b = await pw.chromium.launch(), rep = { errors: [], missing: [], problems: [] };
for (const [name, width, height, theme] of [['phone-dark', 390, 844, 'dark'], ['phone-light', 375, 667, 'light'], ['desktop', 1280, 900, 'light']]) {
  const phone = width < 700, c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 2 : 1, colorScheme: theme, hasTouch: phone, isMobile: phone, permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage();
  p.on('pageerror', (e) => rep.errors.push(`${name}: ${e}`)); p.on('requestfailed', (r) => rep.missing.push(`${name}: ${r.url().slice(-60)}`)); p.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) rep.problems.push(`${name}: outside request ${r.url()}`); });
  await p.goto(url); await p.waitForTimeout(500); if (out) await p.screenshot({ path: `${out}/${name}-top.png` });
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0) rep.problems.push(`${name}: page is ${wide} px too wide`);
  const small = await p.evaluate(() => [...document.querySelectorAll('button, a.btn')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 44 || r.width < 44); }).map((e) => e.textContent.trim())); if (small.length) rep.problems.push(`${name}: small targets ${small}`);
  if (phone) {
    await p.locator('.names button').nth(2).tap(); await p.waitForTimeout(700);
    for (let k = 0; k < 8; k++) { await p.locator('.bar [data-pick]').tap(); await p.waitForTimeout(80); await p.locator('.bar [data-pick]').tap(); await p.waitForTimeout(450); }
    const text = await p.evaluate(() => navigator.clipboard.readText()); if ((text.match(/Desk/g) || []).length !== 8) rep.problems.push(`${name}: copied "${text}"`);
    if (out) await p.screenshot({ path: `${out}/${name}-picked.png` });
  } else { await p.locator('.slide [data-pick]').nth(1).click(); if (await p.locator('.picks b').first().textContent() !== 'Broadcast') rep.problems.push('desktop: pick not kept'); }
  if (out) await p.screenshot({ path: `${out}/${name}-full.png`, fullPage: true }); await c.close();
}
await b.close(); console.log(JSON.stringify(rep, null, 1)); process.exitCode = rep.errors.length || rep.problems.length ? 1 : 0;
