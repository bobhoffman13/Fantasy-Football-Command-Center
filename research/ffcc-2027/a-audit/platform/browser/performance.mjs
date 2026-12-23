// How long the owner waits: five leagues, a synthetic player database of real size (11,000 players, 5 MB), processor slowed 4 and 6 times.
//   node research/ffcc-2027/a-audit/platform/browser/performance.mjs [repeats]     writes results/performance.json (about 4 minutes)
import { readFileSync } from 'node:fs';
import { openLab, save, bigPlayers, LEAGUES, ROOT } from './lab.mjs';

const REPEATS = Number(process.argv[2]) || 3;
// The middle value; the raw spread is saved too, because other programs on the test machine add noise.
const sorted = (xs) => xs.filter((x) => x != null).sort((a, b) => a - b);
const median = (xs) => { const s = sorted(xs); return s.length ? Math.round(s[Math.floor(s.length / 2)]) : null; };
const range = (xs) => { const s = sorted(xs); return [Math.round(s[0]), Math.round(s.at(-1))]; };
const watch = () => { window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); };
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 60000, polling: 'raf' }).then(() => page.evaluate(() => performance.now()));
const long = (page, from = 0) => page.evaluate((f) => { const l = window.__long.filter(([s]) => s >= f).map(([, d]) => d); return { total: l.reduce((a, b) => a + b, 0), max: Math.max(0, ...l) }; }, from);
// Loading blocks gone and something on the screen.
const ready = () => document.querySelector('.app-content')?.hasChildNodes() && !document.querySelector('.app-content .loading');

