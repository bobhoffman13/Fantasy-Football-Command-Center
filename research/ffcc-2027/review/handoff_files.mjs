// Does the handoff name every file the trade check needs? Reads the table "The files each step needs" in HANDOFF.md, copies only those files
// (and the app's js/) into an empty folder and runs their tests there.   node research/ffcc-2027/review/handoff_files.mjs
// The check the review of cost asked for (6-cost.md, finding 6); review/6/weigh.mjs keeps the state it had found.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LAB = fileURLToPath(new URL('..', import.meta.url)),
  APP = join(LAB, '../..'),
  expand = (s) => {
    const m = s.match(/^(.*?)\{([^}]+)\}(.*)$/);
    return m ? m[2].split(',').flatMap((x) => expand(m[1] + x + m[3])) : [s];
  };
const rows = readFileSync(join(LAB, 'HANDOFF.md'), 'utf8')
    .split('\n')
    .filter((l) => l.startsWith('| 3 Trade check'))
    .map((l) => l.split('|')[2]), // the column "Take"
  named = [...new Set(rows.flatMap((r) => [...r.matchAll(/`([^`]+)`/g)].flatMap((m) => expand(m[1]))))].filter((f) => /\/.*\.(mjs|json)$/.test(f)),
  gone = named.filter((f) => !existsSync(join(LAB, f)));
if (rows.length !== 3 || gone.length) {
  console.log(`STOP: ${rows.length} rows found, files that do not exist: ${gone.join(', ') || 'none'}`);
  process.exit(1);
}
const box = mkdtempSync(join(tmpdir(), 'ffcc-handoff-'));
try {
  for (const f of named) {
    mkdirSync(dirname(join(box, 'research/ffcc-2027', f)), { recursive: true });
    cpSync(join(LAB, f), join(box, 'research/ffcc-2027', f));
  }
  cpSync(join(APP, 'js'), join(box, 'js'), { recursive: true });
  spawnSync('git', ['init', '-q', box]); // one test asks whether a folder lies in a git repository
  const tests = named.filter((f) => f.endsWith('.test.mjs')).map((f) => join(box, 'research/ffcc-2027', f)),
    r = spawnSync('node', ['--test', ...tests], { encoding: 'utf8', cwd: box });
  const missing = [...new Set([...r.stdout.matchAll(/(?:Cannot find module|ENOENT[^']*) '([^']+)'/g)].map((m) => m[1].replace(`${box}/research/ffcc-2027/`, '')))];
  console.log(`${named.length} files named, ${tests.length} test files`);
  console.log(r.stdout.split('\n').filter((l) => /^not ok|^# (tests|pass|fail|skipped) /.test(l)).join('\n'));
  if (missing.length) console.log(`STOP: missing ${missing.join(', ')}`);
  process.exitCode = r.status || missing.length ? 1 : 0;
} finally {
  rmSync(box, { recursive: true, force: true });
}
