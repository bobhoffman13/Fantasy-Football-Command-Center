// What the phone keeps (js/store.js, js/lib/idb.js): failed writes, damaged data, backup and restore, two windows.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { defect } from '../defect.mjs';
import { launch, phone, hangs } from './harness.mjs';

const rows = (...names) => names.map((name, i) => ({ rank: i + 1, name, pos: 'WR', team: 'DET' }));
async function open() {
  const app = launch();
  const store = await app('store.js');
  await store.loadPersisted();
  return { app, store };
}
// The app survives a start when every screen can ask its basic questions about a league.
async function survivesRestart() {
  const { store } = await open();
  try {
    const s = store.getState().settings;
    store.resolveRankingForLeague('L1'); store.resolveWeeklyForLeague('L1'); store.markActivitySeen();
    [s.leagueTypes, s.commishFlags, s.assignments, s.thresholds, s.snoozes].forEach((m) => m.L1);
    s.interestPlayers.map(String); s.forSale.map(String);
    return true;
  } catch { return false; }
}

beforeEach(() => phone.wipe());

defect('A3-01', 'a rankings upload that could not be saved looks saved; it is gone after the next start', {
  run: async () => {
    const { store } = await open();
    phone.idb.dropConnections();
    const answer = await store.addProfile({ name: 'My rankings', type: 'dynasty', rows: rows('A One') }).then(() => 'no error', () => 'error');
    return { answer, now: store.getProfiles().length, afterRestart: (await open()).store.getProfiles().length };
  },
  now: (r) => assert.deepEqual(r, { answer: 'no error', now: 1, afterRestart: 0 }),
  want: (r) => assert.ok(r.afterRestart === 1 || r.answer === 'error'),
});

defect('A3-07', 'once iOS has closed the database, nothing is saved until the app is fully restarted', {
  run: async () => {
    const { store } = await open();
    phone.idb.dropConnections();
    await store.addProfile({ name: 'first', type: 'dynasty', rows: rows('A One') });
    await store.addProfile({ name: 'second', type: 'dynasty', rows: rows('A One') });
    return (await open()).store.getProfiles().length;
  },
  now: (n) => assert.equal(n, 0),
  want: (n) => assert.equal(n, 2),
});

defect('A3-07', 'one failed opening of the database at start also switches saving off for the whole session', {
  run: async () => {
    phone.idb.failOpens = 1;
    const { store } = await open();
    await store.addProfile({ name: 'first', type: 'dynasty', rows: rows('A One') });
    return (await open()).store.getProfiles().length;
  },
  now: (n) => assert.equal(n, 0),
  want: (n) => assert.equal(n, 1),
});

defect('A3-05', 'uploading rankings while storage is full never answers', {
  run: async () => {
    const { store } = await open();
    phone.idb.quota = 20;
    return hangs(store.addProfile({ name: 'big', type: 'dynasty', rows: rows('A One', 'B Two') }));
  },
  now: (h) => assert.equal(h, true),
  want: (h) => assert.equal(h, false),
});

defect('A3-08', 'a damaged backup is accepted, and afterwards the app fails on every start', {
  run: async () => {
    const { store } = await open();
    const accepted = await store.importBackup({ app: 'ffcc', settings: { userId: 'u', leagueTypes: null, assignments: null } }).then(() => true, () => false);
    return { accepted, survives: await survivesRestart() };
  },
  now: (r) => assert.deepEqual(r, { accepted: true, survives: false }),
  want: (r) => assert.equal(r.survives, true),
});

defect('A3-08', 'a backup from a newer, unknown format is accepted without a word', {
  run: async () => {
    const { store } = await open();
    return store.importBackup({ app: 'ffcc', version: 99, settings: {} }).then(() => 'accepted', () => 'refused');
  },
  now: (r) => assert.equal(r, 'accepted'),
  want: (r) => assert.equal(r, 'refused'),
});

defect('A3-08', 'restore says it worked although the rankings could not be written', {
  run: async () => {
    const { store } = await open();
    phone.idb.dropConnections();
    const answer = await store.importBackup({ app: 'ffcc', version: 1, settings: {}, profiles: [{ id: 'p1', name: 'P', type: 'dynasty', rows: rows('A One') }] }).then(() => 'restored', () => 'error');
    return { answer, afterReload: (await open()).store.getProfiles().length };
  },
  now: (r) => assert.deepEqual(r, { answer: 'restored', afterReload: 0 }),
  want: (r) => assert.ok(r.afterReload === 1 || r.answer === 'error'),
});

