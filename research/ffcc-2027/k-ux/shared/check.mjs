// Render and check one concept.  node shared/check.mjs <path/to/index.html> <outdir> [--quick] [--only=home,trade]
// Needs window.__go(name) for: home, next, team, trade, draft, player, lineup. Writes screenshots + report.json.
// Checks: screens that are missing (identical to another one), page errors, outside requests, sideways overflow, small text, small tap targets, low contrast, speed.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
let pw; const req = createRequire(import.meta.url); try { pw = req('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const [file, out] = process.argv.slice(2), quick = process.argv.includes('--quick');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const SCREENS = ['home', 'next', 'team', 'trade', 'draft', 'player', 'lineup'].filter((s) => !only || only.includes(s));
const SIZES = [['se', 375, 667], ['iphone', 390, 844], ['max', 430, 932], ['landscape', 844, 390], ['desktop', 1280, 900]];
const AUDIT = (width) => { // width: the size of the phone. innerWidth is no use here, because it grows with the page on an emulated phone.
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0' && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const lum = (c) => { const a = c.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; };
  const parse = (s) => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = s; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const bgOf = (e) => { for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none') return null; const b = parse(s.backgroundColor); if (b[3] > 250) return b; if (b[3] > 5) return null; } return [255, 255, 255, 255]; };
  const small = new Map(), tap = [], low = new Map();
  for (const e of document.querySelectorAll('body *')) {
    if (!vis(e)) continue;
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own) { const s = getComputedStyle(e), f = parseFloat(s.fontSize), t = e.textContent.trim().slice(0, 40); if (f < 12) small.set(t, f); const bg = bgOf(e); if (bg && !e.closest('svg')) { const fg = parse(s.color), l1 = lum(fg), l2 = lum(bg), k = (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05); if (fg[3] > 250 && k < (f >= 18.6 ? 3 : 4.5)) low.set(t, Math.round(k * 100) / 100); } }
    if (e.matches('button,a[href],input,select,[role=button],[role=tab],summary')) { const r = e.getBoundingClientRect(); if ((r.height < 40 || r.width < 32) && getComputedStyle(e).display !== 'inline') tap.push([(e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30), Math.round(r.width), Math.round(r.height)]); if (!(e.textContent.trim() || e.getAttribute('aria-label') || e.labels?.length || e.title)) tap.push(['NO NAME ' + e.outerHTML.slice(0, 60), 0, 0]); }
  }
  return { overflow: document.documentElement.scrollWidth - width, height: document.documentElement.scrollHeight, nodes: document.querySelectorAll('*').length, small: [...small].slice(0, 12), tap: tap.slice(0, 12), lowContrast: [...low].slice(0, 12) };
};
const path = resolve(file), url = pathToFileURL(path).href; mkdirSync(out, { recursive: true });
const rep = { errors: [], outside: [], screens: {}, speed: {} };
const b = await pw.chromium.launch();
const wire = async (pg) => {
  pg.on('pageerror', (e) => rep.errors.push(String(e).slice(0, 200)));
  pg.on('console', (m) => { if (m.type() === 'error') rep.errors.push(m.text().slice(0, 200)); });
  await pg.route('**/*', (r) => { if (/^(file|data|blob):/.test(r.request().url())) return r.continue(); rep.outside.push(r.request().url().slice(0, 120)); return r.abort(); });
};
const ready = (pg) => pg.waitForFunction('typeof window.__go === "function"', null, { timeout: 15000 });
const one = async (theme, [name, width, height]) => {
  const phone = name !== 'desktop', c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 2 : 1, colorScheme: theme, hasTouch: phone, isMobile: phone }), pg = await c.newPage(); await wire(pg);
  const seenText = {}, t0 = Date.now(); await pg.goto(url); await ready(pg); if (theme === 'dark' && name === 'iphone') rep.speed.load_ms = Date.now() - t0;
  for (const s of SCREENS) {
    const t1 = await pg.evaluate((n) => { const t = performance.now(); window.__go(n); document.body.offsetHeight; return performance.now() - t; }, s);
    await pg.waitForTimeout(650); const key = `${theme}-${name}-${s}`; await pg.screenshot({ path: `${out}/${key}.png` });
    rep.screens[key] = { ...(await pg.evaluate(AUDIT, width)), switch_ms: Math.round(t1 * 10) / 10 };
    const text = await pg.evaluate(() => [...document.querySelectorAll('main, [role=main], #app, body')][0].innerText.replace(/\s+/g, ' ').trim()); seenText[s] = text; const twin = Object.keys(seenText).find((k) => k !== s && seenText[k] === text); if (twin) rep.screens[key].sameAs = twin; if (text.length < 80) rep.screens[key].nearlyEmpty = text.length;
    if (name === 'iphone' || name === 'desktop') await pg.screenshot({ path: `${out}/${key}-full.png`, fullPage: true });
  }
  await c.close();
};
const jobs = []; for (const theme of quick ? ['dark'] : ['dark', 'light']) for (const z of quick ? [SIZES[1]] : SIZES) if (theme === 'dark' || ['se', 'iphone', 'desktop'].includes(z[0])) jobs.push([theme, z]);
for (let i = 0; i < jobs.length; i += 2) await Promise.all(jobs.slice(i, i + 2).map((j) => one(...j)));
{ const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), pg = await c.newPage(); await wire(pg);
  const cdp = await c.newCDPSession(pg); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await pg.goto(url); await ready(pg);
  rep.speed.throttled4x = await pg.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return { domReady: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) }; });
  rep.speed.switch4x = {}; for (const s of SCREENS) rep.speed.switch4x[s] = Math.round(10 * await pg.evaluate((n) => { const t = performance.now(); window.__go(n); document.body.offsetHeight; return performance.now() - t; }, s)) / 10;
  rep.speed.file_kb = Math.round(statSync(path).size / 1024); await c.close(); }
await b.close();
rep.errors = [...new Set(rep.errors)].sort(); rep.outside = [...new Set(rep.outside)].sort(); writeFileSync(`${out}/report.json`, JSON.stringify(rep, null, 1));
const problems = {}; for (const [k, v] of Object.entries(rep.screens)) { const p = {}; if (v.overflow > 0) p.overflow = v.overflow; if (v.sameAs) p.NOT_BUILT_same_as = v.sameAs; if (v.nearlyEmpty) p.nearlyEmpty = v.nearlyEmpty; for (const x of ['small', 'tap', 'lowContrast']) if (v[x].length) p[x] = v[x]; if (Object.keys(p).length) problems[k] = p; }
console.log(JSON.stringify({ errors: rep.errors, outside: rep.outside, speed: rep.speed, problems }, null, 1).slice(0, 6000));
