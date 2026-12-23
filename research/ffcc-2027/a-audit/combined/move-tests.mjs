// Copies the tests that prove the repairs into the app's own test folder, so that a lost repair makes `node --test` fail.
//   node research/ffcc-2027/a-audit/combined/move-tests.mjs <folder of the app>      after repairs.patch, and once more after offline.patch
// Writes <app>/test/audit and <app>/test/shared. Nothing else is touched. Every player and league in them is invented.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = process.argv[2]; if (!app || !existsSync(join(app, 'js/main.js'))) throw new Error('Give the folder of the app.');
const audits = fileURLToPath(new URL('..', import.meta.url)), shared = join(audits, '../shared'), out = join(app, 'test/audit');
const offline = /async function fingerprint/.test(readFileSync(join(app, 'sw.js'), 'utf8')); // is offline.patch in?
// Not repaired: design or owner decisions. Their tests are marked "todo" in the app: they do not fail, and they do not turn red when somebody repairs one.
const open = [...readFileSync(join(audits, 'combined/prove.mjs'), 'utf8').match(/const LEFT = \{([\s\S]*?)\n\};/)[1].matchAll(/'(A\d-\d+)'/g)].map((m) => m[1]);
const unfixed = readFileSync(join(audits, 'platform/corrections.sh'), 'utf8').match(/^FIXED=(.*)$/m)[1].split(',').concat('A3-39');
rmSync(out, { recursive: true, force: true });
for (const dir of ['core', 'decisions', 'platform', 'combined']) {
  mkdirSync(join(out, dir), { recursive: true });
  const files = readdirSync(join(audits, dir)).filter((f) => f.endsWith('.test.mjs') || ['harness.mjs', 'world.mjs'].includes(f));
  for (const f of files) writeFileSync(join(out, dir, f), readFileSync(join(audits, dir, f), 'utf8').replace(/(['`])\.\.\/\.\.\/\.\.\/\.\.\//g, '$1../../../')
    .replace(/defect\('A3-34', 'connected but/, offline ? '$&' : "defect('A3-34b', 'connected but")); // only offline.patch repairs the second half of A3-34
}
const platformIds = [...new Set(readdirSync(join(audits, 'platform')).filter((f) => f.endsWith('.test.mjs')).flatMap((f) => [...readFileSync(join(audits, 'platform', f), 'utf8').matchAll(/^defect\('(A3-\d+)'/gm)].map((m) => m[1])))];
const known = [...open, ...platformIds.filter((id) => !unfixed.includes(id)), ...(offline ? [] : ['A3-34b', 'A3-36', 'A3-37'])];
writeFileSync(join(out, 'defect.mjs'), `// Tests of the 2026 audit. Each one describes the right behaviour. The defects in OPEN are known and not repaired: their tests are
// marked "todo", so they neither fail nor count as passed. Repaired one? Delete its id here, then the test counts.
import { test } from 'node:test';

const OPEN = ${JSON.stringify(known)};

// run() returns whatever the app produces; want(result) says what is right (now(result) described the defect).
export function defect(id, title, { run, want }) {
  test(\`[\${id}] \${title}\`, { todo: OPEN.includes(id) ? 'known, not repaired' : false }, async () => { await want(await run()); });
}
`);
mkdirSync(join(app, 'test/shared/js'), { recursive: true }); mkdirSync(join(app, 'test/shared/params'), { recursive: true });
for (const f of ['league.mjs', 'lineup.mjs', 'prng.mjs', 'fixtures.mjs']) cpSync(join(shared, 'js', f), join(app, 'test/shared/js', f));
cpSync(join(shared, 'params/base.json'), join(app, 'test/shared/params/base.json'));
console.log(`${readdirSync(out, { recursive: true }).filter((f) => String(f).endsWith('.test.mjs')).length} test files in test/audit. Known and open: ${known.join(', ')}.`);
