// Speed on a phone stand-in: Chromium with the processor slowed down 4 times. Run: node research/ffcc-2027/d-trades/bench-browser.mjs [throttle]   -> results/speed_browser.json
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { makeLeague } from '../shared/js/fixtures.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'), root = new URL('../', import.meta.url), rates = process.argv[2] ? [Number(process.argv[2])] : [1, 4], pack = (k) => { const L = makeLeague(k, { seed: 4 }); return JSON.stringify({ ...L, universe: { players: L.universe.players } }); };
const page0 = '<!doctype html><meta charset="utf-8"><title>bench</title>', server = createServer((q, r) => { const u = q.url.split('?')[0]; if (u === '/') return r.writeHead(200, { 'content-type': 'text/html' }).end(page0); if (u.startsWith('/league/')) return r.writeHead(200, { 'content-type': 'application/json' }).end(pack(u.slice(8))); const f = new URL(`.${u}`, root); if (!f.href.startsWith(root.href) || !existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': u.endsWith('.json') ? 'application/json' : 'text/javascript' }).end(readFileSync(f)); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch({ args: ['--enable-precise-memory-info'] }), out = {};
for (const rate of rates) for (const preset of ['dynastySfTep', 'redraftHalf']) {
  const page = await browser.newPage(); await page.goto(base); const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  out[`${preset}, ${rate} times slower`] = await page.evaluate(async (preset) => {
    const json = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)), [L, aging, picks, mine] = await Promise.all([json(`/league/${preset}`), json('/shared/params/aging.json'), json('/shared/params/picks.json'), json('/d-trades/params.json')]); L.universe.byId = new Map(L.universe.players.map((p) => [p.id, p]));
    const T = await import('/d-trades/trades.mjs'), t = {}, lap = async (k, f) => { const a = performance.now(), r = await f(); t[k] = Math.round(performance.now() - a); await new Promise((ok) => setTimeout(ok, 0)); return r; };
    const D = await lap('set up the league', () => { const d = T.createTradeDesk(L, { me: 1, aging, picks, params: mine?.params }); L.teams.forEach((x) => d.profile(x.rosterId)); return d; }), parts = []; const all = [];
    for (const x of L.teams) if (x.rosterId !== 1) { const a = performance.now(); all.push(...T.findTrades(D, { partners: [x.rosterId], show: 4 })); parts.push(performance.now() - a); await new Promise((ok) => setTimeout(ok, 0)); }
    t['find trades, all partners'] = Math.round(parts.reduce((a, b) => a + b, 0)); t['longest single partner'] = Math.round(Math.max(...parts)); const five = all.sort((a, b) => b.gain - a.gain).slice(0, 5);
    await lap('full check of five', () => T.refine(D, five)); if (five[0]) await lap('one negotiation sheet', () => T.negotiate(D, five[0], { others: all })); await lap('three-team trades', () => T.findCycles(D, { show: 1 })); t.found = all.length; t.heapMB = Math.round(performance.memory.usedJSHeapSize / 1e6); return t;
  }, preset); await page.close();
}
await browser.close(); server.close(); writeFileSync(new URL('./results/speed_browser.json', import.meta.url), JSON.stringify({ _meta: { label: 'SYNTHETIC leagues, wall time in Chromium with DevTools CPU slowdown; the lab machine runs other jobs at the same time, so these are upper values' }, out }, null, 1)); console.log(out);
