// Writes the list of the app's files, with a fingerprint of each, into sw.js, and the name of the release into js/release.js.
//
//   node tools/release-files.mjs            after any change to a file of the app (or test/release.test.mjs fails)
//   node tools/release-files.mjs --check    says whether the list is right, changes nothing
//
// A phone loads a release as one set: every file must match its fingerprint, or the whole set is thrown away and the release before
// it stays in use. The name is made from the content, so the same files always have the same name.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const BEGIN = '// <release>', END = '// </release>';

function walk(dir) {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
}
export const appFiles = () => ['index.html', 'app.webmanifest', ...walk('css'), ...walk('icons'), ...walk('js')].filter((f) => /\.(html|webmanifest|css|js|svg|png)$/.test(f)).sort();

const sri = (data) => `sha256-${createHash('sha256').update(data).digest('base64')}`;

// { sw, release }: what the two files should contain.
export function wanted() {
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  const a = sw.indexOf(BEGIN), b = sw.indexOf(END);
  if (a < 0 || b < a) throw new Error(`sw.js needs the lines ${BEGIN} and ${END}`);
  const prints = Object.fromEntries(appFiles().filter((f) => f !== 'js/release.js').map((f) => [`./${f}`, sri(readFileSync(join(ROOT, f)))]));
  const name = createHash('sha256').update(JSON.stringify(prints)).update(sw.slice(0, a)).update(sw.slice(b)).digest('hex').slice(0, 10);
  const release = `// Written by tools/release-files.mjs: the name of this release, the same as in sw.js.\nexport const RELEASE = '${name}';\n`;
  prints['./js/release.js'] = sri(release);
  const lines = Object.entries(prints).sort(([x], [y]) => (x < y ? -1 : 1)).map(([f, h]) => `  '${f}': '${h}',`);
  return { name, release, sw: `${sw.slice(0, a)}${BEGIN}\nconst RELEASE = '${name}';\nconst FILES = {\n${lines.join('\n')}\n};\n${sw.slice(b)}` };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (f) => { try { return readFileSync(join(ROOT, f), 'utf8'); } catch { return ''; } };
  const w = wanted(), same = read('sw.js') === w.sw && read('js/release.js') === w.release;
  if (process.argv.includes('--check')) { console.log(same ? `release ${w.name}: the list is right` : 'The list in sw.js is out of date: run node tools/release-files.mjs'); process.exit(same ? 0 : 1); }
  writeFileSync(join(ROOT, 'sw.js'), w.sw);
  writeFileSync(join(ROOT, 'js', 'release.js'), w.release);
  console.log(`release ${w.name}${same ? ' (unchanged)' : ''}`);
}
