// One phone with its own invented internet on this computer (test/perf/line.mjs), releases to put on the site, and questions to the
// screen. For offline.mjs and newversion.mjs. Heavy: starts Chromium.
import { before, after } from 'node:test';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startInternet, USER_ID, LEAGUES } from '../perf/line.mjs';

export const AT_ONCE = Math.max(1, Math.min(4, availableParallelism() >> 1)); // browsers at the same time, per file
export const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
export const BEFORE = '78b50c6'; // the last release with the earlier service worker ("ffcc-v1", network first)
export const THIS = JSON.parse(`"${/'(.+)'/.exec(readFileSync(join(ROOT, 'js', 'release.js'), 'utf8'))[1]}"`);
export const FILES = readFileSync(join(ROOT, 'sw.js'), 'utf8').match(/'sha256-/g).length;
const PARTS = ['index.html', 'app.webmanifest', 'sw.js', 'css', 'icons', 'js', 'tools'];
const csv = (n) => readFileSync(join(ROOT, 'test', 'smoke', 'fixtures', `${n}.csv`), 'utf8');

export let dir, earlier = null;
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
export function makeRelease(name, change = (to) => writeFileSync(join(to, 'css', 'styles.css'), `${readFileSync(join(to, 'css', 'styles.css'), 'utf8')}\n/* ${name} */\n`)) {
  const to = join(dir, name);
  for (const p of PARTS) cpSync(join(ROOT, p), join(to, p), { recursive: true });
  change(to);
  execFileSync(process.execPath, [join(to, 'tools', 'release-files.mjs')]);
  return { dir: to, id: /'(.+)'/.exec(readFileSync(join(to, 'js', 'release.js'), 'utf8'))[1] };
}

// One phone with its own internet. open(): a new visit, as after the app was closed.
export async function phone(app, fn) {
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
export async function plan(page, timeout = 30_000) {
  await page.waitForSelector('.lc-toggle', { timeout });
  await page.evaluate(() => document.querySelector('.lc-toggle[aria-expanded="false"]')?.click());
  await page.waitForSelector('.plan-posture', { timeout });
}
// Asks again until the answer is true. (page.waitForFunction takes the promise of an async question for a yes.) A page that is just
// opening again has no answer yet.
export async function becomes(page, what, question, arg, timeout = 20_000) {
  for (const end = Date.now() + timeout; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await page.evaluate(question, arg).catch(() => false)) return;
  throw new Error(`not within ${timeout / 1000} s: ${what}`);
}
export const runs = (page, id) => becomes(page, `release ${id} on the screen`, (want) => import('/js/release.js').then((m) => m.RELEASE === want, () => want === 'earlier'), id); // the earlier version has no name
export const strip = (page) => page.evaluate(() => { const s = document.querySelector('.strip'); return s && !s.hidden ? s.textContent : ''; });
export const until = (page, pattern, timeout = 15_000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('.strip:not([hidden])')?.textContent || ''), pattern.source, { timeout })
  .catch(async (e) => { throw new Error(`the line above the tab bar says "${await strip(page).catch(() => '?')}", not ${pattern}`, { cause: e }); });
export const names = (page) => page.$$eval('.league-card .lc-name', (l) => l.map((x) => x.textContent));
