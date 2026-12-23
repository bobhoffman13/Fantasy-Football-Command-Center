// Step 1 of the PlayerProfiler test: turn the dated files the owner already has into one table, OUTSIDE any public repository.
//   node research/ffcc-2027/j-data/pp_dated.mjs <private rankings repository> <output.csv>
// It only reads the git history of the owner's private repository (every download is a commit). Nothing is downloaded.
// Output: known_at,file,kind,name,pos,team,value   (value: projected points in weekly files; lifetime value, else score, else minus the rank)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { parseRankingsCsv, parseWeeklyRankingsCsv } from '../../../js/lib/csv.js';
import { assertPrivate } from './archive/fs-backend.mjs';
import { dirname } from 'node:path';

export function datedRows(repo) {
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 2 ** 28 });
  const out = []; let at = '', sha = '';
  for (const line of git('log', '--reverse', '--diff-filter=AM', '--name-only', '--format=@%H %cI', '--', '*.csv').split('\n').filter(Boolean)) {
    if (line[0] === '@') { [sha, at] = line.slice(1).split(' '); continue; }
    const text = git('show', `${sha}:${line}`), w = parseWeeklyRankingsCsv(text), weekly = !w.error && w.rows.some((r) => r.proj != null);
    for (const r of (weekly ? w : parseRankingsCsv(text)).rows) out.push([new Date(at).toISOString(), line, weekly ? 'weekly' : 'dynasty', r.name, r.pos || '', r.team || '', weekly ? r.proj : r.lifetimeValue ?? r.score ?? -r.rank]);
  }
  return out;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [repo, file] = process.argv.slice(2); if (!repo || !file) throw new Error('usage: node pp_dated.mjs <private repository> <output.csv>');
  assertPrivate(dirname(file));
  const rows = datedRows(repo), cell = (x) => (/[",]/.test(x) ? `"${String(x).replaceAll('"', '""')}"` : x ?? '');
  writeFileSync(file, `known_at,file,kind,name,pos,team,value\n${rows.map((r) => r.map(cell).join()).join('\n')}\n`);
  console.log(`${rows.length} rows from ${new Set(rows.map((r) => r[0])).size} dated versions`);
}
