// Cached, old and missing answers from Sleeper: js/api/sleeper.js, js/activity.js, js/lib/playoffs.js.
import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { defect } from '../defect.mjs';
import { launch, phone, json, networkError, settle, MIN, HOUR, DAY } from './harness.mjs';

const START = Date.UTC(2026, 10, 15, 15, 0); // a Sunday morning in season
const clock = (now = START) => mock.timers.enable({ apis: ['Date', 'setInterval'], now });

beforeEach(() => phone.wipe());
afterEach(() => mock.timers.reset());

defect('A3-11', 'player database one day old and no signal: every roster screen fails although a usable copy is on the phone', {
  run: async () => {
    clock();
    phone.routes = [[/players\/nfl/, () => json({ 1: { full_name: 'A One' } })]];
    await (await launch()('api/sleeper.js')).getPlayers();
    await settle();
    mock.timers.tick(25 * HOUR);
    phone.routes = [[/./, networkError]];
    return (await launch()('api/sleeper.js')).getPlayers().then((p) => Object.keys(p).length, (e) => e.message);
  },
  now: (r) => assert.match(String(r), /Network error/),
  want: (r) => assert.equal(r, 1),
});

defect('A3-12', 'a short Sleeper outage (503) takes away rosters the app already has', {
  run: async () => {
    clock();
    const api = await launch()('api/sleeper.js');
    phone.routes = [[/rosters/, () => json([{ roster_id: 1 }])]];
    await api.getRosters('L1');
    mock.timers.tick(6 * MIN);
    phone.routes = [[/rosters/, () => json({}, 503)]];
    return api.getRosters('L1').then((r) => r.length, (e) => e.message);
  },
  now: (r) => assert.match(String(r), /Sleeper API error \(503\)/),
  want: (r) => assert.equal(r, 1),
});

defect('A3-12', 'without a signal, rosters from three days ago are returned with no sign of their age', {
  run: async () => {
    clock();
    const api = await launch()('api/sleeper.js');
    phone.routes = [[/rosters/, () => json([{ roster_id: 1 }])]];
    await api.getRosters('L1');
    mock.timers.tick(3 * DAY);
    phone.routes = [[/./, networkError]];
    const old = await api.getRosters('L1');
    const asked = Object.keys(api).filter((k) => /age|fetchedAt|stale|updated/i.test(k));
    return { rows: old.length, waysToAskTheAge: asked.length };
  },
  now: (r) => assert.deepEqual(r, { rows: 1, waysToAskTheAge: 0 }),
  want: (r) => { assert.equal(r.rows, 1); assert.ok(r.waysToAskTheAge > 0); },
});

defect('A3-35', 'after a restart without a connection the app knows no leagues, rosters or users, although it loaded them an hour ago', {
  run: async () => {
    phone.routes = [[/leagues/, () => json([{ league_id: 'L1' }])], [/rosters/, () => json([{ roster_id: 1 }])]];
    const before = await launch()('api/sleeper.js');
    await before.getLeagues('u', '2026'); await before.getRosters('L1');
    phone.online = false;
    const after = await launch()('api/sleeper.js'); // the app was closed and opened again
    return Promise.all([after.getLeagues('u', '2026'), after.getRosters('L1')]).then(() => 'has them', (e) => e.message);
  },
  now: (r) => assert.match(r, /offline/),
  want: (r) => assert.equal(r, 'has them'),
});

