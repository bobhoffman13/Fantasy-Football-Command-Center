import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openArchive, memoryBackend, canonical, sha256 } from './archive.mjs';
import { fsBackend } from './fs-backend.mjs';

const META = { source: 'synthetic provider', licence: 'private: provider terms' };
const setup = async (backend = memoryBackend(), writer = 'pc', start = '2027-10-01T14:00:00Z') => {
  const clock = { t: new Date(start) };
  return { backend, clock, a: await openArchive(backend, { writer, now: () => clock.t }), at: (s) => { clock.t = new Date(s); } };
};
const tmp = () => mkdtempSync(join(tmpdir(), 'ffcc-archive-'));

test('asOf returns the version known at that moment, and nothing before the first one', async () => {
  const { a, at } = await setup();
  at('2027-10-01T14:15:00Z'); await a.put('rank.weekly', 'flex', [['p1', 14.2], ['p2', 13.9]], META);
  at('2027-10-03T15:15:00Z'); await a.put('rank.weekly', 'flex', [['p2', 14.4], ['p1', 6.0]], META);
  assert.equal(await a.asOf('rank.weekly', 'flex', '2027-10-01T14:00:00Z'), null);
  assert.equal((await a.asOf('rank.weekly', 'flex', '2027-10-02T00:00:00Z')).value[0][0], 'p1');
  const later = await a.asOf('rank.weekly', 'flex', '2027-10-03T17:00:00Z');
  assert.equal(later.value[0][0], 'p2'); assert.ok(later.exact && later.ageDays < 0.1);
});

test('unchanged content is not stored twice, but "checked" and "changed" stay separate', async () => {
  const { a, at, backend } = await setup();
  await a.put('rank.dynasty', 'sf', { p1: 1 }, META);
  for (const d of ['08', '15', '22']) { at(`2027-10-${d}T14:00:00Z`); assert.equal((await a.put('rank.dynasty', 'sf', { p1: 1 }, META)).changed, false); }
  assert.equal(backend.blobs.size, 1); assert.equal(a.size(), 4);
  const f = a.freshness('rank.dynasty', 'sf', '2027-10-23T14:00:00Z');
  assert.equal(f.daysSinceChecked, 1); assert.equal(f.daysSinceChanged, 22);
  assert.equal(a.freshness('rank.dynasty', 'never').daysSinceChecked, Infinity);
});

test('data saved after the fact never leaks into the past, except with dated proof on request', async () => {
  const { a, at } = await setup(undefined, 'pc', '2028-01-10T00:00:00Z');
  await a.put('market', 'sf', { p1: 5000 }, { ...META, late: true, published: '2027-10-01', proof: 'git commit date' });
  at('2028-01-11T00:00:00Z');
  await a.put('market', 'sf', { p1: 9999 }, { ...META, late: true });                       // no date, no proof
  assert.equal(await a.asOf('market', 'sf', '2027-10-05'), null);
  assert.equal(await a.asOf('market', 'sf', '2028-02-01'), null, 'late data is never "live"');
  assert.equal((await a.asOf('market', 'sf', '2027-10-05', { allowDatedProof: true })).value.p1, 5000);
  assert.equal((await a.asOf('market', 'sf', '2028-02-01', { allowDatedProof: true })).value.p1, 5000, 'undated late data stays unusable');
  await assert.rejects(a.put('market', 'sf', {}, { ...META, published: '2027-10-01' }), /only for late data/);
});

test('key order does not create a new version, row order does', async () => {
  assert.equal(canonical({ b: 1, a: { d: 1, c: 2 } }), canonical({ a: { c: 2, d: 1 }, b: 1 }));
  assert.notEqual(canonical([1, 2]), canonical([2, 1]));
});

