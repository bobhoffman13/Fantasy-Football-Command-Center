// The whole way of "Refresh rankings", with invented data: the app in a phone-size browser -> the real refresh service
// -> the real downloader (fetch.mjs, in its own hidden browser) -> an invented provider on this computer -> a local git
// repository in place of the private one -> back to the app. Nothing outside this computer is contacted.
// In place of Tailscale: requests to the ts.net name are handed to the service with the owner's login added.
//
//   npm run test:smoke      (heavy: starts Chromium; REFRESH_SHOTS=/dir saves a picture per scenario)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, rmSync } from 'node:fs';
import { execFileSync, execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createRefreshService, runFetch, LIMITS } from '../../tools/rankings-fetch/service.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIX = join(ROOT, 'test', 'smoke', 'fixtures');
const SHOTS = process.env.REFRESH_SHOTS || '';
const KEY = 'invented-key-0123456789-0123456789';
const PC = 'https://ffcc-refresh.example.ts.net', OWNER = 'owner@example.invalid', LEAGUE = '1100000000000000001';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json' };
const listen = (server) => new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The fixture's dynasty list with the provider's scoring mark; change(row) edits [rank, player, pos, team, value, lifetime].
function dynastyCsv(change = (r) => r) {
  const [head, ...rows] = readFileSync(join(FIX, 'datarepo', 'dynasty', 'superflex-tep.csv'), 'utf8').trim().split('\n');
  return `${head},Type\n${rows.map((l) => `${change(l.split(',')).join(',')},2qbtep`).join('\n')}\n`;
}
const POS = { QB: ['QB'], Flex: ['RB', 'WR', 'TE'], DST: ['DST'], K: ['K'] };
const weeklyCsv = (position) => `Rank,"Full Name","Team Abbrev",Position,Week,"Projected Points"\n${Array.from({ length: 70 }, (_, i) => `${i + 1},"Invented ${position} ${String.fromCharCode(65 + (i % 26))}${i}",BUF,${POS[position][i % POS[position].length]},15,${(30 - i / 5).toFixed(1)}`).join('\n')}\n`;

// The invented provider: a sign-in form, scoring buttons that change the download link, and the file.
function provider() {
  const p = { dynasty: dynastyCsv(), downloads: [], signIns: 0, delay: 0 };
  p.server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'), signedIn = /ok=1/.test(req.headers.cookie || '');
    const html = (body, h = {}) => { res.writeHead(200, { 'Content-Type': 'text/html', ...h }); res.end(`<!doctype html><body>${body}`); };
    if (url.pathname === '/login/' && req.method === 'POST') { p.signIns++; return html('Welcome', { 'Set-Cookie': 'ok=1; Path=/' }); }
    if (url.pathname === '/login/') return html('<form method="post"><input id="user_login" name="u"><input id="user_pass" name="p" type="password"><input type="submit" name="submit" value="Log in"></form>');
    if (!signedIn) return html('Please sign in');
    if (url.pathname === '/player-rankings/') {
      const type = url.searchParams.get('rankType'), position = url.searchParams.get('position');
      return html(`<button onclick="pick('superflex')">SuperFlex</button><button onclick="pick('tep')">TE Premium</button><button onclick="half()">Half</button>
        <a id="dl" href="/download.php?ranking=${type}&position=${position}&scoringType=ppr&scoringOption=">Download</a>
        <script>const on=[],a=document.getElementById('dl');const put=(k,v)=>{const u=new URL(a.href);u.searchParams.set(k,v);a.setAttribute('href',u.pathname+u.search);};
        function pick(x){on.push(x);put('scoringOption',on.join(','));}function half(){put('scoringType','half');}</script>`);
    }
    if (url.pathname === '/download.php') {
      const kind = url.searchParams.get('ranking'), position = url.searchParams.get('position');
      p.downloads.push(`${kind}/${position}`);
      await sleep(p.delay);
      res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="r.csv"' });
      return res.end(kind === 'dynasty' ? p.dynasty : weeklyCsv(position));
    }
    res.writeHead(404); res.end();
  });
  return p;
}

