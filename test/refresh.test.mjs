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
import { nextCheck, TIMER, DYNASTY_EVERY_MS } from '../tools/rankings-fetch/schedule.mjs';
import { cleanUrl, phaseOf, missingOnPhone, changedPaths, summary, diagnose, statusLines, PHASES } from '../js/lib/refreshflow.js';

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
  const pc = { ready: true, mode: 'ai' };
  const server = createRefreshService({ config, root, run, mode: async () => pc, now: () => clock.now, limits: { ...LIMITS, ...limits } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); server.closeAllConnections(); rmSync(root, { recursive: true, force: true }); });
  const send = (method, path, body, headers = {}, key = `/${KEY}`) => new Promise((resolve, reject) => {
    const h = Object.fromEntries(Object.entries({ ...HEADERS, ...headers }).filter(([, v]) => v != null));
    const req = request({ port: server.address().port, host: '127.0.0.1', method, path: key + path, headers: h }, (res) => {
      let text = ''; res.on('data', (d) => { text += d; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: text ? JSON.parse(text) : null }));
    });
    req.on('error', reject); req.end(body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
  });
  return { root, clock, runs, send, broken, pc, status: async () => (await send('GET', '/v1/status')).body, ask: (scope, id, h) => send('POST', '/v1/refresh', { scope, id: uuid(id) }, h), setState: (s) => writeFileSync(join(root, 'state.json'), JSON.stringify(s)) };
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
  for (const n of [1, 2]) { await s.ask('dynasty', n); s.runs.at(-1).step({ state: 'checking' }); s.runs.at(-1).step({ state: 'done' }); }
  assert.equal((await s.ask('dynasty', 3)).status, 429);
  s.clock.now += 24 * 3600e3;
  assert.equal((await s.ask('dynasty', 4)).status, 202);
});

test('only a refresh that asked the provider is counted', async (t) => {
  const s = await service(t, { limits: { perDay: 2 } }), left = async () => (await s.status()).allowance.left;
  let n = 0;
  const other = async (last) => { await s.ask('dynasty', ++n); s.runs.at(-1).step(last); };
  assert.equal(await left(), 2);
  await other({ state: 'unavailable', code: 'pc_busy' }); await other({ state: 'unavailable', code: 'no_network' });
  await other({ state: 'done', changed: false }); // waited for a scheduled run and got its answer: never "checking"
  await s.ask('dynasty; ls', ++n); await s.send('GET', '/v1/status'); s.setState({ dynastyCheckedAt: s.clock.now - 60000 }); await s.ask('dynasty', ++n); s.setState({});
  assert.equal(await left(), 2, 'gaming mode, no internet, a scheduled run, a refused word, a question and "just checked" are free');
  await s.ask('dynasty', ++n); s.runs.at(-1).step({ state: 'checking' });
  assert.equal(await left(), 1, 'counted from the sign-in on, not only when it ends');
  s.runs.at(-1).step({ state: 'downloading' }); s.runs.at(-1).step({ state: 'failed' });
  assert.equal(await left(), 1, 'a failed download has asked the provider too');
  await s.ask('dynasty', ++n); s.runs.at(-1).step({ state: 'checking' }); s.runs.at(-1).step({ state: 'done' });
  assert.deepEqual([await left(), (await s.ask('dynasty', ++n)).status], [0, 429]);
  const old = await service(t, { limits: { perDay: 2 }, jobs: JSON.stringify([{ id: uuid(1), scope: 'dynasty', state: 'done', createdAt: s.clock.now }]) });
  assert.equal((await old.status()).allowance.left, 1, 'a job from before the mark counts');
});

