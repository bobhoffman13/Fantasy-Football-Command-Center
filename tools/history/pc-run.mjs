// The history job on the owner's PC, started by a timer. INSTALLED NOWHERE and switched on by nobody: see docs/HISTORY.md, "PC timer".
//   node pc-run.mjs <archive folder> <numeric Sleeper user id>
// The archive folder is a LOCAL git repository of its own (never the app's public repository) that holds a marker file `.ffcc-history-archive`
// and `history-config.json`. This runner never pushes, pulls or fetches: it has no remote to talk to.
//
// What it adds around job.mjs (which already writes every file under a temporary name and renames it):
//   one run at a time   a lock file inside .git, taken with an exclusive create. A second run that finds a live holder leaves at once and
//                       changes nothing. A lock whose holder is dead (or whose process number now belongs to another program) is taken over.
//                       A live holder older than `lockMaxMs` is NOT taken over: the run stops with its own exit code so that it is noticed.
//   recovery            before a run: a `.git/index.lock` left by a killed git is removed (only under our own lock, only when old enough);
//                       files a killed run left behind are checked: valid ones are committed as their own "recovered" commit, dated when they
//                       were written, damaged ones are put back to the last committed copy (or removed when never committed).
//   safe to the disk    job.mjs flushes each file before the rename; git is told to flush what a commit needs.
//   a damaged archive   `git fsck` fails: nothing is written, exit 4, restore from the backup bundle (docs/HISTORY.md).
// It prints counts only, never league content. Exit codes: 0 done or another run is active, 1 parts failed, 2 usage or not an archive,
// 3 a run has held the lock too long, 4 the archive is damaged.
import { closeSync, existsSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { runJob, readConfig } from './job.mjs';

export const MARKER = '.ffcc-history-archive';
const DAY = 864e5;

// The start time of a process as the kernel counts it (Linux: field 22 of /proc/<pid>/stat). null where that cannot be read.
export function startOf(pid) {
  try { const s = readFileSync(`/proc/${pid}/stat`, 'utf8'); return s.slice(s.lastIndexOf(')') + 2).split(' ')[19] ?? null; } catch { return null; }
}
const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Why this folder cannot be used, or null. */
export function refusal(dir) {
  if (!dir || !existsSync(dir)) return 'the folder does not exist';
  if (!existsSync(join(dir, '.git'))) return 'the folder is not the top of a git repository';
  if (!existsSync(join(dir, MARKER))) return `the folder is not marked as a history archive (no ${MARKER} file)`;
  if (existsSync(join(dir, 'index.html')) || existsSync(join(dir, 'sw.js'))) return 'the folder looks like the app, not an archive';
  const c = readConfig(dir);
  if (!Array.isArray(c.leagues) || !c.leagues.length) return 'history-config.json lists no leagues';
  return null;
}

/** Take the lock. Returns { ok: true, release, tookOver } or { ok: false, why: 'busy' | 'stuck', holder }. */
export function takeLock(dir, { pid = process.pid, now = Date.now(), lockMaxMs = 6 * 3600e3, alive = isAlive, started = startOf, betweenLooks = () => {} } = {}) {
  const f = join(dir, '.git', 'ffcc-history.lock');
  const mine = JSON.stringify({ pid, at: new Date(now).toISOString(), start: started(pid), host: hostname() });
  let tookOver = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const fd = openSync(f, 'wx'); writeSync(fd, mine); closeSync(fd);
      return { ok: true, tookOver, release: () => { try { if (readFileSync(f, 'utf8') === mine) rmSync(f); } catch { /* already gone */ } } };
    } catch (e) { if (e.code !== 'EEXIST') throw e; }
    let holder = null; try { holder = JSON.parse(readFileSync(f, 'utf8')); } catch { /* unreadable: half written by a run that died at once, or being written right now */ }
    const age = holder?.at ? now - Date.parse(holder.at) : (() => { try { return now - statSync(f).mtimeMs; } catch { return 0; } })();
    const live = holder && Number.isInteger(holder.pid) && alive(holder.pid) && (holder.start == null || started(holder.pid) == null || started(holder.pid) === holder.start);
    if (live) return { ok: false, why: age > lockMaxMs ? 'stuck' : 'busy', holder: { at: holder.at, minutes: Math.round(age / 60e3) } };
    if (!holder && age < 5000) return { ok: false, why: 'busy', holder: { at: null, minutes: 0 } }; // another run is creating it this very moment
    // Stale. Only one run may clear it: the one that holds the short take-over lock. It looks again first, because another run may have
    // taken over (and now hold a fresh lock under the same name) between our look and now.
    const t = `${f}.takeover`;
    betweenLooks(); // tests: another run acts here
    try { closeSync(openSync(t, 'wx')); } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let old = 0; try { old = now - statSync(t).mtimeMs; } catch { /* gone again */ }
      if (old > 60e3) { rmSync(t, { force: true }); continue; } // a run died inside these few lines
      return { ok: false, why: 'busy', holder: { at: null, minutes: 0 } };
    }
    try {
      let again = null; try { again = readFileSync(f, 'utf8'); } catch { /* already cleared */ }
      let same = false; try { same = again != null && JSON.stringify(JSON.parse(again)) === JSON.stringify(holder); } catch { same = holder == null; }
      if (again == null || same) { rmSync(f, { force: true }); tookOver = true; }
    } finally { rmSync(t, { force: true }); }
  }
  return { ok: false, why: 'busy', holder: { at: null, minutes: 0 } };
}

