// The refresh service on the PC (real HTTP on this computer, the download itself replaced) and the pure steps on the phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { spawn, execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRefreshService, LIMITS } from '../tools/rankings-fetch/service.mjs';
import { cleanUrl, phaseOf, missingOnPhone, changedPaths, summary, PHASES } from '../js/lib/refreshflow.js';

const KEY = 'invented-key-0123456789-0123456789';
const CONFIG = { key: KEY, allowedUser: 'owner@example.invalid', host: 'ffcc-refresh.example.ts.net', origin: 'https://app.example', manualLive: true };
// What `tailscale serve` sends; it puts the key in front of the path.
const HEADERS = { host: CONFIG.host, 'x-forwarded-host': CONFIG.host, origin: CONFIG.origin, 'tailscale-user-login': CONFIG.allowedUser, 'content-type': 'application/json' };
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

async function service(t, { config = CONFIG, limits = {}, state = {}, jobs = null } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ffcc-refresh-'));
  writeFileSync(join(root, 'state.json'), JSON.stringify(state));
  if (jobs) writeFileSync(join(root, 'refresh-jobs.json'), jobs);
  const clock = { now: Date.parse('2026-12-30T12:00:00') }, runs = [];
  const broken = { run: false };
  const run = (scope, id, step, exit) => { if (broken.run) throw new Error('cannot start'); const r = { scope, id, step, exit, stopped: false }; runs.push(r); return { stop: () => { r.stopped = true; } }; };
  const server = createRefreshService({ config, root, run, now: () => clock.now, limits: { ...LIMITS, ...limits } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); server.closeAllConnections(); rmSync(root, { recursive: true, force: true }); });
  const send = (method, path, body, headers = {}, key = `/${KEY}`) => new Promise((resolve, reject) => {
    const h = Object.fromEntries(Object.entries({ ...HEADERS, ...headers }).filter(([, v]) => v != null));
    const req = request({ port: server.address().port, host: '127.0.0.1', method, path: key + path, headers: h }, (res) => {
      let text = ''; res.on('data', (d) => { text += d; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: text ? JSON.parse(text) : null }));
    });
    req.on('error', reject); req.end(body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
  });
  return { root, clock, runs, send, broken, ask: (scope, id, h) => send('POST', '/v1/refresh', { scope, id: uuid(id) }, h), setState: (s) => writeFileSync(join(root, 'state.json'), JSON.stringify(s)) };
}

test('only the app, on the right name, by the owner', async (t) => {
  const s = await service(t);
  for (const h of [{ origin: 'https://evil.example' }, { origin: null }, { 'x-forwarded-host': 'other.example.ts.net' }, { 'x-forwarded-host': null }, { 'tailscale-user-login': 'someone@example.invalid' }, { 'tailscale-user-login': null }]) {
    const r = await s.ask('dynasty', 1, h);
    assert.equal(r.status, 403, JSON.stringify(h));
  }
  assert.equal((await s.ask('dynasty', 1, { origin: 'https://evil.example' })).headers['access-control-allow-origin'], undefined);
  assert.equal(s.runs.length, 0);
});

test('without the key everything is refused, also with a made-up login', async (t) => {
  const s = await service(t);
  for (const key of ['', '/wrong', `/${KEY}x`, `/${KEY.slice(1)}`, `//${KEY}`, `/x/../${KEY}`]) {
    for (const [m, p] of [['GET', '/v1/status'], ['OPTIONS', '/v1/refresh'], ['POST', '/v1/refresh']]) {
      const r = await s.send(m, p, null, {}, key);
      assert.deepEqual([r.status, r.body, r.headers['access-control-allow-origin']], [403, null, undefined], key);
    }
  }
  assert.equal((await s.send('GET', '/v1/status')).status, 200);
  for (const key of [undefined, '', 'short']) assert.throws(() => createRefreshService({ config: { ...CONFIG, key }, root: s.root, run() {} }), /key/);
});

