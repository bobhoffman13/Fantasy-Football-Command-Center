// The copy of the app on the phone, in a real browser with the real service worker: no connection, a silent connection, a release
// that was loaded halfway, a new release, the step up from the version before this way of working, and the way back to it.
// The whole internet is invented and lives on this computer (test/perf/line.mjs). Heavy: starts Chromium.
//
//   node --test test/smoke/offline.mjs
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startInternet, USER_ID, LEAGUES } from '../perf/line.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const BEFORE = '78b50c6'; // the last release with the earlier service worker ("ffcc-v1", network first)
const THIS = JSON.parse(`"${/'(.+)'/.exec(readFileSync(join(ROOT, 'js', 'release.js'), 'utf8'))[1]}"`);
const PARTS = ['index.html', 'app.webmanifest', 'sw.js', 'css', 'icons', 'js', 'tools'];
const csv = (n) => readFileSync(join(ROOT, 'test', 'smoke', 'fixtures', `${n}.csv`), 'utf8');

let dir, earlier = null;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'ffcc-offline-'));
  try {
    const tar = execFileSync('git', ['-C', ROOT, 'archive', BEFORE, ...PARTS.filter((p) => p !== 'tools')], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
    mkdirSync(join(dir, 'earlier'));
    execFileSync('tar', ['-x', '-C', join(dir, 'earlier')], { input: tar });
    earlier = join(dir, 'earlier');
  } catch { /* a shallow copy of the repository: those tests say that they did not run */ }
});
after(() => rmSync(dir, { recursive: true, force: true }));

// A copy of this version with something changed: another release with its own name.
function makeRelease(name, change = (to) => writeFileSync(join(to, 'css', 'styles.css'), `${readFileSync(join(to, 'css', 'styles.css'), 'utf8')}\n/* ${name} */\n`)) {
  const to = join(dir, name);
  for (const p of PARTS) cpSync(join(ROOT, p), join(to, p), { recursive: true });
  change(to);
  execFileSync(process.execPath, [join(to, 'tools', 'release-files.mjs')]);
  return { dir: to, id: /'(.+)'/.exec(readFileSync(join(to, 'js', 'release.js'), 'utf8'))[1] };
}

// One phone with its own internet. open(): a new visit, as after the app was closed.
async function phone(app, fn) {
  const net = await startInternet(app), browser = await chromium.launch({ args: net.args }), errors = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true });
  const me = {
    net, context, errors,
    async open({ wait = '.league-card .lc-name', timeout = 20_000, hash = '#/home' } = {}) {
      for (const p of context.pages()) await p.close();
      net.hangUp();
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      // When the leagues stood on the screen, by the page's own clock: the browser driver looks less often than that.
      await page.addInitScript(() => new MutationObserver((_, me) => { if (document.querySelector('.league-card .lc-name')) { window.__leaguesAt = Math.round(performance.now()); me.disconnect(); } }).observe(document, { childList: true, subtree: true }));
      page.goto(`${net.base}${hash}`, { timeout: 0, waitUntil: 'commit' }).catch(() => {});
      if (wait) await page.waitForSelector(wait, { timeout });
      return page;
    },
    // Rankings, a week of projections and the choices per league, written by the version that is on the site now.
    async fill() {
      const page = await me.open({ hash: '#/setup', wait: '.app-nav .nav-btn' });
      await page.evaluate(async ({ userId, leagues, season, flex }) => {
        const store = await import('/js/store.js'), { parseRankingsCsv, parseWeeklyRankingsCsv } = await import('/js/lib/csv.js');
        await store.loadPersisted();
        store.setSettings({ userId, username: 'smoketest', season: '2026' });
        await store.addProfile({ name: 'Invented rankings', type: 'dynasty', rows: parseRankingsCsv(season).rows });
        const id = store.getProfiles()[0].id;
        leagues.forEach((l, i) => { store.updateMap('leagueTypes', l, i < 3 ? 'dynasty' : 'redraft'); store.updateMap('assignments', l, id); });
        await store.addWeeklySet({ name: 'Invented week', file: { label: 'RB/TE/WR', rows: parseWeeklyRankingsCsv(flex).rows, week: 15 } });
      }, { userId: USER_ID, leagues: LEAGUES, season: csv('rankings-season'), flex: csv('weekly-flex') });
    },
    // The plan has been built and the copy of the app is complete.
    async settled(page) {
      await plan(page);
      await becomes(page, 'the copy is complete', async () => { const r = await navigator.serviceWorker.getRegistration(); return !!r?.active && !r.installing && !r.waiting && r.active.state === 'activated'; });
      await page.waitForTimeout(700);
    },
    copies: (page) => page.evaluate(async () => (await caches.keys()).sort()),
    saved: (page) => page.evaluate(async () => {
      const store = await import('/js/store.js'); await store.loadPersisted();
      const { settings, leagueTypes, assignments } = store.getState();
      return JSON.stringify({ user: settings.userId, name: settings.username, season: settings.season, leagueTypes, assignments, profiles: store.getProfiles(), weekly: store.getWeeklySets() });
    }),
    running: (page) => page.evaluate(async () => { try { return (await import('/js/release.js')).RELEASE; } catch { return 'earlier'; } }),
  };
  try { await fn(me); } finally { await browser.close(); net.close(); }
}
// The first league opened: its plan, built from what the phone has.
async function plan(page, timeout = 30_000) {
  await page.waitForSelector('.lc-toggle', { timeout });
  await page.evaluate(() => document.querySelector('.lc-toggle[aria-expanded="false"]')?.click());
  await page.waitForSelector('.plan-posture', { timeout });
}
// Asks again until the answer is true. (page.waitForFunction takes the promise of an async question for a yes.) A page that is just
// opening again has no answer yet.
async function becomes(page, what, question, arg, timeout = 20_000) {
  for (const end = Date.now() + timeout; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await page.evaluate(question, arg).catch(() => false)) return;
  throw new Error(`not within ${timeout / 1000} s: ${what}`);
}
const runs = (page, id) => becomes(page, `release ${id} on the screen`, (want) => import('/js/release.js').then((m) => m.RELEASE === want, () => false), id);
const strip = (page) => page.evaluate(() => { const s = document.querySelector('.strip'); return s && !s.hidden ? s.textContent : ''; });
const until = (page, pattern, timeout = 15_000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('.strip:not([hidden])')?.textContent || ''), pattern.source, { timeout });
const names = (page) => page.$$eval('.league-card .lc-name', (l) => l.map((x) => x.textContent));