async function run(mb, rates) {
  const lab = await openLab({ leagues: 5, players: bigPlayers({ mb }) });
  const page = await lab.phone();
  await page.addInitScript(watch);
  await lab.seed(page);
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); return (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1048576; };
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  const work = async () => (await cdp.send('Performance.getMetrics')).metrics.find((x) => x.name === 'TaskDuration').value * 1000; // processor time: other programs on the machine do not count
  await until(page, () => window.__long !== undefined); await page.waitForTimeout(1500); // database saved on the phone
  const out = {};
  for (const rate of rates) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const m = {}; const add = (k, v) => (m[k] ||= []).push(v);
    for (let i = 0; i < REPEATS; i++) {
      await page.goto(`${lab.base}#/home`); await page.reload({ waitUntil: 'commit' });
      add('home_first_content_ms', await until(page, () => document.querySelector('.app-content .view')));
      add('home_complete_ms', await until(page, () => document.querySelectorAll('.lc-stats').length === 5));
      await page.waitForTimeout(400 * rate); const boot = await long(page); add('start_blocked_total_ms', boot.total); add('start_longest_block_ms', boot.max);
      const step = async (name, act, arg) => { const w = await work(); const t = await page.evaluate(() => performance.now()); await page.evaluate(act, arg); await page.waitForTimeout(30); const e = await until(page, ready); await page.waitForTimeout(60 * rate); const l = await long(page, t); add(`${name}_ms`, e - t); add(`${name}_longest_block_ms`, l.max); add(`${name}_work_ms`, (await work()) - w); };
      await step('open_first_action_plan', () => document.querySelector('.lc-toggle').click());
      await step('open_all_five_action_plans', () => document.querySelectorAll('.lc-toggle[aria-expanded=false]').forEach((b) => b.click()));
      for (const s of ['lineup', 'freeagents', 'tradefinder', 'rosterrank', 'targets', 'draft']) await step(`open_${s}`, (h) => { location.hash = `#/leagues/${h}`; }, s);
      await step('switch_league_on_lineup', async (id) => { location.hash = '#/leagues/lineup'; (await import('/js/store.js')).setGlobalLeague(id); }, LEAGUES[1 + (i % 4)]);
      await step('open_playoff_race_after_the_season', () => { location.hash = '#/tools/playoff'; });
      await page.evaluate(async (id) => (await import('/js/store.js')).setGlobalLeague(id), LEAGUES[0]);
    }
    out[`cpu_${rate}x`] = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, median(v)]));
    out[`cpu_${rate}x_lowest_and_highest`] = Object.fromEntries(Object.entries(m).filter(([k]) => /home|first_action|all_five/.test(k)).map(([k, v]) => [k, range(v)]));
    { // Mid-season (week 8, seven weeks to play), so the race really has to be simulated 10,000 times.
lab.api.body = (p) => {
        if (p === '/state/nfl') return JSON.stringify({ week: 8, leg: 8, display_week: 8, season_type: 'regular', season: '2026', league_season: '2026', previous_season: '2025', league_create_season: '2027', season_has_scores: true });
        const fixture = (name) => JSON.parse(readFileSync(`${ROOT}test/smoke/fixtures/league-${LEAGUES[0]}/${name}.json`, 'utf8'));
        if (p === `/league/${LEAGUES[0]}/rosters`) return JSON.stringify(fixture('rosters').map((r, i) => ({ ...r, settings: { ...r.settings, wins: 2 + (i % 4), losses: 5 - (i % 4), ties: 0, fpts: Math.round(r.settings.fpts / 2) } }))); // seven games played
        const m = p.match(/^\/league\/(\d+)\/matchups\/(\d+)$/);
        if (!m || m[1] !== LEAGUES[0] || Number(m[2]) < 8) return null; // from week 8 on: pairings without points
        return JSON.stringify(fixture(`matchups-${m[2]}`).map((e) => ({ ...e, points: 0, starters_points: null, players_points: null })));
      };
      const all = [], block = [], busy = [];
      for (let i = 0; i < REPEATS; i++) {
        await page.goto(`${lab.base}#/home`); await page.reload(); await until(page, () => document.querySelectorAll('.lc-stats').length === 5); await page.waitForTimeout(300);
        const w = await work(); const t = await page.evaluate(() => performance.now()); await page.evaluate(() => { location.hash = '#/tools/playoff'; }); await page.waitForTimeout(30);
        all.push(await until(page, () => !document.querySelector('.app-content .loading') && /simulated seasons/.test(document.querySelector('.app-content').textContent)) - t);
        await page.waitForTimeout(60 * rate); block.push((await long(page, t)).max); busy.push((await work()) - w);
      }
      lab.api.body = () => null;
      Object.assign(out[`cpu_${rate}x`], { open_playoff_race_in_week_8_with_10000_simulated_seasons_ms: median(all), open_playoff_race_in_week_8_longest_block_ms: median(block), open_playoff_race_in_week_8_work_ms: median(busy) });
    }
    if (rate === 4) { // Which functions take the time when the first action plan opens?
      await page.goto(`${lab.base}#/home`); await page.reload(); await until(page, () => document.querySelectorAll('.lc-stats').length === 5); await page.waitForTimeout(300);
      await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start');
      await page.evaluate(() => document.querySelector('.lc-toggle').click()); await page.waitForTimeout(30); await until(page, ready);
      const { profile } = await cdp.send('Profiler.stop');
      const self = {}, node = new Map(profile.nodes.map((n) => [n.id, n]));
      profile.samples.forEach((id, i) => { const c = node.get(id).callFrame; const k = c.url ? `${c.functionName || 'anonymous'} (${c.url.split('/js/')[1] || c.url.split('/').pop()})` : c.functionName; self[k] = (self[k] || 0) + (profile.timeDeltas[i] || 0) / 1000; });
      const busy = Object.entries(self).filter(([k]) => k !== '(idle)'), sum = busy.reduce((a, [, v]) => a + v, 0);
      out.where_the_time_goes_when_the_first_plan_opens_4x = { busy_ms: Math.round(sum), share: Object.fromEntries(busy.sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, +(v / sum).toFixed(2)])) };
    }
    // Where the time goes, one step at a time, with the app's own functions.
    const parts = {}; for (let i = 0; i < REPEATS; i++) for (const [k, v] of Object.entries(await page.evaluate(async () => {
      const [idb, match, store, sim] = await Promise.all(['/js/lib/idb.js', '/js/lib/match.js', '/js/store.js', '/js/api/sleeper.js'].map((p) => import(p)));
      const time = async (f) => { const t = performance.now(); const r = await f(); return [performance.now() - t, r]; };
      const [read, rec] = await time(() => idb.idbGet('playerCache')); const text = JSON.stringify(rec.data);
      const [parse] = await time(() => JSON.parse(text)); const [index] = await time(() => match.buildPlayerIndex(rec.data));
      const rows = store.getProfiles()[0].rows; const [lookup] = await time(() => match.buildRankingLookup(rows, rec.data)); void sim;
      return { read_player_database_from_phone_ms: read, parse_downloaded_database_ms: parse, build_name_index_ms: index, match_one_ranking_file_ms: lookup };
    }))) (parts[k] ||= []).push(v);
    Object.assign(out[`cpu_${rate}x`], Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, median(v)])));
    console.log(`${mb} MB, cpu ${rate}x`, JSON.stringify(out[`cpu_${rate}x`]), JSON.stringify(out.where_the_time_goes_when_the_first_plan_opens_4x || ''));
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  out.memory_mb = { after_all_screens: Math.round(await heap()) };
  await page.goto(`${lab.base}#/home`); await page.reload(); await until(page, () => document.querySelectorAll('.lc-stats').length === 5); await page.waitForTimeout(500);
  out.memory_mb.home_only = Math.round(await heap());
  out.requests_per_start = await (async () => { lab.api.seen.length = 0; await page.reload(); await until(page, () => document.querySelectorAll('.lc-stats').length === 5); await page.waitForTimeout(500); return lab.api.seen.length; })();
  await lab.close();
  return out;
}
const result = { player_database_5mb: await run(5, [1, 4, 6]), player_database_13mb: await run(13, [4]) };
save('performance.json', result, { repeats: `${REPEATS}, medians; lowest and highest saved for the main ones`, network: 'local, so these are processor times only; see offline.json for a weak signal', work_ms: 'processor time of the page, not disturbed by other programs; the other times are', caveat: 'A slowed cloud processor is a stand-in for a phone, not a phone. The 13 MB run shows what happens if today\'s real file is larger than the documented 5 MB.' });
