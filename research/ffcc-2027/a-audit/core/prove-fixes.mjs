// Applies fixes.patch to a throwaway copy of the app and runs (1) this directory's tests with every defect expected to be
// fixed and (2) the app's own test suite. The app itself is not touched.
//   node research/ffcc-2027/a-audit/core/prove-fixes.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)), repo = fileURLToPath(new URL('../../../../', import.meta.url)), copy = mkdtempSync(join(tmpdir(), 'ffcc-patched-'));
try {
  for (const e of readdirSync(repo, { withFileTypes: true })) if (!['.git', 'research', 'node_modules'].includes(e.name)) cpSync(join(repo, e.name), join(copy, e.name), { recursive: true });
  execFileSync('git', ['apply', '-p1', join(here, 'fixes.patch')], { cwd: copy, stdio: 'inherit', env: { ...process.env, GIT_CEILING_DIRECTORIES: copy } });
  const run = (args, cwd, env = {}) => { const r = spawnSync(process.execPath, ['--test', ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...env } }); const n = (k) => Number(r.stdout.match(new RegExp(`^# ${k} (\\d+)`, 'm'))?.[1] ?? NaN); return { pass: n('pass'), fail: n('fail'), failed: [...r.stdout.matchAll(/^not ok \d+ - (.*)$/gm)].map((m) => m[1]) }; };
  const mine = readdirSync(here).filter((f) => f.endsWith('.test.mjs')).map((f) => join(here, f));
  const out = { _meta: { label: 'EXECUTED', script: 'prove-fixes.mjs', note: 'fixes.patch applied to a temporary copy of the app' }, auditTestsExpectingFixes: run(mine, repo, { FFCC_APP: join(copy, 'js'), FFCC_EXPECT_FIXED: '1' }), appSuiteOnPatchedCopy: run(['test/**/*.test.mjs'], copy) };
  console.log(JSON.stringify(out, null, 1));
  writeFileSync(join(here, 'results/fixes_proof.json'), JSON.stringify(out, null, 1));
} finally { rmSync(copy, { recursive: true, force: true }); }
