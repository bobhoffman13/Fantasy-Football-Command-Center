// Proves the combined repairs on a throwaway copy of the app. The app itself is not changed.
//   node research/ffcc-2027/a-audit/combined/prove.mjs             repairs.patch and offline.patch
//   node research/ffcc-2027/a-audit/combined/prove.mjs --repairs   repairs.patch alone (keeps today's offline file)
//   node research/ffcc-2027/a-audit/combined/prove.mjs --pickups   repairs.patch and pickups.patch
// Runs the app's own tests, then every check of the three audits (repaired defects must be gone, the others must still be there) and of the software review.
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)), repo = fileURLToPath(new URL('../../../../', import.meta.url));
const audits = join(here, '..'), pickups = process.argv.includes('--pickups'), only = pickups || process.argv.includes('--repairs'), copy = mkdtempSync(join(tmpdir(), 'ffcc-combined-'));
const LEFT = { // not repaired, with the reason
  'A2-08': 'design', 'A2-19': 'design', 'A2-20': 'design', 'A2-21': 'design', 'A2-26': 'owner', 'A2-27': 'owner', 'A2-28': 'design', 'A2-50': 'design',
};
const ids = (dir, re) => [...new Set(readdirSync(join(audits, dir)).filter((f) => f.endsWith('.test.mjs')).flatMap((f) => [...readFileSync(join(audits, dir, f), 'utf8').matchAll(re)].map((m) => m[1])))].sort();
const A2 = ids('decisions', /^defect\('(A2-\d+)'/gm).filter((id) => !LEFT[id]);
const A3 = readFileSync(join(audits, 'platform/corrections.sh'), 'utf8').match(/^FIXED=(.*)$/m)[1].split(',').concat('A3-39') // repaired by the decisions audit (A2-22)
  .filter((id) => !only || !['A3-36', 'A3-37'].includes(id)); // these two are the offline file itself

const A1 = ids('core', /^defect\('(A1-\d+)'/gm);
const run = (args, cwd, env = {}) => new Promise((done) => {
  let out = ''; const p = spawn(process.execPath, ['--test', ...args], { cwd, env: { ...process.env, ...env } });
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', () => {});
  p.on('close', () => { const n = (k) => Number(out.match(new RegExp(`^# ${k} (\\d+)`, 'm'))?.[1] ?? NaN);
    done({ pass: n('pass'), fail: n('fail'), failed: [...out.matchAll(/^not ok \d+ - (.{0,140})/gm)].map((m) => m[1]) }); });
});
const tests = (dir, root = repo) => readdirSync(join(audits, dir)).filter((f) => f.endsWith('.test.mjs')).map((f) => join(root, 'research/ffcc-2027/a-audit', dir, f));

try {
  for (const e of readdirSync(repo, { withFileTypes: true })) if (!['.git', 'research', 'node_modules'].includes(e.name)) cpSync(join(repo, e.name), join(copy, e.name), { recursive: true });
  mkdirSync(join(copy, 'research/ffcc-2027'), { recursive: true }); cpSync(audits, join(copy, 'research/ffcc-2027/a-audit'), { recursive: true });
  const patches = pickups ? ['repairs', 'pickups'] : only ? ['repairs'] : ['repairs', 'offline'];
  for (const p of patches) execFileSync('git', ['apply', '-p1', join(here, `${p}.patch`)], { cwd: copy, stdio: 'inherit', env: { ...process.env, GIT_CEILING_DIRECTORIES: copy } });
  const js = join(copy, 'js');
  const [app, core, decisions, platform, review] = await Promise.all([
    run(['test/**/*.test.mjs'], copy),
    run(tests('core'), repo, { FFCC_APP: js, FFCC_EXPECT_FIXED: '1' }),
    run(tests('decisions'), repo, { FFCC_APP: js, FFCC_EXPECT_FIXED: A2.join(',') }),
    run(tests('platform', copy), copy, { FFCC_EXPECT_FIXED: A3.join(',') }),
    run(['review', 'running', 'pickups'].map((f) => join(here, `${f}.test.mjs`)), repo, { FFCC_APP: js }),
  ]);
  if (only) { // the second half of A3-34 is what offline.patch repairs
    const needs = platform.failed.filter((f) => /complete copy is on the phone/.test(f)); platform.fail -= needs.length; platform.needsOfflinePatch = needs; platform.failed = platform.failed.filter((f) => !needs.includes(f));
  }
  const out = { _meta: { label: 'EXECUTED', script: 'prove.mjs', patches: patches.map((p) => `${p}.patch`) }, app, core, decisions, platform, review, repaired: [...A1, ...A2, ...A3], notRepaired: LEFT };
  console.log(JSON.stringify(out, null, 1));
  mkdirSync(join(here, 'results'), { recursive: true }); writeFileSync(join(here, `results/proof${pickups ? '-pickups' : only ? '-repairs-only' : ''}.json`), JSON.stringify(out, null, 1) + '\n');
  process.exitCode = [app, core, decisions, platform, review].every((r) => r.fail === 0 && r.pass > 0) ? 0 : 1;
} finally { rmSync(copy, { recursive: true, force: true }); }
