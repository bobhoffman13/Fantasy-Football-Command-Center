// Browser test of "This week, all leagues" on Home with four invented leagues (test/helpers/invented.mjs): a questionable star, what the
// owner knows before Sleeper does, a change made in Sleeper, and the app left open across a kick-off. SHOTS=<folder> keeps pictures.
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
import { LEAGUES, starIs, sunday, inSleeper, HOUR } from '../helpers/invented.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const NOW = Date.parse('2027-11-14T14:00:00Z'), MIN = 60e3, ME = '700000000000000001';
const STATE = { season: '2027', season_type: 'regular', week: 10, display_week: 10 };

const startServer = () => new Promise((resolve) => {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = join(ROOT, path.endsWith('/') ? `${path}index.html` : path);
    if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  });
  server.listen(0, '127.0.0.1', () => resolve(server));
});

test('This week, all leagues: one questionable star in three leagues, on a phone', { timeout: 120_000 }, async () => {
  const server = await startServer(), base = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch(), problems = [];
  const world = inSleeper({ leagues: LEAGUES, people: starIs('Questionable'), me: ME, base: '770000' });
  let clock = NOW;
  const scores = sunday({ early: 4, mid: 7, late: 10 })(NOW, () => clock);
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', timezoneId: 'America/New_York' });
    const json = (route, data) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => {
      const { hostname, pathname } = new URL(route.request().url()), p = pathname.replace(/^\/v1/, '');
      if (hostname === 'api.fantasycalc.com') return json(route, []);
      if (hostname === 'api.sleeper.com') return json(route, scores());
      const league = world.leagues.findIndex((l) => p.startsWith(`/league/${l.league_id}/`));
      if (p === '/state/nfl') return json(route, STATE);
      if (p === '/players/nfl') return json(route, world.players);
      if (/^\/user\/\d+\/leagues\/nfl\/2027$/.test(p)) return json(route, world.leagues);
      if (/^\/user\/\d+\/leagues\/nfl\/\d+$/.test(p)) return json(route, []);
      if (league >= 0 && p.endsWith('/rosters')) return json(route, world.rosters[league]);
      if (league >= 0 && p.endsWith('/users')) return json(route, world.users);
      if (league >= 0) return json(route, []);
      problems.push(`unmapped call: ${route.request().url()}`);
      return route.fulfill({ status: 404, body: '' });
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
    await page.clock.install({ time: NOW });
    await page.clock.resume();
    await page.goto(`${base}#/setup`);
    await page.waitForSelector('.app-nav .nav-btn');
    await page.evaluate(async ({ me, leagues, season, week, dynasty }) => {
      const store = await import('/js/store.js');
      await store.loadPersisted();
      store.setSettings({ userId: me, username: 'invented', season: '2027' });
      const p = await store.addProfile({ name: 'Invented', type: 'dynasty', rows: season });
      leagues.forEach((id, i) => { store.updateMap('leagueTypes', id, dynasty[i] ? 'dynasty' : 'redraft'); store.updateMap('assignments', id, p.id); });
      await store.addWeeklySet({ name: 'Half PPR', file: { label: 'ALL', rows: week, week: 10 } });
    }, { me: ME, leagues: world.leagues.map((l) => l.league_id), season: world.season, week: world.week, dynasty: LEAGUES.map((l) => !!l.dynasty) });
    await page.waitForTimeout(600); // settings are written a moment later
    await page.goto(`${base}?again#/home`);

    const card = page.locator('.week-card'), group = (re) => card.locator('.week-group', { has: page.locator('.week-title', { hasText: re }) });
    const shot = async (n) => { if (process.env.SHOTS) await card.screenshot({ path: join(process.env.SHOTS, `week-${n}.png`) }); };
    const fits = async (what) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `${what}: nothing hangs over the side`);
    await group(/Dario Quill is Questionable/).waitFor({ timeout: 15_000 });
    await shot('1-questionable');
    await fits('390 pixels');
    for (const b of await card.locator('button').all()) { const box = await b.boundingBox(); assert.ok(box.height >= 40, `${await b.innerText()}: ${box.height} high`); }
    await page.setViewportSize({ width: 320, height: 640 });
    await fits('320 pixels'); await shot('2-narrow');
    await page.setViewportSize({ width: 390, height: 844 });

    // The owner knows it before Sleeper's list does.
    await card.getByRole('button', { name: 'Dario Quill is out' }).tap();
    await group(/Dario Quill cannot play this week \(Out, you said so/).waitFor();
    assert.match(await group(/Dario Quill cannot/).innerText(), /Bravo[^]*Start Evan Stroud over Dario Quill/);
    await shot('3-said-out');
    await page.goto(`${base}?once-more#/home`);
    await group(/Dario Quill cannot play this week \(Out, you said so/).waitFor(); // still known after the app was closed

    // The change is made in Sleeper; "Check Sleeper" sees it.
    world.rosters[1][0].starters = world.rosters[1][0].starters.map((id) => (id === 'star' ? 'next' : id));
    await page.clock.fastForward(5 * MIN); clock += 5 * MIN;
    await card.getByRole('button', { name: 'Check Sleeper' }).tap();
    await card.getByText('✓ Bravo: started Evan Stroud over Dario Quill').waitFor();
    assert.doesNotMatch(await group(/Dario Quill cannot/).locator('.week-row').allInnerTexts().then((t) => t.join()), /Bravo/);
    await shot('4-done');
    await card.getByRole('button', { name: 'Undo' }).tap();
    await group(/Dario Quill is Questionable/).waitFor();

    // Left open until after the kick-off: nothing that Sleeper would refuse is asked for.
    clock += 4 * HOUR;
    await page.clock.fastForward(4 * HOUR);
    await page.waitForFunction(() => !/Dario Quill is out|Add Evan Stroud|Dario Quill is Questionable/.test(document.querySelector('.week-card').innerText), null, { timeout: 15_000 });
    await shot('5-after-kickoff');
    assert.ok(await page.evaluate(() => document.querySelector('.week-card .plan-refresh')), 'the card is still there');
  } finally {
    await browser.close();
    server.close();
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});
