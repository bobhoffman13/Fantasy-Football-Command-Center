// Runs the real app (served read-only from the repository) in the installed Chrome, against a
// local HTTPS stand-in for api.sleeper.app, api.fantasycalc.com and api.github.com.
//
// Unlike test/smoke/smoke.mjs this does not intercept requests inside Playwright, so service
// worker behaviour, offline mode, hung connections and half answers are the browser's own.
// Nothing can leave the machine: Chrome gets no proxy and every other host name is unresolvable.

import { createServer as createHttp } from 'node:http';
import { createServer as createHttps } from 'node:https';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { ME, DATA_REPO, TOKEN } from './world.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
export const TMP = join(tmpdir(), 'audit-app');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function certificate() {
  mkdirSync(TMP, { recursive: true });
  const key = join(TMP, 'key.pem'), cert = join(TMP, 'cert.pem');
  if (!existsSync(cert)) execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-subj', '/CN=localhost', '-days', '30'], { stdio: 'ignore' });
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

// Static server for the app. opts.headers(path) adds headers; opts.delay(path) ms; opts.hang(path) never answers.
export async function appServer(opts = {}) {
  const log = [];
  const cfg = { headers: () => ({}), delay: () => 0, hang: () => false, transform: null, gzip: false, ...opts };
  const server = createHttp(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    log.push({ t: Date.now(), path });
    if (cfg.hang(path)) return;
    const d = cfg.delay(path);
    if (d) await sleep(d);
    const file = join(ROOT, path.endsWith('/') ? `${path}index.html` : path);
    if (path === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (path === '/__blank') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><title>blank</title>'); return; }
    if (!file.startsWith(ROOT) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    let body = readFileSync(file);
    if (cfg.transform) body = cfg.transform(path, body) ?? body;
    const head = { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', ...cfg.headers(path) };
    if (cfg.gzip && !/\.(png)$/.test(file)) { body = gzipSync(body); head['Content-Encoding'] = 'gzip'; }
    res.writeHead(200, { ...head, 'Content-Length': body.length });
    res.end(body);
  });
  await new Promise((r) => server.listen(opts.port || 0, '127.0.0.1', r));
  return { server, log, cfg, port: server.address().port, base: `http://127.0.0.1:${server.address().port}/`, close: () => { server.closeAllConnections?.(); return new Promise((r) => server.close(r)); } };
}

// The API stand-in. world.rules: [{ match: RegExp on "host/path", status, body, delay, hang, destroy, partial, times }]
export async function apiServer(world, { gzip = false } = {}) {
  const log = [];
  world.rules = world.rules || [];
  const cache = new Map();
  const json = (v) => { let s = cache.get(v); if (!s) { s = JSON.stringify(v); if (v && typeof v === 'object' && s.length > 1e6) cache.set(v, s); } return s; };
  const sha = (t) => createHash('sha256').update(t).digest('hex');
  const repoFiles = () => world.repoFiles || {};
  const manifest = () => world.manifest || ({ version: 1, updatedAt: world.repoUpdatedAt || '2026-12-20T15:15:00.000Z', files: Object.fromEntries(Object.entries(repoFiles()).map(([p, t]) => [p, { kind: p.split('/')[0], sha256: sha(t), rows: t.trim().split('\n').length - 1, savedAt: world.repoSavedAt || '2026-12-20T15:15:00.000Z' }])) });

  function sleeper(p) {
    let m;
    if (p === '/state/nfl') return world.state;
    if (p === '/players/nfl') return world.players;
    if (/^\/user\/[^/]+$/.test(p)) return { user_id: ME, username: 'example', display_name: 'Me' };
    if ((m = p.match(/^\/user\/[^/]+\/leagues\/nfl\/(\d{4})$/))) return m[1] === String(world.leagues[0]?.season) ? world.leagues : (world.nextLeagues?.[m[1]] || []);
    if ((m = p.match(/^\/league\/(\d+)\/(rosters|users|drafts|traded_picks)$/))) return world.data[m[1]]?.[m[2]];
    if ((m = p.match(/^\/league\/(\d+)\/matchups\/(\d+)$/))) return world.data[m[1]]?.matchups[m[2]] || [];
    if ((m = p.match(/^\/league\/(\d+)\/transactions\/(\d+)$/))) return world.data[m[1]] ? world.data[m[1]].transactions.filter((t) => String(t.leg) === m[2]) : undefined;
    const byDraft = (id) => Object.values(world.data).find((d) => d.drafts.some((x) => x.draft_id === id));
    if ((m = p.match(/^\/draft\/(\w+)$/))) return byDraft(m[1])?.drafts.find((x) => x.draft_id === m[1]);
    if ((m = p.match(/^\/draft\/(\w+)\/picks$/))) return byDraft(m[1])?.picks;
    if ((m = p.match(/^\/draft\/(\w+)\/traded_picks$/))) return byDraft(m[1])?.draft_traded_picks;
    return undefined;
  }

  const server = createHttps(certificate(), async (req, res) => {
    const host = (req.headers.host || '').split(':')[0];
    const url = new URL(req.url, 'https://x');
    const entry = { t: Date.now(), host, path: url.pathname, method: req.method, auth: !!req.headers.authorization, status: null, sw: req.headers['sec-fetch-dest'] };
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, accept', 'Access-Control-Max-Age': '600' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    log.push(entry);
    const rule = world.rules.find((r) => r.match.test(host + url.pathname) && (r.times == null || r.times-- > 0));
    const wait = rule?.delay ?? world.delay ?? 0;
    if (wait) await sleep(wait);
    if (rule?.hang) { entry.status = 'hang'; return; }
    if (rule?.destroy) { entry.status = 'destroy'; req.socket.destroy(); return; }
    let status = rule?.status || 200, body, type = 'application/json';
    if (rule && 'body' in rule) body = typeof rule.body === 'string' ? rule.body : JSON.stringify(rule.body);
    else if (host === 'api.sleeper.app') { const v = sleeper(url.pathname.replace(/^\/v1/, '')); if (v === undefined) { status = 404; body = 'null'; } else body = json(v); }
    else if (host === 'api.fantasycalc.com') body = json(world.consensus);
    else if (host === 'api.github.com') {
      const m = url.pathname.match(new RegExp(`^/repos/${DATA_REPO}/contents/(.+)$`));
      type = 'text/plain';
      if (req.headers.authorization !== `Bearer ${TOKEN}`) { status = 401; body = '{"message":"Bad credentials"}'; }
      else if (m && m[1] === 'manifest.json') body = JSON.stringify(manifest());
      else if (m && repoFiles()[m[1]] != null) body = repoFiles()[m[1]];
      else { status = 404; body = '{"message":"Not Found"}'; }
    } else { status = 404; body = ''; }
    entry.status = status;
    if (rule?.partial) { res.writeHead(status, { ...cors, 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) }); res.write(body.slice(0, rule.partial)); setTimeout(() => req.socket.destroy(), 30); entry.status = 'partial'; return; }
    let out = Buffer.from(body); const head = { ...cors, 'Content-Type': type };
    if (gzip) { const k = `gz:${body.length}:${url.pathname}`; let g = cache.get(k); if (!g) { g = gzipSync(out); if (out.length > 1e6) cache.set(k, g); } out = g; head['Content-Encoding'] = 'gzip'; }
    res.writeHead(status, { ...head, 'Content-Length': out.length });
    res.end(out);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, log, port: server.address().port, flush: () => cache.clear(), close: () => { server.closeAllConnections?.(); return new Promise((r) => server.close(r)); } };
}

export async function launchChrome(api) {
  const { chromium } = await import(join(ROOT, 'node_modules', 'playwright', 'index.mjs'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/proxy|token|secret|key/i.test(k)));
  const hosts = ['api.sleeper.app', 'api.fantasycalc.com', 'api.github.com'].map((h) => `MAP ${h} 127.0.0.1:${api.port}`).join(', ');
  return chromium.launch({
    executablePath: '/usr/bin/google-chrome', env,
    args: ['--no-proxy-server', '--ignore-certificate-errors', '--disable-background-networking', '--disable-component-update', `--host-resolver-rules=${hosts}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`],
  });
}

export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, ignoreHTTPSErrors: true };

// Settings + rankings as the owner would have them, written straight into the browser's storage.
export function seedState(world, { parse, weeklyWeek, uploadedAt = Date.now(), files = ['flex', 'qb', 'k', 'dst'], settings = {}, sync = false, types = true } = {}) {
  const { parseRankingsCsv, parseWeeklyRankingsCsv } = parse;
  const profiles = [
    { id: 'p_dyn', name: 'Dynasty board', type: 'dynasty', rows: parseRankingsCsv(world.csv.season).rows, uploadedAt },
    { id: 'p_red', name: 'Redraft board', type: 'redraft', rows: parseRankingsCsv(world.csv.season).rows, uploadedAt },
  ];
  const LABEL = { flex: 'RB/TE/WR', qb: 'QB', k: 'K', dst: 'DEF' };
  const weeklySets = files.length ? [{ id: 'w_1', name: 'Half PPR', files: files.map((f) => { const x = parseWeeklyRankingsCsv(world.csv[f]); return { id: `f_${f}`, label: LABEL[f], week: weeklyWeek !== undefined && f !== 'k' ? weeklyWeek : x.week, rows: x.rows, uploadedAt }; }) }] : [];
  return {
    settings: {
      username: 'example', userId: ME, season: world.leagues[0]?.season || '2026', riskMode: 'warn',
      leagueTypes: types ? Object.fromEntries(world.leagues.map((l) => [l.league_id, l._kind])) : {},
      assignments: Object.fromEntries(world.leagues.map((l) => [l.league_id, l._kind === 'dynasty' ? 'p_dyn' : 'p_red'])),
      weeklyDefaultId: weeklySets.length ? 'w_1' : '', globalLeagueId: world.leagues[0]?.league_id || '',
      ...(sync ? { autoRankings: { repo: DATA_REPO, applied: {}, weeklySetId: '', dynastyProfileId: '', lastCheck: 0, lastResult: null } } : {}),
      ...settings,
    },
    profiles, weeklySets, token: sync ? TOKEN : null,
  };
}

// Writes seedState() output into the page's origin before the app starts.
export async function seedBrowser(page, base, seed) {
  await page.goto(`${base}__blank`);
  await page.evaluate(async (s) => {
    localStorage.setItem('ffcc:settings', JSON.stringify(s.settings));
    if (s.token) localStorage.setItem('ffcc:rankingsToken', s.token);
    const db = await new Promise((res, rej) => { const r = indexedDB.open('ffcc', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(s.profiles, 'profiles'); tx.objectStore('kv').put(s.weeklySets, 'weeklyRankings'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    db.close();
  }, seed);
}

// Wait until no spinner is left in the main area.
export async function settled(page, timeout = 30000) {
  await page.waitForFunction(() => document.querySelector('.app-content')?.childElementCount && !document.querySelector('.app-content .loading'), null, { timeout });
  await page.waitForTimeout(80);
}
export const go = async (page, route) => { await page.evaluate((h) => { location.hash = h; }, `#/${route}`); await settled(page); };
export const text = (page, sel = '.app-content') => page.evaluate((s) => document.querySelector(s)?.innerText || '', sel);
export const appParsers = () => import(join(ROOT, 'js', 'lib', 'csv.js'));

// Collects page errors, console errors and requests that went nowhere.
export function watch(page) {
  const seen = { errors: [], failed: [] };
  page.on('pageerror', (e) => seen.errors.push(`page: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') seen.errors.push(`console: ${m.text()}`); });
  page.on('requestfailed', (r) => seen.failed.push(r.url()));
  return seen;
}

// One browser, one world, cleaned up afterwards. fn({ page, ctx, app, api, world, seen, browser })
export async function withApp({ world, seed = {}, app: appOpts = {}, context = {}, sw = 'block', clock = null, boot = true, gzip = false }, fn) {
  const app = await appServer(appOpts), api = await apiServer(world, { gzip });
  const browser = await launchChrome(api);
  try {
    const ctx = await browser.newContext({ ...PHONE, serviceWorkers: sw, ...context });
    const page = await ctx.newPage();
    const seen = watch(page);
    if (clock) await page.clock.install({ time: new Date(clock) });
    if (seed) await seedBrowser(page, app.base, seedState(world, { parse: await appParsers(), ...(clock ? { uploadedAt: +new Date(clock) } : {}), ...seed }));
    if (boot) { await page.goto(app.base); await settled(page); }
    return await fn({ page, ctx, app, api, world, seen, browser });
  } finally { await browser.close(); await app.close(); await api.close(); }
}