defect('A3-09', 'the backup file contains the Pushover keys in plain text', {
  run: async () => {
    const { store } = await open();
    store.setSettings({ notifCreds: { pushoverToken: 'synthetic-app-key', pushoverUser: 'synthetic-user-key' } });
    return JSON.stringify(store.exportBackup());
  },
  now: (s) => assert.match(s, /synthetic-app-key.*synthetic-user-key/s),
  want: (s) => assert.doesNotMatch(s, /synthetic-(app|user)-key/),
});

defect('A3-10', 'two open windows overwrite each other: the last one to save wins and the other change is lost', {
  run: async () => {
    const [a, b] = [await open(), await open()];
    a.store.updateMap('leagueTypes', 'L1', 'dynasty');
    b.store.updateMap('thresholds', 'L2', 40);
    return (await open()).store.getState().settings;
  },
  now: (s) => { assert.equal(s.leagueTypes.L1, undefined); assert.equal(s.thresholds.L2, 40); },
  want: (s) => { assert.equal(s.leagueTypes.L1, 'dynasty'); assert.equal(s.thresholds.L2, 40); },
});

// --- right today: must stay right ---------------------------------------------------------------------

test('[right] backup and restore on another phone brings back everything the owner configured', async () => {
  const { store } = await open();
  const p = await store.addProfile({ name: 'Dyn', type: 'dynasty', rows: rows('A One', 'B Two') });
  const w = await store.addWeeklySet({ name: 'Week', file: { label: 'QB', week: 11, rows: [{ name: 'Q One', pos: 'QB', proj: 20 }] } });
  store.updateMap('leagueTypes', 'L1', 'dynasty'); store.updateMap('assignments', 'L1', p.id); store.updateMap('thresholds', 'L1', 60);
  store.updateMap('weeklyAssignments', 'L1', w.id);
  store.setSettings({ interestPlayers: ['1', '2'], forSale: ['3'], riskMode: 'sit' });
  const before = store.exportBackup();
  const file = JSON.stringify(before);
  phone.wipe();
  await (await open()).store.importBackup(JSON.parse(file));
  const after = (await open()).store.exportBackup();
  for (const k of ['settings', 'profiles', 'weeklySets']) assert.deepEqual(after[k], JSON.parse(file)[k], k);
});

test('[right] unreadable settings, other people\'s JSON and missing newer keys do not stop the app', async () => {
  phone.storage.setItem('ffcc:settings', '{broken');
  assert.equal(await survivesRestart(), true);
  phone.storage.setItem('ffcc:settings', JSON.stringify({ userId: 'u' })); // written by an old version
  assert.equal(await survivesRestart(), true);
  const { store } = await open();
  for (const bad of [null, [], { settings: {} }, { app: 'ffcc' }, { app: 'ffcc', settings: 'x' }]) await assert.rejects(store.importBackup(bad));
});

test('[right] changing one league never touches another, and deleting a profile frees only its leagues', async () => {
  const { store } = await open();
  const p = await store.addProfile({ name: 'A', type: 'dynasty', rows: rows('A One') });
  const q = await store.addProfile({ name: 'B', type: 'redraft', rows: rows('A One') });
  store.updateMap('assignments', 'L1', p.id); store.updateMap('assignments', 'L2', q.id); store.updateMap('assignments', 'L3', p.id);
  await store.deleteProfile(p.id);
  assert.deepEqual((await open()).store.getState().settings.assignments, { L2: q.id });
});

test('[right] with storage completely blocked the app still works for the session', async () => {
  phone.storage.quota = 0; phone.idb.failOpens = Infinity;
  const { store } = await open();
  store.updateMap('leagueTypes', 'L1', 'dynasty');
  await store.addProfile({ name: 'A', type: 'dynasty', rows: rows('A One') });
  assert.equal(store.getState().settings.leagueTypes.L1, 'dynasty');
  assert.equal(store.getProfiles().length, 1);
});

test('[right] "Clear all data" really removes everything, token included', async () => {
  const { app, store } = await open();
  (await app('rankingsync.js')).setToken('synthetic-token');
  store.setSettings({ userId: 'u' });
  await store.addProfile({ name: 'A', type: 'dynasty', rows: rows('A One') });
  await store.clearAllData();
  assert.equal(phone.storage.map.size, 0);
  assert.equal(phone.idb.data.size, 0);
});

