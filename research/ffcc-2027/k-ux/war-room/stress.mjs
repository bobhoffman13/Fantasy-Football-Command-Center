// Two checks the shared one does not make.  node research/ffcc-2027/k-ux/war-room/stress.mjs
// 1. Taps through every scene and every main action at phone and desktop width and reports script errors.
// 2. CPU time of each screen change (script, style and layout) on the page's own thread at 4x throttling. Other work on the machine does not count.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
let pw; const near = createRequire(import.meta.url); try { pw = near('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const url = pathToFileURL(fileURLToPath(new URL('index.html', import.meta.url))).href, V = ['home', 'next', 'team', 'trade', 'draft', 'player', 'lineup'], b = await pw.chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, desk = { viewport: { width: 1280, height: 800 } }, mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
let errors = 0, taps = 0;
for (const size of [phone, desk]) {
  const c = await b.newContext(size), p = await c.newPage(); let at = 'load'; const bad = (e) => { errors++; console.log('ERROR', size.viewport.width, at, String(e).slice(0, 200)); };
  p.on('pageerror', bad); p.on('console', (m) => m.type() === 'error' && bad(m.text())); await p.goto(url); await p.waitForTimeout(600);
  const go = async (v) => { at = v; await p.evaluate((n) => window.__go(n), v); await p.waitForTimeout(250); };
  const tap = async (s) => { at += ` > ${s}`; const e = p.locator(s).first(); if (!(await e.count()) || !(await e.isVisible()) || (await e.isDisabled())) return; taps++; await e.click({ timeout: 4000 }).catch(bad); await p.waitForTimeout(300); };
  for (const scene of ['sunday', 'scratch', 'draftnight', 'sunday']) { await go('home'); await tap(`[data-act=scene][data-id=${scene}]`); for (const v of V) await go(v); }
  await go('team'); for (const id of ['age', 'value', 'byes', 'tiers']) await tap(`[data-act=lens][data-id=${id}]`); for (const l of ['syn-d1', 'syn-d3', 'syn-r1', 'syn-r2']) await tap(`#ledge [data-id=${l}]`);
  await go('lineup'); await tap('[data-act=spot]'); await tap('[data-act=put]'); await tap('#toast button');
  await go('trade'); for (const id of ['alone', 'first', 'second']) await tap(`#steps [data-id=${id}]`); await tap('summary'); await tap('[data-act=pickon][data-side=get]'); await tap('[data-act=pickoff]'); await tap('[data-act=copy]');
  await go('draft'); await tap('.dock .three .pro >> nth=1'); for (let k = 0; k < 4; k++) { await tap('.dock .btn'); await p.waitForTimeout(1300); await tap('[data-act=play]'); await tap('[data-act=skip]'); } await tap('[data-act=again]');
  await go('home'); await tap('.dock .btn'); await tap('[data-act=entered]'); await tap('[data-act=allin]'); await tap('#toast button'); await go('next'); for (let k = 0; k < 9; k++) await tap('.dock .btn'); await tap('.lamp:visible'); await c.close();
}
console.log(`${taps} taps, ${errors} script errors`);
for (const wait of [0, 2500]) {
  const all = Object.fromEntries(V.map((v) => [v, []]));
  for (let n = 0; n < 7; n++) {
    const c = await b.newContext(phone), p = await c.newPage(), cdp = await c.newCDPSession(p); await cdp.send('Performance.enable', { timeDomain: 'threadTicks' }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await p.goto(url); await p.waitForFunction('typeof window.__go === "function"'); await p.waitForTimeout(wait);
    const read = async () => { const { metrics } = await cdp.send('Performance.getMetrics'); return ['ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration'].reduce((t, k) => t + 1000 * metrics.find((m) => m.name === k).value, 0); };
    for (const v of V) { const a = await read(); await cdp.send('Runtime.evaluate', { expression: `__go('${v}'); document.body.offsetHeight` }); all[v].push(await read() - a); if (wait) await p.waitForTimeout(250); }
    await c.close();
  }
  console.log(`CPU ms at 4x, median of 7, ${wait ? 'page settled' : 'right after load'}:`, V.map((v) => `${v} ${mid(all[v]).toFixed(0)}`).join(', '));
}
await b.close(); process.exit(errors ? 1 : 0);
