import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueGroups, localDate, weeklyPaths, dynastyPaths, weeklyFoldersToPrune, checkCsv } from '../tools/rankings-fetch/schedule.mjs';
import { parseWeeklyRankingsCsv, parseRankingsCsv } from '../js/lib/csv.js';

const at = (iso) => new Date(iso); // local time (no Z)
// 2026-12-14 is a Monday.
const MON = at('2026-12-14T09:00:00'), TUE = at('2026-12-15T09:00:00'), WED = at('2026-12-16T09:00:00');

const done = (iso) => ({ dynastyCheckedAt: MON.getTime(), weeklyDoneAt: at(iso).getTime() });

test('weekly files are due Wednesday through Saturday, once a day from 7 am', () => {
  const dyn = { dynastyCheckedAt: MON.getTime() };
  assert.deepEqual(dueGroups(MON, dyn), []);
  assert.deepEqual(dueGroups(TUE, dyn), []);
  assert.deepEqual(dueGroups(WED, dyn), ['weekly']);
  assert.deepEqual(dueGroups(at('2026-12-16T06:30:00'), dyn), [], 'not before 7');
  assert.deepEqual(dueGroups(at('2026-12-16T21:13:00'), done('2026-12-16T07:14:00')), [], 'already done today');
  assert.deepEqual(dueGroups(at('2026-12-17T07:13:00'), done('2026-12-16T20:00:00')), ['weekly'], 'next day again');
});

test('Sunday: three morning downloads, missed ones are caught up once', () => {
  assert.deepEqual(dueGroups(at('2026-12-20T07:13:00'), done('2026-12-19T07:14:00')), ['weekly']);
  assert.deepEqual(dueGroups(at('2026-12-20T07:50:00'), done('2026-12-20T07:14:00')), []);
  assert.deepEqual(dueGroups(at('2026-12-20T08:13:00'), done('2026-12-20T07:14:00')), ['weekly']);
  assert.deepEqual(dueGroups(at('2026-12-20T09:13:00'), done('2026-12-20T08:14:00')), ['weekly']);
  assert.deepEqual(dueGroups(at('2026-12-20T10:13:00'), done('2026-12-20T09:14:00')), [], 'no more after the third');
  assert.deepEqual(dueGroups(at('2026-12-20T12:13:00'), done('2026-12-19T07:14:00')), ['weekly'], 'PC was busy all morning');
  assert.deepEqual(dueGroups(at('2026-12-20T13:13:00'), done('2026-12-20T12:14:00')), []);
});

test('dynasty is checked once a week and on the first run', () => {
  assert.deepEqual(dueGroups(MON, {}), ['dynasty']);
  assert.deepEqual(dueGroups(at('2026-12-20T20:00:00'), done('2026-12-20T09:14:00')), []);
  assert.deepEqual(dueGroups(at('2026-12-21T09:00:00'), { dynastyCheckedAt: MON.getTime() }), ['dynasty']);
  assert.deepEqual(dueGroups(TUE, { dynastyCheckedAt: TUE.getTime() }, { force: true }), ['weekly', 'dynasty']);
});

test('paths: dated history plus latest', () => {
  assert.equal(localDate(WED), '2026-12-16');
  assert.deepEqual(weeklyPaths('/r', '2026-12-16', 'qb'), ['/r/weekly/2026-12-16/qb.csv', '/r/weekly/latest/qb.csv']);
  assert.deepEqual(dynastyPaths('/r', '2026-12-16', 'sf'), ['/r/dynasty/2026-12-16-sf.csv', '/r/dynasty/latest-sf.csv']);
});

test('old dated weekly folders are pruned, latest never', () => {
  const names = ['latest', '2026-09-01', '2026-12-16', 'junk'];
  assert.deepEqual(weeklyFoldersToPrune(names, WED, 60), ['2026-09-01']);
});

