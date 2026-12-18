import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedFiles, syncDue, weeklyTarget, dynastyTarget, validRepo, describeApplied, SYNC_EVERY_MS } from '../js/lib/autosync.js';

const manifest = { version: 1, files: {
  'weekly/qb.csv': { kind: 'weekly', sha256: 'a1', rows: 40 },
  'weekly/k.csv': { kind: 'weekly', sha256: 'k1', rows: 30 },
  'dynasty/superflex-tep.csv': { kind: 'dynasty', sha256: 'd1', rows: 400 },
  '../evil.csv': { kind: 'weekly', sha256: 'x' },
  'weekly/nohash.csv': { kind: 'weekly' },
} };

test('only files this phone has not applied yet, and only safe paths', () => {
  assert.deepEqual(changedFiles(manifest, {}).map((f) => f.path), ['dynasty/superflex-tep.csv', 'weekly/k.csv', 'weekly/qb.csv']);
  assert.deepEqual(changedFiles(manifest, { 'weekly/qb.csv': 'a1', 'dynasty/superflex-tep.csv': 'd1' }).map((f) => f.path), ['weekly/k.csv']);
  assert.deepEqual(changedFiles(manifest, { 'weekly/qb.csv': 'old' }).find((f) => f.path === 'weekly/qb.csv').sha256, 'a1');
  assert.deepEqual(changedFiles(null, {}), []);
});

test('checks at most every 30 minutes unless forced', () => {
  assert.equal(syncDue(0, 1000), true);
  assert.equal(syncDue(1000, 1000 + SYNC_EVERY_MS - 1), false);
  assert.equal(syncDue(1000, 1000 + SYNC_EVERY_MS), true);
  assert.equal(syncDue(1000, 1001, true), true);
});

test('weekly files go to the chosen set, else the default set, else a new one', () => {
  const sets = [{ id: 'w1' }, { id: 'w2' }];
  assert.equal(weeklyTarget({ weeklySetId: 'w2' }, sets, 'w1'), 'w2');
  assert.equal(weeklyTarget({ weeklySetId: 'gone' }, sets, 'w1'), 'w1');
  assert.equal(weeklyTarget({}, sets, ''), null);
  assert.equal(weeklyTarget({}, [], 'w1'), null, 'a deleted default is not used');
});

test('dynasty replaces the chosen profile only while it exists', () => {
  assert.equal(dynastyTarget({ dynastyProfileId: 'p1' }, [{ id: 'p1' }]), 'p1');
  assert.equal(dynastyTarget({ dynastyProfileId: 'p1' }, [{ id: 'p2' }]), null);
  assert.equal(dynastyTarget({}, [{ id: 'p1' }]), null);
});

test('repo names: owner/name only', () => {
  assert.equal(validRepo('bobhoffman13/ffcc-rankings-data'), true);
  assert.equal(validRepo('evil.com/x'), false);
  assert.equal(validRepo('a/b/c'), false);
  assert.equal(validRepo(''), false);
});

test('summary text', () => {
  assert.equal(describeApplied([]), 'Rankings already up to date');
  assert.equal(describeApplied([{ kind: 'weekly', label: 'QB' }, { kind: 'weekly', label: 'K' }, { kind: 'dynasty', label: 'dynasty' }]),
    'Rankings updated: weekly QB, K + new dynasty rankings');
});

import { supersededFiles } from '../js/lib/autosync.js';

test('a hand-uploaded kicker file without positions is replaced, other files are not', () => {
  const k = (...names) => names.map((name) => ({ name, pos: '' }));
  const files = [
    { id: 'old-k', label: 'weekly-kickers', rows: k('Will Reichard', 'Jake Bates', 'Old Kicker') },
    { id: 'qb', label: 'QB', rows: [{ name: 'Will Reichard', pos: 'QB' }] },
    { id: 'other', label: 'misc', rows: k('Somebody Else', 'Another One') },
    { id: 'k', label: 'K', rows: k('Will Reichard') },
  ];
  assert.deepEqual(supersededFiles(files, k('Will Reichard', 'Jake Bates'), 'K'), ['old-k']);
  assert.deepEqual(supersededFiles(files, [{ name: 'Will Reichard', pos: 'QB' }], 'QB'), [], 'files with positions replace by label');
  assert.deepEqual(supersededFiles(undefined, k('A'), 'K'), []);
});
