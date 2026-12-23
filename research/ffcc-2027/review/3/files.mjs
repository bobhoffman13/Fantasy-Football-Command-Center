// Would the app's own tests notice if a repair got lost? Every repaired file in js/ is put back to today's version, one at a time.
//   FFCC_COPIES=/tmp/review3 node review/3/files.mjs [part] [of]
// The tests that prove the repairs stay in research/ and need FFCC_APP, so after a merge the app's own tests are all that guards them.
import { spawnSync, execFileSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [part, of] = [Number(process.argv[2] || 0), Number(process.argv[3] || 1)], root = process.env.FFCC_COPIES, copy = join(root, `files${part}`), sh = (c, cwd) => { try { return execFileSync('bash', ['-c', c], { cwd, encoding: 'utf8' }); } catch (e) { return e.stdout; } };
rmSync(copy, { recursive: true, force: true }); cpSync(join(root, 'fixed'), copy, { recursive: true }); rmSync(join(copy, 'test/sw.test.mjs')); // that test only compares a fingerprint
const changed = sh('diff -rq base/js fixed/js', root).trim().split('\n').map((l) => l.match(/fixed\/(js\S+) differ/)?.[1]).filter((f, i) => f && i % of === part), tests = sh('ls test/*.test.mjs', copy).trim().split('\n');
const pass = () => spawnSync(process.execPath, ['--experimental-test-isolation=none', '--test', ...tests], { cwd: copy }).status === 0;
if (!pass()) throw new Error('the repaired copy itself does not pass');
const quiet = [], loud = []; for (const f of changed) { const keep = readFileSync(join(copy, f)); writeFileSync(join(copy, f), readFileSync(join(root, 'base', f))); (pass() ? quiet : loud).push(f.slice(3)); writeFileSync(join(copy, f), keep); }
const lines = (f) => sh(`diff base/js/${f} fixed/js/${f} | grep -c "^>"`, root).trim();
console.log(`${changed.length} repaired files in this part. Put back to today's version, the app's own tests still pass for ${quiet.length}: ${quiet.map((f) => `${f} (${lines(f)} new lines)`).join(', ')}\nnoticed: ${loud.join(', ')}`);
