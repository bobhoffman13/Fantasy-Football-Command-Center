// Applies fixes.patch to a throwaway copy of the app, then runs (1) these tests with the repaired defects expected to be fixed and
// (2) the app's own suite, and repeats the advice experiment on the copy. The app itself is not touched.
//   node research/ffcc-2027/a-audit/decisions/prove-fixes.mjs        (about 3 minutes; SEEDS=1 for a quick look)
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const NOT_IN_THE_PATCH = ['A2-08', 'A2-19', 'A2-20', 'A2-21', 'A2-26', 'A2-27', 'A2-28', 'A2-50']; // need a design or an owner decision
const here = fileURLToPath(new URL('.', import.meta.url)), repo = fileURLToPath(new URL('../../../../', import.meta.url)), copy = mkdtempSync(join(tmpdir(), 'ffcc-patched-'));
try {
  for (const e of readdirSync(repo, { withFileTypes: true })) if (!['.git', 'research', 'node_modules'].includes(e.name)) cpSync(join(repo, e.name), join(copy, e.name), { recursive: true });
  execFileSync('git', ['apply', '-p1', join(here, 'fixes.patch')], { cwd: copy, stdio: 'inherit', env: { ...process.env, GIT_CEILING_DIRECTORIES: copy } });
  const files = readdirSync(here).filter((f) => f.endsWith('.test.mjs')).map((f) => join(here, f)), ids = [...new Set(files.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/^defect\('(A2-\d+)'/gm)].map((m) => m[1])))].sort(), fixed = ids.filter((id) => !NOT_IN_THE_PATCH.includes(id));
  const run = (args, cwd, env = {}) => { const r = spawnSync(process.execPath, ['--test', ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...env } }), n = (k) => Number(r.stdout.match(new RegExp(`^# ${k} (\\d+)`, 'm'))?.[1] ?? NaN); return { pass: n('pass'), fail: n('fail'), failed: [...r.stdout.matchAll(/^not ok \d+ - (.{0,110})/gm)].map((m) => m[1]) }; };
  const out = { _meta: { label: 'EXECUTED', script: 'prove-fixes.mjs', note: 'fixes.patch applied to a temporary copy of the app; six tests of the app that asserted the old behaviour are changed by the patch' }, repaired: fixed.length, notInThePatch: NOT_IN_THE_PATCH, auditTests: run(files, repo, { FFCC_APP: join(copy, 'js'), FFCC_EXPECT_FIXED: fixed.join(',') }), appSuiteOnTheCopy: run(['test/**/*.test.mjs'], copy) };
  execFileSync(process.execPath, [join(here, 'exp-advice.mjs')], { cwd: repo, stdio: 'ignore', env: { ...process.env, FFCC_APP: join(copy, 'js'), OUT: 'advice_fixed.json' } });
  console.log(JSON.stringify(out, null, 1)); writeFileSync(join(here, 'results/fixes_proof.json'), JSON.stringify(out, null, 1) + '\n');
} finally { rmSync(copy, { recursive: true, force: true }); }
