// Would the app's tests notice if a repair got lost? Every repaired file is put back to today's version, one at a time.
//   node research/ffcc-2027/a-audit/combined/guard.mjs <repaired app with moved tests> [part] [of]       about 10 seconds a file
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [app, part = '0', of = '1'] = process.argv.slice(2), repo = fileURLToPath(new URL('../../../../', import.meta.url)), copy = mkdtempSync(join(tmpdir(), 'ffcc-guard-'));
const today = (f) => execFileSync('git', ['show', `HEAD:${f}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1e8 });
try {
  cpSync(app, copy, { recursive: true }); rmSync(join(copy, 'test/sw.test.mjs'), { force: true }); // that test only compares a fingerprint
  const files = execFileSync('git', ['ls-files', 'js', 'css', 'companion', 'index.html'], { cwd: repo, encoding: 'utf8' }).trim().split('\n').filter((f) => { try { return readFileSync(join(copy, f), 'utf8') !== today(f); } catch { return false; } }).filter((_, i) => i % of === +part);
  const pass = () => spawnSync(process.execPath, ['--test', 'test/**/*.test.mjs'], { cwd: copy, stdio: 'ignore' }).status === 0;
  if (!pass()) throw new Error('the repaired copy itself does not pass');
  const quiet = [], loud = [];
  for (const f of files) { const keep = readFileSync(join(copy, f)); writeFileSync(join(copy, f), today(f)); (pass() ? quiet : loud).push(f); writeFileSync(join(copy, f), keep); }
  console.log(JSON.stringify({ files: files.length, noticed: loud.length, notNoticed: quiet }));
} finally { rmSync(copy, { recursive: true, force: true }); }
