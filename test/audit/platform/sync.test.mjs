// Automatic rankings (js/rankingsync.js): what the owner is told versus what the phone really has.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { defect } from '../defect.mjs';
import { launch, phone, json, text, networkError, settle, hangs, HOUR, DAY } from './harness.mjs';

const REPO = 'someone/some-data'; // synthetic
const hash = (s) => `h${[...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)}`;
const weekly = (pos, week, points) => ['Player,Position,Team,Week,Projected Points',
  ...points.map((p, i) => `${pos} Synthetic ${i + 1},${pos},DET,${week},${p}`)].join('\n');
const dynasty = (names) => ['Rank,Player,Position,Team,Lifetime Value', ...names.map((n, i) => `${i + 1},${n},WR,DET,${90 - i}`)].join('\n');

// The PC's side: files plus the manifest it would write.
function publish(files, savedAt) {
  const manifest = { version: 1, updatedAt: savedAt, files: {} };
  for (const [path, body] of Object.entries(files)) manifest.files[path] = { kind: path.split('/')[0], sha256: hash(body), rows: 3, savedAt };
  phone.routes = [
    [/contents\/manifest\.json$/, () => text(JSON.stringify(manifest))],
    ...Object.entries(files).map(([path, body]) => [new RegExp(`contents/${path}$`), () => text(body)]),
  ];
}
async function start({ firstTime = false } = {}) {
  const app = launch();
  const store = await app('store.js');
  const sync = await app('rankingsync.js');
  await store.loadPersisted();
  if (firstTime) {
    store.setSettings({ autoRankings: { ...store.getState().settings.autoRankings, repo: REPO } });
    sync.setToken('synthetic-token');
  }
  return { app, store, sync };
}
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const appliedMessage = async (sync) => (await sync.syncRankings({ force: true })).message;

beforeEach(() => phone.wipe());

defect('A3-01', 'after the rankings disappear from the phone, "Check now" says they are up to date and never fetches them again', {
  run: async () => {
    publish({ 'dynasty/superflex-tep.csv': dynasty(['A One', 'B Two', 'C Three']) }, ago(HOUR));
    const first = await start({ firstTime: true });
    await first.sync.syncRankings({ force: true });
    const id = first.store.getProfiles()[0].id;
    await first.store.deleteProfile(id); // tidying up in Setup; a failed or lost write has the same effect
    const again = await start();
    phone.calls = [];
    const message = await appliedMessage(again.sync);
    return { message, profiles: again.store.getProfiles().length, downloads: phone.count(/dynasty/) };
  },
  now: (r) => assert.deepEqual(r, { message: 'Rankings already up to date', profiles: 0, downloads: 0 }),
  want: (r) => { assert.equal(r.profiles, 1); assert.equal(r.downloads, 1); },
});

defect('A3-01', 'a failed save is announced as "updated", and after a restart the phone is stuck on the old rankings', {
  run: async () => {
    publish({ 'dynasty/superflex-tep.csv': dynasty(['Old Star', 'B Two', 'C Three']) }, ago(8 * DAY));
    const first = await start({ firstTime: true });
    await first.sync.syncRankings({ force: true });
    publish({ 'dynasty/superflex-tep.csv': dynasty(['New Star', 'B Two', 'C Three']) }, ago(HOUR));
    phone.idb.dropConnections(); // iOS closed the database while the app was in the background
    const told = await appliedMessage(first.sync);
    const later = await start();
    return { told, afterRestart: await appliedMessage(later.sync), top: later.store.getProfiles()[0].rows[0].name };
  },
  now: (r) => assert.deepEqual(r, { told: 'Rankings updated: new dynasty rankings', afterRestart: 'Rankings already up to date', top: 'Old Star' }),
  want: (r) => assert.equal(r.top, 'New Star'),
});

defect('A3-02', 'rankings the PC made 6 days ago are dated as if they were made now', {
  run: async () => {
    publish({ 'weekly/qb.csv': weekly('QB', 11, [22, 20, 18]) }, ago(6 * DAY));
    const { store, sync } = await start({ firstTime: true });
    await sync.syncRankings({ force: true });
    return (Date.now() - store.resolveWeeklyForLeague('L1').uploadedAt) / DAY;
  },
  now: (days) => assert.ok(days < 0.01, `shown age ${days} days`),
  want: (days) => assert.ok(days > 5.9, `shown age ${days} days`),
});

defect('A3-03', 'the PC has been off for 6 days in season and the sync still says "already up to date" with no age', {
  run: async () => {
    publish({ 'weekly/qb.csv': weekly('QB', 11, [22, 20, 18]) }, ago(6 * DAY));
    const { store, sync } = await start({ firstTime: true });
    await sync.syncRankings({ force: true });
    await sync.syncRankings({ force: true });
    const { lastResult } = store.getState().settings.autoRankings;
    return { message: lastResult.message, error: !!lastResult.error, known: lastResult.manifestUpdatedAt };
  },
  now: (r) => { assert.equal(r.message, 'Rankings already up to date'); assert.equal(r.error, false); assert.ok(Date.now() - Date.parse(r.known) > 5 * DAY, 'the app has the date and does not use it'); },
  want: (r) => assert.match(r.message, /\d+ days?/),
});

defect('A3-04', 'one failed check (no signal for a moment) blocks the next automatic try for 30 minutes', {
  run: async () => {
    const files = { 'weekly/qb.csv': weekly('QB', 11, [22, 20, 18]) };
    publish(files, ago(HOUR));
    const good = phone.routes;
    phone.routes = [[/./, networkError]];
    const { store, sync } = await start({ firstTime: true });
    await sync.syncRankings();
    phone.routes = good; // signal is back; the owner reopens the app
    const second = await sync.syncRankings();
    return { message: second.message, sets: store.getWeeklySets().length };
  },
  now: (r) => assert.deepEqual(r, { message: 'Checked recently.', sets: 0 }),
  want: (r) => assert.equal(r.sets, 1),
});

