// Check 2. The app can only read Sleeper. Eight seconds after the big button, does the screen still tell the owner that Sleeper has not changed?
//   node review/4/lastmile.mjs
import { chromium, CONCEPTS, open, go, hurt } from './lib.mjs';
const FIX = { 'war-room': '.dock .btn', broadcast: '#strap .cap', desk: "[data-do='cover']" }, PICK = { 'war-room': '.dock .btn', broadcast: '#strap .cap', desk: "[data-do='take']" };
const seen = (pg) => pg.evaluate(() => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) { const t = n.textContent.trim(); if (!t) continue; const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(), s = getComputedStyle(n.parentElement); if (b.width > 1 && b.height > 1 && b.bottom > 0 && b.top < innerHeight && s.visibility !== 'hidden' && s.opacity !== '0' && !n.parentElement.closest('.sr,.vh,[hidden]')) out.push(t); } return out.join(' ').replace(/\s+/g, ' '); });
const page = (pg) => pg.evaluate(() => document.querySelector('main').innerText.replace(/\s+/g, ' '));
const line = (t) => (t.match(/[^.]*Sleeper[^.]*\./) || ['(no mention of Sleeper)'])[0].trim();
const b = await chromium.launch();
for (const c of CONCEPTS) {
  const pg = await open(b, c, {}); await hurt(pg, c); const say = await pg.locator(FIX[c]).first().innerText(); await pg.locator(FIX[c]).first().click();
  await pg.waitForTimeout(600); const at1 = line(await seen(pg)); await pg.waitForTimeout(8000); const v = await seen(pg), all = await page(pg);
  console.log(`\n${c}: ruled out, tapped "${say.trim()}"\n  0.6 s, on screen: ${at1}\n  8.6 s, on screen: ${line(v)}\n  8.6 s, anywhere on the page: ${line(all)}\n  headline now: ${(await pg.evaluate(() => document.querySelector('h1').innerText)).replace(/\s+/g, ' ')}\n  first 170 characters: ${v.slice(0, 170)}`);
  // He goes to Sleeper and comes back; iOS often reloads a web app that was in the background.
  await pg.reload(); await pg.waitForFunction('typeof window.__go === "function"'); await pg.waitForTimeout(400); const back = await page(pg); console.log(`  after a reload: ${/enter(ed)? (them |in )|to enter|Planned|Covered/i.test(back) ? 'the open changes are still listed' : 'every decision is forgotten'}; saved by the page: ${await pg.evaluate(() => Object.keys(localStorage).join(', ') || 'nothing')}`); await go(pg, 'draft'); const d = pg.locator(PICK[c]).last(), dt = await d.innerText(); await d.click(); await pg.waitForTimeout(600); const v2 = await seen(pg);
  console.log(`  draft, tapped "${dt.trim()}": ${line(v2)} | toast: ${await pg.evaluate(() => [...document.querySelectorAll('#toast,.toast,#news')].map((e) => e.textContent.trim()).filter(Boolean).join(' / '))}`); await pg.context().close();
}
await b.close();
