// Is the history archive alive? Reads status.json of the archive (a clone of the private history branch) and prints one line.
//   node check.mjs <folder>     exit 0: fine; 1: stopped (no copy for 2 days or more) or incomplete; 2: no status at all
// Missed runs show up here: GitHub may delay or skip a scheduled run without telling anyone, but then ranAt stops moving.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { historyLine } from './snapshot.mjs';

export function check(dir, now = Date.now()) {
  let status = null;
  try { status = JSON.parse(readFileSync(join(dir, 'status.json'), 'utf8')); } catch { return { code: 2, text: 'History: no status.json, the job never ran here.' }; }
  const line = historyLine(status, now);
  return { code: line.ok ? 0 : 1, text: line.text };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const r = check(process.argv[2] || '.');
  console.log(r.text);
  process.exit(r.code);
}