// Lead's addition with the A3-09 repair: restoring must not lose the keys that stay on the phone.
test('[A3-09 restore] a new backup keeps this phone\'s Pushover keys; an old backup that still holds keys restores them', async () => {
  const { store } = await open();
  store.setSettings({ notifCreds: { pushoverToken: 'synthetic-app-key', pushoverUser: 'synthetic-user-key' } });
  const file = JSON.parse(JSON.stringify(store.exportBackup()));
  assert.deepEqual(file.settings.notifCreds, { pushoverToken: '', pushoverUser: '' });
  await store.importBackup(file);
  assert.equal(store.getState().settings.notifCreds.pushoverToken, 'synthetic-app-key', 'kept on this phone');
  const old = { ...file, settings: { ...file.settings, notifCreds: { pushoverToken: 'older-app-key', pushoverUser: 'older-user-key' } } };
  await store.importBackup(old);
  assert.equal(store.getState().settings.notifCreds.pushoverUser, 'older-user-key', 'an old backup still restores its keys');
});

// Lead's addition after the code review of 2026-12-26: two settings without a default are checked too.
test('[review] a backup with a damaged inheritedLeagues or hadLeagues is refused with "damaged"; a good one restores', async () => {
  const { store } = await open();
  const file = JSON.parse(JSON.stringify(store.exportBackup()));
  for (const bad of [{ inheritedLeagues: {} }, { inheritedLeagues: 5 }, { inheritedLeagues: [{}] }, { hadLeagues: {} }]) {
    await assert.rejects(store.importBackup({ ...file, settings: { ...file.settings, ...bad } }), /damaged/, JSON.stringify(bad));
  }
  await store.importBackup({ ...file, settings: { ...file.settings, inheritedLeagues: ['1', '2'], hadLeagues: '2026' } });
  assert.deepEqual(store.getState().settings.inheritedLeagues, ['1', '2']);
});

// Lead's addition after the code review of 2026-12-26: a list that could not be read at start is never overwritten.
test('[review] rankings that could not be read at start are not replaced by a new upload; once a read works they are kept', async () => {
  const first = await open();
  await first.store.addProfile({ name: 'Mine', type: 'dynasty', rows: rows('A', 'B') });
  phone.idb.failOpens = 1000;                                   // the next start cannot read the database
  const { store } = await open();
  assert.deepEqual(store.getProfiles(), []);
  await store.addProfile({ name: 'New', type: 'dynasty', rows: rows('C') });
  assert.equal(store.getState().session.notSaved, true, 'says it did not save');
  phone.idb.failOpens = 0;                                      // the database answers again
  await store.addProfile({ name: 'Newer', type: 'dynasty', rows: rows('D') });
  assert.deepEqual(store.getProfiles().map((p) => p.name), ['Mine', 'New', 'Newer']);
  const later = await open();
  assert.deepEqual(later.store.getProfiles().map((p) => p.name), ['Mine', 'New', 'Newer'], 'all three on disk');
  assert.equal(store.getState().session.notSaved, false);
});

test('[reliability] an automatic profile made while the stored list was unreadable is merged into the stored one, assignments follow', async () => {
  const first = await open();
  const mine = await first.store.addProfile({ name: 'PlayerProfiler Dynasty (automatic)', type: 'dynasty', rows: rows('A'), uploadedAt: 1 });
  await first.store.addProfile({ name: 'Other', type: 'dynasty', rows: rows('Z') });
  phone.idb.failOpens = 1000;                                   // the next start cannot read the database
  const { store } = await open();
  // What rankingsync does when it finds no automatic profile: make one and remember it.
  const fresh = await store.addProfile({ name: 'PlayerProfiler Dynasty (automatic)', type: 'dynasty', rows: rows('B', 'C'), uploadedAt: 2 });
  store.setSettings({ autoRankings: { ...store.getState().settings.autoRankings, dynastyProfileId: fresh.id }, assignments: { L1: mine.id, L2: fresh.id } });
  phone.idb.failOpens = 0;
  await store.addProfile({ name: 'Later', type: 'dynasty', rows: rows('D') });
  const autos = store.getProfiles().filter((p) => /automatic/.test(p.name));
  assert.equal(autos.length, 1, 'one automatic profile');
  assert.equal(autos[0].id, mine.id);
  assert.deepEqual(autos[0].rows.map((r) => r.name), ['B', 'C'], 'newest rows win');
  assert.equal(store.getState().settings.autoRankings.dynastyProfileId, mine.id);
  assert.deepEqual(store.getState().settings.assignments, { L1: mine.id, L2: mine.id });
  assert.deepEqual(store.getProfiles().map((p) => p.name).sort(), ['Later', 'Other', 'PlayerProfiler Dynasty (automatic)']);
  assert.equal((await open()).store.getProfiles().filter((p) => /automatic/.test(p.name)).length, 1, 'and on disk');
});

