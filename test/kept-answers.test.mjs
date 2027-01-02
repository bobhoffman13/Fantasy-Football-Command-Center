// Sleeper's last answers on the phone: when a copy may stand in, how its age is told, and how Sleeper's own answer replaces it.
// js/api/kept.js and js/api/sleeper.js on a pretend phone. Invented data only.
import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { launch, phone, json, networkError, settle, MIN, HOUR, DAY } from './audit/platform/harness.mjs';

const START = Date.UTC(2026, 10, 15, 15, 0); // a Sunday morning in season
const L = 'L1', rosters = (n) => [{ roster_id: 1, starters: [String(n)] }];
const never = () => new Promise(() => {});
const NOTHING_OLD = { since: null, asking: false, injuriesSince: null, injuriesAsking: false, gamesSince: null, gamesAsking: false };
const route = (re, answer) => [re, answer];
beforeEach(() => { phone.wipe(); mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: START }); });
afterEach(() => mock.timers.reset());

// The app, opened once with Sleeper answering, and then closed for `away`.
async function usedBefore(away = HOUR) {
  phone.routes = [route(/rosters/, () => json(rosters(1))), route(/users/, () => json([{ user_id: 'u' }])), route(/leagues\/nfl/, () => json([{ league_id: L }])), route(/state\/nfl/, () => json({ season: '2026', season_type: 'regular', display_week: 10 }))];
  const api = await launch()('api/sleeper.js');
  await Promise.all([api.getRosters(L), api.getLeagueUsers(L), api.getLeagues('u', '2026'), api.getNflState()]);
  await settle();
  mock.timers.tick(away);
}
async function open() {
  const app = launch(), api = await app('api/sleeper.js'), kept = await app('api/kept.js'), told = [];
  kept.onSleeper((e) => told.push(e.type));
  return { api, kept, told };
}

test('a quick answer: the copy is never shown and nothing is called old', async () => {
  await usedBefore();
  phone.routes = [route(/rosters/, () => json(rosters(2)))];
  const { api, told } = await open();
  assert.deepEqual(await api.getRosters(L), rosters(2));
  assert.deepEqual(api.sleeperStatus(), { ...NOTHING_OLD, since: null, asking: false, injuriesSince: null, injuriesAsking: false });
  assert.ok(!told.includes('fresh'), 'nothing to paint again');
});

test('a silent line: after 0.8 seconds the copy stands in, with the time of Sleeper\'s answer; the real one replaces it when it comes', async () => {
  await usedBefore();
  let answer; phone.routes = [route(/rosters/, () => new Promise((r) => { answer = () => r(json(rosters(2))); })), route(/users/, never)];
  const { api, told } = await open();
  let got = null; api.getRosters(L).then((r) => { got = r; });
  await settle(); assert.equal(got, null, 'Sleeper gets a moment');
  mock.timers.tick(800); await settle();
  assert.deepEqual(got, rosters(1));
  assert.equal(api.whenRead(got), START, 'these rosters are an hour old');
  assert.equal(api.rostersFetchedAt(L), START);
  assert.deepEqual(api.sleeperStatus(), { ...NOTHING_OLD, since: START, asking: true, injuriesSince: null, injuriesAsking: false });
  const users = await api.getLeagueUsers(L); // the line is known to be slow: no second wait
  assert.equal(users[0].user_id, 'u');
  mock.timers.tick(5000); // it takes its time
  answer(); await settle();
  assert.ok(told.includes('fresh'));
  assert.deepEqual(await api.getRosters(L), rosters(2));
  assert.equal(api.rostersFetchedAt(L), START + HOUR, 'as old as the question: what Sleeper knew then, not when the last byte arrived');
});

test('without a connection or with Sleeper down the copy is used; a clear "no" from Sleeper is believed', async () => {
  for (const [answer, online] of [[networkError, true], [networkError, false], [() => json({}, 503), true], [() => json({}, 429), true]]) {
    phone.wipe(); await usedBefore();
    phone.routes = [route(/./, answer)]; phone.online = online;
    const { api } = await open();
    assert.deepEqual(await api.getRosters(L), rosters(1));
    assert.equal(api.sleeperStatus().asking, false);
    assert.ok(api.sleeperStatus().since < Date.now() - 50 * MIN);
  }
  phone.wipe(); await usedBefore();
  phone.routes = [route(/./, () => json({}, 404))];
  await assert.rejects((await open()).api.getRosters(L), /Not found/);
});

test('"Try again" asks for every copy in use, once', async () => {
  await usedBefore();
  phone.routes = [route(/./, networkError)];
  const { api } = await open();
  await api.getRosters(L); await api.getLeagueUsers(L);
  phone.calls = []; phone.routes = [route(/rosters/, () => json(rosters(3))), route(/users/, () => json([{ user_id: 'u' }]))];
  await api.renewOldAnswers(); await settle();
  assert.equal(phone.calls.length, 2);
  assert.equal(api.sleeperStatus().since, null);
  assert.deepEqual(await api.getRosters(L), rosters(3));
});

