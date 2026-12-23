// The app in real Chromium, service worker included, against pretend servers on this computer.
//
// Two HTTP/2 servers (GitHub Pages and the APIs use HTTP/2 too): one serves the repository's files unchanged except that
// the three API addresses point at the second server, which answers from test/smoke/fixtures. Files on disk are not touched.
// Everything is synthetic; nothing leaves this computer. Needs Playwright with Chromium (preinstalled, never installed here).
//
//   const lab = await openLab({ leagues: 5 });
//   const page = await lab.phone();  await lab.seed(page);  await go(page, 'home');
//   lab.api.status = (path) => 503;  lab.app.up = false;  lab.app.delay = 800;
import { createSecureServer } from 'node:http2';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash, X509Certificate } from 'node:crypto';
import { extname, join } from 'node:path';

const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
export const ROOT = new URL('../../../../../', import.meta.url).pathname;
export const TMP = '/tmp/a-platform';
const FIX = join(ROOT, 'test/smoke/fixtures');
const RESULTS = new URL('../results/', import.meta.url).pathname;
mkdirSync(TMP, { recursive: true }); mkdirSync(RESULTS, { recursive: true });

export const SIZES = { small: { width: 375, height: 667 }, normal: { width: 390, height: 844 }, large: { width: 430, height: 932 }, desktop: { width: 1280, height: 800 } };
export const LEAGUES = [1, 2, 3, 4, 5].map((n) => `110000000000000000${n}`);
export const DYNASTY = new Set([LEAGUES[0], LEAGUES[2], LEAGUES[3]]);
const NAMES = ['Smoke Dynasty SF', 'Smoke Redraft', 'Synthetic Dynasty Two', 'Synthetic Dynasty Three', 'Synthetic Redraft Two'];
const LIKE = { [LEAGUES[2]]: LEAGUES[0], [LEAGUES[3]]: LEAGUES[0], [LEAGUES[4]]: LEAGUES[1] }; // leagues 3 to 5 copy 1 and 2
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const fixture = (p) => (existsSync(join(FIX, p)) ? readFileSync(join(FIX, p), 'utf8') : null);

// A player database of real size: about 11,000 people, the fixture's 334 plus synthetic ones, about `mb` megabytes.
export function bigPlayers({ n = 11000, mb = 5 } = {}) {
  const base = JSON.parse(fixture('players.json'));
  const POS = ['QB', 'RB', 'WR', 'TE', 'K', 'OL', 'DL', 'LB', 'DB', 'CB', 'OT', 'DE'];
  for (let i = Object.keys(base).length; i < n; i++) {
    const pos = POS[i % POS.length], first = `Syn${(i * 7919) % 997}`, last = `Thetic${i}`, id = String(500000 + i);
    base[id] = { player_id: id, first_name: first, last_name: last, full_name: `${first} ${last}`, position: pos, fantasy_positions: [pos], team: i % 4 ? null : 'DET', injury_status: null,
      status: i % 3 ? 'Inactive' : 'Active', active: i % 3 === 0, age: 22 + (i % 14), years_exp: i % 12, search_rank: 9999999, search_full_name: `${first}${last}`.toLowerCase(), search_first_name: first.toLowerCase(), search_last_name: last.toLowerCase(), depth_chart_order: null, depth_chart_position: null, number: i % 99, metadata: null };
  }
  // Fill every record up to the wanted size with the kind of id fields the app never reads.
  const pad = Math.max(0, Math.floor((mb * 1024 * 1024 - JSON.stringify(base).length) / n) - 14);
  for (const p of Object.values(base)) p.other_ids = 'x'.repeat(pad);
  return JSON.stringify(base);
}