test('a service without an owner, a name or permission for live downloads refuses', async (t) => {
  const none = await service(t, { config: { ...CONFIG, allowedUser: undefined } });
  assert.equal((await none.ask('dynasty', 1, { 'tailscale-user-login': null })).status, 403);
  const nameless = await service(t, { config: { ...CONFIG, host: undefined } });
  assert.equal((await nameless.ask('dynasty', 1)).status, 403);
  for (const manualLive of [undefined, false, 'true']) {
    const off = await service(t, { config: { ...CONFIG, manualLive } });
    const r = await off.ask('dynasty', 1);
    assert.deepEqual([r.status, r.body.error, off.runs.length], [403, 'not_enabled', 0]);
  }
});

test('nothing but the three fixed scopes is accepted', async (t) => {
  const s = await service(t);
  for (const body of [{ scope: 'dynasty; rm -rf /', id: uuid(1) }, { scope: '__proto__', id: uuid(1) }, { scope: ['dynasty'], id: uuid(1) }, { scope: 'dynasty', id: '--force' }, { scope: 'dynasty' }, 'not json', '[]', 'null', `"${'x'.repeat(5000)}"`]) {
    assert.equal((await s.send('POST', '/v1/refresh', body)).status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.equal((await s.ask('dynasty', 1, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await s.send('GET', '/v1/../state.json')).status, 404);
  assert.equal((await s.send('DELETE', '/v1/refresh')).status, 404);
  assert.equal(s.runs.length, 0);
});

test('the browser’s permission question is answered for the app only', async (t) => {
  const s = await service(t);
  const ok = await s.send('OPTIONS', '/v1/refresh', null, { 'tailscale-user-login': null });
  assert.deepEqual([ok.status, ok.headers['access-control-allow-origin']], [204, CONFIG.origin]);
  assert.equal((await s.send('OPTIONS', '/v1/refresh', null, { origin: 'https://evil.example' })).status, 403);
});

test('a job goes through its steps; the same tap, a second tap and another phone share it', async (t) => {
  const s = await service(t);
  assert.equal((await s.ask('dynasty', 1)).body.job.state, 'waiting');
  assert.equal((await s.ask('dynasty', 1)).body.job.id, uuid(1));
  const other = await s.ask('dynasty', 2);
  assert.deepEqual([other.body.job.id, other.body.joined], [uuid(1), true]);
  assert.equal((await s.ask('weekly', 3)).status, 409, 'another kind cannot join');
  assert.equal(s.runs.length, 1);
  for (const state of ['checking', 'downloading', 'validating', 'publishing']) {
    s.runs[0].step({ state });
    assert.equal((await s.send('GET', `/v1/jobs/${uuid(1)}`)).body.job.state, state);
  }
  s.runs[0].step({ state: 'done', files: [], changed: false }); s.runs[0].exit();
  assert.equal((await s.send('GET', `/v1/jobs/${uuid(1)}`)).body.job.state, 'done');
  assert.equal((await s.send('GET', `/v1/jobs/${uuid(9)}`)).status, 404);
});

test('checked a moment ago: the provider is not asked again, unless the phone cannot have the result', async (t) => {
  const s = await service(t);
  s.setState({ dynastyCheckedAt: s.clock.now - 5 * 60000 });
  const r = await s.ask('dynasty', 1);
  assert.deepEqual([r.body.job.state, s.runs.length], ['recent', 0]);
  assert.equal((await s.ask('all', 2)).status, 202, 'the weekly files were not checked');
  s.runs[0].exit();
  s.setState({ dynastyCheckedAt: s.clock.now - 5 * 60000, unpublished: true });
  assert.equal((await s.ask('dynasty', 3)).status, 202);
});

test('a daily limit, and a new day', async (t) => {
  const s = await service(t, { limits: { perDay: 2 } });
  for (const n of [1, 2]) { await s.ask('dynasty', n); s.runs.at(-1).step({ state: 'done' }); }
  assert.equal((await s.ask('dynasty', 3)).status, 429);
  s.clock.now += 24 * 3600e3;
  assert.equal((await s.ask('dynasty', 4)).status, 202);
});

test('a download that dies, hangs or was cut by a restart ends as failed', async (t) => {
  const s = await service(t, { limits: { jobMs: 60 } });
  await s.ask('dynasty', 1); s.runs[0].exit();
  assert.equal((await s.send('GET', `/v1/jobs/${uuid(1)}`)).body.job.code, 'interrupted');
  await s.ask('dynasty', 2);
  await new Promise((r) => setTimeout(r, 150));
  assert.deepEqual([(await s.send('GET', `/v1/jobs/${uuid(2)}`)).body.job.code, s.runs[1].stopped], ['expired', true]);
  s.runs[1].step({ state: 'done' });
  assert.equal((await s.send('GET', `/v1/jobs/${uuid(2)}`)).body.job.state, 'failed', 'a late word changes nothing');
  const again = await service(t, { jobs: JSON.stringify([{ id: uuid(5), scope: 'dynasty', state: 'downloading', createdAt: 1 }]) });
  assert.equal((await again.send('GET', `/v1/jobs/${uuid(5)}`)).body.job.code, 'interrupted');
  const broken = await service(t, { jobs: '{oops' });
  assert.equal((await broken.ask('dynasty', 6)).status, 202);
  assert.ok(existsSync(join(broken.root, 'refresh-jobs.json')) && !readFileSync(join(broken.root, 'refresh-jobs.json'), 'utf8').includes('owner@'));
});

test('a refresh that cannot be started or saved blocks nothing', async (t) => {
  const s = await service(t);
  t.mock.method(console, 'error', () => {});
  s.broken.run = true;
  assert.equal((await s.ask('dynasty', 1)).status, 500);
  s.broken.run = false;
  assert.equal((await s.ask('weekly', 2)).status, 202, 'the failed start left no job behind');
  mkdirSync(join(s.root, 'refresh-jobs.json.tmp')); // from now on saving fails
  s.runs[0].step({ state: 'downloading' });
  assert.equal((await s.send('GET', `/v1/jobs/${uuid(2)}`)).body.job.state, 'downloading');
  s.runs[0].step({ state: 'done' });
  assert.equal((await s.ask('dynasty', 3)).status, 500, 'not started without a record');
  assert.equal(s.runs.length, 1);
});

test('the program listens on this computer only and never prints the key', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'ffcc-refresh-'));
  writeFileSync(join(root, 'refresh.json'), JSON.stringify({ ...CONFIG, manualLive: false }));
  const env = { ...process.env, FFCC_REFRESH_CONFIG: join(root, 'refresh.json'), FFCC_RANKINGS_DIR: root, FFCC_REFRESH_PORT: '0' };
  const child = spawn(process.execPath, ['tools/rankings-fetch/service.mjs'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => { child.kill('SIGKILL'); rmSync(root, { recursive: true, force: true }); });
  const said = await new Promise((resolve, reject) => { child.stdout.once('data', (d) => resolve(String(d))); child.once('exit', () => reject(new Error('did not start'))); });
  assert.ok(!said.includes(KEY));
  const port = said.match(/on 127\.0\.0\.1:(\d+)/)[1];
  const status = await new Promise((resolve, reject) => request({ host: '127.0.0.1', port, path: `/${KEY}/v1/status`, headers: HEADERS }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject).end());
  assert.equal(status, 200);
});

// Linux 6.7 or newer; elsewhere the script refuses to start anything, which is what it should do.
test('the confined Tailscale node cannot reach programs on this computer', async (t) => {
  const open = createServer((c) => c.end()), allowed = createServer((c) => c.end());
  for (const s of [open, allowed]) await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => { open.close(); allowed.close(); });
  const [no, yes] = [open.address().port, allowed.address().port];
  // The attempt is made by a child of the confined program.
  const probe = `for p in ${yes} ${no}; do (exec 3<>/dev/tcp/127.0.0.1/$p) 2>/dev/null && echo open || echo refused; done`;
  const confine = (...a) => new Promise((resolve) => execFile('python3', ['-I', 'tools/rankings-fetch/confine.py', ...a], (e, out, err) => resolve({ code: e?.code ?? 0, out, err })));
  const r = await confine(String(yes), '--', '/bin/bash', '-c', probe);
  if (/not started/.test(r.err)) { assert.equal(r.out, ''); return t.skip(r.err.trim()); }
  assert.equal(r.out, 'open\nrefused\n');
  for (const bad of ['0', '70000', 'x', '443,', '']) { const b = await confine(bad, '--', '/bin/echo', 'started'); assert.ok(b.code !== 0 && !b.out, bad); }
});

