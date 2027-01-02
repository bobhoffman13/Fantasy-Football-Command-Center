// How long the app takes to open, measured the same way for any version of it.
//
//   node test/perf/startup.mjs [folder of the site] [--runs 3] [--cpu 6] [--only warm,slow] [--json out.json]
//
// Five invented leagues, the real number of players, the app unchanged with its service worker, a phone-sized window and
// a processor slowed down. Times count from the tap on the icon. "-" = not within the time that was waited.
import { writeFileSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startInternet, USER_ID, LEAGUES } from './line.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : or; };
const app = resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : join(HERE, '..', '..'));
const RUNS = Number(arg('runs', 3)), CPU = Number(arg('cpu', 6)), ONLY = arg('only', '').split(',').filter(Boolean);
const DAY = 24 * 3600 * 1000;
const APIS = ['api.sleeper.app', 'api.sleeper.com', 'api.fantasycalc.com', 'api.github.com'];

// before: what the phone holds. line: what the connection does. wait: how long to look.
const SCENES = [
  { key: 'first', text: 'Good connection, app files not on the phone yet', files: false, wait: 20 },
  { key: 'warm', text: 'Good connection, opened earlier today', wait: 15 },
  { key: 'daily', text: 'Good connection, first time today (player list a day old)', playersAge: 1.2 * DAY, wait: 20 },
  { key: 'slow', text: 'Slow connection (1 Mbit/s), opened earlier today', line: { all: 'slow' }, wait: 45 },
  { key: 'slowdaily', text: 'Slow connection, first time today', line: { all: 'slow' }, playersAge: 1.2 * DAY, wait: 75 },
  { key: 'silent', text: 'Connection that accepts and never answers', line: { all: 'silent' }, wait: 40 },
  { key: 'offline', text: 'No connection', line: { all: 'dead' }, offline: true, wait: 15 },
  { key: 'sleeperdown', text: 'Sleeper answers with errors', line: { 'api.sleeper.app': 'error', 'api.sleeper.com': 'error' }, wait: 15 },
  { key: 'sleepersilent', text: 'Sleeper never answers', line: { 'api.sleeper.app': 'silent', 'api.sleeper.com': 'silent' }, wait: 40 },
  { key: 'pricessilent', text: 'FantasyCalc never answers, its prices 7 hours old', line: { 'api.fantasycalc.com': 'silent' }, pricesAge: 7 * 3600 * 1000, wait: 30 },
  { key: 'recovery', text: 'Connection dead at the start, back after 20 s', line: { all: 'silent' }, backAfter: 20, wait: 45 },
].filter((s) => !ONLY.length || ONLY.includes(s.key));

// Runs in the page before the app: writes down when each thing first stood on the screen, and opens the first league at once.
function watchScreen() {
  const seen = (window.__seen = {});
  const mark = (k, ok) => { if (!(k in seen) && ok) seen[k] = Math.round(performance.now()); };
  const look = () => {
    mark('title', document.querySelector('.app-header'));
    mark('leagues', document.querySelector('.league-card .lc-name'));
    mark('standings', document.querySelector('.lc-stats'));
    mark('plan', document.querySelector('.plan-posture'));
    mark('error', document.querySelector('.recovery'));
    const t = document.querySelector('.lc-toggle[aria-expanded="false"]');
    if (t && !seen.tapped) { seen.tapped = Math.round(performance.now()); setTimeout(() => t.click(), 0); }
  };
  new MutationObserver(look).observe(document, { childList: true, subtree: true });
}

const FIX = join(HERE, '..', 'smoke', 'fixtures');
const csv = Object.fromEntries(['rankings-season', 'weekly-flex', 'weekly-qb'].map((n) => [n, readFileSync(join(FIX, `${n}.csv`), 'utf8')]));

async function fillPhone(page, base) {
  await page.goto(`${base}#/setup`);
  await page.waitForSelector('.app-nav .nav-btn');
  await page.evaluate(async ({ userId, leagues, csv }) => {
    const store = await import('/js/store.js');
    const { parseRankingsCsv, parseWeeklyRankingsCsv } = await import('/js/lib/csv.js');
    await store.loadPersisted();
    store.setSettings({ userId, username: 'smoketest', season: '2026' });
    const parsed = parseRankingsCsv(csv['rankings-season']);
    const profile = await store.addProfile({ name: 'Invented rankings', type: 'dynasty', rows: parsed.rows });
    const id = profile?.id || store.getProfiles()[0].id;
    leagues.forEach((l, i) => { store.updateMap('leagueTypes', l, i < 3 ? 'dynasty' : 'redraft'); store.updateMap('assignments', l, id); });
    const set = await store.addWeeklySet({ name: 'Invented week', file: { label: 'RB/TE/WR', rows: parseWeeklyRankingsCsv(csv['weekly-flex']).rows, week: 15 } });
    await store.addWeeklyFile(set.id, { label: 'QB', rows: parseWeeklyRankingsCsv(csv['weekly-qb']).rows, week: 15 });
  }, { userId: USER_ID, leagues: LEAGUES, csv });
}