test('a login page or a short file never counts as rankings', () => {
  const head = 'Rank,"Full Name","Team Abbrev",Position,Week,Opponent,"Projected Points"';
  const rows = (n) => Array.from({ length: n }, (_, i) => `${i + 1},"Player ${i}",KC,QB,15,DEN,${20 - i * 0.1}`);
  assert.equal(checkCsv('<!DOCTYPE html><html>Log In</html>', parseWeeklyRankingsCsv, 1).ok, false);
  assert.equal(checkCsv('', parseWeeklyRankingsCsv, 1).ok, false);
  assert.equal(checkCsv([head, ...rows(5)].join('\n'), parseWeeklyRankingsCsv, 20).ok, false);
  assert.deepEqual(checkCsv([head, ...rows(25)].join('\n'), parseWeeklyRankingsCsv, 20), { ok: true, rows: 25 });
  assert.equal(checkCsv('foo,bar\n1,2', parseRankingsCsv, 1).ok, false, 'no name column');
});

import { syncFiles, buildManifest } from '../tools/rankings-fetch/schedule.mjs';

test('sync maps local latest files to the data repo paths the app reads', () => {
  const t = { weekly: [{ name: 'qb' }], dynasty: [{ name: 'sf' }] };
  assert.deepEqual(syncFiles('/r', t), [
    { from: '/r/weekly/latest/qb.csv', to: 'weekly/qb.csv', kind: 'weekly' },
    { from: '/r/dynasty/latest-sf.csv', to: 'dynasty/sf.csv', kind: 'dynasty' },
  ]);
});

test('manifest changes only when a file changed, and keeps savedAt for unchanged files', () => {
  const t1 = new Date('2026-12-16T09:00:00Z'), t2 = new Date('2026-12-17T09:00:00Z');
  const a = buildManifest([{ path: 'weekly/qb.csv', kind: 'weekly', sha256: 'h1', rows: 40 }], null, t1);
  assert.equal(a.changed, true);
  const same = buildManifest([{ path: 'weekly/qb.csv', kind: 'weekly', sha256: 'h1', rows: 40 }], a.manifest, t2);
  assert.equal(same.changed, false);
  assert.equal(same.manifest.updatedAt, t1.toISOString());
  const next = buildManifest([
    { path: 'weekly/qb.csv', kind: 'weekly', sha256: 'h1', rows: 40 },
    { path: 'weekly/k.csv', kind: 'weekly', sha256: 'h2', rows: 30 },
  ], a.manifest, t2);
  assert.equal(next.changed, true);
  assert.equal(next.manifest.files['weekly/qb.csv'].savedAt, t1.toISOString());
  assert.equal(next.manifest.files['weekly/k.csv'].savedAt, t2.toISOString());
});

import { missingParams } from '../tools/rankings-fetch/schedule.mjs';

test('a download link with the wrong scoring is refused', () => {
  const link = (type, opt) => `/x/download.php?ranking=weekly&position=QB&scoringType=${type}&scoringOption=${opt}&week=15`;
  assert.deepEqual(missingParams(link('half', ''), { scoringType: 'half', position: 'QB' }), []);
  assert.deepEqual(missingParams(link('ppr', ''), { scoringType: 'half' }), ['scoringType=half']);
  assert.deepEqual(missingParams(link('ppr', 'superflex,tep'), { scoringOption: 'superflex,tep' }), []);
  assert.deepEqual(missingParams(link('ppr', 'superflex'), { scoringOption: 'superflex,tep' }), ['scoringOption=superflex,tep']);
  assert.deepEqual(missingParams(null, { scoringType: 'half' }), ['scoringType=half']);
});

import { triesToday } from '../tools/rankings-fetch/schedule.mjs';

test('tries are counted per day', () => {
  assert.equal(triesToday({}, '2026-12-18'), 0);
  assert.equal(triesToday({ tries: { date: '2026-12-18', n: 3 } }, '2026-12-18'), 3);
  assert.equal(triesToday({ tries: { date: '2026-12-17', n: 3 } }, '2026-12-18'), 0);
});
