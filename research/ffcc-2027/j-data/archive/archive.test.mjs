import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, readdirSync, rmSync, statSync, truncateSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openArchive, memoryBackend, canonical, sha256, headerSchema } from './archive.mjs';
import { fsBackend } from './fs-backend.mjs';
import { fileAsOf } from './git-asof.mjs';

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
  assert.match((await rot.a.verify()).problems.join(), /damaged/);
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

// ---- Damage. Every case below broke the first version of this prototype. -------------------------------------------------
const inDir = async (f) => { const dir = tmp(); try { await f(dir); } finally { rmSync(dir, { recursive: true, force: true }); } };
const logFile = (dir) => join(dir, 'log', 'pc', '2027-10.jsonl');
const blobFiles = (dir) => readdirSync(join(dir, 'blobs')).flatMap((d) => readdirSync(join(dir, 'blobs', d)).map((f) => join(dir, 'blobs', d, f)));
const three = async (dir) => { const s = await setup(fsBackend(dir)); for (let i = 1; i <= 3; i++) { s.at(`2027-10-0${i}T14:00:00Z`); await s.a.put('x', 'k', { i }, META); } return s; };

test('half-written content is never read as good data and is repaired by the next save', () => inDir(async (dir) => {
  const s = await setup(fsBackend(dir)); await s.a.put('x', 'k', { i: 1 }, META); truncateSync(blobFiles(dir)[0], 10);
  const again = await setup(fsBackend(dir)); assert.equal(await again.a.asOf('x', 'k', '2027-10-02'), null); assert.equal((await again.a.verify()).ok, false);
  await again.a.put('x', 'k', { i: 1 }, META); assert.equal((await again.a.asOf('x', 'k', '2027-10-02')).value.i, 1); assert.equal((await again.a.verify()).ok, true);
}));

test('a damaged newest version: the older one is returned and labelled', () => inDir(async (dir) => {
  const s = await setup(fsBackend(dir)); await s.a.put('x', 'k', { i: 1 }, META); const first = blobFiles(dir);
  s.at('2027-10-02T14:00:00Z'); await s.a.put('x', 'k', { i: 2 }, META); writeFileSync(blobFiles(dir).find((f) => !first.includes(f)), 'zeros');
  const v = await s.a.asOf('x', 'k', '2027-10-03'); assert.deepEqual([v.value.i, v.exact, v.why], [1, false, 'damaged']);
}));