// Make what is stored on the phone older, without touching anything else.
const age = (page, { playersAge, pricesAge }) => page.evaluate(async ({ playersAge, pricesAge }) => {
  const { idbGet, idbSet } = await import('/js/lib/idb.js');
  const db = await new Promise((r) => { const q = indexedDB.open('ffcc'); q.onsuccess = () => r(q.result); });
  const keys = await new Promise((r) => { const q = db.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => r(q.result); });
  db.close();
  for (const k of keys) {
    const v = await idbGet(k);
    if (playersAge && k === 'playerCache') await idbSet(k, { ...v, fetchedAt: Date.now() - playersAge });
    if (pricesAge && String(k).startsWith('consensus:')) await idbSet(k, { ...v, ts: Date.now() - pricesAge });
  }
}, { playersAge, pricesAge });

async function once(net, scene) {
  const browser = await chromium.launch({ args: net.args });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true });
    net.set('all', 'good');
    let page = await context.newPage();
    await fillPhone(page, net.base);
    await page.close();
    if (scene.files !== false) { // two ordinary visits: everything the app keeps is then on the phone
      for (let i = 0; i < 2; i++) {
        page = await context.newPage();
        await page.addInitScript(watchScreen);
        await page.goto(`${net.base}#/home`);
        await page.waitForFunction(() => window.__seen?.plan && window.__seen?.standings, null, { timeout: 30_000 });
        await page.waitForTimeout(1500);
        if (i) await age(page, scene);
        await page.close();
      }
    } else { // as after the phone has cleared the app's files: rankings and settings are still there
      page = await context.newPage();
      await page.goto(`${net.base}icons/icon.svg`);
      await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); });
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.clearBrowserCache');
      await page.close();
    }
    for (const [who, how] of Object.entries(scene.line || {})) net.set(who, how);
    net.hangUp();
    if (scene.offline) await context.setOffline(true);
    page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    await page.addInitScript(watchScreen);
    net.asked.length = 0;
    const start = performance.now();
    page.goto(`${net.base}#/home`, { timeout: 0, waitUntil: 'commit' }).catch(() => {});
    if (scene.backAfter) setTimeout(() => { net.set('all', 'good'); net.hangUp(); }, scene.backAfter * 1000);
    const end = start + scene.wait * 1000;
    let seen = {};
    while (performance.now() < end) {
      await new Promise((r) => setTimeout(r, 250));
      seen = (await Promise.race([page.evaluate(() => window.__seen || {}).catch(() => ({})), new Promise((r) => setTimeout(r, 1000, seen))])) || {};
      if (seen.plan && seen.standings) { await page.waitForTimeout(600); break; }
    }
    const text = await Promise.race([page.evaluate(() => document.querySelector('#app')?.innerText.replace(/\s+/g, ' ').slice(0, 260) || '(nothing)').catch(() => '(nothing: the page never came)'), new Promise((r) => setTimeout(r, 1500, '(nothing: the page never came)'))]);
    return { ...seen, text, requests: net.asked.length };
  } finally { await browser.close(); }
}

const median = (l) => { const s = l.filter((x) => x != null).sort((a, b) => a - b); return s.length > l.length / 2 ? s[Math.floor((s.length - 1) / 2)] : null; };
const out = [];
const net = await startInternet(app);
const show = (ms) => (ms == null ? '-' : `${(ms / 1000).toFixed(1)}`).padStart(9);
console.log(`${app}\nprocessor ${CPU}x slower, median of ${RUNS}, seconds\n${'scene'.padEnd(14)}${['title', 'leagues', 'standings', 'plan', 'error'].map((x) => x.padStart(9)).join('')}  requests`);
try {
  for (const scene of SCENES) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await once(net, scene));
    const row = { key: scene.key, text: scene.text, ...Object.fromEntries(['title', 'leagues', 'standings', 'plan', 'error'].map((k) => [k, median(runs.map((r) => r[k]))])), requests: median(runs.map((r) => r.requests)), screen: runs[0].text, runs };
    out.push(row);
    console.log(`${scene.key.padEnd(14)}${['title', 'leagues', 'standings', 'plan', 'error'].map((k) => show(row[k])).join('')}  ${row.requests}`);
  }
} finally { net.close(); }
if (arg('json')) writeFileSync(arg('json'), JSON.stringify({ cpu: CPU, runs: RUNS, rows: out }, null, 1));
process.exit(0);