defect('A3-13', 'league activity is checked every 10 minutes, not every 5: each second check only reads the 5-minute cache', {
  run: async () => {
    clock();
    const app = launch();
    const store = await app('store.js');
    const activity = await app('activity.js');
    let answer;
    phone.routes = [[/transactions/, () => new Promise((r) => { answer = () => r(json([])); })]];
    store.setSession({ nflState: { season_type: 'regular', display_week: 10 }, leagues: [{ league_id: 'L1', name: 'One' }] });
    const at = [];
    activity.ensureActivityPolling();
    for (let i = 0; i <= 6; i++) { // 30 minutes, every answer takes 200 ms
      await settle();
      if (answer) { at.push(Math.round((Date.now() - START) / MIN)); mock.timers.tick(200); answer(); answer = null; await settle(); mock.timers.tick(5 * MIN - 200); } else mock.timers.tick(5 * MIN);
    }
    return at;
  },
  now: (at) => assert.deepEqual(at, [0, 10, 20, 30]),
  want: (at) => assert.deepEqual(at, [0, 5, 10, 15, 20, 25, 30]),
});

defect('A3-14', 'when one league fails to answer, its trades and pickups vanish from the feed without a note', {
  run: async () => {
    clock();
    const app = launch();
    const store = await app('store.js');
    const activity = await app('activity.js');
    const tx = (id) => json([{ transaction_id: id, type: 'trade', status: 'complete', created: START - MIN }]);
    phone.routes = [[/L1\/transactions/, () => tx('a')], [/L2\/transactions/, () => tx('b')]];
    store.setSession({ nflState: { season_type: 'regular', display_week: 10 }, leagues: [{ league_id: 'L1', name: 'One' }, { league_id: 'L2', name: 'Two' }] });
    activity.ensureActivityPolling();
    await settle();
    const before = store.getState().activity.items.length;
    phone.routes[1][1] = () => json({}, 503);
    mock.timers.tick(10 * MIN); await settle();
    const { items, unseen, ...rest } = store.getState().activity;
    return { before, after: items.length, unseen, note: Object.keys(rest).filter((k) => k !== 'lastPoll') };
  },
  now: (r) => assert.deepEqual(r, { before: 2, after: 1, unseen: 1, note: [] }),
  want: (r) => assert.ok(r.after === 2 || r.note.length),
});

defect('A3-15', 'if Sleeper\'s week lookup fails in January, the app believes it is week 1 of the playoffs', {
  run: async () => {
    clock(Date.UTC(2027, 0, 3, 15)); // week 17 or 18 Sunday
    phone.routes = [[/./, networkError]];
    return (await launch()('api/sleeper.js')).getNflState();
  },
  now: (s) => { assert.equal(s.display_week, 1); assert.equal(s.season, '2026'); },
  want: (s) => assert.ok(s.display_week >= 17),
});

// Teams 1 and 2 are tied for the last playoff spot; 1 won their only meeting, in week 1. Head-to-head decides, so 1 must be ahead.
const race = async ({ lostWeek }) => {
  const m = await launch()('lib/playoffs.js');
  const roster = (roster_id, wins, losses, fpts) => ({ roster_id, owner_id: `o${roster_id}`, settings: { wins, losses, fpts } });
  const game = (id, [r1, p1], [r2, p2]) => [{ matchup_id: id, roster_id: r1, points: p1 }, { matchup_id: id, roster_id: r2, points: p2 }];
  const weeks = {
    1: [...game(1, [1, 120], [2, 100]), ...game(2, [3, 90], [4, 80])],
    2: [...game(1, [1, 70], [3, 90]), ...game(2, [2, 150], [4, 80])],
    3: [...game(1, [1, 0], [4, 0]), ...game(2, [2, 0], [3, 0])],
  };
  if (lostWeek) weeks[lostWeek] = []; // js/views/playoffrace.js:82 turns a failed request into an empty week
  const model = m.buildSeasonModel({
    league: { settings: { playoff_teams: 2, playoff_week_start: 4 } },
    rosters: [roster(1, 1, 1, 190), roster(2, 1, 1, 250), roster(3, 2, 0, 180), roster(4, 0, 2, 160)], matchupsByWeek: weeks,
  });
  return { ahead: m.currentStandings(model, 'h2h').filter((t) => t.rosterId <= 2)[0].rosterId, warning: m.unsupportedReason(model), warned: Object.keys(model).some((k) => /history(Incomplete|Missing)|missingWeeks/i.test(k)) };
};
defect('A3-16', 'Playoff Race: if one past week fails to load, head-to-head ties are decided wrongly and nothing says so', {
  run: () => race({ lostWeek: 1 }),
  now: (r) => assert.deepEqual(r, { ahead: 2, warning: null, warned: false }),
  want: (r) => assert.ok(r.ahead === 1 || r.warning || r.warned),
});