test('[reliability] the same for the automatic weekly set: one survives, files kept by label, settings follow', async () => {
  const first = await open();
  const at = (pos, ...names) => rows(...names).map((r) => ({ ...r, pos }));
  const mine = await first.store.addWeeklySet({ name: 'PlayerProfiler (automatic)', file: { label: 'K', rows: at('K', 'K1'), week: 15 } });
  await first.store.addWeeklyFile(mine.id, { label: 'QB', rows: at('QB', 'Q1'), week: 15, uploadedAt: 10 });
  phone.idb.failOpens = 1000;
  const { store } = await open();
  const fresh = await store.addWeeklySet({ name: 'PlayerProfiler (automatic)', file: null });
  await store.addWeeklyFile(fresh.id, { label: 'QB', rows: at('QB', 'Q2'), week: 16, uploadedAt: Date.now() });
  store.setSettings({ autoRankings: { ...store.getState().settings.autoRankings, weeklySetId: fresh.id }, weeklyDefaultId: fresh.id, weeklyAssignments: { L1: fresh.id } });
  phone.idb.failOpens = 0;
  await store.addWeeklySet({ name: 'Mine', file: null });
  const autos = store.getWeeklySets().filter((x) => /automatic/.test(x.name));
  assert.equal(autos.length, 1);
  assert.equal(autos[0].id, mine.id);
  assert.deepEqual(autos[0].files.map((f) => [f.label, f.week]).sort(), [['K', 15], ['QB', 16]]);
  const s = store.getState().settings;
  assert.equal(s.autoRankings.weeklySetId, mine.id);
  assert.equal(s.weeklyDefaultId, mine.id);
  assert.deepEqual(s.weeklyAssignments, { L1: mine.id });
});

test('[reliability] a list the owner named "... (automatic)" is never merged or removed', async () => {
  const first = await open();
  await first.store.addProfile({ name: 'My Picks (automatic)', type: 'dynasty', rows: rows('A') });
  await first.store.addProfile({ name: 'Other (automatic)', type: 'dynasty', rows: rows('B') });
  await first.store.addWeeklySet({ name: 'My Picks (automatic)', file: null });
  await first.store.addWeeklySet({ name: 'Other (automatic)', file: null });
  phone.idb.failOpens = 1000;
  const { store } = await open();
  await store.addProfile({ name: 'My Picks (automatic)', type: 'dynasty', rows: rows('C') });
  await store.addWeeklySet({ name: 'Other (automatic)', file: null });
  phone.idb.failOpens = 0;
  await store.addProfile({ name: 'Later', type: 'dynasty', rows: rows('D') });
  await store.addWeeklySet({ name: 'Later', file: null });
  assert.deepEqual(store.getProfiles().map((p) => p.name), ['My Picks (automatic)', 'Other (automatic)', 'My Picks (automatic)', 'Later']);
  assert.equal(store.getWeeklySets().filter((x) => x.name === 'Other (automatic)').length, 2);
  assert.equal(store.getWeeklySets().filter((x) => x.name === 'My Picks (automatic)').length, 1);
});

test('[reliability] the surviving automatic weekly set keeps only the newest files for each position', async () => {
  const first = await open();
  const at = (pos) => rows('X').map((r) => ({ ...r, pos }));
  const mine = await first.store.addWeeklySet({ name: 'PlayerProfiler (automatic)', file: { label: 'QB/RB/WR/TE', rows: [...at('QB'), ...at('RB')], week: 15 } });
  phone.idb.failOpens = 1000;
  const { store } = await open();
  const fresh = await store.addWeeklySet({ name: 'PlayerProfiler (automatic)', file: null });
  await store.addWeeklyFile(fresh.id, { label: 'QB', rows: at('QB'), week: 16, uploadedAt: Date.now() });
  await store.addWeeklyFile(fresh.id, { label: 'RB/WR/TE', rows: [...at('RB'), ...at('WR')], week: 16, uploadedAt: Date.now() + 1 });
  phone.idb.failOpens = 0;
  await store.addWeeklySet({ name: 'Later', file: null });
  const auto = store.getWeeklySets().filter((x) => x.name === 'PlayerProfiler (automatic)');
  assert.equal(auto.length, 1);
  assert.equal(auto[0].id, mine.id);
  assert.deepEqual(auto[0].files.map((f) => [f.label, f.week]), [['QB', 16], ['RB/WR/TE', 16]]);
});
