// PROTOTYPE. A saved file as it was at a moment: the last commit at or before it that touched the file.
//   asOf(repoDir, 'history/123/rosters.json', '2027-10-14T23:59:59Z') -> parsed JSON, or null when nothing was saved yet
import { execFileSync, spawnSync } from 'node:child_process';

export function asOf(dir, path, when) {
  if (!/^history\/[\w./-]+\.json$/.test(path) || path.includes('..')) throw new Error('not a history file');
  const at = new Date(when);
  if (!Number.isFinite(at.getTime())) throw new Error('not a date');
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' });
  const hash = git('log', '-1', '--format=%H', `--until=${at.toISOString()}`, '--', path).trim();
  return hash ? JSON.parse(git('show', `${hash}:${path}`)) : null;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Day queries that never pass off a neighbouring day as the asked one.
//   runIndex(dir)                       every run, from the commits that touched status.json: { hash, committedAt, ranAt, day, status }
//   asOfDay(dir, path, 'YYYY-MM-DD')    -> { status, value, ... } where status is
//       'exact'    a run happened that day and read this part successfully (value is that day's file)
//       'stale'    a run happened that day but could not refresh this part; value is the last good file (savedAt says when it was saved) and `reason` says why
//       'gap'      no run happened that day; value is null, lastRun / nextRun name the neighbours
//       'none'     the file did not exist yet on that day
//       'corrupt'  the file exists but is not valid JSON; value is null
// The day is the UTC date of the run's own ranAt. asOf() above stays the plain "last commit at or before this instant".
export function runIndex(dir) {
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
  let log = '';
  try { log = git('log', '--reverse', '--format=%H\t%cI', '--', 'status.json'); } catch { return []; }
  const rows = log.split('\n').filter(Boolean).map((l) => l.split('\t'));
  const blobs = readMany(dir, rows.map(([h]) => `${h}:status.json`));
  const out = [];
  rows.forEach(([hash, committedAt], i) => {
    let status = null;
    try { status = JSON.parse(blobs[i]); } catch { /* damaged status.json in that commit: not a usable run */ }
    const ranAt = status?.ranAt;
    if (!status || !Number.isFinite(Date.parse(ranAt))) { out.push({ hash, committedAt, ranAt: null, day: null, status: null }); return; }
    out.push({ hash, committedAt, ranAt, day: new Date(ranAt).toISOString().slice(0, 10), status });
  });
  return out;
}

// Many "<commit>:<path>" blobs through one git process. A missing blob is null.
export function readMany(dir, specs) {
  if (!specs.length) return [];
  const r = spawnSync('git', ['-C', dir, 'cat-file', '--batch'], { input: specs.join('\n') + '\n', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error('git cat-file failed');
  const buf = r.stdout, out = [];
  let pos = 0;
  for (let i = 0; i < specs.length; i++) {
    const nl = buf.indexOf(10, pos), head = buf.toString('utf8', pos, nl);
    if (head.endsWith(' missing')) { out.push(null); pos = nl + 1; continue; }
    const size = Number(head.split(' ')[2]);
    out.push(buf.toString('utf8', nl + 1, nl + 1 + size));
    pos = nl + 1 + size + 1;
  }
  return out;
}

// Which step of the run covers this file, and did that run read it fresh? -> null when fresh, else the reason.
export function staleReason(status, path) {
  const failed = status.failed || [];
  const whole = failed.find((f) => /^(week|leagues|config):/.test(f));
  if (whole) return `the run could not read Sleeper's state (${whole})`;
  let m = path.match(/^history\/(\d+)\/(rules|rosters|traded-picks)\.json$/);
  if (m) {
    const step = { rules: 'rules', rosters: 'rosters', 'traded-picks': 'picks' }[m[2]];
    const hit = failed.find((f) => f.startsWith(`${step} ${m[1]}:`));
    if (hit) return hit;
    const l = (status.leagues || []).find((x) => String(x.id) === m[1]);
    return l && !l.gone ? null : 'the league is no longer collected (renewed, left or deleted)';
  }
  if (path === 'history/players-status.json') return failed.find((f) => f.startsWith('players:')) || null;
  m = path.match(/^history\/prices\/(.+)\.json$/);
  if (m) {
    const hit = failed.find((f) => f.startsWith('prices ') && f.slice(7, f.indexOf(':')).replace(/[=&]/g, '-') === m[1]);
    if (hit) return hit;
    // priceFiles lists the formats this run asked for; a format no collected league uses any more is not refreshed.
    return Array.isArray(status.priceFiles) && !status.priceFiles.includes(m[1]) ? 'no collected league uses this price format any more' : null;
  }
  return null;
}

export function asOfDay(dir, path, day, opts = {}) { return asOfMany(dir, [[path, day]], opts)[0]; }

// Many (path, day) questions with one git process for the file reads. `savedAt` for stale answers costs one git call each; switch it off with { savedAt: false }.
export function asOfMany(dir, questions, { index = runIndex(dir), savedAt = true } = {}) {
  const runs = index.filter((r) => r.day), days = [...new Set(runs.map((r) => r.day))].sort();
  const plan = questions.map(([path, day]) => {
    if (!/^history\/[\w./-]+\.json$/.test(path) || path.includes('..')) throw new Error('not a history file');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(`${day}T00:00:00Z`))) throw new Error('not a day');
    const same = runs.filter((r) => r.day === day);
    if (!same.length) return { done: { status: 'gap', day, value: null, lastRun: days.filter((d) => d < day).pop() ?? null, nextRun: days.find((d) => d > day) ?? null } };
    // The last run of the day that read this part fresh; if none did, the last run of the day, marked stale.
    const fresh = [...same].reverse().find((r) => !staleReason(r.status, path));
    const run = fresh || same.at(-1);
    return { path, run, reason: fresh ? null : staleReason(run.status, path), base: { day, run: run.ranAt, runs: same.length } };
  });
  const texts = readMany(dir, plan.filter((p) => !p.done).map((p) => `${p.run.hash}:${p.path}`));
  let n = 0;
  return plan.map((p) => {
    if (p.done) return p.done;
    const text = texts[n++], { base, reason } = p;
    if (text === null) return { ...base, status: 'none', value: null, ...(reason ? { reason } : {}) };
    let value;
    try { value = JSON.parse(text); } catch { return { ...base, status: 'corrupt', value: null }; }
    if (!reason) return { ...base, status: 'exact', value };
    const at = savedAt ? execFileSync('git', ['-C', dir, 'log', '-1', '--format=%cI', p.run.hash, '--', p.path], { encoding: 'utf8' }).trim() : '';
    return { ...base, status: 'stale', value, reason, savedAt: at || null };
  });
}