// --- right today: must stay right ---------------------------------------------------------------------

test('[right] with all weeks loaded, head-to-head puts the winner of the meeting ahead', async () => {
  assert.equal((await race({})).ahead, 1);
});

test('[right] a remaining week that fails to load is noticed: Playoff Race refuses to give odds', async () => {
  assert.match((await race({ lostWeek: 3 })).warning, /schedule/);
});

test('[right] five requests for the same data at once are one request, then nothing for 5 minutes', async () => {
  clock();
  const api = await launch()('api/sleeper.js');
  phone.routes = [[/rosters/, () => json([{ roster_id: 1 }])]];
  await Promise.all(Array.from({ length: 5 }, () => api.getRosters('L1')));
  mock.timers.tick(5 * MIN - 1000); await api.getRosters('L1');
  assert.equal(phone.calls.length, 1);
  mock.timers.tick(2000); await api.getRosters('L1');
  assert.equal(phone.calls.length, 2);
});

test('[right] marking activity as seen while a check is running does not bring the badge back', async () => {
  clock();
  const app = launch();
  const store = await app('store.js');
  const activity = await app('activity.js');
  let answer;
  phone.routes = [[/transactions/, () => new Promise((r) => { answer = () => r(json([{ transaction_id: 'a', status: 'complete', created: START - MIN }])); })]];
  store.setSession({ nflState: { season_type: 'regular', display_week: 10 }, leagues: [{ league_id: 'L1', name: 'One' }] });
  activity.ensureActivityPolling(); await settle();
  store.markActivitySeen(); activity.notifyActivitySeen();
  answer(); await settle();
  assert.equal(store.getState().activity.unseen, 0);
  assert.equal(store.getState().activity.items.length, 1);
});

test('[right] market values are optional: every kind of failure gives null, never an error', async () => {
  const fc = await launch()('api/fantasycalc.js');
  const p = { isDynasty: true, numQbs: 2, numTeams: 12, ppr: 0.5 };
  for (const bad of [networkError, () => json({}, 500), () => json({}), () => json([]), () => ({ status: 200, body: '<html>' })]) {
    phone.routes = [[/./, bad]];
    assert.equal(await fc.getConsensusValues(p), null);
  }
});

test('[reliability] a failed player-list download is not retried on every call for 10 minutes, then it is', async () => {
  clock();
  phone.routes = [[/players\/nfl/, () => json({ 1: { full_name: 'A One' } })]];
  await (await launch()('api/sleeper.js')).getPlayers();
  await settle();
  mock.timers.tick(25 * HOUR);                                   // the copy is a day old: a new one is wanted
  const api = await launch()('api/sleeper.js');                  // a fresh start reads the old copy from disk
  phone.routes = [[/./, networkError]];
  phone.calls = [];
  for (let i = 0; i < 5; i++) assert.equal(Object.keys(await api.getPlayers()).length, 1, 'the old copy is used');
  assert.equal(phone.count(/players\/nfl/), 1, 'one attempt, not five');
  mock.timers.tick(9 * MIN);
  await api.getPlayers();
  assert.equal(phone.count(/players\/nfl/), 1, 'still within the 10 minutes');
  mock.timers.tick(2 * MIN);
  await api.getPlayers();
  assert.equal(phone.count(/players\/nfl/), 2, 'tries again after 10 minutes');
  await api.getPlayers();
  assert.equal(phone.count(/players\/nfl/), 2, 'and then waits again');
});