test('edits, removed lines and damaged content are detected', async () => {
  const build = async () => { const s = await setup(); for (let i = 1; i <= 4; i++) { s.at(`2027-10-0${i}T14:00:00Z`); await s.a.put('x', 'k', { i }, META); } return s; };
  assert.deepEqual((await (await build()).a.verify()).problems, []);
  const edited = await build(); edited.backend.log[1] = edited.backend.log[1].replace('2027-10-02', '2027-09-02');
  assert.match((await (await openArchive(edited.backend, { writer: 'pc' })).verify()).problems.join(), /edited/);
  const cut = await build(); cut.backend.log.splice(1, 1);
  assert.match((await (await openArchive(cut.backend, { writer: 'pc' })).verify()).problems.join(), /chain broken/);
  const rot = await build(); const [h, b] = [...rot.backend.blobs][0]; rot.backend.blobs.set(h, b.slice(0, 5));
  assert.match((await rot.a.verify()).problems.join(), /corrupt/);
  rot.backend.blobs.delete(h); assert.match((await rot.a.verify()).problems.join(), /missing/);
});

test('a forged entry with a valid own hash still breaks the chain', async () => {
  const s = await setup(); for (let i = 1; i <= 3; i++) await s.a.put('x', 'k', { i }, META);
  const { self, ...e } = JSON.parse(s.backend.log[1]); e.effective = '2027w01';
  s.backend.log[1] = JSON.stringify({ ...e, self: await sha256(canonical(e)) });
  assert.match((await (await openArchive(s.backend, { writer: 'pc' })).verify()).problems.join(), /pc#3: chain broken/);
});

test('files: survives a restart and a half-written last line', async () => {
  const dir = tmp();
  try {
    const s = await setup(fsBackend(dir)); await s.a.put('x', 'k', { i: 1 }, META); await s.a.put('x', 'k', { i: 2 }, META);
    const file = join(dir, 'log', 'pc', '2027-10.jsonl');
    appendFileSync(file, '{"v":1,"writer":"pc","n":3,"stre');                                    // power cut
    const again = await setup(fsBackend(dir), 'pc', '2027-10-02T00:00:00Z');
    assert.equal(again.a.size(), 2); await again.a.put('x', 'k', { i: 3 }, META);
    assert.deepEqual((await again.a.verify()).problems, []);
    assert.equal(readFileSync(file, 'utf8').trim().split('\n').length, 3);
    assert.ok(readdirSync(join(dir, 'log', 'pc')).some((f) => f.includes('.torn-')), 'the partial line is kept aside');
    appendFileSync(file, '{"half'); await again.a.put('x', 'k', { i: 4 }, META);                    // torn while still running
    assert.equal(readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).length, 4);
  } finally { rmSync(dir, { recursive: true }); }
});

test('a clock that jumps back cannot reorder history', async () => {
  const { a, at } = await setup(); at('2027-10-05T12:00:00Z'); await a.put('x', 'k', { v: 'first' }, META);
  at('2027-10-05T09:00:00Z'); const { entry } = await a.put('x', 'k', { v: 'second' }, META);
  assert.equal(entry.at, '2027-10-05T12:00:00.000Z'); assert.equal(entry.clock, '2027-10-05T09:00:00.000Z');
  assert.equal((await a.asOf('x', 'k', '2027-10-05T12:00:00Z')).value.v, 'second');
  assert.equal(await a.asOf('x', 'k', '2027-10-05T10:00:00Z'), null);
});

test('PC and phone write separately and read as one history', async () => {
  const shared = memoryBackend(), pc = await setup(shared, 'pc'), phone = await setup(shared, 'phone');
  pc.at('2027-10-01T14:00:00Z'); await pc.a.put('roster', 'L1', { r: 1 }, META);
  phone.at('2027-10-01T15:00:00Z'); await phone.a.put('decision', 'd1', { inputs: [] }, META);
  pc.at('2027-10-01T16:00:00Z'); await pc.a.put('roster', 'L1', { r: 2 }, META);
  const merged = await openArchive(shared, { writer: 'reader' });
  assert.equal(merged.size(), 3); assert.deepEqual((await merged.verify()).problems, []);
  assert.equal((await merged.asOf('roster', 'L1', '2027-10-01T15:30:00Z')).value.r, 1);
});