test('phone: only a private Tailscale address over https is accepted', () => {
  assert.equal(cleanUrl(' https://ffcc-refresh.tail1234.ts.net/ '), 'https://ffcc-refresh.tail1234.ts.net');
  for (const bad of ['', null, 'ffcc', 'http://a.b.ts.net', 'https://example.com', 'https://a.b.ts.net.evil.com', 'https://user:x@a.b.ts.net', 'https://ts.net', 'javascript:alert(1)']) assert.equal(cleanUrl(bad), null, String(bad));
});

test('phone: complete only when the PC’s own result has arrived', () => {
  const at = '2026-12-30T12:00:00.000Z', job = { files: [{ path: 'dynasty/a.csv', sha256: 'new', checkedAt: at }, { path: 'dynasty/b.csv', error: 'x' }] };
  const auto = (sha, applied, checkedAt) => ({ manifest: { files: { 'dynasty/a.csv': { sha256: sha } }, checks: { 'dynasty/a.csv': { checkedAt } } }, applied: { 'dynasty/a.csv': applied }, held: {} });
  assert.match(missingOnPhone(job, auto('old', 'old', at)), /does not show the new/);
  assert.match(missingOnPhone(job, auto('new', 'old', at)), /not on this phone/);
  assert.match(missingOnPhone(job, { ...auto('new', 'old', at), held: { 'dynasty/a.csv': { sha: 'new' } } }), /held back/);
  assert.match(missingOnPhone(job, auto('new', 'new', '2026-12-29T12:00:00.000Z')), /this check/);
  assert.equal(missingOnPhone(job, auto('new', 'new', at)), null);
  assert.equal(missingOnPhone({ state: 'recent' }, {}), null);
});

test('phone: what changed, in words', () => {
  assert.deepEqual(changedPaths('dynasty', { 'dynasty/a.csv': '1', 'weekly/q.csv': '1' }, { 'dynasty/a.csv': '2', 'weekly/q.csv': '2' }), ['dynasty/a.csv']);
  assert.deepEqual(changedPaths('all', {}, { 'weekly/q.csv': '2' }), ['weekly/q.csv']);
  const c = { changed: 12, added: 1, removed: 0 };
  assert.equal(summary([c], { players: 3, leagues: 1 }), '12 players changed, 1 new; 3 of them on your teams (1 league).');
  assert.equal(summary([{ ...c, added: 0, changed: 1 }], { players: 0, leagues: 0 }), '1 player changed; none of them on your teams.');
  assert.match(summary([c], null), /could not be checked/);
  assert.equal(summary([{ first: true, changed: 0, added: 300, removed: 0 }], null), 'First list on this phone: 300 players.');
  assert.equal(phaseOf({ state: 'publishing' }), 'syncing');
  assert.equal(phaseOf({ state: 'done' }), null);
  assert.equal(Object.keys(PHASES).length, 11);
});