export async function openLab({ leagues = 2, players = fixture('players.json'), season = '2026', cacheControl = 'max-age=600' } = {}) {
  const key = join(TMP, 'key.pem'), cert = join(TMP, 'cert.pem');
  if (!existsSync(key)) execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30', '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  const tls = { key: readFileSync(key), cert: readFileSync(cert), allowHTTP1: true };
  const app = { up: true, delay: 0, kbps: 0, seen: [], edit: null, headers: { 'cache-control': cacheControl } };
  const api = { delay: () => 0, status: () => 200, body: () => null, seen: [], unknown: [] };

  const slowEnd = (res, body, kbps) => { // body at a limited speed
    if (!kbps) return res.end(body);
    const buf = Buffer.from(body), step = Math.max(1, Math.round(kbps * 128 / 20)); let i = 0;
    const next = () => { if (res.destroyed) return; if (i >= buf.length) return res.end(); res.write(buf.subarray(i, i += step)); setTimeout(next, 50); };
    next();
  };
  const listen = (handler) => new Promise((ok) => {
    const s = createSecureServer(tls, handler), open = new Set();
    s.on('session', (x) => { open.add(x); x.on('close', () => open.delete(x)); x.on('error', () => {}); });
    s.on('secureConnection', (x) => x.on('error', () => {})); s.on('sessionError', () => {});
    s.dropAll = () => { for (const x of open) x.destroy(); };
    s.listen(0, 'localhost', () => ok(s));
  });

  const apiServer = await listen((req, res) => {
    const path = req.url.replace(/^\/(sleeper\/v1|fantasycalc|github)/, (m) => (m === '/sleeper/v1' ? '' : m));
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    api.seen.push({ at: Date.now(), path, auth: req.headers.authorization || null });
    const send = () => {
      if (res.destroyed) return;
      const status = api.status(path);
      if (status === 'hang') return;
      if (status === 'drop') return res.stream ? res.stream.destroy() : req.socket.destroy();
      const body = status === 200 ? (api.body(path) ?? answer(path, req)) : '{}';
      if (body == null) { api.unknown.push(path); res.writeHead(404, cors); return res.end(); }
      res.writeHead(status, { ...cors, 'content-type': 'application/json' });
      slowEnd(res, body, app.kbps);
    };
    const wait = api.delay(path);
    if (wait) setTimeout(send, wait); else send();
  });
  const answer = (path, req) => {
    let m;
    if (path === '/state/nfl') return fixture('state.json');
    if (path === '/players/nfl') return players;
    if (/^\/user\/[^/]+$/.test(path)) return fixture('user.json');
    if ((m = path.match(/^\/user\/\d+\/leagues\/nfl\/(\d{4})$/))) {
      if (m[1] !== season) return '[]';
      const two = JSON.parse(fixture('leagues-2026.json'));
      return JSON.stringify(LEAGUES.slice(0, leagues).map((id, i) => ({ ...two.find((l) => l.league_id === (LIKE[id] || id)), league_id: id, name: NAMES[i] })));
    }
    if ((m = path.match(/^\/league\/(\d+)\/(.+)$/))) {
      const file = m[2].replace('/', '-').replace(/^transactions-\d+$/, 'transactions');
      return fixture(`league-${LIKE[m[1]] || m[1]}/${file}.json`) ?? (file.startsWith('matchups') ? '[]' : null);
    }
    if ((m = path.match(/^\/draft\/(\d+)$/))) for (const l of LEAGUES.slice(0, 2)) { const d = JSON.parse(fixture(`league-${l}/drafts.json`)).find((x) => x.draft_id === m[1]); if (d) return JSON.stringify(d); }
    if (/^\/draft\/\d+\/(picks|traded_picks)$/.test(path)) return '[]';
    if (path.startsWith('/fantasycalc')) return fixture('fantasycalc.json');
    if ((m = path.match(/^\/github\/repos\/someone\/data\/contents\/(.+)$/)) && req.headers.authorization === 'Bearer synthetic-token') return fixture(`datarepo/${m[1]}`);
    return null;
  };

  const apiBase = `https://localhost:${apiServer.address().port}`;
  let rewritten = 0;
  const appServer = await listen((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    app.seen.push(path);
    if (app.up === 'hang') return; // accepts the connection, never answers
    if (!app.up) return res.stream ? res.stream.session.destroy() : req.socket.destroy();
    const file = join(ROOT, path === '/' ? 'index.html' : path);
    if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    let body = readFileSync(file);
    if (extname(file) === '.js') {
      const text = body.toString();
      const changed = text.replaceAll("'https://api.sleeper.app", `'${apiBase}/sleeper`).replaceAll("'https://api.fantasycalc.com", `'${apiBase}/fantasycalc`).replaceAll('`https://api.github.com', `\`${apiBase}/github`);
      if (changed !== text) rewritten++;
      body = Buffer.from(changed);
    }
    if (app.edit) body = Buffer.from(app.edit(path, body.toString()) ?? body);
    setTimeout(() => { if (res.destroyed) return; res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', ...(typeof app.headers === 'function' ? app.headers(path) : app.headers) }); slowEnd(res, body, app.kbps); }, app.delay);
  });
  const base = `https://localhost:${appServer.address().port}/`;
  const browser = await /* names our own certificate as good; whether Chromium then keeps files across restarts was not settled */ chromium.launch({ args: [`--ignore-certificate-errors-spki-list=${createHash('sha256').update(new X509Certificate(readFileSync(cert)).publicKey.export({ type: 'spki', format: 'der' })).digest('base64')}`],  args: ['--ignore-certificate-errors', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const contexts = new Set();

  const lab = {
    base, apiBase, app, api, browser, problems: [],
    async context({ size = 'normal', sw = 'block', ...more } = {}) {
      const c = await browser.newContext({ viewport: SIZES[size], isMobile: size !== 'desktop', hasTouch: size !== 'desktop', deviceScaleFactor: size === 'desktop' ? 1 : 2, serviceWorkers: sw, ignoreHTTPSErrors: true, ...more });
      contexts.add(c);
      return c;
    },
    async phone(options = {}, context = null) {
      const c = context || await lab.context(options);
      const page = await c.newPage();
      page.on('pageerror', (e) => lab.problems.push(`page error: ${e.message}`));
      return page;
    },
    // The owner's set-up: account, league types, one season profile, this week's files. Through the app's own store.
    async seed(page, { types = true, weekly = true, auto = false } = {}) {
      if (!page.url().startsWith(base)) { await page.goto(base); await page.waitForSelector('.app-content .view'); }
      const files = Object.fromEntries(['rankings-season.csv', 'weekly-flex.csv', 'weekly-qb.csv'].map((f) => [f, fixture(f)]));
      await page.evaluate(async ({ files, ids, dynasty, types, weekly, auto, season }) => {
        const store = await import('/js/store.js');
        const csv = await import('/js/lib/csv.js');
        store.setSettings({ username: 'smoketest', userId: '900000000000000001', season });
        const p = await store.addProfile({ name: 'Smoke Rankings', type: 'dynasty', rows: csv.parseRankingsCsv(files['rankings-season.csv']).rows });
        for (const id of ids) { if (types) store.updateMap('leagueTypes', id, dynasty.includes(id) ? 'dynasty' : 'redraft'); store.updateMap('assignments', id, p.id); }
        store.updateMap('commishFlags', ids[1], true);
        if (weekly) {
          const set = await store.addWeeklySet({ name: 'Smoke week', file: { label: 'RB/TE/WR', rows: csv.parseWeeklyRankingsCsv(files['weekly-flex.csv']).rows, week: 15 } });
          await store.addWeeklyFile(set.id, { label: 'QB', rows: csv.parseWeeklyRankingsCsv(files['weekly-qb.csv']).rows, week: 15 });
        }
        if (auto) { localStorage.setItem('ffcc:rankingsToken', 'synthetic-token'); store.setSettings({ autoRankings: { ...store.getState().settings.autoRankings, repo: 'someone/data' } }); }
      }, { files, ids: LEAGUES.slice(0, leagues), dynasty: [...DYNASTY], types, weekly, auto, season });
      await page.reload();
      await settle(page);
    },
    pull() { appServer.dropAll(); apiServer.dropAll(); }, // cut every open connection
    async close() { for (const c of contexts) await c.close().catch(() => {}); await browser.close(); lab.pull(); appServer.close(); apiServer.close(); if (rewritten < 3) throw new Error(`API addresses were rewritten in ${rewritten} files, expected 3`); },
  };
  return lab;
}

// Wait until nothing on the screen is loading any more.
export async function settle(page, timeout = 20000) {
  await page.waitForFunction(() => document.querySelector('.app-content')?.hasChildNodes() && !document.querySelector('.app-content .loading'), null, { timeout, polling: 50 }).catch(() => {});
  await page.waitForTimeout(120);
}
export async function go(page, route, league = null) {
  if (league) await page.evaluate(async (id) => (await import('/js/store.js')).setGlobalLeague(id), league);
  await page.evaluate((h) => { location.hash = h; }, `#/${route}`);
  await settle(page);
}
export const SCREENS = ['home', 'commish/messages', 'commish/dues', 'tools/playoff', 'tools/draft', 'setup',
  ...['lineup', 'matchup', 'freeagents', 'rosterrank', 'tradefinder', 'draft', 'targets', 'transactions', 'waivers'].map((v) => `leagues/${v}`)];
export const screenText = (page) => page.evaluate(() => document.querySelector('.app-content').innerText);

export function save(name, data, about) {
  const out = { _meta: { label: 'SYNTHETIC data, measured in Chromium', script: `browser/${process.argv[1].split('/').pop()}`, ...about }, ...data };
  writeFileSync(join(RESULTS, name), JSON.stringify(out, null, 1) + '\n');
  return out;
}
