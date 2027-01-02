// The real js/main.js on a weak connection: leagues from the phone, marked as old; Sleeper's answer replaces them without getting in
// the way of a finger or of something being typed; and the app asks again by itself. Invented leagues only.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setInterval as every, clearInterval } from 'node:timers';
import { phone } from './audit/platform/harness.mjs'; // first: a pretend database and connection
import { app, launchApp, advance, ME } from './audit/core/harness.mjs';

const real = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout };
const wait = (ms) => new Promise((ok) => real.setTimeout(ok, ms));
const alive = every(() => {}, 1000); // a question that is never answered does not keep Node 22 running, and its tests would end early
after(() => clearInterval(alive));
const heard = [];
document.addEventListener = (type, fn) => heard.push([type, fn]);
globalThis.addEventListener = (type, fn) => heard.push([type, fn]);
const happens = (type) => Promise.all(heard.filter(([t]) => t === type).map(([, fn]) => fn({})));
const timers = []; // the long ones, so that nothing waits in real time
globalThis.setTimeout = (fn, ms, ...a) => { if (ms >= 15000 && ms <= 120000) timers.push({ fn, ms }); return real.setTimeout(fn, ms, ...a); };

// The line: 'good', 'dead' (fails at once) or 'silent' (holds every question until `answer()`).
let line = 'good', held = [], asked = 0;
globalThis.fetch = (url, init) => {
  asked++;
  if (line === 'dead') return Promise.reject(new TypeError('Load failed'));
  return line === 'silent' ? new Promise((ok) => held.push(() => ok(real.fetch(url, init)))) : real.fetch(url, init);
};
const answer = () => { line = 'good'; const h = held; held = []; h.forEach((f) => f()); };

const league = (name) => ({ league_id: '900000000000000920', name, season: '2026', settings: { type: 2 }, roster_positions: ['QB', 'BN'], scoring_settings: {}, total_rosters: 2 });
const nfl = { season: '2026', season_type: 'regular', week: 10, display_week: 10 }, seasons = { 2026: [league('First name')] };
const strip = () => { const s = document.getElementById('app').querySelector('.strip'); return s.hidden ? '' : s.textContent; };
const shown = () => document.getElementById('app').querySelectorAll('.lc-name').map((n) => n.textContent).join();
const open = async () => { heard.length = 0; timers.length = 0; held = []; await launchApp({ seasons, nfl }); };
async function usedBefore(name = 'First name') {
  const store = await app('store.js'); line = 'good'; phone.online = true; seasons[2026] = [league(name)];
  store.setSettings({ userId: ME, username: 'tester', season: '2026' });
  await open(); await wait(20);
  assert.equal(shown(), name); assert.equal(strip(), '');
  advance(3600e3);
}

test('a silent line: the leagues of an hour ago after a second, marked; then Sleeper\'s answer takes their place', async () => {
  await usedBefore(); line = 'silent'; seasons[2026] = [league('New name')];
  await open(); assert.equal(shown(), '', 'Sleeper gets a moment first');
  await wait(900); assert.equal(shown(), 'First name');
  assert.match(strip(), /^Asking Sleeper… Leagues and rosters are from (yesterday )?\d/);
  answer(); await wait(260);
  assert.equal(shown(), 'New name'); assert.equal(strip(), '');
});

test('the new answer waits while a finger is on the screen', async () => {
  await usedBefore(); line = 'silent'; seasons[2026] = [league('New name')];
  await open(); await wait(900);
  answer(); await happens('pointerdown'); await wait(300);
  assert.equal(shown(), 'First name', 'the button under the finger stays where it is');
  await wait(900); assert.equal(shown(), 'New name');
});

test('Sleeper\'s answer says the same as the copy: the line goes away and the screen is not built again', async () => {
  await usedBefore(); line = 'silent';
  await open(); await wait(900);
  const card = document.getElementById('app').querySelector('.lc-name'); assert.ok(card); assert.match(strip(), /Asking Sleeper/);
  answer(); await wait(260);
  assert.equal(strip(), ''); assert.equal(document.getElementById('app').querySelector('.lc-name'), card, 'the same card as before');
});

test('a dead line: the copy at once, "does not answer", and it asks again after 15 seconds, then 30, until it gets one', async () => {
  await usedBefore(); line = 'dead'; seasons[2026] = [league('New name')];
  await open(); await wait(60);
  assert.equal(shown(), 'First name'); assert.match(strip(), /^⚠ Sleeper does not answer\. Leagues and rosters are from .*Try again$/);
  assert.equal(timers.at(-1).ms, 15000);
  const before = asked; timers.at(-1).fn(); await wait(60);
  assert.ok(asked > before); assert.equal(timers.at(-1).ms, 30000);
  line = 'good'; timers.at(-1).fn(); await wait(260);
  assert.equal(shown(), 'New name'); assert.equal(strip(), '');
});

test('the connection comes back: asked at once, no tap needed', async () => {
  await usedBefore(); line = 'dead'; phone.online = false; seasons[2026] = [league('New name')];
  const store = await app('store.js'); store.setSession({ online: false });
  await open(); await wait(60);
  assert.equal(shown(), 'First name'); assert.match(strip(), /^⚠ No connection\. Leagues and rosters are from (yesterday )?\d/);
  line = 'good'; phone.online = true; await happens('online'); await wait(260);
  assert.equal(shown(), 'New name'); assert.equal(strip(), '');
});

test('something is being typed: the screen is left alone, says so, and shows the answer on a tap', async () => {
  await usedBefore(); line = 'silent'; seasons[2026] = [league('New name')];
  await open(); await wait(900); document.activeElement = { tagName: 'INPUT' };
  try { answer(); await wait(260); assert.equal(shown(), 'First name'); assert.match(strip(), /still shows what was there before\.Show$/); } finally { delete document.activeElement; }
  await document.getElementById('app').querySelector('.strip').querySelector('.btn').click(); await wait(20);
  assert.equal(shown(), 'New name'); assert.equal(strip(), '');
});

test('with nothing on the phone and no answer: the error screen with Try again, as before', async () => {
  const store = await app('store.js'); await store.clearAllData(); phone.idb.data.clear();
  store.setSettings({ userId: ME, username: 'tester', season: '2026' }); line = 'dead';
  await open(); await wait(60);
  const root = document.getElementById('app'); assert.match(root.textContent, /could not be loaded/);
  line = 'good'; await root.querySelector('.recovery').querySelector('.btn-primary').click(); await wait(60);
  assert.equal(shown(), 'New name');
});
