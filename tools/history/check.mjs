// Is the history archive alive? Reads status.json of the archive (a clone of the private history branch) and prints one line.
//   node check.mjs <folder> [--audit]   --audit also walks the whole history for outages, failed parts, clock faults, killed runs.
//   node check.mjs <folder>     exit 0: fine; 1: stopped (no copy for 2 days or more) or incomplete; 2: no status at all
// Missed runs show up here: GitHub may delay or skip a scheduled run without telling anyone, but then ranAt stops moving.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { historyLine } from './snapshot.mjs';
import { runIndex } from './asof.mjs';

export function check(dir, now = Date.now()) {
  let status = null;
  if (!existsSync(join(dir, 'status.json'))) return { code: 2, text: 'History: no status.json, the job never ran here.' };
  try { status = JSON.parse(readFileSync(join(dir, 'status.json'), 'utf8')); } catch { return { code: 1, text: 'History: status.json is damaged (not valid JSON).' }; }
  const line = historyLine(status, now);
  return { code: line.ok ? 0 : 1, text: line.text };
}

// The whole archive, not just the last run: every fault the history itself shows. Each finding: { kind, severity, day, detail }.
//   gap          days with no run between two runs (an outage)
//   failed       a run that could not read or save a part (a failed league, a malformed answer, a league gone from Sleeper's lists)
//   duplicate    more than one run on the same day (the later one wins; harmless, noted)
//   clock        a run's own clock disagrees with the commit time by more than 10 minutes, or goes backwards
//   killed       a commit that changed saved files but not status.json: the run died before it finished
//   stray-part   a half-written *.part file that was committed or is lying in the folder
//   corrupt      a saved file at the newest commit that is not valid JSON
export function audit(dir) {
  const out = [], add = (kind, severity, day, detail) => out.push({ kind, severity, day, detail });
  const runs = runIndex(dir);
  let prev = null, prevDay = null;
  const perDay = new Map();
  for (const r of runs) {
    if (!r.day) { add('corrupt', 'error', r.committedAt.slice(0, 10), 'status.json in this commit is not valid JSON'); continue; }
    perDay.set(r.day, (perDay.get(r.day) || 0) + 1);
    if (prevDay && r.day > prevDay) {
      const n = Math.round((Date.parse(`${r.day}T00:00:00Z`) - Date.parse(`${prevDay}T00:00:00Z`)) / 864e5) - 1;
      if (n > 0) add('gap', 'error', nextDay(prevDay), `${n} day${n > 1 ? 's' : ''} without a run (${nextDay(prevDay)} to ${nextDay(r.day, -1)})`);
    }
    if (prev && Date.parse(r.ranAt) < Date.parse(prev.ranAt)) add('clock', 'error', r.day, `the run's clock went backwards (${r.ranAt} after ${prev.ranAt})`);
    const skew = Math.abs(Date.parse(r.committedAt) - Date.parse(r.ranAt));
    if (skew > 10 * 60e3) add('clock', 'error', r.day, `the run's clock and the commit time differ by ${Math.round(skew / 60e3)} minutes`);
    for (const f of r.status.failed || []) add('failed', 'error', r.day, f);
    if (!prev || r.day > prevDay) prevDay = r.day;
    prev = r;
  }
  for (const [day, n] of perDay) if (n > 1) add('duplicate', 'note', day, `${n} runs on this day`);
  // Commits that touched saved files without status.json, and any *.part ever committed.
  let log = '';
  try { log = execFileSync('git', ['-C', dir, 'log', '--reverse', '--format=@@%H\t%cI', '--name-only'], { encoding: 'utf8', maxBuffer: 1 << 28 }); } catch { /* not a repository */ }
  for (const block of log.split('@@').filter(Boolean)) {
    const [head, ...files] = block.split('\n').filter(Boolean);
    const [, at] = head.split('\t'), day = at.slice(0, 10);
    const names = files.filter((f) => f.startsWith('history/'));
    if (names.length && !files.includes('status.json')) add('killed', 'error', day, `commit changed ${names.length} saved file${names.length > 1 ? 's' : ''} but not status.json`);
    for (const f of files.filter((x) => x.endsWith('.part'))) add('stray-part', 'error', day, `committed half-written file ${f}`);
  }
  const walk = (d) => readdirSync(d).flatMap((n) => {
    const f = join(d, n);
    return statSync(f).isDirectory() ? walk(f) : [f];
  });
  if (existsSync(join(dir, 'history'))) for (const f of walk(join(dir, 'history'))) {
    const rel = f.slice(dir.length + 1);
    if (f.endsWith('.part')) add('stray-part', 'error', null, `half-written file ${rel} in the folder`);
    else if (f.endsWith('.json')) { try { JSON.parse(readFileSync(f, 'utf8')); } catch { add('corrupt', 'error', null, `${rel} is not valid JSON`); } }
  }
  return out;
}
const nextDay = (d, n = 1) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const r = check(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '.');
  console.log(r.text);
  if (process.argv.includes('--audit')) {
    const dir = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '.';
    const found = audit(dir).filter((f) => f.severity === 'error');
    for (const f of found.slice(0, 50)) console.log(`${f.day ?? '-'} ${f.kind}: ${f.detail}`);
    console.log(`${found.length} finding${found.length === 1 ? '' : 's'}.`);
  }
  process.exit(r.code);
}
