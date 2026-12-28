// The history job as a PC timer would run it (tools/history/pc-run.mjs): one run at a time, runs that are killed, and what the next run makes of it.
// Everything is invented, every archive is a throw-away folder, nothing here talks to Sleeper, and no timer is installed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MARKER, refusal, runPc, startOf, takeLock } from '../tools/history/pc-run.mjs';
import { audit } from '../tools/history/check.mjs';
import { USER, fakeFetch } from './helpers/history-pc-child.mjs';

const CHILD = new URL('./helpers/history-pc-child.mjs', import.meta.url).pathname;
const RUNNER = new URL('../tools/history/pc-run.mjs', import.meta.url).pathname;
const D = (n) => `2026-12-${String(n).padStart(2, '0')}T09:00:00.000Z`;

function archive({ marker = true, leagues = ['101', '102'], init = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-pc-'));
  const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }).trim();
  if (init) git('init', '-q');
  if (marker) writeFileSync(join(dir, MARKER), 'history archive (test)\n');
  writeFileSync(join(dir, 'history-config.json'), JSON.stringify({ leagues }));
  if (init) { git('add', '-A'); git('commit', '-q', '-m', 'Archive'); }
  return { dir, git, lock: join(dir, '.git', 'ffcc-history.lock'), done: () => rmSync(dir, { recursive: true, force: true }) };
}
const env = (o) => ({ ...process.env, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) });
const parse = (s) => { try { return JSON.parse(s.trim().split('\n').pop()); } catch { return null; } };
function child(dir, o = {}) { const r = spawnSync('node', [CHILD, dir], { encoding: 'utf8', env: env(o) }); return { code: r.status, signal: r.signal, out: parse(r.stdout) }; }
function childAsync(dir, o = {}) {
  return new Promise((ok) => { const p = spawn('node', [CHILD, dir], { env: env(o) }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('close', (code, signal) => ok({ code, signal, out: parse(out) })); });
}
const inProcess = (dir, day, rev = 1, o = {}) => runPc(dir, USER, { fetch: fakeFetch(rev), pause: 0, now: () => new Date(D(day)), ...o });
const subjects = (a) => a.git('log', '--format=%s').split('\n');
const dirty = (a) => a.git('status', '--porcelain', '--untracked-files=all');
// Every file of every commit: no temporary file, and every .json reads as JSON.
function everyCommitWhole(a) {
  for (const c of a.git('rev-list', 'HEAD').split('\n')) for (const f of a.git('ls-tree', '-r', '--name-only', c).split('\n')) {
    assert.ok(!f.endsWith('.part'), `${f} committed in ${c}`);
    if (f.endsWith('.json')) assert.doesNotThrow(() => JSON.parse(a.git('show', `${c}:${f}`)), `${f} in ${c}`);
  }
}
const killedRuns = (a) => audit(a.dir).filter((f) => f.kind === 'killed').length;

test('pc run: refuses a folder that is not a marked archive, and writes nothing there', async () => {
  const cases = [
    [archive({ marker: false }), /not marked/],
    [archive({ leagues: [] }), /no leagues/],
    [archive({ init: false }), /not the top of a git repository/],
    [(() => { const a = archive(); writeFileSync(join(a.dir, 'index.html'), ''); return a; })(), /looks like the app/],
  ];
  for (const [a, why] of cases) {
    try {
      const before = readdirSync(a.dir).sort();
      const r = await inProcess(a.dir, 1);
      assert.equal(r.status, 'refused'); assert.equal(r.code, 2); assert.match(r.why, why);
      assert.deepEqual(readdirSync(a.dir).sort(), before);
      assert.ok(!existsSync(join(a.dir, 'history')) && !existsSync(join(a.dir, 'status.json')));
    } finally { a.done(); }
  }
  assert.match(refusal(join(tmpdir(), 'ffcc-pc-nothing-here')), /does not exist/);
  const cli = spawnSync('node', [RUNNER, tmpdir()], { encoding: 'utf8' });
  assert.equal(cli.status, 2, 'no user id: usage, before anything is touched');
});

test('pc run: a normal run commits once, a second run on the same day changes nothing, the lock is gone, nothing is ever pushed', async () => {
  const a = archive();
  try {
    const r = await inProcess(a.dir, 1);
    assert.equal(r.status, 'done'); assert.equal(r.code, 0); assert.equal(r.leagues, 2); assert.equal(r.failed, 0); assert.ok(r.committed);
    assert.equal(r.daysSinceLast, null, 'first run');
    assert.deepEqual(subjects(a), ['History 2026-12-01', 'Archive']);
    assert.equal(dirty(a), ''); assert.ok(!existsSync(a.lock));
    assert.equal(a.git('log', '-1', '--format=%aI').slice(0, 10), '2026-12-01', 'dated by the run, not by the wall clock');
    const again = await inProcess(a.dir, 1);
    assert.equal(again.status, 'done'); assert.equal(again.daysSinceLast, 0);
    assert.equal(dirty(a), ''); assert.ok(!existsSync(a.lock));
    const gap = await inProcess(a.dir, 6, 2);
    assert.equal(gap.daysSinceLast, 5, 'the PC was off for days: reported, and check.mjs sees the gap');
    assert.ok(audit(a.dir).some((f) => f.kind === 'gap'));
    assert.equal(a.git('remote'), '');
    everyCommitWhole(a);
  } finally { a.done(); }
  const src = readFileSync(RUNNER, 'utf8');
  assert.ok(!/\[\s*'(push|pull|fetch|remote|clone)'/.test(src), 'the runner has no git command that talks to another computer');
});

test('pc run: four runs started together: one does the work, three leave at once, one commit', async () => {
  const a = archive();
  try {
    const rs = await Promise.all([1, 2, 3, 4].map(() => childAsync(a.dir, { NOW: D(2), DELAY: 150 })));
    assert.deepEqual(rs.map((r) => r.out?.status).sort(), ['busy', 'busy', 'busy', 'done'], JSON.stringify(rs));
    assert.ok(rs.every((r) => r.code === 0), 'a run that finds another one active is not a failure');
    assert.deepEqual(subjects(a), ['History 2026-12-02', 'Archive']);
    assert.equal(dirty(a), ''); assert.ok(!existsSync(a.lock)); assert.ok(!existsSync(`${a.lock}.takeover`));
    everyCommitWhole(a);
    // and again on top of an existing history, with different data in each process: still exactly one more commit
    const rs2 = await Promise.all([3, 4].map((rev) => childAsync(a.dir, { NOW: D(3), DELAY: 150, REV: rev })));
    assert.deepEqual(rs2.map((r) => r.out?.status).sort(), ['busy', 'done']);
    assert.equal(subjects(a).length, 3); assert.equal(dirty(a), '');
    assert.equal(killedRuns(a), 0);
  } finally { a.done(); }
});

test('pc lock: a dead holder and a reused process number are taken over; a live holder is not, and one that is too old stops the run with its own code', async () => {
  const a = archive();
  try {
    const now = Date.parse(D(5)), me = process.pid, at = new Date(now - 60e3).toISOString();
    const put = (o) => writeFileSync(a.lock, typeof o === 'string' ? o : JSON.stringify(o));
    // dead holder
    put({ pid: 4000000, at, start: '1', host: 'x' });
    let l = takeLock(a.dir, { now, alive: () => false });
    assert.ok(l.ok && l.tookOver); assert.equal(JSON.parse(readFileSync(a.lock, 'utf8')).pid, me); l.release(); assert.ok(!existsSync(a.lock));
    // the number is alive again, but it is another program (started at another time)
    put({ pid: me, at, start: 'not-my-start', host: 'x' });
    l = takeLock(a.dir, { now }); assert.ok(l.ok && l.tookOver); l.release();
    // a live holder: busy, lock untouched
    const live = { pid: me, at, start: startOf(me), host: 'x' };
    put(live);
    l = takeLock(a.dir, { now, pid: me + 1, started: (p) => (p === me ? startOf(me) : 'other') });
    assert.deepEqual([l.ok, l.why, l.holder.minutes], [false, 'busy', 1]);
    assert.deepEqual(JSON.parse(readFileSync(a.lock, 'utf8')), live);
    // the same holder after seven hours: stuck. The run does nothing and says so with code 3.
    const head = a.git('rev-parse', 'HEAD');
    const r = await runPc(a.dir, USER, { fetch: fakeFetch(1), pause: 0, now: () => new Date(now + 7 * 3600e3) });
    assert.deepEqual([r.status, r.code], ['stuck', 3]); assert.equal(r.holder.minutes, 421);
    assert.equal(a.git('rev-parse', 'HEAD'), head); assert.ok(!existsSync(join(a.dir, 'history'))); assert.deepEqual(JSON.parse(readFileSync(a.lock, 'utf8')), live);
    // release() of a run that lost its lock to a take-over must not remove the new holder's lock
    rmSync(a.lock);
    const first = takeLock(a.dir, { now, pid: 4000001, alive: () => false, started: () => 'a' });
    rmSync(a.lock); const second = takeLock(a.dir, { now: now + 1000, pid: 4000002, started: () => 'b' });
    first.release(); assert.ok(existsSync(a.lock), 'the second holder still holds it'); second.release(); assert.ok(!existsSync(a.lock));
    // a lock file that cannot be read: brand new means somebody is writing it right now; old means debris
    put('{"pid":');
    assert.equal(takeLock(a.dir, { now: Date.now() }).why, 'busy');
    utimesSync(a.lock, new Date(Date.now() - 3600e3), new Date(Date.now() - 3600e3));
    l = takeLock(a.dir, { now: Date.now() }); assert.ok(l.ok && l.tookOver); l.release();
    // two runs that both see the stale lock: only the one with the take-over lock clears it
    put({ pid: 4000000, at, start: '1', host: 'x' }); writeFileSync(`${a.lock}.takeover`, '');
    assert.equal(takeLock(a.dir, { now: Date.now(), alive: () => false }).why, 'busy');
    utimesSync(`${a.lock}.takeover`, new Date(Date.now() - 600e3), new Date(Date.now() - 600e3));
    l = takeLock(a.dir, { now: Date.now(), alive: () => false }); assert.ok(l.ok, 'a take-over lock left by a run that died is cleared after a minute'); l.release();
    assert.ok(!existsSync(`${a.lock}.takeover`));
    // the race: this run sees a stale lock, and before it clears it another run has taken over and holds a fresh lock under the same name
    put({ pid: 4000000, at, start: '1', host: 'x' });
    const fresh = { pid: me, at: new Date(now).toISOString(), start: startOf(me), host: 'x' };
    l = takeLock(a.dir, { now, pid: me + 1, alive: (p) => p === me, started: (p) => (p === me ? startOf(me) : 'other'), betweenLooks: () => put(fresh) });
    assert.deepEqual([l.ok, l.why], [false, 'busy'], 'the fresh lock is not cleared');
    assert.deepEqual(JSON.parse(readFileSync(a.lock, 'utf8')), fresh);
  } finally { a.done(); }
});

test('pc run: killed in the middle of a run: the next run saves what was whole as a "recovered" commit, then does its own; the audit names the killed run', async () => {
  const a = archive();
  try {
    assert.equal(child(a.dir, { NOW: D(1), REV: 1 }).out.status, 'done');
    const status1 = readFileSync(join(a.dir, 'status.json'), 'utf8');
    const k = child(a.dir, { NOW: D(2), REV: 2, DIE_AT_REQUEST: process.env.FFCC_DIE_AT || 7 });
    assert.equal(k.signal, 'SIGKILL');
    assert.ok(existsSync(a.lock), 'the lock of the killed run is still there');
    assert.match(dirty(a), /history\//, 'the killed run had already written files');
    assert.equal(readFileSync(join(a.dir, 'status.json'), 'utf8'), status1, 'but not its status');
    const r = child(a.dir, { NOW: D(3), REV: 2 });
    assert.equal(r.out.status, 'done'); assert.equal(r.code, 0); assert.ok(r.out.tookOver); assert.ok(r.out.recovered > 0); assert.equal(r.out.recoveredWhole, false); assert.equal(r.out.discarded, 0);
    const s = subjects(a);
    assert.equal(s[0], 'History 2026-12-03'); assert.match(s[1], /^History recovered \d{4}-\d\d-\d\d \(a run stopped before it finished\)$/); assert.equal(s[2], 'History 2026-12-01');
    assert.equal(dirty(a), ''); assert.ok(!existsSync(a.lock));
    assert.equal(killedRuns(a), 1);
    everyCommitWhole(a);
  } finally { a.done(); }
});

test('pc run: killed after the run finished but before its commit: the next run commits it as the run it was, with its status and date', async () => {
  const a = archive();
  try {
    child(a.dir, { NOW: D(1), REV: 1 });
    const k = child(a.dir, { NOW: D(2), REV: 2, DIE_AT: 'before-commit' });
    assert.equal(k.signal, 'SIGKILL'); assert.match(dirty(a), /status\.json/);
    const r = child(a.dir, { NOW: D(3), REV: 3 });
    assert.equal(r.out.status, 'done'); assert.ok(r.out.recoveredWhole); assert.ok(r.out.tookOver);
    assert.deepEqual(subjects(a), ['History 2026-12-03', 'History 2026-12-02', 'History 2026-12-01', 'Archive']);
    assert.equal(a.git('log', '-1', '--skip=1', '--format=%aI').slice(0, 10), '2026-12-02');
    assert.equal(JSON.parse(a.git('show', 'HEAD~1:status.json')).ranAt.slice(0, 10), '2026-12-02');
    assert.equal(killedRuns(a), 0, 'nothing was lost, so nothing to report');
    assert.equal(dirty(a), ''); everyCommitWhole(a);
  } finally { a.done(); }
});

test('pc run: killed while holding the lock before anything was written, and killed right after the commit: both leave nothing to repair', async () => {
  const a = archive();
  try {
    child(a.dir, { NOW: D(1), REV: 1 });
    assert.equal(child(a.dir, { NOW: D(2), REV: 2, DIE_AT: 'locked' }).signal, 'SIGKILL');
    let r = child(a.dir, { NOW: D(2), REV: 2 });
    assert.deepEqual([r.out.status, r.out.tookOver, r.out.recovered, r.out.discarded], ['done', true, 0, 0]);
    assert.equal(child(a.dir, { NOW: D(3), REV: 3, DIE_AT: 'committed' }).signal, 'SIGKILL');
    r = child(a.dir, { NOW: D(4), REV: 3 });
    assert.deepEqual([r.out.status, r.out.tookOver, r.out.recovered], ['done', true, 0]);
    assert.deepEqual(subjects(a).slice(0, 3), ['History 2026-12-04', 'History 2026-12-03', 'History 2026-12-02']);
    assert.equal(killedRuns(a), 0); assert.equal(dirty(a), ''); everyCommitWhole(a);
  } finally { a.done(); }
});

test('pc run: damaged leftovers (a cut-off saved file, a cut-off status, junk, a temporary file) are thrown away, never committed', async () => {
  const a = archive();
  try {
    await inProcess(a.dir, 1);
    const rosters = join(a.dir, 'history', '101', 'rosters.json'), good = readFileSync(rosters, 'utf8'), status = readFileSync(join(a.dir, 'status.json'), 'utf8');
    truncateSync(rosters, Math.floor(good.length / 2));
    truncateSync(join(a.dir, 'status.json'), 20);
    writeFileSync(join(a.dir, 'history', '101', 'junk.json'), '{"a":');
    writeFileSync(join(a.dir, 'history', '101', 'rules.json.part'), '{"half":');
    writeFileSync(join(a.dir, 'status.json.part'), '{');
    // stop right after the repair, before the run itself, to see the repair alone
    let seen = null;
    await assert.rejects(inProcess(a.dir, 2, 1, { onStage: (s) => { if (s === 'before-job') { seen = { rosters: readFileSync(rosters, 'utf8'), status: readFileSync(join(a.dir, 'status.json'), 'utf8'), dirty: dirty(a) }; throw new Error('stop here'); } } }), /stop here/);
    assert.deepEqual(seen, { rosters: good, status, dirty: '' }, 'everything is back at the last committed copy');
    assert.ok(!existsSync(a.lock), 'a run that throws still gives the lock back');
    assert.deepEqual(subjects(a), ['History 2026-12-01', 'Archive'], 'and nothing was committed for it');
    // a whole file next to a cut-off status is recovered, but as a stopped run, not as a finished one
    writeFileSync(rosters, JSON.stringify([{ roster_id: 1, players: ['p9'] }]));
    truncateSync(join(a.dir, 'status.json'), 20);
    const r = await inProcess(a.dir, 3, 2);
    assert.deepEqual([r.status, r.recovered, r.recoveredWhole, r.discarded], ['done', 1, false, 1]);
    assert.match(subjects(a)[1], /^History recovered/);
    assert.equal(dirty(a), ''); everyCommitWhole(a);
  } finally { a.done(); }
});

test('pc run: a git lock left by a killed git is removed when old; a fresh one means git is at work and the run leaves', async () => {
  const a = archive();
  try {
    await inProcess(a.dir, 1);
    const il = join(a.dir, '.git', 'index.lock');
    writeFileSync(il, '');
    const busy = await runPc(a.dir, USER, { fetch: fakeFetch(2), pause: 0 });
    assert.deepEqual([busy.status, busy.code], ['busy', 0]); assert.ok(existsSync(il)); assert.ok(!existsSync(a.lock));
    utimesSync(il, new Date(Date.now() - 600e3), new Date(Date.now() - 600e3));
    const r = await runPc(a.dir, USER, { fetch: fakeFetch(2), pause: 0 });
    assert.deepEqual([r.status, r.removedIndexLock, r.committed], ['done', true, true]); assert.ok(!existsSync(il)); assert.equal(dirty(a), '');
  } finally { a.done(); }
});

test('pc run: an archive with a missing object is not written to: exit 4, files and history untouched', async () => {
  const a = archive();
  try {
    await inProcess(a.dir, 1);
    const head = a.git('rev-parse', 'HEAD'), tree = a.git('rev-parse', 'HEAD^{tree}'), status = readFileSync(join(a.dir, 'status.json'), 'utf8');
    rmSync(join(a.dir, '.git', 'objects', tree.slice(0, 2), tree.slice(2)));
    const r = await inProcess(a.dir, 2, 2);
    assert.deepEqual([r.status, r.code], ['damaged', 4]); assert.match(r.why, /restore/);
    assert.equal(a.git('rev-parse', 'HEAD'), head); assert.equal(readFileSync(join(a.dir, 'status.json'), 'utf8'), status); assert.ok(!existsSync(a.lock));
  } finally { a.done(); }
});

test('pc run: a part that fails still commits the rest and the status that names it, and the run reports code 1', async () => {
  const a = archive();
  try {
    await inProcess(a.dir, 1);
    const real = fakeFetch(2), broken = async (url) => (String(url).includes('/league/102/rosters') ? { ok: false, status: 500 } : real(url));
    const r = await runPc(a.dir, USER, { fetch: broken, pause: 0, now: () => new Date(D(2)) });
    assert.deepEqual([r.status, r.code, r.committed], ['done', 1, true]); assert.ok(r.failed >= 1);
    assert.equal(dirty(a), ''); assert.ok(JSON.parse(a.git('show', 'HEAD:status.json')).failed.length >= 1);
  } finally { a.done(); }
});

test('pc timer: the unit files are templates with placeholders, and nothing in the repository installs or enables them', () => {
  const dir = new URL('../tools/history/pc/', import.meta.url).pathname;
  const service = readFileSync(join(dir, 'ffcc-history.service'), 'utf8'), timer = readFileSync(join(dir, 'ffcc-history.timer'), 'utf8');
  for (const t of [service, timer]) { assert.match(t, /^# TEMPLATE, installed nowhere/); assert.ok(!/\/home\/|\/Users\//.test(t), 'no real path'); assert.ok(!/\d{15,}/.test(t), 'no real user id'); }
  assert.match(service, /^ExecStart=NODE TOOLS\/pc-run\.mjs ARCHIVE USER_ID$/m, 'cannot run as it stands');
  assert.match(service, /^Type=oneshot$/m); assert.match(timer, /^Persistent=true$/m); assert.match(timer, /^OnCalendar=/m);
});