defect('A3-05', 'when storage is full, the sync never finishes, and every later sync waits for it', {
  run: async () => {
    publish({ 'weekly/qb.csv': weekly('QB', 11, [22, 20, 18]) }, ago(HOUR));
    const { sync } = await start({ firstTime: true });
    phone.idb.quota = 50;
    const first = await hangs(sync.syncRankings({ force: true }));
    phone.idb.quota = Infinity;
    return { first, second: await hangs(sync.syncRankings({ force: true })) };
  },
  now: (r) => assert.deepEqual(r, { first: true, second: true }),
  want: (r) => assert.deepEqual(r, { first: false, second: false }),
});

defect('A3-06', 'GitHub\'s hourly limit is reported as "token expired"', {
  run: async () => {
    const { sync } = await start({ firstTime: true });
    phone.routes = [[/./, () => json({ message: 'API rate limit exceeded' }, 403)]];
    return appliedMessage(sync);
  },
  now: (m) => assert.match(m, /refused the token/),
  want: (m) => { assert.doesNotMatch(m, /refused the token/); assert.match(m, /limit|later/i); },
});

// --- right today: must stay right ---------------------------------------------------------------------

test('[right] a new weekly file replaces the same position in place; the set, its default and league choices stay', async () => {
  publish({ 'weekly/qb.csv': weekly('QB', 11, [22, 20, 18]), 'weekly/flex.csv': weekly('RB', 11, [15, 14, 13]) }, ago(DAY));
  const { store, sync } = await start({ firstTime: true });
  await sync.syncRankings({ force: true });
  const { id } = store.getWeeklySets()[0];
  store.updateMap('weeklyAssignments', 'L1', id);
  publish({ 'weekly/qb.csv': weekly('QB', 12, [30, 20, 18]), 'weekly/flex.csv': weekly('RB', 11, [15, 14, 13]) }, ago(HOUR));
  phone.calls = [];
  assert.equal(await appliedMessage(sync), 'Rankings updated: weekly QB');
  assert.equal(phone.count(/flex\.csv/), 0, 'an unchanged file is not downloaded again');
  const r = store.resolveWeeklyForLeague('L1');
  assert.equal(r.set.id, id);
  assert.equal(r.set.files.length, 2);
  assert.equal(r.rows[0].proj, 30);
  assert.deepEqual(r.mixedWeeks.sort(), [11, 12], 'mixed weeks are reported');
});

test('[right] one bad file does not lose the good one, and the good one is not fetched twice', async () => {
  publish({ 'dynasty/superflex-tep.csv': dynasty(['A One', 'B Two', 'C Three']), 'weekly/qb.csv': '<html>login</html>' }, ago(HOUR));
  const { store, sync } = await start({ firstTime: true });
  const first = await sync.syncRankings({ force: true });
  assert.equal(first.error, true);
  assert.equal(store.getProfiles().length, 1);
  phone.calls = [];
  await sync.syncRankings({ force: true });
  assert.equal(phone.count(/dynasty\//), 0);
  assert.equal(phone.count(/qb\.csv/), 1);
});

test('[right] two syncs at the same moment are one sync', async () => {
  publish({ 'weekly/qb.csv': weekly('QB', 11, [22, 20, 18]) }, ago(HOUR));
  const { store, sync } = await start({ firstTime: true });
  await Promise.all([sync.syncRankings({ force: true }), sync.syncRankings({ force: true })]);
  assert.equal(phone.count(/manifest/), 1);
  assert.equal(store.getWeeklySets().length, 1);
});

test('[right] the token goes to api.github.com only, in a header, never in an address, settings, backup or alert config', async () => {
  const { app, store, sync } = await start({ firstTime: true });
  const seen = [];
  phone.routes = [[/./, (url, init) => { seen.push([url, init.headers.Authorization]); return json({}, 404); }]];
  await sync.syncRankings({ force: true });
  assert.deepEqual(seen, [[`https://api.github.com/repos/${REPO}/contents/manifest.json`, 'Bearer synthetic-token']]);
  const { buildAlertConfig } = await app('lib/alertconfig.js');
  for (const o of [store.getState().settings, store.exportBackup(), buildAlertConfig()]) assert.doesNotMatch(JSON.stringify(o), /synthetic-token/);
  store.setSettings({ autoRankings: { ...store.getState().settings.autoRankings, repo: 'evil.example/x/y' } });
  assert.equal((await sync.syncRankings({ force: true })).message, 'Automatic rankings are not set up.');
  assert.equal(seen.length, 1);
});

test('[right] with no signal or wrong rights nothing already on the phone is lost', async () => {
  publish({ 'weekly/qb.csv': weekly('QB', 11, [22, 20, 18]) }, ago(HOUR));
  const { store, sync } = await start({ firstTime: true });
  await sync.syncRankings({ force: true });
  for (const bad of [networkError, () => json({}, 401), () => json({}, 404), () => json({}, 500), () => text('not json')]) {
    phone.routes = [[/./, bad]];
    assert.equal((await sync.syncRankings({ force: true })).error, true);
    assert.equal(store.resolveWeeklyForLeague('L1').rows.length, 3);
  }
  phone.online = false;
  assert.equal(await appliedMessage(sync), 'Offline.');
  await settle();
});
