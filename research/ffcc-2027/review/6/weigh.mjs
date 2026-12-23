// Review 6. What gets copied into the app, and does it start?   node review/6/weigh.mjs      (writes only to a temporary folder)
// 1. Copies exactly the files named in the "Take" column of HANDOFF.md into an empty folder and loads each module.
// 2. Follows the imports to find what has to come along. 3. Weighs it against today's app.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { spawnSync, execSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { dirname, join, normalize, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const LAB = join(dirname(fileURLToPath(import.meta.url)), '../..'), APP = join(LAB, '../..');
const glob = (dir, re) => readdirSync(join(LAB, dir)).filter((f) => re.test(f)).map((f) => `${dir}/${f}`);
const params = glob('shared/params', /\.json$/);
const STEPS = { // HANDOFF.md, "The files each step needs"
  '2 Save': ['l-architecture/snapshot.mjs', 'l-architecture/freshness.mjs', 'n-accountability/ledger.mjs'],
  '4 Engines': [...glob('adapter', /\.mjs$/), ...['league', 'lineup', 'prng'].map((f) => `shared/js/${f}.mjs`), 'b-valuation/engine.mjs', 'c-picks/picks.mjs', ...params],
  '5 Trades': ['d-trades/desk.mjs', 'd-trades/trades.mjs'],
  '6 Picks': ['c-picks/picks.mjs'],
  '8 Drafts': ['g-draft/draft.mjs'],
  '9 Sunday': ['i-weekly/weekly.mjs', 'j-data/ladder.mjs', 'j-data/sunday_check.mjs'],
};
const imports = (f) => [...readFileSync(join(LAB, f), 'utf8').matchAll(/(?:from|import\()\s*'(\.[^']+)'/g)].map((m) => normalize(join(dirname(f), m[1])));
const closure = (list) => { const seen = new Set(), walk = (f) => { if (seen.has(f) || !existsSync(join(LAB, f))) return; seen.add(f); if (f.endsWith('.mjs')) imports(f).forEach(walk); }; list.forEach(walk); return [...seen]; };
const size = (files, root = LAB) => { const t = files.map((f) => readFileSync(join(root, f))); return { files: files.length, lines: t.reduce((a, b) => a + b.toString().split('\n').length - 1, 0), kb: +(t.reduce((a, b) => a + b.length, 0) / 1024).toFixed(0), gz: +(t.reduce((a, b) => a + gzipSync(b).length, 0) / 1024).toFixed(0) }; };

console.log('A. Only the files HANDOFF.md names, in an empty folder (earlier steps are already there):');
const box = mkdtempSync(join(tmpdir(), 'r6-')), taken = new Set();
for (const [step, files] of Object.entries(STEPS)) {
  files.forEach((f) => { taken.add(f); mkdirSync(join(box, dirname(f)), { recursive: true }); cpSync(join(LAB, f), join(box, f)); });
  for (const f of files.filter((f) => f.endsWith('.mjs') && !/test|run\.mjs|sunday_check/.test(f))) {
    const r = spawnSync('node', ['--input-type=module', '-e', `await import(${JSON.stringify('file://' + join(box, f))})`], { encoding: 'utf8' });
    if (r.status) console.log(`  step ${step}: ${f} does not start: ${(r.stderr.match(/Cannot find module '[^']+'/) ?? r.stderr.match(/ENOENT[^\n]+/) ?? [r.stderr.slice(0, 120)])[0].replace(box + '/', '')}`);
  }
  const need = closure(files).filter((f) => !taken.has(f)); console.log(`  step ${step}: ${files.length} named, missing by import: ${need.join(', ') || 'none'}`);
}
rmSync(box, { recursive: true });

console.log('\nB. Weight');
const git = (dir) => execSync(`git ls-files ${dir}`, { cwd: APP, encoding: 'utf8' }).trim().split('\n').filter(Boolean);
const row = (name, s) => console.log(`  ${name.padEnd(58)} ${String(s.files).padStart(4)} files ${String(s.lines).padStart(6)} lines ${String(s.kb).padStart(5)} KB ${String(s.gz).padStart(5)} KB compressed`);
const app = [...git('js'), ...git('css'), 'index.html', 'sw.js'], appJs = git('js'), appTests = git('test').filter((f) => f.endsWith('.mjs'));
row('app today: js, css, page', size(app, APP)); row('  of it js', size(appJs, APP)); row('app today: test programs', size(appTests, APP));
const engine = closure(['adapter/adapter.mjs', 'shared/js/prng.mjs', 'b-valuation/engine.mjs', 'c-picks/picks.mjs', 'd-trades/desk.mjs', 'd-trades/trades.mjs']);
const rest = closure(['g-draft/draft.mjs', 'i-weekly/weekly.mjs', 'j-data/ladder.mjs', 'l-architecture/freshness.mjs', 'n-accountability/ledger.mjs']).filter((f) => !engine.includes(f));
const data = [...params, 'r-real-leagues/markets/results/pick_prices.json'];
row('trade page needs: programs', size(engine)); row('trade page needs: number files', size(data)); row('other steps (draft, Sunday, age labels, ledger)', size(rest));
const all = [...engine, ...rest], chars = all.reduce((a, f) => a + statSync(join(LAB, f)).size, 0), perLine = appJs.reduce((a, f) => a + statSync(join(APP, f)).size, 0) / size(appJs, APP).lines;
console.log(`  characters a line: app ${perLine.toFixed(0)}, engines ${(chars / size(all).lines).toFixed(0)}. In the style of the app the engines are about ${Math.round(chars / perLine)} lines, the app is ${size(appJs, APP).lines}`);
const tests = ['adapter', 'shared/js', 'b-valuation', 'c-picks', 'd-trades', 'g-draft', 'i-weekly', 'j-data', 'l-architecture', 'n-accountability'].flatMap((d) => glob(d, /\.test\.mjs$/));
row('tests of those engines', size(tests)); console.log('  programs for the trade page:', engine.join(' '));