test('after a tap on Refresh the real answer is waited for, not replaced by the copy after 0.8 seconds', async () => {
  await usedBefore();
  let answer; phone.routes = [route(/rosters/, () => new Promise((r) => { answer = () => r(json(rosters(2))); }))];
  const { api } = await open();
  api.askSleeperAgain();
  let got = null; api.getRosters(L).then((r) => { got = r; });
  await settle(); mock.timers.tick(5000); await settle();
  assert.equal(got, null, 'still waiting');
  answer(); await settle();
  assert.deepEqual(got, rosters(2));
});

test('a list with nothing in it never replaces the good copy, and is no answer where there were leagues before', async () => {
  await usedBefore();
  phone.routes = [route(/leagues\/nfl\/2026/, () => json([])), route(/leagues\/nfl\/2027/, () => json([])), route(/rosters/, () => json([]))];
  const { api } = await open();
  assert.deepEqual(await api.getLeagues('u', '2026'), [{ league_id: L }]);
  assert.equal(api.leaguesAreKept('u', '2026'), true);
  assert.deepEqual(await api.getLeagues('u', '2027'), [], 'a season without leagues is simply empty');
  assert.deepEqual(await api.getRosters(L), rosters(1));
  await settle(); phone.routes = [route(/./, networkError)];
  const later = await open();
  assert.deepEqual(await later.api.getLeagues('u', '2026'), [{ league_id: L }], 'and the copy is still there next time');
});

test('a list with holes may be shown but is not kept', async () => {
  phone.routes = [route(/leagues\/nfl/, () => json([null]))];
  await (await open()).api.getLeagues('u', '2026'); await settle();
  phone.routes = [route(/./, networkError)];
  await assert.rejects((await open()).api.getLeagues('u', '2026'));
});

test('connecting an account never answers from a copy', async () => {
  await usedBefore();
  phone.routes = [route(/./, networkError)];
  await assert.rejects((await open()).api.getLeagues('u', '2026', { mustAsk: true }), /Network error/);
});

test('the week from the phone counts until Sleeper turns the week; after that the calendar is asked', async () => {
  await usedBefore(2 * DAY); // Sunday to Tuesday
  phone.routes = [route(/./, networkError)];
  const tuesday = await (await open()).api.getNflState();
  assert.equal(tuesday._fallback, undefined); assert.equal(tuesday.display_week, 10);
  mock.timers.tick(2 * DAY); // Thursday: Sleeper is in the next week by now
  const thursday = await (await open()).api.getNflState();
  assert.equal(thursday._fallback, true, 'marked as estimated');
});

test('the list of players is a day old: it is shown at once with its age, and the new one replaces it', async () => {
  const list = (status) => ({ 1: { full_name: 'A One', injury_status: status } });
  phone.routes = [route(/players\/nfl/, () => json(list(null)))];
  await (await open()).api.getPlayers(); await settle();
  mock.timers.tick(25 * HOUR);
  let answer; phone.routes = [route(/players\/nfl/, () => new Promise((r) => { answer = () => r(json(list('Out'))); }))];
  const { api, told } = await open();
  const old = await api.getPlayers();
  assert.equal(old[1].injury_status, null);
  assert.equal(api.whenRead(old), START);
  assert.deepEqual(api.sleeperStatus(), { ...NOTHING_OLD, since: null, asking: false, injuriesSince: START, injuriesAsking: true });
  answer(); await settle();
  assert.ok(told.includes('fresh'));
  assert.equal((await api.getPlayers())[1].injury_status, 'Out');
  assert.equal(api.whenRead(old), START, 'the old list does not take on the time of the new one');
  assert.equal(phone.count(/players\/nfl/), 2, 'one request a day');
});

test('five leagues ask for the list of players at the same moment: it is read from the phone once', async () => {
  phone.routes = [route(/players\/nfl/, () => json({ 1: { full_name: 'A One' } }))];
  await (await open()).api.getPlayers(); await settle();
  const { api } = await open();
  let reads = 0;
  phone.idb.data.get = function get(k) { if (k === 'playerCache') reads++; return Map.prototype.get.call(this, k); };
  try {
    const lists = await Promise.all([1, 2, 3, 4, 5].map(() => api.getPlayers()));
    assert.equal(reads, 1);
    assert.ok(lists.every((l) => l === lists[0]));
  } finally { delete phone.idb.data.get; }
});

test('the list of players fails to come: the old one stays marked, and not every screen starts a new try of 2.6 MB', async () => {
  phone.routes = [route(/players\/nfl/, () => json({ 1: { full_name: 'A One' } }))];
  await (await open()).api.getPlayers(); await settle();
  mock.timers.tick(25 * HOUR);
  phone.routes = [route(/./, networkError)]; phone.calls = [];
  const { api } = await open();
  for (let i = 0; i < 4; i++) { await api.getPlayers(); await settle(); }
  assert.equal(phone.calls.length, 1);
  assert.deepEqual(api.sleeperStatus(), { ...NOTHING_OLD, since: null, asking: false, injuriesSince: START, injuriesAsking: false });
});