test('refresh from the phone: phone -> PC -> phone, and everything that can go wrong', { timeout: 400_000 }, async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'ffcc-e2e-')), at = (...p) => join(home, ...p);
  const site = provider(), sitePort = await listen(site.server);
  // --- the pretend PC ---
  mkdirSync(at('bin'));
  writeFileSync(at('credentials.env'), 'PP_USER=invented\nPP_PASS=invented\n');
  writeFileSync(at('config.json'), '{}');
  let pcAi = true; const aiMode = (on) => { pcAi = on; writeFileSync(at('bin', 'ai-mode'), `#!/bin/sh\nexit ${on ? 0 : 1}\n`); chmodSync(at('bin', 'ai-mode'), 0o755); };
  aiMode(true);
  const env = { ...process.env, PATH: `${at('bin')}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
    FFCC_RANKINGS_DIR: at('rankings'), FFCC_DATA_REPO_DIR: at('clone'), FFCC_CREDENTIALS_FILE: at('credentials.env'), FFCC_BROWSER_PROFILE: at('profile'),
    FFCC_REFRESH_CONFIG: at('config.json'), FFCC_PROVIDER_URL: `http://127.0.0.1:${sitePort}` };
  delete env.FFCC_LOCKED;
  for (const who of ['AUTHOR', 'COMMITTER']) { env[`GIT_${who}_NAME`] = 'Synthetic'; env[`GIT_${who}_EMAIL`] = 'synthetic@example.invalid'; }
  const git = (...a) => execFileSync('git', a, { cwd: home, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1e8 });
  git('init', '-q', '--bare', '-b', 'main', 'remote.git'); git('clone', '-q', 'remote.git', 'clone');
  git('-C', 'clone', 'checkout', '-q', '-b', 'main'); git('-C', 'clone', 'commit', '-q', '--allow-empty', '-m', 'start'); git('-C', 'clone', 'push', '-q', '-u', 'origin', 'main');
  const published = (path) => { try { return git('-C', 'remote.git', 'show', `main:${path}`); } catch { return null; } };
  const hook = at('remote.git', 'hooks', 'pre-receive');
  const uploads = (ok) => { if (ok) rmSync(hook, { force: true }); else { mkdirSync(dirname(hook), { recursive: true }); writeFileSync(hook, '#!/bin/sh\nexit 1\n'); chmodSync(hook, 0o755); } };
  const STATE = at('rankings', 'state.json');
  const hoursPass = () => { const s = JSON.parse(readFileSync(STATE, 'utf8')); for (const k of ['dynastyCheckedAt', 'weeklyDoneAt']) if (s[k]) s[k] -= 3600e3; s.tries = null; s.jobTries = null; writeFileSync(STATE, JSON.stringify(s)); };

  // --- the app's web server; the service needs to know its address ---
  const web = createServer((req, res) => {
    let file = join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (file.endsWith('/')) file += 'index.html';
    if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(readFileSync(file));
  });
  const origin = `http://127.0.0.1:${await listen(web)}`;
  let child = null; const start = runFetch(env);
  const service = createRefreshService({ root: at('rankings'), limits: { ...LIMITS, perDay: 100, keep: 500 }, run: (...a) => (child = start(...a)), mode: async () => ({ ready: pcAi, mode: pcAi ? 'ai' : 'gaming' }),
    config: { key: KEY, allowedUser: OWNER, host: new URL(PC).host, origin, manualLive: true } });
  const servicePort = await listen(service);
  // What `tailscale serve` does: puts the key in front of the path; the name and the caller come in their own headers.
  const viaTailscale = (method, path, body) => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: servicePort, method, path: `/${KEY}${path}`, headers: { host: new URL(PC).host, 'x-forwarded-host': new URL(PC).host, origin, 'content-type': 'application/json', 'tailscale-user-login': net.login } },
      (res) => { let text = ''; res.on('data', (d) => { text += d; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: text })); });
    req.on('error', reject); req.end(body || undefined);
  });

  const browser = await chromium.launch(), problems = [];
  t.after(async () => { await browser.close(); child?.stop(); for (const s of [web, service, site.server]) { s.close(); s.closeAllConnections(); } await sleep(200); rmSync(home, { recursive: true, force: true, maxRetries: 5 }); });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block' });
  const net = { pc: true, service: true, replies: true, login: OWNER, github: true, tokens: new Set(), toPc: 0 };
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => { problems.push(`unexpected request: ${r.request().url()}`); return r.abort(); });
  await context.route('https://api.fantasycalc.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: readFileSync(join(FIX, 'fantasycalc.json')) }));
  await context.route('https://api.sleeper.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: readFileSync(join(FIX, 'scores-regular-2026-15.json')) }));
  await context.route('https://api.sleeper.app/**', (r) => {
    const p = new URL(r.request().url()).pathname.replace('/v1', ''); let m;
    const f = p === '/state/nfl' ? 'state.json' : p === '/players/nfl' ? 'players.json' : (m = p.match(/leagues\/nfl\/(\d+)/)) ? `leagues-${m[1]}.json` : /^\/user\/[^/]+$/.test(p) ? 'user.json'
      : (m = p.match(/^\/league\/(\d+)\/matchups\/(\d+)/)) ? `league-${m[1]}/matchups-${m[2]}.json` : (m = p.match(/^\/league\/(\d+)\/(\w+)/)) ? `league-${m[1]}/${m[2]}.json` : '';
    return r.fulfill({ status: 200, contentType: 'application/json', body: f && existsSync(join(FIX, f)) ? readFileSync(join(FIX, f)) : '[]' });
  });
  await context.route('https://api.github.com/**', (r) => {
    if (r.request().method() !== 'GET') problems.push('the phone tried to write to GitHub');
    net.tokens.add(r.request().headers().authorization);
    const text = net.github ? published(new URL(r.request().url()).pathname.split('/contents/')[1]) : null;
    return r.fulfill(text == null ? { status: 500, body: '' } : { status: 200, contentType: 'text/plain', body: text });
  });
  await context.route(`${PC}/**`, async (r) => {
    net.toPc++;
    if (!net.pc) return r.abort('timedout');
    if (!net.service) return r.fulfill({ status: 502, body: '' }); // Tailscale's own error page, without permission to read it
    if (/authorization|cookie/i.test(Object.keys(r.request().headers()).join())) problems.push('a credential was sent to the PC');
    const a = await viaTailscale(r.request().method(), new URL(r.request().url()).pathname, r.request().postData());
    if (!net.replies) return r.abort('connectionreset'); // it arrived, the answer did not
    return r.fulfill({ status: a.status, headers: a.headers, body: a.body });
  });

  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  const watch = () => page.evaluate(async () => { const r = await import('/js/refresh.js'); Object.assign(r.TIMING, { poll: 60, lost: 3, syncTries: 3, syncWait: 150 }); window.phases = []; window.last = r.refreshState(); r.onRefresh((j) => { window.last = j; if (window.phases.at(-1) !== j.phase) window.phases.push(j.phase); }); });
  const press = async (name) => { await page.evaluate(() => { window.phases = []; window.last = null; }); await page.getByRole('button', { name, exact: true }).first().click(); };
  // The predicate must not be async: Playwright takes a promise for "true".
  const ended = async () => { await page.waitForFunction(() => window.last?.endedAt > 0, null, { timeout: 45_000, polling: 100 }); return page.evaluate(() => ({ ...window.last, phases: window.phases })); };
  const phone = () => page.evaluate(async () => { const s = await import('/js/store.js'), p = s.getProfiles()[0], a = s.getState().settings.autoRankings; return { first: p?.rows[0]?.name, rows: p?.rows.length, id: p?.id, assigned: s.getState().settings.assignments, checkedAt: a.manifest?.checks?.['dynasty/superflex-tep.csv']?.checkedAt, weekly: s.getWeeklySets().length }; });
  const shot = async (name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); } };
  const showCard = () => page.locator('.refresh-card').scrollIntoViewIfNeeded();
  const setup = async () => { await page.evaluate(() => { location.hash = '#/setup'; }); await showCard(); };

  await page.goto(`${origin}/#/setup`);
  await page.getByPlaceholder('Sleeper username').fill('x'); await page.getByPlaceholder('Season').fill('2026');
  await page.getByRole('button', { name: 'Connect', exact: true }).click(); await page.getByText('Connected — 2 leagues').waitFor();
  await page.evaluate(async (id) => { const s = await import('/js/store.js'), r = await import('/js/rankingsync.js'); s.updateMap('leagueTypes', id, 'dynasty'); s.setSettings({ autoRankings: { ...s.getState().settings.autoRankings, repo: 'example/invented' } }); r.setToken('read-only-token'); s.setGlobalLeague(id); }, LEAGUE);
  await page.evaluate(() => { location.hash = '#/home'; }); await setup();
  assert.equal(await page.getByRole('button', { name: 'Refresh Dynasty Rankings' }).count(), 0, 'no button before the PC is connected');
  await page.locator('.refresh-setup summary').click();
  await page.getByLabel('Private address of the PC').fill('https://example.com'); await page.getByRole('button', { name: 'Save address' }).click();
  await page.getByText('The address must look like').waitFor();
  await page.getByLabel('Private address of the PC').fill(PC); await page.getByRole('button', { name: 'Save address' }).click();
  await watch();

  await t.test('first list: dynasty only', async () => {
    await press('Refresh Dynasty Rankings');
    const r = await ended();
    assert.equal(r.phase, 'complete', r.message);
    assert.deepEqual(site.downloads, ['dynasty/All'], 'no weekly file was asked for');
    assert.equal(published('weekly/qb.csv'), null);
    const p = await phone(); assert.deepEqual([p.rows, p.weekly], [334, 0]);
    await page.evaluate(async (id) => { const s = await import('/js/store.js'); s.updateMap('assignments', id, s.getProfiles()[0].id); }, LEAGUE);
  });

  await t.test('updated file, from a ranking screen: every step, new ranks, what changed for my teams', async () => {
    hoursPass(); const before = await phone(); site.downloads.length = 0; site.delay = 400;
    site.dynasty = dynastyCsv((r) => { if (r[0] === '1') r[0] = '2'; else if (r[0] === '2') r[0] = '1'; return r; }).replace(/^(.*\n)(.*\n)(.*\n)/, '$1$3$2');
    await page.evaluate(() => { location.hash = '#/leagues/rosterrank'; });
    await page.locator('.refresh-inline button').waitFor(); await press('Refresh Dynasty Rankings');
    await page.getByText('Downloading rankings').first().waitFor(); await shot('1-running');
    const r = await ended();
    assert.equal(r.phase, 'complete', r.message);
    assert.deepEqual(r.phases.filter((x) => x !== 'waiting' && x !== 'validating'), ['requesting', 'checking', 'downloading', 'syncing', 'recalculating', 'complete']);
    assert.match(r.message, /^2 players changed; (\d of them on your teams|none of them)/);
    const p = await phone();
    assert.notEqual(p.first, before.first); assert.equal(p.id, before.id); assert.deepEqual(p.assigned, before.assigned);
    await page.locator('.refresh-inline').getByText('Complete').waitFor(); await shot('2-complete');
    site.delay = 0;
  });

  await t.test('asked again at once: the provider is left alone', async () => {
    site.downloads.length = 0; await press('Refresh Dynasty Rankings');
    const r = await ended();
    assert.equal(r.phase, 'nochange'); assert.match(r.message, /checked \d+ min ago/); assert.equal(site.downloads.length, 0);
  });

  await t.test('unchanged file: "No changes", and the check time moves', async () => {
    hoursPass(); const before = await phone(); await setup(); await press('Refresh Dynasty Rankings');
    const r = await ended(), p = await phone();
    assert.equal(r.phase, 'nochange', r.message); assert.ok(Date.parse(p.checkedAt) > Date.parse(before.checkedAt)); assert.equal(p.first, before.first);
    await showCard(); await shot('3-nochange');
  });

  await t.test('malformed and wrongly scored files are refused; the last good list stays', async () => {
    const good = site.dynasty, before = await phone(), repo = published('dynasty/superflex-tep.csv');
    for (const [bad, why] of [['<html>Please sign in</html>', /not accepted/], [good.split('\n').slice(0, 20).join('\n'), /not accepted/], [good.replaceAll('2qbtep', '1qb'), /wrong scoring/]]) {
      hoursPass(); site.dynasty = bad; await press('Refresh Dynasty Rankings');
      const r = await ended(), p = await phone();
      assert.equal(r.phase, 'failed'); assert.match(r.message, why); assert.match(r.message, /last good rankings stay/);
      assert.deepEqual([p.first, p.rows, p.checkedAt], [before.first, before.rows, before.checkedAt], 'a failed check does not move the last successful one');
      assert.equal(published('dynasty/superflex-tep.csv'), repo);
    }
    await showCard(); await shot('4-malformed'); site.dynasty = good;
  });

  await t.test('PC off, and PC in gaming mode', async () => {
    hoursPass(); net.pc = false; await press('Refresh Dynasty Rankings');
    let r = await ended(); assert.equal(r.phase, 'unavailable'); assert.match(r.message, /off or asleep/); await showCard(); await shot('5-offline'); net.pc = true;
    aiMode(false); site.downloads.length = 0; await press('Refresh Dynasty Rankings');
    r = await ended(); assert.equal(r.phase, 'unavailable'); assert.match(r.message, /gaming mode/); assert.equal(site.downloads.length, 0); aiMode(true);
  });

  await t.test('test connection: every state in words, nothing downloaded, nothing used up', async () => {
    hoursPass(); await setup(); site.downloads.length = 0; const signIns = site.signIns, left = async () => JSON.parse((await viaTailscale('GET', '/v1/status')).body).allowance.left, before = await left();
    if (!(await page.getByLabel('Private address of the PC').isVisible())) await page.locator('.refresh-setup summary').click();
    const testIt = async () => { await page.getByRole('button', { name: 'Test connection' }).click(); await page.waitForFunction(() => /[✓✕–]/.test(document.querySelector('.refresh-test')?.textContent || '')); return page.locator('.refresh-test').innerText(); };
    assert.match(await testIt(), /PC ready to download\s+Everything works.*downloaded nothing/s); await showCard(); await shot('7-test-ok');
    aiMode(false); assert.match(await testIt(), /PC ready to download: no\s.*Gaming Mode/s); aiMode(true); await shot('8-test-gaming');
    net.pc = false; assert.match(await testIt(), /PC reachable: no\s.*Tailscale is not connected/s); assert.match(await page.locator('.refresh-status').innerText(), /Not connected/); net.pc = true; await shot('9-test-off');
    net.service = false; assert.match(await testIt(), /Refresh service running: no\s.*restarts by itself/s); net.service = true;
    net.login = 'someone@example.invalid'; assert.match(await testIt(), /Signed in as you: no\s.*your own account/s); net.login = OWNER;
    await page.getByLabel('Private address of the PC').fill('nonsense'); await page.getByRole('button', { name: 'Test connection' }).click(); await page.getByText('Enter the address first').waitFor();
    assert.deepEqual([site.downloads.length, site.signIns - signIns, await left()], [0, 0, before]);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(wide <= 0, `${wide}px too wide`);
  });

  await t.test('the card shows refreshes left and the next checks, and follows a refresh', async () => {
    await page.evaluate(() => { location.hash = '#/home'; }); await setup(); await page.getByText('Refreshes left today').waitFor();
    const facts = () => page.locator('.refresh-facts').innerText(), left = async () => Number((await facts()).match(/(\d+) of 100/)[1]), was = await left();
    assert.match(await facts(), /Dynasty\s+PC checked .* next automatic check about/);
    net.pc = false; await press('Refresh Dynasty Rankings'); await ended(); net.pc = true; // never arrived
    await page.evaluate(() => { location.hash = '#/home'; }); await setup(); await page.getByText('Refreshes left today').waitFor(); assert.equal(await left(), was);
    hoursPass(); await press('Refresh Dynasty Rankings'); await ended();
    await page.waitForFunction((n) => document.querySelector('.refresh-facts')?.textContent.includes(`${n} of 100`), was - 1); assert.match(await facts(), /can be refreshed again in 15 minutes/); await showCard(); await shot('10-status');
  });

  await t.test('the request arrives but its answer is lost, and the app is closed: one download', async () => {
    hoursPass(); site.downloads.length = 0; site.delay = 1500; net.replies = false; await press('Refresh Dynasty Rankings');
    await sleep(100); await page.reload(); net.replies = true; await watch(); await ended();
    await press('Refresh Dynasty Rankings'); const r = await ended(); assert.equal(r.phase, 'nochange', r.message);
    assert.equal(site.downloads.length, 1); site.delay = 0;
  });

  await t.test('duplicate requests: one download', async () => {
    hoursPass(); site.downloads.length = 0; site.delay = 500; const calls = net.toPc;
    await page.evaluate(async () => { window.phases = []; window.last = null; const r = await import('/js/refresh.js'); r.startRefresh('dynasty'); r.startRefresh('dynasty'); });
    const other = JSON.parse((await viaTailscale('POST', '/v1/refresh', JSON.stringify({ scope: 'dynasty', id: '00000000-0000-4000-8000-000000000099' }))).body);
    const r = await ended(); assert.equal(r.phase, 'nochange', r.message); assert.ok(net.toPc > calls);
    assert.ok(other.job.id); assert.equal(site.downloads.length, 1); site.delay = 0;
  });

  await t.test('failed synchronization: said so, and the next sync brings the list', async () => {
    hoursPass(); const before = await phone(); site.dynasty = dynastyCsv(); net.github = false; await press('Refresh Dynasty Rankings');
    const r = await ended(); assert.equal(r.phase, 'failed'); assert.match(r.message, /PC is finished, but this phone could not sync/); assert.equal((await phone()).first, before.first);
    await showCard(); await shot('6-sync-failed'); net.github = true;
    await page.getByRole('button', { name: 'Sync phone' }).click(); for (let i = 0; i < 100 && (await phone()).first === before.first; i++) await sleep(100);
    assert.notEqual((await phone()).first, before.first);
  });

  await t.test('failed upload on the PC: tried again without a second download', async () => {
    hoursPass(); site.dynasty = dynastyCsv((r) => { if (r[0] === '5') r[5] = '1'; return r; }); uploads(false); await press('Refresh Dynasty Rankings');
    let r = await ended(); assert.equal(r.phase, 'failed'); assert.match(r.message, /could not publish/); uploads(true); site.downloads.length = 0; await press('Refresh Dynasty Rankings');
    r = await ended(); assert.equal(r.phase, 'complete', r.message); assert.equal(site.downloads.length, 0);
  });

  await t.test('interrupted: the app is closed in the middle and goes on; a killed download fails and can be repeated', async () => {
    hoursPass(); site.delay = 2500; site.downloads.length = 0; await press('Refresh Dynasty Rankings'); await page.getByText('Downloading rankings').first().waitFor();
    await page.reload(); await watch(); let r = await ended(); assert.equal(r.phase, 'nochange', r.message); assert.equal(site.downloads.length, 1);
    hoursPass(); await setup(); await press('Refresh Dynasty Rankings'); await page.getByText('Downloading rankings').first().waitFor(); child.stop();
    r = await ended(); assert.equal(r.phase, 'failed'); assert.match(r.message, /stopped.*last good rankings stay/i); site.delay = 0;
    await sleep(300); await press('Refresh Dynasty Rankings'); r = await ended(); assert.equal(r.phase, 'nochange', r.message);
  });

  // The hourly job as the timer starts it. Returns when it has ended.
  const scheduled = (...a) => new Promise((resolve) => execFile(process.execPath, [join(ROOT, 'tools/rankings-fetch/fetch.mjs'), ...a], { env }, (e) => resolve(e?.code ?? 0)));
  const swap = (a, b) => dynastyCsv((r) => { if (r[0] === a) r[5] = b; return r; });

  await t.test('opened again long after the PC finished: the result is shown, not "too old"', async () => {
    hoursPass(); site.dynasty = swap('7', '2'); site.delay = 800; await press('Refresh Dynasty Rankings'); await page.getByText('Downloading rankings').first().waitFor();
    const { jobId, id } = await page.evaluate(() => window.last); await page.goto('about:blank');
    for (let i = 0; i < 100; i++) { if (JSON.parse((await viaTailscale('GET', `/v1/jobs/${jobId || id}`)).body).job.state === 'done') break; await sleep(100); }
    site.delay = 0; await page.goto(`${origin}/manifest.webmanifest`);
    await page.evaluate(() => { const j = JSON.parse(localStorage.getItem('ffcc:refreshJob')); j.startedAt -= 60 * 60000; localStorage.setItem('ffcc:refreshJob', JSON.stringify(j)); });
    await page.goto(`${origin}/#/setup`); await watch(); const r = await ended(); assert.equal(r.phase, 'complete', r.message);
  });

  await t.test('three failed refreshes: no fourth, but the schedule still downloads', async () => {
    const good = site.dynasty; hoursPass(); site.dynasty = 'broken';
    for (let i = 0; i < 3; i++) { await press('Refresh Dynasty Rankings'); assert.equal((await ended()).phase, 'failed'); }
    site.dynasty = good; site.downloads.length = 0; await press('Refresh Dynasty Rankings');
    assert.match((await ended()).message, /failed 3 times today/); assert.equal(site.downloads.length, 0);
    // It also waits for a download that is still running instead of giving up until the next hour.
    const lock = at('rankings', 'run.lock'); assert.ok(existsSync(lock));
    const holder = execFile('flock', [lock, 'sleep', '2']); await sleep(300);
    assert.equal(await scheduled('--only=dynasty'), 0); assert.deepEqual(site.downloads, ['dynasty/All']); assert.equal(holder.exitCode, 0);
  });

  await t.test('stopped while publishing: not called done, and the next hourly run publishes, in gaming mode too', async () => {
    hoursPass(); site.dynasty = swap('8', '3'); const was = published('dynasty/superflex-tep.csv');
    const slow = at('clone', '.git', 'hooks', 'pre-commit'), mark = at('committing');
    mkdirSync(dirname(slow), { recursive: true }); writeFileSync(slow, `#!/bin/sh\ntouch '${mark}'\nsleep 20\n`); chmodSync(slow, 0o755);
    await press('Refresh Dynasty Rankings'); for (let i = 0; i < 200 && !existsSync(mark); i++) await sleep(50);
    assert.ok(existsSync(mark)); child.stop(); const r = await ended(); rmSync(slow);
    assert.equal(r.phase, 'failed', r.message); assert.equal(published('dynasty/superflex-tep.csv'), was);
    assert.equal(JSON.parse(readFileSync(STATE, 'utf8')).unpublished, true);
    aiMode(false); await sleep(500); await scheduled(); aiMode(true);
    assert.equal(published('dynasty/superflex-tep.csv'), site.dynasty); assert.notEqual(site.dynasty, was);
  });

  await t.test('weekly only leaves dynasty alone', async () => {
    hoursPass(); site.downloads.length = 0;
    await page.evaluate(async () => (await import('/js/rankingsync.js')).syncRankings({ force: true })); // what the hourly run above published
    const before = await phone(); await press('Refresh Weekly Projections');
    const r = await ended(); assert.equal(r.phase, 'complete', r.message);
    assert.deepEqual(site.downloads, ['weekly/QB', 'weekly/Flex', 'weekly/DST', 'weekly/K']);
    const p = await phone(); assert.deepEqual([p.first, p.checkedAt, p.weekly], [before.first, before.checkedAt, 1]);
  });

  await t.test('joining a refresh of everything: followed as that, with both kinds of lists', async () => {
    hoursPass(); site.dynasty = swap('9', '4'); site.delay = 400; const before = await phone();
    await viaTailscale('POST', '/v1/refresh', JSON.stringify({ scope: 'all', id: '00000000-0000-4000-8000-0000000000aa' }));
    await press('Refresh Dynasty Rankings'); const r = await ended(); site.delay = 0;
    assert.deepEqual([r.phase, r.scope], ['complete', 'all'], r.message); assert.notEqual((await phone()).checkedAt, before.checkedAt);
  });

  await t.test('looking around does not pile up followers of the refresh', async () => {
    for (let i = 0; i < 12; i++) { await page.evaluate((h) => { location.hash = h; }, i % 2 ? '#/setup' : '#/leagues/rosterrank'); await sleep(60); }
    // A piece that was never seen on the screen is forgotten after half a minute: look a minute later.
    const [soon, later] = await page.evaluate(async () => { const { followed } = await import('/js/views/refreshui.js'), a = followed(), real = Date.now; Date.now = () => real() + 60000; try { return [a, followed()]; } finally { Date.now = real; } });
    assert.ok(later <= 2, `${soon} followers, ${later} a minute later`);
  });

  assert.deepEqual([...net.tokens], ['Bearer read-only-token']);
  assert.deepEqual(problems, []);
});
