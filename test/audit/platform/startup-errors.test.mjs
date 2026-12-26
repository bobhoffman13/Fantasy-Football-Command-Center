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