const walk = (d) => (existsSync(d) ? readdirSync(d).flatMap((n) => { const f = join(d, n); return statSync(f).isDirectory() ? walk(f) : [f]; }) : []);

/**
 * One run. Options are for tests: fetch (a fake Sleeper), now (() => Date), pause, pid/alive/started (lock), indexLockMinMs, onStage(name) (a place to die).
 * Returns { status: 'done' | 'busy' | 'stuck' | 'refused' | 'damaged', code, ... } and never throws for those cases.
 */
export async function runPc(dir, userId, opts = {}) {
  const { fetch, now = () => new Date(), pause, lockMaxMs, indexLockMinMs = 120e3, onStage = () => {}, pid, alive, started } = opts;
  const why = refusal(dir);
  if (why) return { status: 'refused', code: 2, why };
  const lock = takeLock(dir, { now: now().getTime(), lockMaxMs, pid, alive, started });
  if (!lock.ok) return { status: lock.why, code: lock.why === 'stuck' ? 3 : 0, holder: lock.holder };
  // core.fsync: what a commit needs is on the disk before git says it is done (a power cut must not leave a commit that points at missing objects).
  const git = (args, env = {}) => spawnSync('git', ['-C', dir, '-c', 'core.fsync=committed', '-c', 'commit.gpgsign=false', '-c', 'user.name=history job', '-c', 'user.email=history@localhost', ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
  const out = { status: 'done', code: 0, tookOver: lock.tookOver, removedIndexLock: false, recovered: 0, recoveredWhole: false, discarded: 0, committed: false };
  try {
    // 1. A git that was killed leaves .git/index.lock and every later commit fails. Under our own lock nobody else commits here, so an old one is debris.
    const il = join(dir, '.git', 'index.lock');
    if (existsSync(il)) {
      if (now().getTime() - statSync(il).mtimeMs < indexLockMinMs) return { ...out, status: 'busy', code: 0, holder: { at: null, minutes: 0 }, why: 'git is working in the archive right now' };
      rmSync(il); out.removedIndexLock = true;
    }
    // 2. Is the archive itself whole?
    if (git(['fsck', '--connectivity-only', '--no-dangling']).status !== 0) return { ...out, status: 'damaged', code: 4, why: 'git fsck failed: restore the archive from its backup before the next run' };
    onStage('locked');
    // 3. What did a killed run leave? Half-written temporary files first (the job would do it too, but the check below must not see them).
    for (const f of [...walk(join(dir, 'history')), join(dir, 'status.json.part')]) if (f.endsWith('.part')) rmSync(f, { force: true });
    const left = git(['status', '--porcelain', '-z', '--untracked-files=all', '--', 'history', 'status.json']).stdout.split('\0').filter(Boolean).map((l) => ({ code: l.slice(0, 2), path: l.slice(3) }));
    if (left.length) {
      let newest = 0, statusWhole = false;
      for (const { code, path } of left) {
        const f = join(dir, path);
        let good = false;
        if (existsSync(f)) { try { JSON.parse(readFileSync(f, 'utf8')); good = true; newest = Math.max(newest, statSync(f).mtimeMs); } catch { /* damaged */ } }
        else good = true; // a deletion the job made on purpose
        if (good) { if (path === 'status.json' && existsSync(f)) statusWhole = true; continue; }
        out.discarded++;
        if (code === '??') rmSync(f, { force: true }); else git(['checkout', 'HEAD', '--', path]);
      }
      // Two cases. The run finished and died before its commit: status.json is new and whole, so commit the run as what it was, dated by its own
      // clock. Or it died half way: status.json is unchanged, and the files it did write become a "recovered" commit without status.json, which
      // check.mjs --audit reports as a killed run.
      let finished = null;
      if (statusWhole) { try { finished = JSON.parse(readFileSync(join(dir, 'status.json'), 'utf8')).ranAt ?? null; } catch { /* unreadable after all */ } }
      git(finished ? ['add', '-A', 'history', 'status.json'] : ['add', '-A', 'history']);
      if (git(['diff', '--cached', '--quiet']).status !== 0) {
        const date = finished ?? new Date(newest || now().getTime()).toISOString();
        const c = git(['commit', '-q', '-m', finished ? `History ${date.slice(0, 10)}` : `History recovered ${date.slice(0, 10)} (a run stopped before it finished)`], { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
        if (c.status !== 0) return { ...out, status: 'damaged', code: 4, why: 'the recovery commit failed' };
        out.recovered = left.length - out.discarded; out.recoveredWhole = !!finished;
      }
    }
    // 4. The run itself.
    let last = null; try { last = JSON.parse(readFileSync(join(dir, 'status.json'), 'utf8')).ranAt; } catch { /* first run */ }
    out.daysSinceLast = last ? Math.floor((now().getTime() - Date.parse(last)) / DAY) : null;
    onStage('before-job');
    const r = await runJob(dir, userId, { ...(fetch ? { fetch } : {}), ...(pause != null ? { pause } : {}), now });
    onStage('before-commit');
    // 5. Commit (history.yml's "Save" step). A failed part still commits the good files and the status that names the failure.
    git(['add', '-A', 'history', 'status.json']);
    if (git(['diff', '--cached', '--quiet']).status !== 0) {
      const date = now().toISOString();
      const c = git(['commit', '-q', '-m', `History ${date.slice(0, 10)}`], { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
      if (c.status !== 0) return { ...out, status: 'damaged', code: 4, why: 'the commit failed' };
      out.committed = true;
    }
    onStage('committed');
    return { ...out, code: r.failed.length ? 1 : 0, leagues: r.leagues.length, saved: r.saved, changed: r.changed, failed: r.failed.length, prices: !!r.prices };
  } finally { lock.release(); }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [dir, user] = process.argv.slice(2);
  if (!dir || !/^\d+$/.test(user || '')) { console.error('usage: node pc-run.mjs <archive folder> <numeric Sleeper user id>'); process.exit(2); }
  const r = await runPc(dir, user);
  const notes = [r.tookOver && 'took over the lock of a run that had died', r.removedIndexLock && 'removed a leftover git lock', r.recovered && (r.recoveredWhole ? 'committed a finished run that had not been committed' : `recovered ${r.recovered} files of a stopped run`), r.discarded && `discarded ${r.discarded} damaged files`, r.daysSinceLast > 1 && `${r.daysSinceLast} days since the last run (the days between are a gap)`].filter(Boolean);
  if (r.status === 'done') console.log(`${r.leagues} leagues, ${r.saved} parts saved, ${r.changed} files changed, ${r.failed} parts failed, prices ${r.prices ? 'on' : 'off'}${notes.length ? `; ${notes.join('; ')}` : ''}.`);
  else if (r.status === 'busy') console.log(`Another history run is active${r.holder?.at ? ` (since ${r.holder.at})` : ''}; nothing done.`);
  else console.error(`History not run (${r.status}): ${r.why ?? `a run has held the lock for ${r.holder?.minutes} minutes`}.`);
  process.exit(r.code);
}