describe('the app on the phone', { concurrency: 4, timeout: 170_000 }, () => {
  test('no connection: opens with every league and the plan, and says from when they are', () => phone(ROOT, async (p) => {
    await p.fill(); await p.settled(await p.open());
    p.net.set('all', 'dead'); await p.context.setOffline(true); p.net.asked.length = 0;
    const page = await p.open(), took = await page.evaluate(() => window.__leaguesAt);
    assert.ok(took < 2500, `${took} ms`);
    assert.equal((await names(page)).length, 5);
    await plan(page, 10_000);
    assert.match(await strip(page), /No connection\. Leagues and rosters are from .+\d:\d\d/);
    for (const where of ['#/leagues/lineup', '#/setup']) { await page.evaluate((h) => { location.hash = h; }, where); await page.waitForTimeout(300); assert.match(await strip(page), /No connection/, where); }
    assert.deepEqual(p.errors, []);
  }));

  test('a line that accepts and never answers: the same, then "does not answer", and it recovers by itself', () => phone(ROOT, async (p) => {
    await p.fill(); await p.settled(await p.open());
    p.net.set('all', 'silent');
    const page = await p.open(), took = await page.evaluate(() => window.__leaguesAt);
    assert.ok(took < 3000, `${took} ms`);
    assert.match(await strip(page), /Asking Sleeper.*from|does not answer/);
    await until(page, /Sleeper does not answer\. Leagues and rosters are from/, 30_000);
    p.net.set('all', 'good'); p.net.hangUp();
    await page.click('.strip button');
    await page.waitForFunction(() => document.querySelector('.strip').hidden, null, { timeout: 20_000 });
    assert.equal((await names(page)).length, 5);
    assert.deepEqual(p.errors, []);
  }));

  test('a release that is loaded halfway is never used: the one before stays, whole, also without a connection', () => phone(ROOT, async (p) => {
    await p.fill(); await p.settled(await p.open());
    const next = makeRelease('halfway');
    writeFileSync(join(next.dir, 'js', 'router.js'), 'cut off'); // arrives different from what its release says
    p.net.use(next.dir);
    let page = await p.open();
    for (let i = 0; i < 2; i++) { // it tries, throws the copy away, and may try again: the same end
      await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).catch(() => {}));
      await becomes(page, 'the try is over', async () => { const r = await navigator.serviceWorker.getRegistration(); return !r.installing && !r.waiting; });
    }
    assert.deepEqual(await p.copies(page), [`ffcc-${THIS}`]);
    assert.doesNotMatch(await strip(page), /new version/);
    await p.context.setOffline(true); p.net.set('all', 'dead');
    page = await p.open();
    assert.equal(await p.running(page), THIS);
    assert.equal((await names(page)).length, 5);
    assert.deepEqual(p.errors, []);
  }));

  test('a new release waits for a tap, then opens whole; or it takes over when the app goes to the background', () => phone(ROOT, async (p) => {
    await p.fill(); await p.settled(await p.open());
    const second = makeRelease('second'), third = makeRelease('third');
    p.net.use(second.dir);
    const page = await p.open();
    await until(page, /A new version of the app is ready/);
    assert.equal(await p.running(page), THIS, 'nothing changes before the tap');
    await page.click('.strip button');
    await runs(page, second.id);
    await page.waitForSelector('.league-card .lc-name');
    assert.deepEqual(await p.copies(page), [`ffcc-${second.id}`]);
    const check = async (wanted) => { await page.click('.app-version .btn'); await page.waitForFunction((w) => document.querySelector('.app-version [role=status]').textContent.includes(w), wanted, { timeout: 15_000 }); };
    await page.evaluate(() => { location.hash = '#/setup'; });
    await check('This is the newest version');
    p.net.use(third.dir);
    await check('A new version is ready');
    await until(page, /A new version of the app is ready/);
    await page.evaluate(() => { location.hash = '#/home'; });
    const hide = (to) => page.evaluate((state) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state }); document.dispatchEvent(new Event('visibilitychange')); }, to);
    await page.focus('.app-header a'); await hide('hidden');
    await runs(page, third.id);
    assert.deepEqual(await p.copies(page), [`ffcc-${third.id}`]);
    assert.deepEqual(p.errors, []);
  }));

  test('the step up from the version before: everything saved stays, and its copy of the app is gone', (t) => (earlier ? phone(earlier, async (p) => {
    await p.fill();
    let page = await p.open(); await plan(page); await page.waitForTimeout(700);
    const saved = await p.saved(page);
    assert.deepEqual(await p.copies(page), ['ffcc-v1']);
    p.net.use(ROOT);
    page = await p.open(); await p.settled(page);
    assert.equal(await p.running(page), THIS);
    assert.deepEqual(await p.copies(page), [`ffcc-${THIS}`]);
    assert.equal(await p.saved(page), saved);
    await p.context.setOffline(true); p.net.set('all', 'dead');
    page = await p.open();
    assert.equal((await names(page)).length, 5);
    assert.equal(await p.saved(page), saved);
    assert.deepEqual(p.errors, []);
  }) : t.skip(`${BEFORE} is not in this copy of the repository`)));

  test('the way back: the earlier files on the site take over by themselves, and everything saved stays', (t) => (earlier ? phone(ROOT, async (p) => {
    await p.fill(); await p.settled(await p.open());
    let page = await p.open(); const saved = await p.saved(page);
    p.net.use(earlier);
    page = await p.open(); // still the copy on the phone; the earlier worker is found behind it
    await becomes(page, 'the earlier worker is in charge', async () => (await caches.keys()).join() === 'ffcc-v1');
    page = await p.open(); await plan(page);
    assert.equal(await p.running(page), 'earlier');
    assert.equal(await p.saved(page), saved);
    assert.equal((await names(page)).length, 5);
    // And forward again.
    p.net.use(ROOT);
    page = await p.open(); await p.settled(page);
    assert.equal(await p.running(page), THIS); assert.equal(await p.saved(page), saved);
    assert.deepEqual(p.errors, []);
  }) : t.skip(`${BEFORE} is not in this copy of the repository`)));

  test('a release that cannot start is replaced by what is on the site, once, and nothing saved is lost', () => {
    const broken = makeRelease('broken', (to) => writeFileSync(join(to, 'js', 'main.js'), 'throw new Error("cannot start");\n'));
    return phone(ROOT, async (p) => {
      await p.fill(); await p.settled(await p.open());
      let page = await p.open(); const saved = await p.saved(page);
      p.net.use(broken.dir);
      page = await p.open(); await until(page, /new version/); await page.click('.strip button');
      await page.waitForFunction(() => !document.querySelector('.app-header'), null, { timeout: 10_000 }); // the broken release, from its copy
      p.net.use(ROOT); // repaired
      await page.waitForSelector('.league-card .lc-name', { timeout: 40_000 });
      assert.equal(await p.running(page), THIS); assert.equal(await p.saved(page), saved);
      assert.ok(p.errors.every((e) => /cannot start/.test(e)), p.errors.join());
    });
  });
});