test('by itself the app asks for the list of players again after ten minutes at the earliest; a tap asks at once', async () => {
  const list = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, { full_name: `P ${i}` }]));
  phone.routes = [route(/players\/nfl/, () => json(list(10)))];
  await (await open()).api.getPlayers(); await settle();
  mock.timers.tick(25 * HOUR);
  phone.routes = [route(/players\/nfl/, () => json(list(3)))]; phone.calls = []; // half an answer: refused after all of it was fetched
  const { api } = await open();
  await api.getPlayers(); await settle();
  for (let i = 0; i < 9; i++) { mock.timers.tick(MIN); await api.renewOldAnswers(); await settle(); }
  assert.equal(phone.calls.length, 1, 'nine minutes of asking by itself');
  await api.renewOldAnswers({ tapped: true }); await settle();
  assert.equal(phone.calls.length, 2, '"Try again"');
  mock.timers.tick(11 * MIN); await api.renewOldAnswers(); await settle();
  assert.equal(phone.calls.length, 3);
});

test('the list of players was refused at once: that cost nothing, so it is asked for again with the rest', async () => {
  phone.routes = [route(/players\/nfl/, () => json({ 1: { full_name: 'A One' } }))];
  await (await open()).api.getPlayers(); await settle();
  mock.timers.tick(25 * HOUR);
  phone.routes = [route(/./, networkError)];
  const { api } = await open();
  await api.getPlayers(); await settle();
  phone.calls = []; phone.routes = [route(/players\/nfl/, () => json({ 1: { full_name: 'A One' } }))];
  mock.timers.tick(15e3); await api.renewOldAnswers(); await settle();
  assert.equal(phone.calls.length, 1); assert.deepEqual(api.sleeperStatus(), NOTHING_OLD);
});

test('only the kick-off list fails: the rosters are not called old, the kick-offs are', async () => {
  const games = [{ week: 10, season: '2026', season_type: 'regular', status: 'pre_game', metadata: {} }], req = { type: 'regular', season: '2026', week: 10 };
  await usedBefore(0);
  phone.routes = [route(/scores/, () => json(games))];
  await (await open()).api.getWeekGames(req); await settle();
  mock.timers.tick(HOUR);
  phone.routes = [route(/scores/, networkError), route(/rosters/, () => json(rosters(2)))];
  const { api } = await open();
  await api.getRosters(L); await api.getWeekGames(req); await settle();
  assert.deepEqual(api.sleeperStatus(), { ...NOTHING_OLD, gamesSince: START });
});

test('an answer that says the same as the copy is told apart from one with news', async () => {
  for (const [n, type] of [[1, 'same'], [2, 'fresh']]) {
    phone.wipe(); await usedBefore();
    let answer; phone.routes = [route(/rosters/, () => new Promise((r) => { answer = () => r(json(rosters(n))); }))];
    const { api, told } = await open();
    const now = Date.now(), asked = api.getRosters(L); await settle(); mock.timers.tick(800); await asked;
    answer(); await settle();
    assert.equal(told.at(-1), type);
    assert.equal(api.rostersFetchedAt(L), now, 'the time is new either way');
  }
});

test('an open screen asks without a copy standing in', async () => {
  await usedBefore();
  let answer; phone.routes = [route(/rosters/, () => new Promise((r) => { answer = () => r(json(rosters(2))); })), route(/users/, () => json([{ user_id: 'u' }]))];
  const { api } = await open();
  let done = false; api.askLeagueNow(L).then(() => { done = true; });
  await settle(); mock.timers.tick(3000); await settle();
  assert.equal(done, false); assert.deepEqual(api.sleeperStatus(), NOTHING_OLD);
  answer(); await settle();
  assert.equal(done, true); assert.deepEqual(await api.getRosters(L), rosters(2));
});

test('kick-offs are known without a connection, with the time they were read', async () => {
  const games = [{ week: 10, season: '2026', season_type: 'regular', status: 'pre_game', metadata: {} }], req = { type: 'regular', season: '2026', week: 10 };
  phone.routes = [route(/scores/, () => json(games))];
  await (await open()).api.getWeekGames(req); await settle();
  mock.timers.tick(HOUR); phone.online = false;
  const { api } = await open();
  assert.deepEqual(await api.getWeekGames(req), { games, fetchedAt: START });
  assert.equal(api.gamesFetchedAt(req), START);
  assert.equal(await api.getWeekGames({ ...req, week: 11 }), null, 'never the list of another week');
});

test('copies nobody has used for a month are removed; rankings and settings in the same database are not touched', async () => {
  await usedBefore();
  const { idbSet, idbGet, idbKeys } = await launch()('lib/idb.js');
  await idbSet('profiles', { keep: 'me' });
  mock.timers.tick(31 * DAY);
  await (await open()).kept.pruneKept();
  assert.deepEqual(await idbKeys('sleeper:'), []);
  assert.deepEqual(await idbGet('profiles'), { keep: 'me' });
});

test('a full phone: nothing can be kept, and the app works as before', async () => {
  phone.idb.quota = 10;
  phone.routes = [route(/rosters/, () => json(rosters(1)))];
  const { api } = await open();
  assert.deepEqual(await api.getRosters(L), rosters(1)); await settle();
  assert.equal(api.sleeperStatus().since, null);
});
