// Phone performance with five leagues and an 11,400-player database (synthetic, ~13.6 MB JSON).
// CPU numbers are main-thread CPU seconds (CDP Performance, timeDomain threadTicks), so other
// jobs on this shared 2-core machine do not inflate them. "x4" runs use CDP CPU throttling.
import { writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, dirname, resolve } from 'node:path';
import { buildWorld, leagueId } from '../lib/world.mjs';
import * as H from '../lib/harness.mjs';

const REPEAT = Number(process.env.REPEAT || 3);
const med = (a) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.floor(s.length / 2)] * 10) / 10; };
const out = { _meta: { label: 'SYNTHETIC', date: '2026-12-22', machine: 'shared 2-core VM, Chrome for Testing 159, headless; not an iPhone', payload: 'player payload size is ASSUMED: 11,424 players x ~1.2 KB, built from the documented field list; the live size could not be checked offline' } };

// --- 1. what has to be downloaded to start -------------------------------------------------
{
  const files = new Map(); let depth = 0;
  const walk = (file, d) => {
    depth = Math.max(depth, d);
    if (files.has(file) && files.get(file).d <= d) return;
    const src = readFileSync(file, 'utf8'); files.set(file, { d, bytes: Buffer.byteLength(src), gz: gzipSync(src).length });
    for (const m of src.matchAll(/^(?:import|export)[^'"\n]*?(?:from\s*)?['"](\.[^'"]+)['"]/gm)) walk(resolve(dirname(file), m[1]), d + 1);
  };
  walk(join(H.ROOT, 'js/main.js'), 1);
  const maxLevel = Math.max(...[...files.values()].map((f) => f.d));
  const css = readFileSync(join(H.ROOT, 'css/styles.css')), html = readFileSync(join(H.ROOT, 'index.html'));
  out.shell = { js_modules: files.size, js_kb: Math.round([...files.values()].reduce((a, f) => a + f.bytes, 0) / 1024), js_kb_gzip: Math.round([...files.values()].reduce((a, f) => a + f.gz, 0) / 1024), css_kb: Math.round(css.length / 1024), css_kb_gzip: Math.round(gzipSync(css).length / 1024), html_bytes: html.length, module_levels_fetched_one_after_another: maxLevel, modulepreload_hints: (html.toString().match(/modulepreload/g) || []).length };
}

// --- 2. the player database -----------------------------------------------------------------
const world = buildWorld({ week: 15, fillers: 11000 });
const raw = JSON.stringify(world.players);
const USED = ['first_name', 'last_name', 'full_name', 'position', 'fantasy_positions', 'team', 'age', 'bye_week', 'injury_status', 'depth_chart_position', 'depth_chart_order', 'years_exp', 'status', 'active'];
const FANTASY = new Set(['QB', 'RB', 'WR', 'TE', 'K', 'DEF']);
const trimmed = Object.fromEntries(Object.entries(world.players).filter(([, p]) => p.fantasy_positions.some((x) => FANTASY.has(x))).map(([id, p]) => [id, Object.fromEntries(USED.filter((k) => p[k] != null).map((k) => [k, p[k]]))]));
const trimmedAll = Object.fromEntries(Object.entries(world.players).map(([id, p]) => [id, Object.fromEntries(USED.filter((k) => p[k] != null).map((k) => [k, p[k]]))]));
out.players_payload = { players: Object.keys(world.players).length, json_mb: +(raw.length / 1e6).toFixed(2), gzip_mb_synthetic: +(gzipSync(raw).length / 1e6).toFixed(2), only_fields_the_app_reads_mb: +(JSON.stringify(trimmedAll).length / 1e6).toFixed(2), same_and_only_fantasy_positions_mb: +(JSON.stringify(trimmed).length / 1e6).toFixed(2) };

async function cpu(cdp, fn) {
  const get = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const a = await get(); const t = Date.now(); const v = await fn(); const wall = Date.now() - t; const b = await get();
  return { v, wall, task: (b.TaskDuration - a.TaskDuration) * 1000, script: (b.ScriptDuration - a.ScriptDuration) * 1000, layout: (b.LayoutDuration - a.LayoutDuration + b.RecalcStyleDuration - a.RecalcStyleDuration) * 1000 };
}

for (const rate of [1, 4]) {
  await H.withApp({ world, seed: { files: ['flex', 'qb', 'k', 'dst'] }, boot: false }, async ({ page, ctx, app, api }) => {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
    await page.goto(app.base); await H.settled(page);
    await page.evaluate(async () => (await import('/js/api/sleeper.js')).getPlayers());
    await page.waitForTimeout(1500);
    if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const key = `cpu_x${rate}`;
    const step = async (name, fn, n = REPEAT) => { const r = []; for (let i = 0; i < n; i++) r.push(await cpu(cdp, fn)); (out[key] ||= {})[name] = { main_thread_cpu_ms: med(r.map((x) => x.task)), wall_ms: med(r.map((x) => x.wall)) }; return r; };
    await step('JSON.parse of the full player payload', () => page.evaluate(async () => { const t = await (await fetch('https://api.sleeper.app/v1/players/nfl')).text(); const a = performance.now(); JSON.parse(t); window.__p = performance.now() - a; return window.__p; }));
    await step('idbSet of the player cache (structured clone + write)', () => page.evaluate(async () => { const s = await import('/js/api/sleeper.js'); const { idbSet } = await import('/js/lib/idb.js'); await idbSet('playerCache', { data: s.getCachedPlayersSync(), fetchedAt: Date.now() }); }));
    await step('idbGet of the player cache (every launch)', () => page.evaluate(async () => { const { idbGet } = await import('/js/lib/idb.js'); await idbGet('playerCache'); }));
    await page.evaluate(async (t) => { const { idbSet } = await import('/js/lib/idb.js'); await idbSet('trimmedCache', { data: t, fetchedAt: 1 }); }, trimmedAll);
    await step('idbGet if only the fields the app reads were stored', () => page.evaluate(async () => { const { idbGet } = await import('/js/lib/idb.js'); await idbGet('trimmedCache'); }));
    await step('buildPlayerIndex (once per ranking list and per TE-premium variant)', () => page.evaluate(async () => { const m = await import('/js/lib/match.js'); const s = await import('/js/api/sleeper.js'); m.buildPlayerIndex(s.getCachedPlayersSync()); }));
    await step('matching 360 ranking rows once the index exists', () => page.evaluate(async () => { const m = await import('/js/lib/match.js'); const s = await import('/js/api/sleeper.js'); const st = await import('/js/store.js'); window.__ix ||= m.buildPlayerIndex(s.getCachedPlayersSync()); for (const r of st.getProfiles()[0].rows) m.matchName(r, window.__ix); }));
  });
}

// --- 3. screens: requests, time and work for five leagues --------------------------------------
for (const rate of [1, 4]) {
  await H.withApp({ world, seed: { files: ['flex', 'qb', 'k', 'dst'] }, boot: false }, async ({ page, ctx, app, api }) => {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
    if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await page.addInitScript(() => { window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true }); });
    const rows = {}; let mark = api.log.length;
    const take = async (name, fn) => {
      await page.evaluate(() => { window.__long = []; }).catch(() => {});
      mark = api.log.length; const r = await cpu(cdp, fn);
      const ap = api.log.slice(mark).map((x) => x.path);
      rows[name] = { requests: ap.length, main_thread_cpu_ms: Math.round(r.task), layout_style_ms: Math.round(r.layout), wall_ms: r.wall, longest_task_ms: await page.evaluate(() => Math.max(0, ...window.__long)), dom_nodes: await page.evaluate(() => document.querySelectorAll('*').length) };
    };
    await take('launch to Home with standings (cold, player file downloaded)', async () => { await page.goto(app.base); await H.settled(page, 60000); });
    await take('open plan, league 1 (waits for the player file)', async () => { await page.locator('.lc-toggle').nth(0).click(); await H.settled(page, 60000); });
    for (let i = 1; i < 5; i++) await take(`open plan, league ${i + 1}`, async () => { await page.locator('.lc-toggle').nth(i).click(); await H.settled(page, 60000); });
    await take('tap a plan button ("Open lineup"): all open plans are rebuilt before the jump', async () => { await page.evaluate(async (id) => (await import('/js/store.js')).setGlobalLeague(id), leagueId(1)); await H.settled(page); });
    for (const v of ['lineup', 'matchup', 'freeagents', 'rosterrank', 'tradefinder', 'draft', 'targets', 'transactions']) await take(`Leagues > ${v}`, () => H.go(page, `leagues/${v}`));
    for (let i = 0; i < 5; i++) { await page.evaluate(async (id) => (await import('/js/store.js')).updateMap('lastLeagueByView', 'playoff', id), leagueId(i)); await H.go(page, 'home'); await take(`Tools > Playoff Race, league ${i + 1}`, () => H.go(page, 'tools/playoff')); }
    await take('Setup', () => H.go(page, 'setup'));
    await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.collectGarbage');
    rows.heap_after_all_screens_mb = Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6);
    out[`screens_x${rate}`] = rows;
    // warm launch: same day, player cache in IndexedDB
    const warm = []; for (let i = 0; i < REPEAT; i++) { const m = api.log.length; const r = await cpu(cdp, async () => { await page.goto(app.base); await H.settled(page, 60000); await page.locator('.lc-toggle').nth(0).click().catch(() => {}); await H.settled(page, 60000); }); warm.push({ ...r, req: api.log.length - m }); }
    out[`warm_launch_and_first_plan_x${rate}`] = { requests: warm[0].req, main_thread_cpu_ms: med(warm.map((x) => x.task)), wall_ms: med(warm.map((x) => x.wall)) };
  });
}
console.log(JSON.stringify(out, null, 1));
writeFileSync(new URL('../performance.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