test('refreshes that do not count have a ceiling too, also after a restart, and an old request is still known', async (t) => {
  const s = await service(t, { limits: { keep: 5 } });
  await s.ask('dynasty', 1); s.runs[0].step({ state: 'checking' }); s.runs[0].step({ state: 'failed' });
  for (let n = 2; n <= 5; n++) { assert.equal((await s.status()).allowance.left, 5); await s.ask('dynasty', n); s.runs.at(-1).step({ state: 'unavailable' }); }
  assert.deepEqual([(await s.ask('dynasty', 6)).status, s.runs.length], [429, 5]);
  assert.deepEqual([(await s.ask('dynasty', 1)).body.job.state, s.runs.length], ['failed', 5]);
  const { allowance } = await s.status(); assert.deepEqual([allowance.left, allowance.blocked], [0, 'limit']);
  const again = await service(t, { limits: { keep: 5 }, jobs: readFileSync(join(s.root, 'refresh-jobs.json'), 'utf8') });
  assert.equal((await again.ask('dynasty', 7)).status, 429);
  again.clock.now += 24 * 3600e3; assert.equal((await again.ask('dynasty', 7)).status, 202);
  assert.equal((await (await service(t, { jobs: '[null, 3]' })).status()).ok, true, 'a damaged record does not stop the service');
});

test('the key is taken out of what Tailscale logs, however the address is written', async () => {
  const unit = readFileSync('tools/rankings-fetch/systemd/ffcc-refresh-tailscaled.service', 'utf8');
  const script = unit.match(/sed -uE "([^"]+)"/)[1].replaceAll('%%', '%').replaceAll('\\\\', '\\'); // as systemd hands it to the shell
  const lines = ['http://127.0.0.1:8902/', 'http://localhost:8902/', 'http://127.0.0.1:8902//', 'http%3A%2F%2F127.0.0.1%3a8902%2F'].map((a) => `error: ${a}${KEY}/v1/status refused`);
  const out = await new Promise((resolve, reject) => { const c = execFile('sed', ['-uE', script], (e, o) => (e ? reject(e) : resolve(o))); c.stdin.end(`${lines.join('\n')}\n`); });
  assert.ok(!out.includes(KEY), out); assert.equal(out.match(/\(key\)\/v1\/status refused/g).length, 4);
});

test('the status says what the phone shows, and starts nothing', async (t) => {
  const s = await service(t, { config: { ...CONFIG, dynastyCadence: 'weekly' } }), at = (x) => Date.parse(x);
  s.setState({ dynastyCheckedAt: s.clock.now - 5 * 60000, weeklyDoneAt: at('2026-12-30T07:15:00') });
  let r = await s.status();
  assert.deepEqual(r.pc, { ready: true, mode: 'ai' });
  assert.deepEqual([r.allowance.left, r.allowance.blocked, r.allowance.resetsAt], [6, null, at('2026-12-31T00:00:00')]);
  assert.deepEqual(r.sources.weekly, { checkedAt: at('2026-12-30T07:15:00'), nextAt: at('2026-12-31T07:13:00'), allowedAt: null });
  assert.equal(r.sources.dynasty.allowedAt, s.clock.now + 10 * 60000);
  s.setState({ jobTries: { date: '2026-12-30', n: 3 } });
  r = await s.status();
  assert.deepEqual([r.allowance.blocked, r.sources.dynasty.allowedAt], ['failures', at('2026-12-31T00:00:00')]);
  await s.ask('weekly', 1); s.runs[0].step({ state: 'checking' }); s.clock.now += 60000; s.runs[0].step({ state: 'done' });
  assert.deepEqual((await s.status()).lastDone, { scope: 'weekly', endedAt: s.clock.now });
  s.pc.ready = false; s.pc.mode = 'gaming';
  assert.deepEqual((await s.status()).pc, { ready: false, mode: 'gaming' });
  assert.equal(s.runs.length, 1);
  const text = JSON.stringify(await s.status());
  for (const secret of [KEY, CONFIG.allowedUser, s.root]) assert.ok(!text.includes(secret));
  assert.equal((await s.send('GET', '/v1/status', null, { 'tailscale-user-login': 'someone@example.invalid' })).status, 403);
});

