// The real js/main.js with a newer version of the app waiting behind it: "Update" is offered whatever else the line above the tab
// bar has to say, and the app never opens again by itself while that would lose something. Invented league only.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setInterval as every, clearInterval } from 'node:timers';
import { phone } from './audit/platform/harness.mjs'; // first: a pretend database and connection
import { app, launchApp, advance, ME } from './audit/core/harness.mjs';

const real = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout };
const wait = (ms) => new Promise((ok) => real.setTimeout(ok, ms));
const alive = every(() => {}, 1000);
after(() => clearInterval(alive));
const heard = [];
document.addEventListener = (type, fn) => heard.push([type, fn]);
globalThis.addEventListener = (type, fn) => heard.push([type, fn]);
const happens = (type) => Promise.all(heard.filter(([t]) => t === type).map(([, fn]) => fn({})));

// A service worker of a newer release, complete and waiting.
const told = [], channels = []; // open ones keep Node running
after(() => channels.forEach((c) => c.close()));
const worker = { state: 'installed', postMessage(what, ports) { told.push(what); if (what === 'release') { ports[0].postMessage('another release'); channels.push(ports[0]); } }, addEventListener() {} };
navigator.serviceWorker = { controller: {}, addEventListener() {}, register: async () => ({ waiting: worker, installing: null, addEventListener() {}, update: async () => {} }) };

let dead = false, never = false;
globalThis.fetch = (url, init) => (never && /github/.test(url) ? new Promise(() => {}) : dead ? Promise.reject(new TypeError('Load failed')) : real.fetch(url, init));
const league = { league_id: '900000000000000921', name: 'One league', season: '2026', settings: { type: 2 }, roster_positions: ['QB', 'BN'], scoring_settings: {}, total_rosters: 2 };
const strip = () => document.getElementById('app').querySelector('.strip');
const says = () => (strip().hidden ? '' : strip().textContent);
const open = async () => { heard.length = 0; await launchApp({ seasons: { 2026: [league] }, nfl: { season: '2026', season_type: 'regular', week: 10, display_week: 10 } }); await happens('load'); await wait(60); };
const away = async () => { document.visibilityState = 'hidden'; told.length = 0; await happens('visibilitychange'); document.visibilityState = 'visible'; return told.includes('activate'); };

test('a newer version waits: offered alone, and offered beside "Sleeper does not answer", which it may be the cure for', async () => {
  const store = await app('store.js'); store.setSettings({ userId: ME, username: 'tester', season: '2026' });
  await open();
  assert.equal(says(), 'A new version of the app is ready.Update');
  advance(3600e3); dead = true;
  await open();
  assert.match(says(), /^⚠ Sleeper does not answer\..* A new version of the app is ready\.Try againUpdate app$/);
  told.length = 0; strip().querySelector('.strip-update').click();
  assert.deepEqual(told, ['activate']);
  dead = false; await open();
});

test('it takes over when the app goes to the background, but not while a list is being replaced or something could not be saved', async () => {
  const store = await app('store.js'), { syncRankings, isSyncing, setToken } = await app('rankingsync.js');
  assert.equal(await away(), true);
  store.setSession({ notSaved: true });
  assert.equal(await away(), false, 'opening again would lose what is not saved');
  assert.doesNotMatch(says(), /new version/); assert.match(says(), /^⚠ Not saved/);
  store.setSession({ notSaved: false });
  assert.match(says(), /new version/);
  store.setSettings({ autoRankings: { ...store.getState().settings.autoRankings, repo: 'nobody/invented' } }); setToken('invented');
  never = true; syncRankings({ force: true }).catch(() => {}); await wait(20);
  assert.equal(isSyncing(), true);
  assert.equal(await away(), false, 'half the lists would be new');
});