test('one damaged log line: the archive opens, names the problem, and a second copy repairs it', () => inDir(async (dir) => {
  const s = await three(dir), copy = memoryBackend(); await (await openArchive(copy, { writer: 'pc' })).repairFrom(fsBackend(dir));
  const l = readFileSync(logFile(dir), 'utf8').split('\n'); l[1] = `${l[1].slice(0, 40)}\0\0${l[1].slice(60)}`; writeFileSync(logFile(dir), l.join('\n'));
  const b = await openArchive(fsBackend(dir), { writer: 'pc', now: () => new Date('2027-10-04T00:00:00Z') });
  assert.equal(b.size(), 2); assert.match((await b.verify()).problems.join(), /pc#3: chain broken.*line 2: unreadable/);
  assert.deepEqual(await b.repairFrom(copy), { lines: 1, blobs: 0 });
  const v = await b.verify(); assert.equal(v.ok, true); assert.match(v.notes.join(), /line 2: unreadable/); assert.equal((await b.asOf('x', 'k', '2027-10-02T15:00:00Z')).value.i, 2);
}));

test('damaged content is repaired from a second copy', () => inDir(async (dir) => {
  const s = await three(dir), copy = memoryBackend(); await (await openArchive(copy, { writer: 'pc' })).repairFrom(fsBackend(dir));
  truncateSync(blobFiles(dir)[0], 5); assert.equal((await s.a.verify()).ok, false);
  assert.deepEqual(await s.a.repairFrom(copy), { lines: 0, blobs: 1 }); assert.equal((await s.a.verify()).ok, true);
}));

test('a complete last line without its newline is kept; stray system files do no harm', () => inDir(async (dir) => {
  await three(dir); truncateSync(logFile(dir), statSync(logFile(dir)).size - 1); writeFileSync(join(dir, 'log', '.DS_Store'), 'x');
  const b = await setup(fsBackend(dir), 'pc', '2027-10-04T00:00:00Z'); assert.equal(b.a.size(), 3); await b.a.put('x', 'k', { i: 4 }, META);
  const v = await (await openArchive(fsBackend(dir), { writer: 'pc' })).verify(); assert.deepEqual([v.ok, v.entries, v.notes], [true, 4, []]);
}));

test('repeated lines from a merge or a restored copy are ignored', () => inDir(async (dir) => {
  await three(dir); const t = readFileSync(logFile(dir), 'utf8'); appendFileSync(logFile(dir), t);
  const v = await (await openArchive(fsBackend(dir), { writer: 'pc' })).verify(); assert.deepEqual([v.ok, v.entries], [true, 3]); assert.match(v.notes.join(), /3 repeated lines/);
}));

test('saves started at the same moment are queued; two programs with one name lose nothing', () => inDir(async (dir) => {
  const now = () => new Date('2027-10-01T14:00:00Z'), a = await openArchive(fsBackend(dir), { writer: 'pc', now }), b = await openArchive(fsBackend(dir), { writer: 'pc', now });
  await Promise.all(Array.from({ length: 10 }, (_, i) => a.put('x', `k${i}`, { i }, META)));
  for (let i = 0; i < 6; i++) await (i % 2 ? a : b).put('y', 'k', { i }, META);
  const v = await (await openArchive(fsBackend(dir), { writer: 'pc' })).verify(); assert.deepEqual([v.ok, v.entries], [true, 16]);
  await Promise.all([a.put('z', 'k', { from: 'a' }, META), b.put('z', 'k', { from: 'b' }, META)]);                    // a true race: both are kept, the clash is noted
  const w = await (await openArchive(fsBackend(dir), { writer: 'pc' })).verify(); assert.deepEqual([w.ok, w.entries], [true, 18]);
}));

test('reading never changes a file that another program is writing', () => inDir(async (dir) => {
  await three(dir); appendFileSync(logFile(dir), '{"v":1,"writer":"pc","n":4,'); const size = statSync(logFile(dir)).size;
  const v = await (await openArchive(fsBackend(dir), { writer: 'phone' })).verify(); assert.equal(statSync(logFile(dir)).size, size); assert.equal(v.ok, true); assert.match(v.notes.join(), /half-written/);
}));

test('crash test: a writer killed at random moments never leaves a broken archive', () => inDir(async (dir) => {
  const code = `import { openArchive } from ${JSON.stringify(new URL('./archive.mjs', import.meta.url).href)}; import { fsBackend } from ${JSON.stringify(new URL('./fs-backend.mjs', import.meta.url).href)};
    const a = await openArchive(fsBackend(process.argv[1]), { writer: 'pc' }); console.log('ready'); for (let i = 0; ; i++) await a.put('x', 'k' + (i % 7), { i, r: Math.random(), pad: 'y'.repeat(20000) }, { source: 's', licence: 'l' });`;
  let seen = 0;
  for (let k = 0; k < 12; k++) {
    const p = spawn(process.execPath, ['--input-type=module', '-e', code, dir], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((r) => p.stdout.once('data', r)); await new Promise((r) => setTimeout(r, 30 + 23 * k)); p.kill('SIGKILL'); await new Promise((r) => p.once('close', r));
    const v = await (await openArchive(fsBackend(dir), { writer: 'pc' })).verify(); assert.deepEqual(v.problems, [], `kill ${k}`); assert.ok(v.entries >= seen); seen = v.entries;
  }
  assert.ok(seen > 12, 'the writer really wrote');
}));

// ---- Change over time ------------------------------------------------------------------------------------------------------
test('an entry in a newer log format is skipped and reported, never guessed', async () => {
  const s = await setup(); await s.a.put('x', 'k', { i: 1 }, META); const last = JSON.parse(s.backend.log[0]);
  const e = { v: 2, writer: 'pc', n: 2, at: '2027-10-02T14:00:00.000Z', stream: 'x', key: 'k', content: { algo: 'other', id: 'zz' }, prev: last.self };
  s.backend.log.push(JSON.stringify({ ...e, self: await sha256(canonical(e)) }));
  const b = await openArchive(s.backend, { writer: 'pc' }), v = await b.asOf('x', 'k', '2027-10-03');
  assert.deepEqual([v.value.i, v.exact, v.why], [1, false, 'newer format']); assert.equal((await b.verify()).ok, true); assert.match((await b.verify()).notes.join(), /newer format/);
});

test('a provider changes its columns: the save says so, and old files are converted when read', async () => {
  const s = await setup(), oldCsv = 'Rank,Player,Proj\n1,Synthetic One,14.2', newCsv = 'Rank,Player,Points\n1,Synthetic One,15.0';
  await s.a.put('rank', 'flex', oldCsv, { ...META, schema: await headerSchema(oldCsv) });
  s.at('2027-10-08T14:00:00Z'); assert.equal((await s.a.put('rank', 'flex', `${oldCsv}\n2,Synthetic Two,9`, { ...META, schema: await headerSchema(oldCsv) })).schemaChanged, false);
  s.at('2027-10-15T14:00:00Z'); assert.equal((await s.a.put('rank', 'flex', newCsv, { ...META, schema: await headerSchema(newCsv) })).schemaChanged, true);
  const next = await headerSchema(newCsv), upgrade = { [await headerSchema(oldCsv)]: (v) => ({ schema: next, value: v.replace('Proj', 'Points') }) };
  const b = await openArchive(s.backend, { writer: 'reader', upgrade }); assert.match((await b.asOf('rank', 'flex', '2027-10-02')).value, /Points/); assert.match((await s.a.asOf('rank', 'flex', '2027-10-02')).value, /Proj/, 'the stored file itself is untouched');
});

test('dated history imported in one go keeps its weekly versions when thinned', async () => {
  const s = await setup(); for (let i = 0; i < 20; i++) await s.a.put('m', 'k', { i }, { ...META, late: true, published: new Date(Date.UTC(2026, 0, 1 + 7 * i)).toISOString(), proof: 'git' });
  s.at('2028-05-01T00:00:00Z'); assert.equal((await s.a.thin('m', { keepAllDays: 60 })).removed, 0);
});

test('a wrong computer clock: the server date wins; without one the save is refused, not misdated', async () => {
  const s = await setup(); await s.a.put('x', 'k', { i: 1 }, META);
  s.at('2028-10-01T14:00:00Z'); const { entry } = await s.a.put('x', 'k', { i: 2 }, { ...META, serverDate: 'Sat, 02 Oct 2027 14:00:00 GMT' });
  assert.equal(entry.at, '2027-10-02T14:00:00.000Z'); assert.ok(entry.skewMin > 5e5);
  s.at('2020-01-01T00:00:00Z'); await assert.rejects(s.a.put('x', 'k', { i: 3 }, META), /clock says 2020/);
  s.at('2027-10-03T14:00:00Z'); await s.a.put('x', 'k', { i: 4 }, META); assert.equal((await s.a.asOf('x', 'k', '2027-10-04')).value.i, 4);
});

test('entries cut off at the end are noticed when another device remembers the last one', async () => {
  const s = await setup(); for (let i = 0; i < 3; i++) await s.a.put('x', 'k', { i }, META); const heads = s.a.heads(); s.backend.log.pop();
  const b = await openArchive(s.backend, { writer: 'pc' }); assert.equal((await b.verify()).ok, true, 'the chain alone cannot see this'); assert.match((await b.verify({ heads })).problems.join(), /#3 existed before and is gone/);
});

test('git alone answers "what did the file say at time T?"', () => inDir(async (dir) => {
  const git = (at, ...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { env: { ...process.env, GIT_COMMITTER_DATE: at, GIT_AUTHOR_DATE: at }, stdio: 'ignore' });
  git('', 'init', '-q'); for (const [at, text] of [['2027-10-01T14:00:00Z', 'friday'], ['2027-10-03T15:35:00Z', 'sunday']]) { writeFileSync(join(dir, 'flex.csv'), text); git(at, 'add', '-A'); git(at, 'commit', '-q', '-m', 'x'); }
  assert.equal(fileAsOf(dir, 'flex.csv', '2027-10-01T00:00:00Z'), null); assert.equal(fileAsOf(dir, 'flex.csv', '2027-10-03T15:00:00Z').text, 'friday'); assert.equal(fileAsOf(dir, 'flex.csv', '2027-10-03T17:00:00Z').text, 'sunday');
}));