test('thinning keeps weekly versions, the newest one, and everything a decision used', async () => {
  const { a, at, backend } = await setup(undefined, 'pc', '2027-09-01T12:00:00Z');
  const hashes = [];
  for (let d = 0; d < 40; d++) { at(new Date(Date.UTC(2027, 8, 1 + d, 12))); hashes.push((await a.put('status', 'nfl', { d }, META)).entry.hash); }
  await a.put('decision', 'd1', { inputs: [hashes[7]] }, META);                                    // day 8 is a Wednesday
  at('2027-11-30T12:00:00Z');
  const before = backend.blobs.size, r = await a.thin('status', { keepAllDays: 30, pinned: await a.pinnedInputs() });
  assert.ok(r.removed > 25 && backend.blobs.size === before - r.removed);
  const used = await a.asOf('status', 'nfl', '2027-09-08T13:00:00Z');
  assert.equal(used.value.d, 7); assert.equal(used.exact, true, 'pinned by the decision');
  const thinned = await a.asOf('status', 'nfl', '2027-09-15T13:00:00Z');
  assert.equal(thinned.exact, false); assert.ok(thinned.value.d < 14, 'falls back to an older version, never a newer one');
  assert.equal((await a.asOf('status', 'nfl', '2027-11-01')).value.d, 39);
  assert.deepEqual((await a.verify()).problems, []);
});

test('thinning one stream never removes content another stream still points to', async () => {
  const { a, at } = await setup(undefined, 'pc', '2027-09-06T12:00:00Z');
  for (let d = 0; d < 5; d++) { at(new Date(Date.UTC(2027, 8, 6 + d, 12))); await a.put('status', 'nfl', { d }, META); }
  at('2027-09-10T13:00:00Z'); await a.put('lines', 'w1', { d: 1 }, META);                          // same content as status on day 2
  at('2027-09-10T14:00:00Z'); await a.put('lines', 'w1', { d: 99 }, META);
  at('2027-12-01T12:00:00Z'); assert.ok((await a.thin('status', { keepAllDays: 30 })).removed > 0);
  assert.equal((await a.asOf('lines', 'w1', '2027-09-10T13:30:00Z')).value.d, 1);
  assert.equal((await a.asOf('status', 'nfl', '2027-12-01')).value.d, 4);
});

test('a purge removes the content, keeps the reason, and stays verifiable', async () => {
  const { a } = await setup(); const { entry } = await a.put('people', 'L1', { 1: 'synthetic name' }, META);
  await assert.rejects(a.purge(entry.hash), /reason/); await a.purge(entry.hash, 'leaguemate asked');
  assert.equal(await a.asOf('people', 'L1', '2027-12-01'), null); assert.deepEqual((await a.verify()).problems, []);
});

test('refuses the public repository, accepts a repository marked private', () => {
  const dir = tmp();
  try {
    mkdirSync(join(dir, 'repo', '.git'), { recursive: true });
    assert.throws(() => fsBackend(join(dir, 'repo', 'data')), /refusing/);
    writeFileSync(join(dir, 'repo', '.private-archive'), ''); fsBackend(join(dir, 'repo', 'data'));
  } finally { rmSync(dir, { recursive: true }); }
  assert.throws(() => fsBackend(new URL('.', import.meta.url).pathname), /refusing/, 'this very repository is public');
});

test('source and licence are mandatory and exports respect them', async () => {
  const { a } = await setup(); await assert.rejects(a.put('x', 'k', {}, { source: 's' }), /licence/);
  await a.put('rank', 'k', {}, META); await a.put('lines', 'k', {}, { source: 'nflverse', licence: 'CC-BY-4.0' });
  assert.deepEqual(a.shareable().map((e) => e.stream), ['lines']);
});
