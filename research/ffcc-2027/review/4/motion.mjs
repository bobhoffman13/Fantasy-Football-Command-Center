// Check 6. Motion that delays: with motion on, how long until a new screen rests, and is the very next tap heard?
//   node review/4/motion.mjs
import { chromium, CONCEPTS, open, go } from './lib.mjs';
const NAV = { 'war-room': ["#tray [data-id='next']", "#tray [data-id='team']", "#tray [data-id='trade']", "#tray [data-id='draft']", ".strip"], broadcast: ['[data-k=t-next]', '[data-k=t-team]', '[data-k=t-trade]', '[data-k=t-draft]', '[data-k=c-syn-d3]'], desk: [".index [data-go='next']", ".index [data-go='team']", ".index [data-go='trade']", ".index [data-go='draft']", '.lg button, [data-do^="open:"]'] };
const BACK = { 'war-room': "#tray [data-id='home']", broadcast: '[data-k=t-home]', desk: ".index [data-go='home']" }, LEAGUE = { 'war-room': ".jobs .job", broadcast: '.lane', desk: "[data-do^='open:'], [data-do^='open']" };
const b = await chromium.launch();
for (const c of CONCEPTS) {
  const pg = await open(b, c, { reduce: false, dpr: 1 }), out = [];
  const rest = () => pg.evaluate(() => new Promise((ok) => { const t0 = performance.now(); let quiet = 0, last = 0; const f = () => { const on = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity).length, t = performance.now() - t0; if (on) { last = t; quiet = 0; } else quiet++; (quiet > 20 || t > 4000) ? ok(Math.round(last)) : requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  for (const sel of NAV[c].slice(0, 4)) { await pg.locator(sel).first().tap(); out.push(`${sel.match(/(next|team|trade|draft)/)[0]} ${await rest()} ms`); }
  // From Home, open a league by its own mark, then tap the Home tab after a short wait. Was the second tap heard?
  const heard = []; for (const wait of [60, 150, 250, 400, 600]) { await pg.locator(BACK[c]).first().tap(); await pg.waitForTimeout(1200); const l = pg.locator(LEAGUE[c]).first(), r = await l.boundingBox(), h = await pg.locator(BACK[c]).first().boundingBox(); if (!r) { heard.push('no league mark'); break; }
    await pg.touchscreen.tap(r.x + r.width / 2, r.y + Math.min(r.height / 2, 60)); await pg.waitForTimeout(wait); const at = await pg.evaluate(() => document.querySelector('h1')?.innerText.slice(0, 18)); await pg.touchscreen.tap(h.x + h.width / 2, h.y + h.height / 2); await pg.waitForTimeout(1200); const home = await pg.evaluate((s) => { const e = document.querySelector(s); return e.getAttribute('aria-current') === 'page'; }, BACK[c]); heard.push(`${wait} ms ${home ? 'heard' : 'LOST'}`); }
  console.log(`${c}: until the screen rests: ${out.join(', ')} | second tap after opening a league: ${heard.join(', ')} | errors ${pg.errs.length}`); await pg.context().close();
}
await b.close();