test('the next automatic check follows the rule of the run itself and the hours of the timer', () => {
  const timer = readFileSync(new URL('../tools/rankings-fetch/systemd/ffcc-rankings.timer', import.meta.url), 'utf8').match(/OnCalendar=\*-\*-\* (\d+)\.\.(\d+):(\d+)/).slice(1).map(Number);
  assert.deepEqual(timer, [TIMER.from, TIMER.to, TIMER.minute]);
  const d = (x) => new Date(x), ms = (x) => d(x).getTime(), wed = d('2026-12-30T12:00:00');
  assert.equal(nextCheck('dynasty', wed, {}), ms('2026-12-30T12:13:00'), 'never checked: the next hourly run');
  const checked = ms('2026-12-30T12:00:00');
  assert.equal(nextCheck('dynasty', wed, { dynastyCheckedAt: checked }), ms('2027-01-06T07:13:00'), `${DYNASTY_EVERY_MS / 864e5} days later is at midnight: the first run of that morning`);
  assert.equal(nextCheck('dynasty', wed, { dynastyCheckedAt: checked }, 'daily'), ms('2026-12-31T07:13:00'));
  assert.equal(nextCheck('weekly', d('2026-12-27T07:20:00'), { weeklyDoneAt: ms('2026-12-27T07:15:00') }), ms('2026-12-27T08:13:00'), 'Sunday has three');
  assert.equal(nextCheck('weekly', d('2026-12-27T09:20:00'), { weeklyDoneAt: ms('2026-12-27T09:15:00') }), ms('2026-12-30T07:13:00'), 'none on Monday and Tuesday');
  assert.equal(nextCheck('dynasty', wed, { tries: { date: '2026-12-30', n: 3 } }), ms('2026-12-31T07:13:00'), 'given up for today');
});

test('phone: a failed connection test says what to do, and guesses nothing it cannot know', () => {
  const status = { ok: true, enabled: true, pc: { ready: true, mode: 'ai' } }, of = (seen) => { const d = diagnose(seen); return [d.ready, d.checks.map((c) => c.ok)]; };
  assert.deepEqual(of({ reach: 'ok', status }), [true, [true, true, true, true, true]]);
  assert.deepEqual(of({ reach: 'ok', status: { ...status, enabled: false } }), [false, [true, true, true, false, true]]);
  assert.deepEqual(of({ reach: 'ok', status: { ...status, pc: { ready: false, mode: 'gaming' } } }), [false, [true, true, true, true, false]]);
  assert.deepEqual(of({ reach: 'ok', status: { ok: true, enabled: true } }), [true, [true, true, true, true, null]], 'an older service');
  assert.deepEqual(of({ reach: 'refused' }), [false, [true, true, false, null, null]]);
  assert.deepEqual(of({ reach: 'silent' }), [false, [true, false, null, null, null]]);
  assert.deepEqual(of({ reach: 'none', slow: true }), [false, [false, null, null, null, null]]);
  assert.deepEqual(of({ reach: 'offline' }), [false, [null, null, null, null, null]]);
  assert.match(diagnose({ reach: 'none', slow: false }).advice, /Tailscale/); assert.match(diagnose({ reach: 'none', slow: true }).advice, /off or asleep/);
  assert.match(diagnose({ reach: 'ok', status: { ...status, pc: { ready: false, mode: 'gaming' } } }).advice, /Gaming Mode.*AI Mode/);
});

test('phone: the facts beside the buttons', () => {
  const now = 1e12, words = { ago: (x) => `${(now - x) / 60000}m ago`, when: (x) => `T+${(x - now) / 60000}` };
  const s = { allowance: { perDay: 6, left: 4, resetsAt: now + 600000, blocked: null }, lastDone: { scope: 'dynasty', endedAt: now - 120000 }, unpublished: true,
    sources: { dynasty: { checkedAt: now - 120000, nextAt: now + 6e5, allowedAt: now + 61000 }, weekly: { checkedAt: null, nextAt: null, allowedAt: null } } };
  assert.deepEqual(statusLines(s, now, words), [['Refreshes left today', '4 of 6'], ['Last refresh from here', 'Dynasty Rankings, 2m ago'],
    ['Dynasty', 'PC checked 2m ago; next automatic check about T+10; can be refreshed again in 2 minutes'], ['Weekly', 'not checked yet'], ['Note', 'The PC has checked files that are not published yet. It sends them within the hour.']]);
  assert.equal(statusLines({ ...s, allowance: { ...s.allowance, left: 0, blocked: 'limit' } }, now, words)[0][1], '0 of 6, again T+10');
  assert.deepEqual(statusLines({ ok: true, enabled: true }, now, words), [], 'an older service');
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
