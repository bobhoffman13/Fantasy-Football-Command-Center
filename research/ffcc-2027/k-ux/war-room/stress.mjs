// What the shared checker does not look at.  node k-ux/war-room/stress.mjs [taps] [sizes] [states] [sleeper] [cpu]      without a word: all five. On a busy machine one width at a time: taps 390
// taps: every scene and every main action, script errors. sizes: phone on its side, small phone in light, text at twice the size, with the shared checker's own measurements.
// states: samples the page was not drawn for. sleeper: the list after "Take all", a reload, and every address. cpu: time of each screen change on the page's own thread at 4x throttling.
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
let pw; const near = createRequire(import.meta.url); try { pw = near('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const url = pathToFileURL(fileURLToPath(new URL('index.html', import.meta.url))).href, V = ['home', 'next', 'team', 'trade', 'draft', 'player', 'lineup'], b = await pw.chromium.launch(), asked = process.argv.slice(2), want = (x) => !asked.length || asked.includes(x);
const AUDIT = `(${readFileSync(new URL('../shared/check.mjs', import.meta.url), 'utf8').match(/const AUDIT = ([\s\S]*?\n\});/)[1]})()`;
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, flat = { ...phone, viewport: { width: 844, height: 390 } }, desk = { viewport: { width: 1280, height: 800 } }, mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
let errors = 0, at = ''; const bad = (e) => { errors++; console.log('ERROR', at, '|', String(e).slice(0, 220)); };
async function page(size, { init, insets } = {}) {
  const c = await b.newContext(size), p = await c.newPage(); p.on('pageerror', bad); p.on('console', (m) => m.type() === 'error' && bad(m.text())); if (init) await p.addInitScript(init);
  if (insets) await (await c.newCDPSession(p)).send('Emulation.setSafeAreaInsetsOverride', { insets }); await p.goto(url); await p.waitForFunction('typeof window.__go === "function"'); await p.waitForTimeout(400);
  return { c, p, go: async (v, ms = 200) => { await p.evaluate((n) => window.__go(n), v); await p.waitForTimeout(ms); } };
}
if (want('taps')) for (const size of [phone, flat, desk].filter((s) => !asked.some(Number) || asked.includes(String(s.viewport.width)))) {
  let taps = 0; const { c, p, go } = await page(size), name = size.viewport.width;
  const visit = async (v) => { at = `${name} ${v}`; await go(v); }, tap = async (s, must = true) => { at += ` > ${s}`; const e = p.locator(s).first(); if (!(await e.count()) || !(await e.isVisible())) { if (must) bad('nothing to tap'); return; } taps++; await e.click({ timeout: 4000 }).catch(bad); await p.waitForTimeout(130); };
  for (const scene of ['scratch', 'draftnight', 'sunday']) { await visit('home'); await tap(`[data-act=scene][data-id=${scene}]`); for (const v of V) await visit(v); }
  await visit('home'); await tap('.dock .btn'); await tap('.entry'); await tap('[data-act=copylist]'); await tap('[data-act=takeback]'); await tap('#toast button'); await tap('.entry'); await tap('[data-act=takeback]'); await tap('[data-act=scene][data-id=scratch]'); await tap('.dock .btn'); for (let k = 1; k <= 4; k++) await tap(`li:nth-child(${k}) .entry`); await tap('[data-act=scene][data-id=sunday]');
  await visit('team'); for (const id of ['age', 'value', 'byes', 'tiers']) await tap(`[data-act=lens][data-id=${id}]`); for (const l of ['syn-r1', 'syn-r2', 'syn-d3']) await tap(`#ledge [data-id=${l}]`); await tap('[data-act=seasons][data-id="5"]'); await tap('#ledge [data-id=syn-d1]'); await tap('.open.want');
  for (const id of ['open', 'stop', 'simple', 'target']) await tap(`#steps [data-id=${id}]`); await p.locator('#limit').fill('30'); await p.locator('#limit').fill('40'); await tap('summary'); await tap('[data-act=copy]');
  await visit('lineup'); await tap('[data-act=spot]'); await tap('[data-act=put]'); await tap('#toast button'); await tap('[data-act=takeline]');
  await visit('draft'); await tap('.pro >> nth=2'); await tap('.pro'); await tap('[data-act=copypick]'); await tap('[data-act=landed]'); await tap('[data-act=play]'); await tap('[data-act=skip]'); await tap('[data-act=copypick]'); await tap('[data-act=landed]'); await tap('[data-act=skip]', false); await tap('[data-act=again]');
  await visit('next'); for (let k = 0; k < 7; k++) { await tap('[data-act=call]', false); if (await p.evaluate(() => document.querySelector('#board').dataset.view) !== 'next') await visit('next'); await tap('.dock .btn', false); } await visit('team'); await tap('.strip[data-act=player]'); await tap('[data-act=back]'); await tap('.lamp:visible'); console.log(`taps at ${name}: ${taps}`); await c.close();
}
if (want('sizes')) for (const [say, width, height, theme, insets] of [['on its side', 844, 390, 'dark', [0, 47, 21, 47]], ['on its side', 844, 390, 'light', [0, 47, 21, 47]], ['small phone', 375, 667, 'light', [0, 0, 0, 0]], ['installed', 390, 844, 'light', [47, 0, 34, 0]], ['text twice the size', 195, 422, 'dark', [0, 0, 0, 0]]]) {
  const { c, p, go } = await page({ ...phone, viewport: { width, height }, colorScheme: theme }, { insets: Object.fromEntries(['top', 'right', 'bottom', 'left'].map((k, i) => [k, insets[i]])) }), seen = [];
  for (const v of V) { at = `${say} ${theme} ${v}`; await go(v, 600); const r = await p.evaluate(AUDIT); for (const k of ['small', 'tap', 'lowContrast']) if (r[k].length) bad(`${k} ${JSON.stringify(r[k]).slice(0, 150)}`); 
    // A phone widens its page to fit what sticks out, so innerWidth says nothing here: measure against the real width.
    const out = await p.evaluate((w) => { const kept = (e) => { for (let n = e.parentElement; n && n.id !== 'board'; n = n.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(n).overflowX)) return true; return false; }; return [...(document.documentElement.scrollWidth > w ? [`page ${document.documentElement.scrollWidth}`] : []), ...[...document.querySelectorAll('#board *')].filter((e) => !e.closest('svg') && e.getBoundingClientRect().right > w + 1 && !kept(e)).map((e) => `${e.className || e.tagName} ${Math.round(e.getBoundingClientRect().right)}`)].slice(0, 4); }, width); if (out.length) bad(`too wide: ${out.join(', ')}`);
    const [free, cut] = await p.evaluate(() => { const d = document.querySelector('.dock'), t = document.querySelector('#bars').getBoundingClientRect(), side = t.left <= 0 && t.right < innerWidth; return [Math.round((d ? d.getBoundingClientRect().top : side ? innerHeight : t.top)), [...document.querySelectorAll('#board .strip .n, #board h1, #board .btn, #board .job span, #board .job b')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent.trim().slice(0, 30))]; }); if (cut.length) bad(`cut: ${[...new Set(cut)].slice(0, 5).join(', ')}`); seen.push(`${v} ${Math.round((100 * (free - insets[0])) / height)}%`); }
  console.log(`${say}, ${width}x${height}, ${theme}: room above the buttons ${seen.join(', ')}`); await c.close();
}
const CASES = {
  'all lineups already right': (D) => { for (const l of D.leagues) { const m = l.matchup; m.current = { ...m.best }; } },
  'long names': (D) => { const P = ['Ono-Ra St. Bramble', 'Marquand Vandel-Scarrington', 'Jarro Smithe-Nigorra', 'Nico Westerbeek-Ikaro', 'Christoph McAllenby Jr.', 'Equinox St. Bramblewood']; Object.values(D.players).forEach((p, i) => { p.name = P[i % P.length]; }); D.draft.prospects.slice(0, 6).forEach((p, i) => { p.name = P[i]; }); },
  'long league names, two alike': (D) => { ['The League of Rather Ordinary Uncles', 'Lanternhill Perpetual SF TEP', 'Lanternhill 2021 Startup Two', 'Copper Yard Redraft', 'Work League'].forEach((n, i) => { D.leagues[i].name = n; }); },
  'lopsided weeks': (D) => D.leagues.forEach((l, i) => { l.matchup.oppProj = [62, 60, 185, 180, 118][i]; }),
  'a projection is missing': (D) => { for (const l of D.leagues) { const s = l.matchup.current.starters[3], r = l.roster.find((x) => x.id === s.id); for (const o of [s, r]) for (const k of ['proj', 'floor', 'ceil', 'sd']) o[k] = null; } },
  'no rankings loaded': (D) => { for (const p of Object.values(D.players)) p.posRank = p.sf = p.oneQb = null; },
  'three leagues': (D) => { D.leagues = D.leagues.slice(0, 3); const on = new Set(D.leagues.map((l) => l.id)); for (const e of D.exposure) e.leagues = e.leagues.filter((x) => on.has(x)); },
};
if (want('states')) for (const [name, fn] of Object.entries(CASES)) {
  at = name; const { c, p, go } = await page({ ...phone, reducedMotion: 'reduce' }, { init: `Object.defineProperty(window, 'FFCC', { configurable: true, set(v) { (${fn})(v); Object.defineProperty(window, 'FFCC', { value: v, writable: true, configurable: true }); } });` }), said = [];
  for (const scene of ['sunday', 'scratch']) { await go('home', 60); await p.locator(`[data-act=scene][data-id=${scene}]`).click(); for (const v of V) { at = `${name}, ${scene}, ${v}`; await go(v, 60); const r = await p.evaluate(() => ({ t: document.querySelector('#board').innerText, h: document.querySelector('#board h1').innerText.replace(/\s+/g, ' '), w: document.documentElement.scrollWidth - innerWidth })); if (/NaN|undefined|null|Infinity/.test(r.t)) bad(`a hole: ${r.t.match(/.{0,30}(NaN|undefined|null|Infinity).{0,20}/)[0]}`); if (r.w > 0) bad(`${r.w} px too wide`); if (v === 'home') said.push(r.h); } }
  console.log(`${name}: "${said.join('", "')}"`); await c.close();
}
if (want('sleeper')) {
  at = 'the way to Sleeper'; const { c, p, go } = await page(phone), rows = () => p.locator('.entry').count(), ticked = () => p.locator('.entry[aria-pressed=true]').count(), is = (a, x, say) => { if (a !== x) bad(`${say}: ${a}, not ${x}`); };
  await p.locator('.dock .btn').first().click(); await p.waitForTimeout(300); const n = await rows(); await p.locator('.entry').first().click(); await p.waitForTimeout(300); await p.reload(); await p.waitForTimeout(500); is(await rows(), n, 'rows after a reload'); is(await ticked(), 1, 'ticks after a reload'); is(await p.locator('#tray [data-id=home] sup').innerText(), String(n - 1), 'open changes on the tab');
  await p.locator('[data-act=takeback]').click(); await p.waitForTimeout(300); is(await rows(), 0, 'rows after taking them back');
  for (const v of V) { await p.goto('about:blank'); await p.goto(`${url}#${v}`); await p.waitForTimeout(250); is(await p.evaluate(() => document.querySelector('#board').dataset.view), v, `#${v} opens`); } await go('trade'); await go('draft'); await p.goBack(); await p.waitForTimeout(250); is(await p.evaluate(() => document.querySelector('#board').dataset.view), 'trade', 'back'); console.log(`the way to Sleeper: ${n} rows, one ticked, still there after a reload; every address opens its screen`); await c.close();
}
if (want('cpu')) for (const wait of [0, 2500]) {
  const all = Object.fromEntries(V.map((v) => [v, []]));
  for (let n = 0; n < 5; n++) {
    const c = await b.newContext(phone), p = await c.newPage(), cdp = await c.newCDPSession(p); await cdp.send('Performance.enable', { timeDomain: 'threadTicks' }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await p.goto(url); await p.waitForFunction('typeof window.__go === "function"'); await p.waitForTimeout(wait);
    const read = async () => { const { metrics } = await cdp.send('Performance.getMetrics'); return ['ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration'].reduce((t, k) => t + 1000 * metrics.find((m) => m.name === k).value, 0); };
    for (const v of V) { const a = await read(); await cdp.send('Runtime.evaluate', { expression: `__go('${v}'); document.body.offsetHeight` }); all[v].push(await read() - a); if (wait) await p.waitForTimeout(200); } await c.close();
  }
  console.log(`CPU ms at 4x, median of 5, ${wait ? 'page settled' : 'right after load'}:`, V.map((v) => `${v} ${mid(all[v]).toFixed(0)}`).join(', '));
}
await b.close(); console.log(`${errors} problems`); process.exit(errors ? 1 : 0);
