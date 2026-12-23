// The repaired app in Chromium: coming back to the foreground, no connection, a slow draft room, a half-updated server.
//   FFCC_COPIES=/tmp/review3 node review/3/browser-check.mjs [name]      data: the app's own synthetic smoke fixtures; players are printed as "starter 2"
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright');
const root = process.env.FFCC_COPIES, only = process.argv[2], TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), D1 = '1100000000000000001';
function serve(pick) { const s = createServer((q, a) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = pick(p.endsWith('/') ? `${p}index.html` : p); if (!f || !existsSync(f)) { a.writeHead(404); a.end(); return; } a.writeHead(200, { 'Content-Type': TYPE[extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); a.end(readFileSync(f)); }); return new Promise((ok) => s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() }))); }
const browser = await chromium.launch();
async function open(version, { clock = true, change = {} } = {}) { // an app that is already connected, with rankings and this week's files
  const fix = join(root, version, 'test/smoke/fixtures'), json = (f) => JSON.parse(readFileSync(join(fix, f), 'utf8')), net = { mode: 'ok', delay: {}, players: json('players.json'), leagues: { 2026: json('leagues-2026.json'), 2027: [{ ...json('leagues-2026.json')[1], league_id: '1200000000000000009', season: '2027', name: 'Next year', previous_league_id: null }] }, asked: [] };
  change.setup?.(net); const server = await serve((p) => join(root, version, p)), ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  if (clock) await ctx.clock.install({ time: new Date('2026-12-17T18:00:00Z') });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, async (route) => {
    const u = new URL(route.request().url()), p = u.pathname.replace(/^\/v1/, ''); net.asked.push(p); if (net.mode === 'down') return route.abort('internetdisconnected'); if (net.mode === 'hang') return; const ok = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) }).catch(() => {});
    if (u.host.includes('fantasycalc')) return ok(json('fantasycalc.json')); let m;
    if ((m = p.match(/^\/user\/\d+\/leagues\/nfl\/(\d+)$/))) { const l = net.leagues[m[1]] || []; await wait(net.delay[m[1]] || 0); return ok(l); }
    if (p === '/state/nfl') return ok({ ...json('state.json'), league_create_season: '2026' }); if (p === '/players/nfl') return ok(net.players); if (/^\/user\/[^/]+$/.test(p)) return ok(json('user.json'));
    if ((m = p.match(/^\/league\/(\d+)\/(rosters|users|drafts|traded_picks)$/))) return ok(existsSync(join(fix, `league-${m[1]}`)) ? json(`league-${m[1]}/${m[2]}.json`) : []);
    if ((m = p.match(/^\/league\/(\d+)\/matchups\/(\d+)$/))) return ok(json(`league-${m[1]}/matchups-${m[2]}.json`)); if ((m = p.match(/^\/draft\/(\d+)$/))) return ok({ ...json(`league-${D1}/drafts.json`)[0], status: 'drafting' }); return ok([]);
  });
  await ctx.addInitScript(() => { if (!localStorage.getItem('ffcc:settings')) localStorage.setItem('ffcc:settings', JSON.stringify({ userId: '900000000000000001', username: 'smoketest', season: '2026' })); });
  const page = await ctx.newPage(); page.setDefaultTimeout(4000); page.on('pageerror', (e) => console.log('   page error:', e.message)); await page.goto(`${server.url}#/home`); await page.locator('.lc-toggle').first().waitFor();
  const text = { rank: readFileSync(join(fix, 'rankings-season.csv'), 'utf8'), flex: readFileSync(join(fix, 'weekly-flex.csv'), 'utf8'), qb: readFileSync(join(fix, 'weekly-qb.csv'), 'utf8') };
  await page.evaluate(async ({ t, id }) => { const s = await import('/js/store.js'), c = await import('/js/lib/csv.js'); const p = await s.addProfile({ name: 'Mine', type: 'dynasty', rows: c.parseRankingsCsv(t.rank).rows }); s.updateMap('assignments', id, p.id); s.updateMap('leagueTypes', id, 'dynasty'); const w = await s.addWeeklySet({ name: 'Week', file: { label: 'FLEX', rows: c.parseWeeklyRankingsCsv(t.flex).rows, week: 15 } }); await s.addWeeklyFile(w.id, { label: 'QB', rows: c.parseWeeklyRankingsCsv(t.qb).rows, week: 15 }); }, { t: text, id: D1 });
  const go = async (h) => { await page.evaluate((x) => { location.hash = x; }, h); await wait(400); }, back = async (time) => { await ctx.clock.fastForward(time); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); }, read = (sel) => page.locator(sel).first().innerText().catch(() => '(nothing)');
  const me = json(`league-${D1}/rosters.json`).find((x) => x.owner_id === '900000000000000001'), who = (t) => me.players.reduce((x, id) => x.replaceAll(net.players[id]?.full_name || '\0', `starter ${me.starters.indexOf(id) + 1 || 'on the bench'}`), t || '').replace(/\s+/g, ' ');
  return { page, net, ctx, go, back, read, me, who, close: async () => { await ctx.close(); server.close(); } };
}
const checks = {
  async 'plan after three days in the background'(v) {
    const a = await open(v, { change: { setup: (n) => { for (const p of Object.values(n.players)) p.injury_status = null; } } }); await a.page.locator('.lc-toggle').first().click(); await a.page.locator('.plan-footer').waitFor(); const rb = a.me.starters[1];
    a.net.players = { ...a.net.players, [rb]: { ...a.net.players[rb], injury_status: 'Out' } }; a.net.asked.length = 0; await a.back(71.5 * 3600e3); await wait(1500);
    const names = async () => (a.who(await a.read('.lc-plan')).includes('starter 2') ? 'names the injured starter' : 'does NOT name the injured starter'), foot = async () => (a.who(await a.read('.plan-footer')).match(/Updated [^.]*\.|NFL data loaded [^(]*|live NFL data/g) || []).join(' / ');
    const o = { 'on return': `${await names()} / ${await foot()}`, 'player list downloaded again': a.net.asked.includes('/players/nfl') }; await a.go('#/tools/draft'); await a.go('#/home'); await wait(500); o['after leaving Home and coming back'] = `${await names()} / ${await foot()}`;
    await a.page.locator('.plan-refresh').first().click(); await wait(1500); o['after Refresh'] = `${await names()} / ${await foot()}`; await a.close(); return o;
  },
  async 'changing the season while the return to the app still waits for Sleeper'(v) {
    const a = await open(v); a.net.delay[2026] = 1500; await a.back('11:00'); await a.go('#/setup'); await a.page.getByPlaceholder('Season').fill('2027'); await a.page.getByRole('button', { name: /^(Connect|Reconnect|Update|Re-?connect.*)$/ }).first().click(); await wait(500);
    const s = () => a.page.evaluate(async () => { const x = (await import('/js/store.js')).getState(); return `season ${x.settings.season}, leagues of ${[...new Set(x.session.leagues.map((l) => l.season))].join() || '(none)'}`; }), o = { 'half a second after Connect': await s() }; await wait(1800); o['two seconds later'] = await s(); await a.close(); return o;
  },
  async 'Refresh without a connection'(v) {
    const o = {}; for (const [k, cut] of [['connection fails', (a) => { a.net.mode = 'down'; }], ['phone says offline', (a) => a.ctx.setOffline(true)]]) { const a = await open(v); await a.page.locator('.lc-toggle').first().click(); await a.page.locator('.plan-footer').waitFor(); await a.go('#/leagues/lineup'); await a.go('#/home'); await cut(a); const before = (await a.read('.lc-plan')).length; await a.page.locator('.plan-refresh').first().click(); await wait(1200); const plan = a.who(await a.read('.lc-plan')); await a.go('#/leagues/lineup'); await wait(600); o[k] = { 'plan before': `${before} characters`, 'plan after Refresh': plan.length > 400 ? `still there (${plan.length} characters)` : plan, 'Lineup page afterwards': a.who(await a.read('.app-content')).slice(0, 150) }; await a.close(); } return o;
  },
  async 'kickers and defenses in a league without those slots'(v) {
    const a = await open(v, { change: { setup: (n) => { n.leagues[2026][0].roster_positions = n.leagues[2026][0].roster_positions.map((s) => (['K', 'DEF'].includes(s) ? 'BN' : s)); for (let i = 1; i <= 20; i++) n.players[`k90${i}`] = { player_id: `k90${i}`, full_name: `Invented Kicker${i}`, position: 'K', fantasy_positions: ['K'], team: 'KC', active: true }; } } }); await a.go('#/leagues/freeagents'); await wait(800); const t = await a.page.locator('.app-content .player-row').allInnerTexts(); await a.close(); return `${t.filter((x) => /Invented Kicker/.test(x)).length} of 20 unranked kickers listed (${t.length} rows)`;
  },
  async 'draft room when Sleeper hangs (time scale 1:10)'(v) {
    if (v === 'base') return 'no such line in today\'s app'; const f = join(root, 'fast'); rmSync(f, { recursive: true, force: true }); cpSync(join(root, 'fixed'), f, { recursive: true }); const edit = (p, x, y) => writeFileSync(join(f, p), readFileSync(join(f, p), 'utf8').replaceAll(x, y)); edit('js/api/sleeper.js', 'timeoutMs = 10000', 'timeoutMs = 1000'); edit('js/api/sleeper.js', 'cacheMs: 60 * 1000', 'cacheMs: 6 * 1000'); edit('js/views/draft.js', 'POLL_MS = 15000', 'POLL_MS = 1500');
    const a = await open('fast', { clock: false }); await a.go('#/leagues/draft'); await a.page.locator('.draft-status').waitFor(); await wait(6500); a.net.mode = 'hang'; const t = Date.now(); let said = null; while (Date.now() - t < 9000 && !said) { if (/No connection/.test(await a.read('.draft-status'))) said = Date.now() - t; await wait(50); } await a.close(); return said ? `says so after ${(said / 100).toFixed(0)} seconds of real time` : 'never says so';
  },
  async 'error screen: start without a connection, then try again'(v) {
    const a = await open(v), o = {}, screen = async () => a.who(await a.read('.app-content')).slice(0, 130); a.net.mode = 'down'; await a.page.reload(); await wait(1500); o['start without a connection'] = await screen();
    a.net.mode = 'ok'; const again = a.page.getByRole('button', { name: /retry|again/i }).first(); if (await again.count()) await again.click(); await wait(1200); o['after trying again'] = await screen();
    await a.close(); return o;
  },
  async 'one file is still the old one while a new version is being saved'(v) {
    if (v === 'base') return 'network first: the next launch with a connection repairs itself'; const two = join(root, 'two'); rmSync(two, { recursive: true, force: true }); cpSync(join(root, 'fixed'), two, { recursive: true }); for (const f of ['js/lib/format.js', 'js/views/home.js']) writeFileSync(join(two, f), readFileSync(join(two, f), 'utf8') + '\nexport const RELEASE = 2;\n');
    const sw = readFileSync(join(two, 'sw.js'), 'utf8'), files = [...sw.match(/const FILES = \[([^\]]*)\]/)[1].matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter(Boolean), h = createHash('sha256'); for (const f of files) h.update(readFileSync(join(two, f))); const want = h.digest('hex').slice(0, 12); writeFileSync(join(two, 'sw.js'), sw.replace(/VERSION = '[^']*'/, `VERSION = '${want}'`));
    let live = 'fixed', stale = true; const server = await serve((p) => join(root, live === 'two' && stale && p === '/js/lib/format.js' ? 'fixed' : live, p)), ctx = await browser.newContext(); await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); let page = await ctx.newPage(); await page.goto(server.url); await page.evaluate(() => navigator.serviceWorker.ready); await wait(800);
    live = 'two'; await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); }); await wait(1500); await page.close(); stale = false; const o = {}; // the server is complete from here on
    for (const n of ['first launch', 'second launch', 'third launch']) { page = await ctx.newPage(); await page.goto(server.url); await wait(700); o[n] = await page.evaluate(async () => { const rel = async (f) => (/RELEASE = 2/.test(await (await fetch(f)).text()) ? 'new' : 'OLD'); return `home.js ${await rel('/js/views/home.js')}, format.js ${await rel('/js/lib/format.js')}, saved as ${(await caches.keys()).join()}`; }); await page.close(); } await ctx.close(); server.close(); return o;
  },
};
for (const [name, f] of Object.entries(checks)) { if (only && !name.includes(only)) continue; console.log(`\n## ${name}`); for (const v of ['base', 'fixed']) { try { console.log(`  ${v.padEnd(5)}: ${JSON.stringify(await f(v), null, 1).replace(/\n\s*/g, ' ')}`); } catch (e) { console.log(`  ${v.padEnd(5)}: check failed: ${e.message.split('\n')[0]}`); } } }
await Promise.race([browser.close(), wait(2000)]); process.exit(0);
