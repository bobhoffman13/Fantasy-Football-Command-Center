// Browser test across a simulated kick-off: the Lineup and Home screens stay open while the page's clock (Playwright's fake
// clock) is moved past the kick-off. Recorded, invented API data only (test/smoke/fixtures); the scores list is built here
// so that the games kick off a known time after the simulated "now". Fails if an expired move stays actionable.
//
//   npm run test:smoke          (needs `npm ci` once; heavy: starts Chromium)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIX = join(ROOT, 'test', 'smoke', 'fixtures');
const LEAGUE_IDS = ['1100000000000000001', '1100000000000000002'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const NOW = Date.parse('2026-12-20T15:00:00Z'); // the simulated present: a Sunday morning in the fixture's week 15
const HOUR = 3600e3, MIN = 60e3;
const TEAMS = ['ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB', 'HOU', 'IND', 'JAX', 'KC', 'LAC', 'LAR', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB', 'TEN', 'WAS'];

function startServer() {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = join(ROOT, path.endsWith('/') ? path + 'index.html' : path);
    if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// Week 15 of 2026, all 32 teams (no byes): every game "pre game", kicking off `start` ms after the simulated now.
const scoresList = (start) => TEAMS.filter((_, i) => i % 2 === 0).map((home, i) => {
  const at = NOW + start;
  return { status: 'pre_game', start_time: at, game_id: `g${i}`, week: 15, season: '2026', season_type: 'regular',
    metadata: { home_team: home, away_team: TEAMS[i * 2 + 1], date_time: new Date(at).toISOString().replace('Z', '+00:00'), status: 'scheduled', canceled: false, is_over: false, has_started: false, is_in_progress: false } };
});
const json = (route, data) => route.fulfill({ status: 200, contentType: 'application/json', body: typeof data === 'string' ? data : JSON.stringify(data) });

test('Lineup and Home left open across a simulated kick-off stop offering what is locked', { timeout: 180_000 }, async () => {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const problems = [];
  let scoreCalls = 0;
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => { problems.push(`unexpected external request: ${route.request().url()}`); return route.abort(); });
    await context.route('https://api.sleeper.app/**', async (route) => {
      const p = new URL(route.request().url()).pathname.replace(/^\/v1/, '');
      let m, fx = null;
      if (p === '/state/nfl') fx = 'state.json';
      else if (p === '/players/nfl') fx = 'players.json';
      else if (/^\/user\/[^/]+$/.test(p)) fx = 'user.json';
      else if ((m = p.match(/^\/user\/\d+\/leagues\/nfl\/(\d{4})$/))) fx = `leagues-${m[1]}.json`;
      else if ((m = p.match(/^\/league\/(\d+)\/(rosters|users|drafts|traded_picks)$/))) fx = `league-${m[1]}/${m[2]}.json`;
      else if ((m = p.match(/^\/league\/(\d+)\/matchups\/(\d+)$/))) fx = `league-${m[1]}/matchups-${m[2]}.json`;
      else if ((m = p.match(/^\/league\/(\d+)\/transactions\/\d+$/))) fx = `league-${m[1]}/transactions.json`;
      else if (/^\/draft\/\d+\/(picks|traded_picks)$/.test(p)) return json(route, []);
      if (fx && existsSync(join(FIX, fx))) return json(route, await readFile(join(FIX, fx), 'utf8'));
      problems.push(`unmapped Sleeper call: ${p}`);
      return route.fulfill({ status: 404, body: '' });
    });
    // The scores list: every game kicks off 90 minutes after the simulated now. The page asks for it again only when its copy is older than 2 minutes.
    await context.route('https://api.sleeper.com/**', async (route) => {
      if (new URL(route.request().url()).pathname !== '/scores/nfl/regular/2026/15') { problems.push(`unmapped scores call: ${route.request().url()}`); return route.fulfill({ status: 404, body: '' }); }
      scoreCalls++;
      return json(route, scoresList(90 * MIN));
    });
    await context.route('https://api.fantasycalc.com/**', async (route) => json(route, await readFile(join(FIX, 'fantasycalc.json'), 'utf8')));

    const page = await context.newPage();
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    page.on('console', (msg) => { if (msg.type() === 'error') problems.push(`console error: ${msg.text()}`); });
    // The page's own clock, from a known Sunday morning. It runs by itself (resume) and is moved by hand with fastForward.
    await page.clock.install({ time: NOW });
    await page.clock.resume();

    await page.goto(`${base}#/setup`);
    await page.getByPlaceholder('Sleeper username').fill('smoketest');
    await page.getByPlaceholder('Season').fill('2026');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await page.getByText('Connected — 2 leagues').waitFor({ timeout: 15_000 });
    await page.getByPlaceholder('Profile name (e.g. Dynasty PPR)').fill('Smoke Rankings');
    await page.locator('.file-btn', { has: page.getByRole('button', { name: 'Upload CSV & create' }) })
      .locator('input[type=file]').setInputFiles(join(FIX, 'rankings-season.csv'));
    await page.getByText(/Created "Smoke Rankings"/).waitFor({ timeout: 15_000 });
    await page.evaluate(async (ids) => {
      const store = await import('/js/store.js');
      const profile = store.getProfiles()[0];
      store.updateMap('leagueTypes', ids[0], 'dynasty'); store.updateMap('leagueTypes', ids[1], 'redraft');
      for (const id of ids) store.updateMap('assignments', id, profile.id);
      store.setGlobalLeague(ids[1]);
    }, LEAGUE_IDS);

    // --- Lineup, open before kick-off ---
    await page.evaluate(() => { location.hash = '#/leagues/lineup'; });
    await page.waitForFunction(() => document.querySelector('.slot-row') && !document.querySelector('.app-content .loading'), null, { timeout: 15_000 });
    const slotText = () => page.locator('.slot-row').allInnerTexts().then((t) => t.join(' | '));
    const before = await slotText();
    assert.doesNotMatch(before, /Locked/, 'nobody is locked before kick-off');
    assert.match(before, /\d:\d\d [AP]M/, 'the kick-off time is shown');
    const fetchesBefore = scoreCalls;
    assert.ok(fetchesBefore >= 1);
    const firstRow = await page.locator('.slot-row').first().elementHandle();

    // Minutes pass, still before kick-off: no new request, the page is not rebuilt.
    await page.clock.fastForward(10 * MIN);
    await page.waitForTimeout(200);
    assert.equal(scoreCalls, fetchesBefore, 'before kick-off nothing is asked for');
    assert.equal(await firstRow.evaluate((n) => n.isConnected), true, 'and the page is not rebuilt');

    // Cross the kick-off in one jump (as when iOS suspends the page and the timer fires late).
    await page.clock.fastForward(90 * MIN);
    await page.waitForFunction(() => /Locked/.test(document.querySelector('.app-content')?.innerText || ''), null, { timeout: 15_000 });
    const after = await slotText();
    assert.match(after, /Locked/, 'every starter whose game has started is now Locked');
    assert.doesNotMatch(after, /\d:\d\d [AP]M/, 'no upcoming kick-off is left on screen');
    assert.equal(scoreCalls, fetchesBefore + 1, 'the scores list was asked for once, at kick-off');
    const pick = await page.locator('.card', { hasText: 'Pickup upgrades' }).innerText();
    assert.doesNotMatch(pick, /bumping/, 'no pickup may bump a locked starter');
    assert.doesNotMatch(pick, /\bADD\b/, 'and nobody whose game started can be added');

    // --- Home: the plan, opened before kick-off, then the kick-off passes ---
    await page.clock.setSystemTime(NOW + 60 * MIN); // back to an hour before the kick-off: a fresh page, as if reopened earlier
    await page.evaluate(() => { location.hash = '#/home'; });
    await page.waitForFunction(() => document.querySelector('.lc-toggle'), null, { timeout: 15_000 });
    await page.locator('.lc-toggle').nth(1).click();
    await page.waitForFunction(() => document.querySelector('.plan-posture'), null, { timeout: 15_000 });
    const planBefore = await page.locator('.plan-list, .plan-posture').allInnerTexts();
    assert.ok(planBefore.length > 0);
    await page.clock.fastForward(2 * HOUR);
    await page.waitForTimeout(500);
    const plan = (await page.locator('.league-card').nth(1).innerText());
    assert.doesNotMatch(plan, /Make the change before/, 'a move whose time is up no longer carries a deadline');
    assert.doesNotMatch(plan, /Next lock:/, 'and nothing is left to lock');
  } finally {
    await browser.close();
    server.close();
  }
  assert.deepEqual(problems, [], `problems:\n${problems.join('\n')}`);
});
