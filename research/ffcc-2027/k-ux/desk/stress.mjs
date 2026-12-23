// Random taps and speed for the Desk concept. Run: node k-ux/desk/stress.mjs k-ux/desk/index.html [seed]
// 1. 330 random taps each at 375, 390, 1024 and 1280: no script error, no sideways overflow, no empty headline, no "undefined" on the page.
// 2. First visit of every screen at 4x CPU throttling, 8 loads: median and worst main-thread time to finished layout. Same for the slider and the
//    pick chips. Main-thread time, not the clock on the wall, so that other work on the machine does not count; the cost of asking (an empty call,
//    about 20 ms) is taken off.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

let pw; const req = createRequire(import.meta.url);
try { pw = req('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const url = pathToFileURL(process.argv[2]).href, SCREENS = ['home', 'next', 'team', 'trade', 'draft', 'player', 'lineup'];
let seed = +(process.argv[3] || 7); const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const browser = await pw.chromium.launch(), result = { taps: {}, problems: [], ms4x: {} };
const stat = (v) => { const s = v.slice().sort((a, b) => a - b); return { median: +s[s.length >> 1].toFixed(1), worst: +s.at(-1).toFixed(1) }; };

for (const [width, height] of [[375, 667], [390, 844], [1024, 768], [1280, 900]]) {
  const page = await (await browser.newContext({ viewport: { width, height }, hasTouch: width < 900 })).newPage();
  page.on('pageerror', (e) => result.problems.push(`${width}: ${String(e).slice(0, 160)}`));
  await page.goto(url); await page.waitForTimeout(300);
  for (let i = 0; i < 330; i++) {
    const bad = await page.evaluate((x) => {
      const all = [...document.querySelectorAll('#app [data-do], #app [data-go], #app summary, #app .man, #w')].filter((e) => e.getClientRects().length), e = all[Math.floor(x * all.length)];
      if (e.id === 'w') { e.value = Math.floor(x * 1000) % 101; e.dispatchEvent(new Event('input', { bubbles: true })); }
      else if (e.classList.contains('man')) { const q = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: q.x + 12, clientY: q.y + 12 })); }
      else e.click();
      const text = document.querySelector('#app').textContent, wide = document.documentElement.scrollWidth > innerWidth + 1, junk = /undefined|NaN|null|\[object/.test(text), blank = !document.querySelector('.say').textContent.trim();
      return wide || junk || blank ? `${document.documentElement.dataset.screen}${wide ? ' too wide' : ''}${junk ? ' junk text' : ''}${blank ? ' no headline' : ''}` : '';
    }, rnd());
    if (bad) result.problems.push(`${width} tap ${i}: ${bad}`);
    if (i % 25 === 0) await page.waitForTimeout(80);
  }
  result.taps[width] = 330; await page.close();
}

const ms = Object.fromEntries([...SCREENS, 'slider', 'picks', 'empty call'].map((k) => [k, []]));
for (let load = 0; load < 8; load++) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), page = await context.newPage();
  await page.goto(url); await page.waitForTimeout(500);
  const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000;
  const time = async (k, f, arg, rest) => { const a = await busy(); await page.evaluate(f, arg); ms[k].push(await busy() - a); await page.waitForTimeout(rest); };
  const open = (s) => { window.__go(s); document.body.offsetHeight; }, slide = (v) => { const w = document.querySelector('#w'); w.value = v; w.dispatchEvent(new Event('input', { bubbles: true })); document.body.offsetHeight; }, pick = (k) => { document.querySelector(`[data-do="pk:${k}"]`).click(); document.body.offsetHeight; };
  for (let i = 0; i < 4; i++) await time('empty call', () => 1, null, 100);
  for (const s of [...SCREENS.slice(1), 'home']) await time(s, open, s, 500);
  await page.evaluate(open, 'trade'); await page.waitForTimeout(500);
  for (const v of [0, 25, 50, 75, 100]) await time('slider', slide, v, 400);
  for (const k of ['2028-3', '2029-2', '2028-1', '2028-3']) await time('picks', pick, k, 400);
  await context.close();
}
const empty = stat(ms['empty call']).median; for (const k in ms) result.ms4x[k] = stat(k === 'empty call' ? ms[k] : ms[k].map((x) => Math.max(0, x - empty)));
console.log(JSON.stringify(result, null, 1)); await browser.close(); process.exit(result.problems.length ? 1 : 0);
