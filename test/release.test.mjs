// The list of the app's files in sw.js. Out of date, a phone would refuse the release or miss a file without a connection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wanted, appFiles } from '../tools/release-files.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('sw.js and js/release.js describe exactly these files (if not: node tools/release-files.mjs)', () => {
  const w = wanted();
  assert.ok(read('sw.js') === w.sw, 'run: node tools/release-files.mjs');
  assert.ok(read('js/release.js') === w.release, 'run: node tools/release-files.mjs');
});

test('everything the page and the home-screen icon load is on the list', () => {
  const files = new Set(appFiles());
  const page = [...read('index.html').matchAll(/(?:href|src)="\.\/([^"]+)"/g)].map((m) => m[1]);
  const icons = JSON.parse(read('app.webmanifest')).icons.map((i) => i.src.replace(/^\.\//, ''));
  assert.ok(page.length >= 4);
  for (const f of [...page, ...icons]) assert.ok(files.has(f), f);
  for (const f of files) assert.doesNotMatch(f, /^(test|tools|docs|companion)\//);
});

test('the name of a release depends on the files alone: the same files, the same name', () => {
  assert.equal(wanted().name, wanted().name);
  assert.match(wanted().name, /^[0-9a-f]{10}$/);
});
