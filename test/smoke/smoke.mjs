// Browser smoke test: opens every screen at phone size against recorded, synthetic API
// data (test/smoke/fixtures, built by make-fixtures.mjs) — never the live Sleeper API.
// Fails on any page error, console error, crash screen, error box, endless spinner,
// or API call the fixtures don't cover.
//
//   npm run test:smoke                    (needs `npm ci` once; heavy: starts Chromium)
//   SMOKE_SHOTS=/some/dir npm run test:smoke   also saves a screenshot per screen
//
// Deliberately not named *.test.mjs: `node --test "test/**/*.test.mjs"` stays light.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIX = join(ROOT, 'test', 'smoke', 'fixtures');
const SHOTS = process.env.SMOKE_SHOTS || '';
const LEAGUE_IDS = ['1100000000000000001', '1100000000000000002'];
const LEAGUE_VIEWS = ['lineup', 'matchup', 'freeagents', 'rosterrank', 'tradefinder', 'draft', 'targets', 'transactions'];
const OTHER_ROUTES = ['home', 'commish/messages', 'commish/dues', 'tools/playoff', 'tools/draft', 'setup'];

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function startServer() {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = join(ROOT, path.endsWith('/') ? path + 'index.html' : path);
    if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// Sleeper API path -> fixture file (relative to FIX), or null when not covered.
function sleeperFixture(path) {
  const p = path.replace(/^\/v1/, '');
  let m;
  if (p === '/state/nfl') return 'state.json';
  if (p === '/players/nfl') return 'players.json';
  if (/^\/user\/[^/]+$/.test(p)) return 'user.json';
  if ((m = p.match(/^\/user\/\d+\/leagues\/nfl\/(\d{4})$/))) return `leagues-${m[1]}.json`;
  if ((m = p.match(/^\/league\/(\d+)\/(rosters|users|drafts|traded_picks)$/))) return `league-${m[1]}/${m[2]}.json`;
  if ((m = p.match(/^\/league\/(\d+)\/matchups\/(\d+)$/))) return `league-${m[1]}/matchups-${m[2]}.json`;
  if ((m = p.match(/^\/league\/(\d+)\/transactions\/\d+$/))) return `league-${m[1]}/transactions.json`;
  if ((m = p.match(/^\/draft\/(\d+)$/))) return `draft:${m[1]}`;
  if (/^\/draft\/\d+\/(picks|traded_picks)$/.test(p)) return 'EMPTY_ARRAY';
  return null;
}

async function fulfillJson(route, data) {
  await route.fulfill({ status: 200, contentType: 'application/json', body: typeof data === 'string' ? data : JSON.stringify(data) });
}

test('every screen renders at phone size against fixture data', { timeout: 240_000 }, async () => {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const problems = [];
  let page = null;
  if (SHOTS) await mkdir(SHOTS, { recursive: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1,
      serviceWorkers: 'block', // let page.route see every request
    });

    // Registered FIRST: Playwright tries the most recently added route first, so the
    // specific API routes below take precedence and this only catches the rest.
    // Anything else off-site: block and report, so the test never depends on the internet.
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, async (route) => {
      problems.push(`unexpected external request: ${route.request().url()}`);
      return route.abort();
    });

    await context.route('https://api.sleeper.app/**', async (route) => {
      const url = new URL(route.request().url());
      const fx = sleeperFixture(url.pathname);
      if (fx === 'EMPTY_ARRAY') return fulfillJson(route, []);
      if (fx && fx.startsWith('draft:')) {
        const id = fx.slice(6);
        for (const lid of LEAGUE_IDS) {
          const drafts = JSON.parse(await readFile(join(FIX, `league-${lid}`, 'drafts.json'), 'utf8'));
          const d = drafts.find((x) => x.draft_id === id);
          if (d) return fulfillJson(route, d);
        }
      }
      if (fx && existsSync(join(FIX, fx))) return fulfillJson(route, await readFile(join(FIX, fx), 'utf8'));
      problems.push(`unmapped Sleeper call: ${url.pathname}`);
      return route.fulfill({ status: 404, body: '' });
    });
    // Sleeper's weekly games list (kick-offs): invented games, half finished and half far in the future.
    await context.route('https://api.sleeper.com/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/scores/nfl/regular/2026/15') return fulfillJson(route, await readFile(join(FIX, 'scores-regular-2026-15.json'), 'utf8'));
      problems.push(`unmapped Sleeper scores call: ${url.pathname}`);
      return route.fulfill({ status: 404, body: '' });
    });
    await context.route('https://api.fantasycalc.com/**', async (route) =>
      fulfillJson(route, await readFile(join(FIX, 'fantasycalc.json'), 'utf8')));
    // The owner's private rankings repo (GitHub contents API, raw media type).
    await context.route('https://api.github.com/**', async (route) => {
      const req = route.request();
      const m = new URL(req.url()).pathname.match(/^\/repos\/bobhoffman13\/ffcc-rankings-data\/contents\/(.+)$/);
      if (req.headers().authorization !== 'Bearer smoke-token') return route.fulfill({ status: 401, body: '' });
      const file = m && join(FIX, 'datarepo', m[1]);
      if (file && file.startsWith(join(FIX, 'datarepo')) && existsSync(file)) {
        return route.fulfill({ status: 200, contentType: 'text/plain', body: await readFile(file, 'utf8') });
      }
      problems.push(`unmapped GitHub call: ${req.url()}`);
      return route.fulfill({ status: 404, body: '' });
    });

    page = await context.newPage();
    let screen = 'startup';
    page.on('pageerror', (e) => problems.push(`[${screen}] page error: ${e.message}`));
    page.on('console', (msg) => { if (msg.type() === 'error') problems.push(`[${screen}] console error: ${msg.text()}`); });

    // --- First-time setup, the way the owner does it ---
    screen = 'setup/connect';
    await page.goto(`${base}#/setup`);
    await page.getByPlaceholder('Sleeper username').fill('smoketest');
    await page.getByPlaceholder('Season').fill('2026');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await page.getByText('Connected — 2 leagues').waitFor({ timeout: 15_000 });

    screen = 'setup/rankings';
    await page.getByPlaceholder('Profile name (e.g. Dynasty PPR)').fill('Smoke Rankings');
    await page.locator('.file-btn', { has: page.getByRole('button', { name: 'Upload CSV & create' }) })
      .locator('input[type=file]').setInputFiles(join(FIX, 'rankings-season.csv'));
    await page.getByText(/Created "Smoke Rankings"/).waitFor({ timeout: 15_000 });

    // League flags, profile assignment and this week's projections through the store
    // (the same module instance the app runs), instead of tapping through every control.
    screen = 'setup/store';
    const weeklyFlex = await readFile(join(FIX, 'weekly-flex.csv'), 'utf8');
    const weeklyQb = await readFile(join(FIX, 'weekly-qb.csv'), 'utf8');
    await page.evaluate(async ({ ids, weeklyFlex, weeklyQb }) => {
      const store = await import('/js/store.js');
      const { parseWeeklyRankingsCsv } = await import('/js/lib/csv.js');
      const profile = store.getProfiles()[0];
      store.updateMap('leagueTypes', ids[0], 'dynasty');
      store.updateMap('leagueTypes', ids[1], 'redraft');
      store.updateMap('commishFlags', ids[1], true);
      for (const id of ids) store.updateMap('assignments', id, profile.id);
      const flex = parseWeeklyRankingsCsv(weeklyFlex);
      const qb = parseWeeklyRankingsCsv(weeklyQb);
      const set = await store.addWeeklySet({ name: 'Smoke week', file: { label: 'RB/TE/WR', rows: flex.rows, week: 15 } });
      await store.addWeeklyFile(set.id, { label: 'QB', rows: qb.rows, week: 15 });
    }, { ids: LEAGUE_IDS, weeklyFlex, weeklyQb });

    // Automatic rankings: paste the token in Setup, files arrive from the private repo.
    screen = 'setup/auto-rankings';
    await page.evaluate(() => { location.hash = '#/home'; });
    await page.evaluate(() => { location.hash = '#/setup'; });
    await page.getByPlaceholder(/GitHub token/).fill('smoke-token');
    await page.getByRole('button', { name: 'Save & check' }).click();
    await page.getByText(/Rankings updated: weekly K, QB \+ new dynasty rankings/).first().waitFor({ timeout: 15_000 });
    const synced = await page.evaluate(async () => {
      const store = await import('/js/store.js');
      const set = store.getWeeklySets().find((s) => s.name === 'Smoke week');
      const dyn = store.getProfiles().find((p) => p.name === 'PlayerProfiler Dynasty (automatic)');
      const s = store.getState().settings;
      return {
        labels: (set?.files || []).map((f) => f.label).sort(),
        dynastyRows: dyn?.rows.length || 0,
        tokenInSettings: JSON.stringify(s).includes('smoke-token'),
      };
    });
    assert.deepEqual(synced.labels, ['K', 'QB', 'RB/TE/WR'], 'K added, QB replaced in place, flex kept');
    assert.ok(synced.dynastyRows > 300, 'dynasty profile created');
    assert.equal(synced.tokenInSettings, false, 'token never stored in settings (backups)');
    await page.getByRole('button', { name: 'Sync phone' }).click();
    await page.getByText('Rankings already up to date').first().waitFor({ timeout: 15_000 });

    // --- Visit every screen ---
    const routes = [...OTHER_ROUTES.map((r) => ({ r, league: LEAGUE_IDS[0] }))];
    for (const league of LEAGUE_IDS) for (const v of LEAGUE_VIEWS) routes.push({ r: `leagues/${v}`, league });
    for (const league of LEAGUE_IDS) routes.push({ r: 'tools/playoff', league });

    for (const { r, league } of routes) {
      screen = `${r} (${league.slice(-1)})`;
      await page.evaluate(async (id) => (await import('/js/store.js')).setGlobalLeague(id), league);
      await page.evaluate((hash) => { location.hash = hash; }, `#/${r}`);
      await settle(page, screen, problems);
      if (r === 'home') {
        // Open each league's action plan: the Home tab's main work.
        const toggles = page.locator('.lc-toggle');
        for (let i = 0; i < await toggles.count(); i++) await toggles.nth(i).click();
        await settle(page, 'home/plans', problems);
      }
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `${screen.replace(/[^\w-]+/g, '_')}.png`), fullPage: true });
    }

    // --- Trade lab (hidden prototype route, reached by a small link on the Trades screen) ---
    const shot = async (name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true }); };
    const labDone = () => page.waitForFunction(() => document.querySelector('.tradelab .tl-head') || document.querySelector('.tradelab .empty') || document.querySelector('.tradelab .errbox'), null, { timeout: 60_000 });
    const lab = async (id, name) => {
      screen = name;
      await page.evaluate(async (lid) => { (await import('/js/store.js')).setGlobalLeague(lid); location.hash = '#/home'; }, id);
      await page.evaluate(() => { location.hash = '#/tradelab'; });
      await labDone(); await settle(page, name, problems); await shot(name.replace(/[^\w-]+/g, '_'));
      return page.evaluate(() => document.querySelector('.tradelab')?.innerText || '');
    };
    screen = 'tradefinder link';
    await page.evaluate(async (lid) => { (await import('/js/store.js')).setGlobalLeague(lid); location.hash = '#/leagues/tradefinder'; }, LEAGUE_IDS[0]);
    await settle(page, screen, problems);
    await page.locator('a[href="#/tradelab"]', { hasText: 'Trade lab (prototype)' }).waitFor({ timeout: 15_000 });
    const inSeason = await lab(LEAGUE_IDS[0], 'tradelab (in season, deadline passed)');
    assert.match(inSeason, /Prototype — check before offering; nothing is sent/);
    assert.match(inSeason, /trade deadline of this league was week 13/);
    assert.match(inSeason, /\d+ active \+ \d+ taxi \+ \d+ IR/);
    // A redraft league is active: the lab offers only the dynasty league and runs on that one.
    const redraft = await lab(LEAGUE_IDS[1], 'tradelab (redraft league active)');
    assert.equal(await page.locator('.tradelab > .league-bar select option').count(), 1, 'only dynasty leagues can be picked');
    assert.match(redraft, /Smoke Dynasty SF/);
    assert.match(await page.locator('.tradelab .tl-notes').textContent(), /picks? (is|are) priced from FantasyCalc's own pick values \(18 readable rows\)/, 'the pick rows of the FantasyCalc answer reach the lab');
    // The offseason: the deadline no longer applies and the engine has to produce ideas.
    await page.evaluate(async () => { const s = await import('/js/store.js'); s.setSession({ nflState: { ...s.getState().session.nflState, season_type: 'off', week: 0, display_week: 0 } }); });
    const off = await lab(LEAGUE_IDS[0], 'tradelab (offseason)');
    assert.match(off, /Offseason/); assert.match(off, /\n(Give|GIVE)\s*\n/i);
    assert.ok(await page.locator('.tl-card').count() >= 1, 'at least one trade idea is shown in the offseason');
    for (const t of await page.locator('.tl-card .tl-proto').allInnerTexts()) assert.match(t, /Prototype — check before offering; nothing is sent/);
    // Team direction and answering an offer (sprint 3): the lab's reading is shown, and an offer of two chosen pieces gets an answer on the screen.
    assert.match(await page.locator('.tl-direction').innerText(), /Your direction[\s\S]*Title chance/);
    await page.locator('.tl-targets summary').click();
    assert.match(await page.locator('.tl-targets').innerText(), /A [\d,]+ · B [\d,]+/, 'buy and sell targets show A and B apart');
    await page.locator('.tl-offer summary').click();
    await page.locator('.tl-offer input[data-side="give"]').nth(4).check(); await page.locator('.tl-offer input[data-side="get"]').nth(2).check();
    await page.locator('.tl-offer button', { hasText: 'Judge this offer' }).click();
    await page.locator('.tl-offer .tl-say').waitFor({ timeout: 30_000 });
    assert.match(await page.locator('.tl-offer .tl-answer').innerText(), /Prototype — nothing is sent/);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'tradelab-offer.png'), fullPage: true });
  } catch (err) {
    if (SHOTS && page) await page.screenshot({ path: join(SHOTS, 'FAILURE.png'), fullPage: true }).catch(() => {});
    throw new Error(`${err.message}\nproblems so far:\n${problems.join('\n') || '(none)'}`);
  } finally {
    await browser.close();
    server.close();
  }
  assert.deepEqual(problems, [], `smoke problems:\n${problems.join('\n')}`);
});

// Wait for the screen to finish loading, then check it rendered something usable.
async function settle(page, screen, problems) {
  try {
    await page.waitForFunction(() => !document.querySelector('.app-content .loading'), null, { timeout: 15_000 });
  } catch { problems.push(`[${screen}] still loading after 15s`); }
  await page.waitForTimeout(150);
  const state = await page.evaluate(() => {
    const main = document.querySelector('.app-content');
    return {
      recovery: !!main?.querySelector('.recovery'),
      errors: [...(main?.querySelectorAll('.errbox-msg') || [])].map((e) => e.textContent.trim()),
      textLength: (main?.innerText || '').trim().length,
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  if (state.recovery) problems.push(`[${screen}] crash screen ("Something went wrong")`);
  for (const e of state.errors) problems.push(`[${screen}] error box: ${e}`);
  if (state.textLength < 20) problems.push(`[${screen}] nearly empty screen`);
  if (state.overflowX > 2) problems.push(`[${screen}] page scrolls sideways by ${state.overflowX}px at phone width`);
}
