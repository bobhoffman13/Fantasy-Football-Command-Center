// Start-up error handling (js/main.js): an error while loading the leagues must end on the error screen with a
// "Try again" button on every path that loads them (start, coming back to the app, Try again), never an endless spinner.
// Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const heard = [];
globalThis.addEventListener = (type, fn) => heard.push([type, fn]);
const { app, launchApp, advance, extraRoutes, ME } = await import('../core/harness.mjs');
document.addEventListener = (type, fn) => heard.push([type, fn]);
document.visibilityState = 'visible';
const pause = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const happens = async (type) => { for (const [t, fn] of [...heard]) if (t === type) await fn({}); await pause(); };

const league = { league_id: '900000000000000930', name: 'Synthetic Start', season: '2027', settings: {}, roster_positions: [], scoring_settings: {} };
const nfl = { season: '2027', season_type: 'regular', display_week: 10 };
const text = () => document.getElementById('app').textContent;
const retry = () => document.getElementById('app').querySelectorAll('.btn-primary').find((b) => /Try again/.test(b.textContent));
// loadAccount() turns network failures into loadError itself (allSettled). What reaches the try/catch in main.js is the app's
// own code failing on an answer it did not expect: a null league makes inheritPatch() throw a TypeError.
const BAD = [null];
const THROWN = /null|undefined|read/; // the TypeError's own message is shown, not a generic text
async function open(answer) {
  const store = await app('store.js');
  await store.clearAllData(); store.setSettings({ userId: ME, username: 'tester', season: '2027' });
  extraRoutes.length = 0; heard.length = 0;
  return { store, ...(await launchApp({ seasons: { 2027: answer }, nfl })) };
}
const failedScreen = () => {
  assert.doesNotMatch(text(), /Loading your leagues/, 'not the endless spinner');
  assert.match(text(), /Your leagues could not be loaded/);
  assert.match(text(), THROWN);
  assert.ok(retry(), 'offers Try again');
};

test('[reliability] start: an error while loading ends on the error screen, not the spinner', async () => {
  await open(BAD);
  failedScreen();
});

test('[reliability] coming back to the app: an error while loading shows the error screen', async () => {
  const { store } = await open([league]);
  assert.doesNotMatch(text(), /could not be loaded/);
  store.setSession({ leagues: [] });
  extraRoutes.unshift([/\/leagues\/nfl\/2027$/, BAD]);
  advance(3600e3);
  await happens('visibilitychange');
  failedScreen();
});

test('[reliability] Try again: a second error stays on the error screen; a good answer recovers', async () => {
  const { store } = await open(BAD);
  await retry().click(); await pause();
  failedScreen();
  extraRoutes.unshift([/\/leagues\/nfl\/2027$/, [league]]);
  (await app('api/sleeper.js')).clearMemCache();
  await retry().click(); await pause();
  assert.doesNotMatch(text(), /could not be loaded/);
  assert.deepEqual(store.getState().session.leagues.map((l) => l.name), ['Synthetic Start']);
});

test('[reliability] loadError does not outlive a Setup connect that worked', async () => {
  const { store } = await open(BAD);
  failedScreen();
  store.setSession({ leagues: [] });          // what Setup -> Connect does when Sleeper answers (here with no leagues)
  location.hash = '#/home'; await happens('hashchange');
  assert.doesNotMatch(text(), /could not be loaded/);
});

test('[reliability] Home does not call every renewed league "new" after the current leagues failed to load', async () => {
  const lg = (id, season, prev) => ({ league_id: id, name: `League ${id}`, season, previous_league_id: prev, settings: {}, roster_positions: [], scoring_settings: {} });
  const store = await app('store.js');
  await store.clearAllData(); store.setSettings({ userId: ME, username: 'tester', season: '2026' });
  extraRoutes.length = 0; heard.length = 0;
  const feb = { season: '2026', season_type: 'off', league_season: '2027', league_create_season: '2027', display_week: 0, week: 0 };
  const { card, host } = await launchApp({ seasons: { 2027: [lg('21', '2027', '11'), lg('22', '2027', '12')] }, nfl: feb, down: ['2026'] });
  assert.match(text(), /could not be loaded/);
  assert.equal(card(), null);
  assert.equal(store.getState().session.rollover, null, 'no "2 new leagues to set up" offer when this season failed to load');
  // Once the leagues do load (Try again), the offer is made with the renewed leagues counted as renewed.
  extraRoutes.unshift([/\/leagues\/nfl\/2026$/, [lg('11', '2026'), lg('12', '2026')]]);
  (await app('api/sleeper.js')).clearMemCache();
  await host.querySelectorAll('.btn-primary').find((b) => /Try again/.test(b.textContent)).click(); await pause();
  assert.equal(Object.keys(store.getState().session.rollover.idMap).length, 2);
});

test('[reliability] Setup: a restored backup that could not be written is not announced as restored', async () => {
  const { renderView, settle } = await import('../core/harness.mjs');
  const store = await app('store.js');
  await store.clearAllData();
  const backup = { app: 'ffcc', version: 1, settings: {}, profiles: [{ id: 'p1', name: 'P', type: 'dynasty', rows: [{ rank: 1, name: 'A One' }] }], weeklySets: [] };
  globalThis.confirm = () => true;
  let reloaded = false;
  globalThis.location.reload = () => { reloaded = true; };
  const v = await renderView('setup'); await settle(v.host);
  const input = v.host.querySelectorAll('input').find((i) => /json/.test(i.attributes?.accept || ''));
  assert.ok(input, 'finds the Restore file input');
  // The core harness has no database, so the writes fail like a full or blocked disk.
  const toasts = () => document.body.querySelectorAll('.toast').map((t) => t.textContent).join(' | ');
  await input.dispatch('change', { target: Object.assign(input, { files: [{ name: 'b.json', text: async () => JSON.stringify(backup) }] }) });
  for (let i = 0; i < 20; i++) await pause(40); // short waits: the harness lets timers over 50 ms die with the event loop, and Node 22 then cancels the test
  const said = toasts();
  assert.equal(store.getState().session.notSaved, true, 'the write did fail');
  assert.doesNotMatch(said, /Backup restored/);
  assert.match(said, /Not saved/);
  assert.equal(reloaded, false, 'no reload that would show the old data');
});
