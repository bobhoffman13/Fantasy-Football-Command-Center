// Kick-off clock: every state, and "unknown" for anything the feed does not say clearly.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { gameStatus, gameLabel, nextLock, nextBoundary, nextCheck, noteFetch, resetRetries, requestKey, RETRY_MS, RETRY_MAX_MS, gamesRequest, gamesExpected, formatKickoff, POSTPONED_AFTER_MS, STALE_AFTER_MS } from '../js/lib/gameclock.js';
import { game, week, T0, HOUR } from './helpers/games.mjs';

const before = T0 - 2 * HOUR;

test('upcoming: before kick-off, not locked, kick-off time given', () => {
  const s = gameStatus(week(), 'DAL', before, before);
  assert.equal(s.state, 'upcoming');
  assert.equal(s.locked, false);
  assert.equal(s.kickoff.getTime(), T0);
  assert.equal(gameStatus(week(), 'PHI', before, before).state, 'upcoming', 'the away team too');
});

test('team abbreviations are normalised (JAC, WSH, LA)', () => {
  const scores = week([game('JAX', 'WAS')]);
  assert.equal(gameStatus(scores, 'JAC', before, before).state, 'upcoming');
  assert.equal(gameStatus(scores, 'WSH', before, before).state, 'upcoming');
  assert.equal(gameStatus(week(), 'LA', before, before).state, 'upcoming');
});

test('started: the feed says so, or the clock passed kick-off', () => {
  for (const g of [game('DAL', 'PHI', { status: 'in_game' }), game('DAL', 'PHI', { started: true }), game('DAL', 'PHI', { live: true })]) {
    const s = gameStatus(week([g]), 'DAL', before, before); // even if the clock says earlier
    assert.equal(s.state, 'started');
    assert.equal(s.locked, true);
  }
  const clock = gameStatus(week(), 'DAL', T0 + 60 * 1000, T0 - HOUR);
  assert.equal(clock.state, 'started', 'feed still says pre game one minute after kick-off');
  assert.equal(clock.locked, true);
  assert.equal(gameStatus(week(), 'DAL', T0, T0 - HOUR).locked, true, 'locked at the kick-off minute itself');
});

test('over: complete or is_over, locked', () => {
  for (const g of [game('DAL', 'PHI', { status: 'complete' }), game('DAL', 'PHI', { over: true })]) {
    const s = gameStatus(week([g]), 'PHI', T0 + 5 * HOUR, T0 + 5 * HOUR);
    assert.equal(s.state, 'over');
    assert.equal(s.locked, true);
  }
});

test('a team absent from the list is unknown ("no game found"), never a bye and never movable', () => {
  const s = gameStatus(week(), 'CLE', before, before);
  assert.equal(s.state, 'unknown');
  assert.equal(s.locked, null);
  assert.equal(s.noGame, true);
  assert.match(s.reason, /No game found for CLE this week \(bye\?\): check Sleeper/);
});

test('a short or malformed list proves no bye: unknown', () => {
  assert.equal(gameStatus([game('DAL', 'PHI')], 'CLE', before, before).state, 'unknown');
  assert.equal(gameStatus([], 'CLE', before, before).state, 'unknown');
  const junk = [null, 1, 'x', {}, { metadata: {} }, { metadata: { home_team: 'DAL' } }, ...Array(10).fill({ status: 'pre_game' })];
  assert.equal(gameStatus(junk, 'DAL', before, before).state, 'unknown');
  assert.equal(gameStatus(junk, 'CLE', before, before).state, 'unknown');
});

test('postponed: canceled, or still pre game hours after kick-off, never claimed playable', () => {
  const c = gameStatus(week([game('DAL', 'PHI', { canceled: true })]), 'DAL', before, before);
  assert.equal(c.state, 'postponed');
  assert.equal(c.locked, null);
  const late = gameStatus(week(), 'DAL', T0 + POSTPONED_AFTER_MS + 1, T0 + POSTPONED_AFTER_MS);
  assert.equal(late.state, 'postponed');
  assert.equal(late.locked, null);
  assert.equal(gameStatus(week(), 'DAL', T0 + POSTPONED_AFTER_MS - 1, T0).state, 'started');
});

test('rescheduled game: the new kick-off time is used', () => {
  const later = T0 + 24 * HOUR;
  const s = gameStatus(week([game('DAL', 'PHI', { at: later })]), 'DAL', T0 + HOUR, T0 + HOUR);
  assert.equal(s.state, 'upcoming');
  assert.equal(s.kickoff.getTime(), later);
});

test('unknown: no data, wrong shape, no team', () => {
  for (const bad of [null, undefined, {}, 'x', 5, { games: [] }]) assert.equal(gameStatus(bad, 'DAL', before, before).state, 'unknown');
  assert.equal(gameStatus(week(), '', before, before).state, 'unknown');
  assert.equal(gameStatus(week(), null, before, before).state, 'unknown');
  assert.equal(gameStatus(week(), 'DAL', before, before).locked, false);
  assert.equal(gameStatus(null, 'DAL', before).locked, null);
});

test('unknown: missing kick-off, odd status', () => {
  const noTime = game('DAL', 'PHI');
  delete noTime.metadata.date_time; delete noTime.start_time;
  assert.equal(gameStatus(week([noTime]), 'DAL', before, before).state, 'unknown');
  const badTime = game('DAL', 'PHI'); badTime.metadata.date_time = 'soon'; delete badTime.start_time;
  assert.equal(gameStatus(week([badTime]), 'DAL', before, before).state, 'unknown');
  assert.equal(gameStatus(week([game('DAL', 'PHI', { status: 'weather_delay' })]), 'DAL', before, before).state, 'unknown');
  const noStatus = game('DAL', 'PHI'); delete noStatus.status;
  assert.equal(gameStatus(week([noStatus]), 'DAL', before, before).state, 'unknown');
});

test('start_time alone (ms or seconds) is enough when date_time is missing', () => {
  assert.equal(gameStatus(week([game('DAL', 'PHI', { msOnly: true })]), 'DAL', before, before).kickoff.getTime(), T0);
  const sec = game('DAL', 'PHI', { msOnly: true }); sec.start_time = T0 / 1000;
  assert.equal(gameStatus(week([sec]), 'DAL', before, before).kickoff.getTime(), T0);
});

test('stale data about a game still to come is unknown, a kick-off that has passed is still locked', () => {
  const old = before - STALE_AFTER_MS - 1;
  const s = gameStatus(week(), 'DAL', before, old);
  assert.equal(s.state, 'unknown');
  assert.equal(s.locked, null);
  assert.equal(gameStatus(week(), 'DAL', T0 + HOUR, old).locked, true, 'the clock locks him whatever the age of the data');
  assert.equal(gameStatus(week(), 'DAL', before, before - 60 * 1000).state, 'upcoming', 'fresh enough');
  assert.equal(gameStatus(week(), 'DAL', before).state, 'upcoming', 'age not given: not judged');
});

test('labels stay short and unknown stays quiet', () => {
  assert.equal(gameLabel(gameStatus(week(), 'DAL', T0 + 1, T0)), 'Locked');
  assert.equal(gameLabel(gameStatus(week(), 'CLE', before, before)), null, 'no game found stays quiet; the advice carries the warning');
  assert.equal(gameLabel(gameStatus(week([game('DAL', 'PHI', { status: 'complete' })]), 'DAL', T0 + 5 * HOUR, T0)), 'Final');
  assert.equal(gameLabel(gameStatus(null, 'DAL', before)), null);
  assert.match(gameLabel(gameStatus(week(), 'DAL', before, before)), /\d/);
  assert.equal(gameLabel(null), null);
  assert.equal(formatKickoff('nonsense'), '');
});

test('nextLock: earliest upcoming kick-off of a lineup', () => {
  const scores = week([game('DAL', 'PHI', { at: T0 + 3 * HOUR }), game('DEN', 'KC', { at: T0 })]);
  const lock = nextLock([{ name: 'A', team: 'DAL' }, { name: 'B', team: 'DEN' }, { name: 'C', team: 'KC' }, { name: 'D', team: 'CLE' }], scores, before, before);
  assert.equal(lock.at.getTime(), T0);
  assert.deepEqual(lock.players, ['B', 'C']);
  assert.equal(nextLock([{ name: 'A', team: 'DAL' }], scores, T0 + 9 * HOUR, T0), null);
  assert.equal(nextLock([{ name: 'A', team: 'DAL' }], null, before), null);
  assert.equal(nextLock([], scores, before), null);
});

test('gamesRequest: only regular and post season weeks have games', () => {
  assert.deepEqual(gamesRequest({ season_type: 'regular', season: '2026', week: 16, display_week: 17 }), { type: 'regular', season: '2026', week: 17 });
  assert.deepEqual(gamesRequest({ season_type: 'post', season: '2026', week: 1 }), { type: 'post', season: '2026', week: 1 });
  for (const s of [null, {}, { season_type: 'off', season: '2026', week: 1 }, { season_type: 'pre', season: '2026', week: 1 },
    { season_type: 'regular', season: '26', week: 1 }, { season_type: 'regular', season: '2026', week: 0 }]) assert.equal(gamesRequest(s), null);
});

test('a provisional time (flex-schedule, created) is tentative and labelled so', () => {
  for (const sched of ['flex-schedule', 'created']) {
    const s = gameStatus(week([game('DAL', 'PHI', { scheduled: sched })]), 'DAL', before, before);
    assert.equal(s.state, 'upcoming');
    assert.equal(s.tentative, true);
    assert.match(gameLabel(s), /\(tbc\)$/);
  }
  const firm = gameStatus(week(), 'DAL', before, before);
  assert.equal(firm.tentative, false);
  assert.doesNotMatch(gameLabel(firm), /tbc/);
  const lock = nextLock([{ name: 'A', team: 'DAL' }], week([game('DAL', 'PHI', { scheduled: 'flex-schedule' })]), before, before);
  assert.equal(lock.tentative, true);
  assert.equal(nextLock([{ name: 'A', team: 'DAL' }], week(), before, before).tentative, false);
  // a placeholder time that has passed still locks by the clock
  assert.equal(gameStatus(week([game('DAL', 'PHI', { scheduled: 'flex-schedule' })]), 'DAL', T0 + HOUR, T0).locked, true);
});

test('a team listed in two games makes the list ambiguous: unknown', () => {
  const s = gameStatus([...week(), game('DAL', 'NYG')], 'DAL', before, before);
  assert.equal(s.state, 'unknown');
  assert.equal(s.locked, null);
  assert.equal(gameStatus([...week(), game('DAL', 'NYG')], 'PHI', before, before).state, 'upcoming', 'a team listed once is fine');
});

test('gamesRequest: an estimated week (fallback) is not asked for', () => {
  assert.equal(gamesRequest({ season_type: 'regular', season: '2026', week: 16, _fallback: true }), null);
});

// --- the scores list never claims a bye: a list cut short looks exactly like a bye week ---------------------------------

const ALL_TEAMS = ['ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB', 'HOU', 'IND', 'JAX', 'KC',
  'LAC', 'LAR', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB', 'TEN', 'WAS'];
function fullWeek({ byes = [], wk = 10, type = 'regular' } = {}) {
  const playing = ALL_TEAMS.filter((t) => !byes.includes(t));
  const out = [];
  for (let i = 0; i < playing.length; i += 2) out.push({ ...game(playing[i], playing[i + 1]), week: wk, season_type: type });
  return out;
}
// Every team the list does not name, as the clock sees it: none may be "bye", all unknown and not movable.
const missingStates = (scores) => ALL_TEAMS.filter((t) => !scores.some((g) => g?.metadata && (g.metadata.home_team === t || g.metadata.away_team === t)))
  .map((t) => gameStatus(scores, t, before, before));
const neverBye = (scores, why) => {
  const m = missingStates(scores);
  assert.ok(m.length > 0, `${why}: some team is missing`);
  for (const s of m) { assert.equal(s.state, 'unknown', why); assert.equal(s.locked, null, why); assert.notEqual(s.state, 'bye'); }
};

test('no bye from the list: a real bye week, a 14-game week minus one game, a 2-bye week minus one or two games, eight or twelve of sixteen', () => {
  const four = fullWeek({ byes: ['CLE', 'TEN', 'JAX', 'WAS'] }); // 14 games
  const two = fullWeek({ byes: ['CLE', 'TEN'] }); // 15 games
  neverBye(four, 'a real four-bye week');
  neverBye(four.slice(1), '14 games minus one');
  neverBye(two, 'a real two-bye week');
  neverBye(two.slice(1), '2-bye week minus one game');
  neverBye(two.slice(2), '2-bye week minus two games');
  neverBye(two.slice(0, 8), 'eight valid games');
  neverBye(two.slice(0, 12), 'twelve of sixteen');
  neverBye(two.filter((g, i) => i >= 7), 'a whole kick-off window missing');
  neverBye(fullWeek({ byes: ['CLE', 'TEN', 'JAX', 'WAS', 'NYJ', 'LAC'] }), 'six byes');
});

test('no bye from the list in any week or season type, for junk entries, duplicates or unknown teams', () => {
  const base = fullWeek({ byes: ['CLE', 'TEN'] });
  for (const wk of [1, 4, 5, 14, 15, 18]) neverBye(fullWeek({ byes: ['CLE', 'TEN'], wk }), `week ${wk}`);
  neverBye(fullWeek({ byes: ['CLE', 'TEN'], wk: 3, type: 'post' }), 'post-season');
  neverBye([{ ...game('KC', 'BUF'), week: 1, season_type: 'post' }], 'one play-off game');
  neverBye([...base, null, 'x', { metadata: { home_team: 'DAL' } }], 'junk entries');
  neverBye([...base, base[0]], 'a game twice');
  for (const t of ['FA', 'XYZ', 'TBD']) {
    const s = gameStatus(base, t, before, before);
    assert.equal(s.state, 'unknown', t);
    assert.notEqual(s.noGame, true, `${t} is not an NFL team: not even "no game found"`);
  }
});

test('team abbreviations: the list and the app may disagree (JAC/JAX, WSH/WAS, LA/LAR) without making a team look missing', () => {
  const w = fullWeek({ byes: ['CLE', 'TEN'] }).map((g) => {
    const m = { ...g.metadata };
    for (const k of ['home_team', 'away_team']) m[k] = { JAX: 'JAC', WAS: 'WSH', LAR: 'LA' }[m[k]] || m[k];
    return { ...g, metadata: m };
  });
  for (const t of ['JAX', 'JAC', 'WAS', 'WSH', 'LAR', 'LA']) assert.equal(gameStatus(w, t, before, before).state, 'upcoming', t);
});

test('a started game stays locked whatever its metadata status says; a called-off one that has not started is postponed', () => {
  for (const g of [game('DAL', 'PHI', { status: 'in_game', scheduled: 'delayed' }), game('DAL', 'PHI', { started: true, scheduled: 'suspended' }),
    game('DAL', 'PHI', { live: true, scheduled: 'delayed' })]) {
    const s = gameStatus(week([g]), 'DAL', before, before);
    assert.equal(s.state, 'started'); assert.equal(s.locked, true);
  }
  const over = gameStatus(week([game('DAL', 'PHI', { over: true, scheduled: 'suspended' })]), 'DAL', T0 + 5 * HOUR, T0);
  assert.equal(over.locked, true);
  assert.equal(gameStatus(week([game('DAL', 'PHI', { status: 'in_game', canceled: true })]), 'DAL', before, before).locked, null, 'canceled still comes first');
});

test('nextBoundary: the earliest kick-off still ahead, or when the list turns old, never the past', () => {
  const w = week([game('DAL', 'PHI', { at: T0 + 3 * HOUR }), game('SEA', 'SF', { at: T0 + 8 * HOUR })]);
  assert.equal(nextBoundary(w, T0 - HOUR, T0 - HOUR), T0, 'the early games');
  assert.equal(nextBoundary(w, T0 - 2 * HOUR, T0 - 2 * HOUR), T0 - 1.5 * HOUR, 'first the moment their inactive players are due, 90 minutes before');
  assert.equal(nextBoundary(w, T0 + HOUR, T0 + HOUR), T0 + 1.5 * HOUR, 'after the early games: the inactive players of the next ones');
  assert.equal(nextBoundary(w, T0 + 2 * HOUR, T0 + 2 * HOUR), T0 + 3 * HOUR, 'and then their kick-off');
  assert.equal(nextBoundary(w, T0 + 4 * HOUR, T0 + 4 * HOUR), T0 + 4 * HOUR + 1, 'the 4 h mark of the early games, when "started by the clock" turns postponed');
  assert.equal(nextBoundary(w, T0 + 5 * HOUR, T0 + 5 * HOUR), T0 + 6.5 * HOUR, 'the inactive players of the late game');
  assert.equal(nextBoundary(w, T0 + 6.6 * HOUR, T0 + 6.6 * HOUR), T0 + 7 * HOUR + 1, 'then the 4 h mark of the DAL game');
  assert.equal(nextBoundary(w, T0 + 13 * HOUR, T0 + 13 * HOUR), null, 'everything has kicked off and been judged');
  assert.equal(nextBoundary(w, T0 - HOUR, T0 - 6.5 * HOUR), T0 - HOUR / 2 + 1, 'the list turns old (6 hours) before the kick-off')
  assert.equal(nextBoundary(null, T0), null);
  assert.equal(nextBoundary([], T0), null);
  const c = week([game('DAL', 'PHI', { canceled: true, at: T0 - 5 * HOUR }), game('SEA', 'SF', { status: 'complete', at: T0 - 6 * HOUR })]);
  assert.equal(nextBoundary(c, T0 - 10 * HOUR), T0 - 1.5 * HOUR, 'a canceled or finished game is not a boundary');
});

test('gamesExpected: games are due in the regular season and play-offs, also when the week is only estimated', () => {
  assert.equal(gamesExpected({ season_type: 'regular', _fallback: true }), true);
  assert.equal(gamesExpected({ season_type: 'post' }), true);
  for (const t of ['off', 'pre', undefined]) assert.equal(gamesExpected({ season_type: t }), false);
  assert.equal(gamesExpected(null), false);
});

test('postponed: the feed naming the game as postponed, suspended or delayed in its metadata is never trusted as upcoming', () => {
  for (const scheduled of ['postponed', 'Suspended', 'delayed', 'cancelled', 'rescheduled']) {
    const s = gameStatus(week([game('DAL', 'PHI', { scheduled })]), 'DAL', before, before);
    assert.equal(s.state, 'postponed', scheduled);
    assert.equal(s.locked, null);
  }
});

test('nextCheck: no clock out of season, a retry in a minute for a failed or old list, otherwise the next boundary', () => {
  assert.equal(nextCheck(undefined, T0), null);
  resetRetries();
  assert.equal(nextCheck(null, T0), T0 + RETRY_MS, 'the first fetch failed');
  assert.equal(nextCheck(week(), T0 - HOUR, T0 - HOUR), T0);
  const old = T0 - 8 * HOUR;
  resetRetries();
  assert.equal(nextCheck(week(), T0 - HOUR, old), T0 - HOUR + RETRY_MS, 'a list older than 6 h with games still to come');
  assert.equal(nextCheck(week(), T0 + 20 * HOUR, old), null, 'an old list but nothing left to settle: no retry loop');
});

// What the screens do on a persistent failure: wait for the due time, ask, note the failure. Count the asks in 30 simulated minutes.
function asks(minutes, { key = 'regular/2026/16', good = () => false, step = () => {} } = {}) {
  resetRetries();
  let now = T0, n = 0;
  const end = T0 + minutes * 60 * 1000;
  for (let guard = 0; guard < 500; guard++) {
    const due = nextCheck(null, now, null, key);
    if (due == null || due > end) break;
    now = Math.max(now, due); n++; step(now);
    noteFetch(key, good(now) ? { games: [1], fetchedAt: now } : null, now);
    if (good(now)) break;
  }
  return { n, now };
}

test('retry backs off: 1, 2, 4, 8, then 15 minutes at most, so a persistent failure asks only a handful of times in half an hour', () => {
  const r = asks(30);
  assert.ok(r.n >= 4 && r.n <= 6, `asks in 30 minutes: ${r.n}`);
  resetRetries();
  const gaps = []; let now = T0, last = T0;
  for (let i = 0; i < 8; i++) { const due = nextCheck(null, now, null, 'k'); now = due; gaps.push((due - last) / RETRY_MS); last = due; noteFetch('k', null, now); }
  assert.deepEqual(gaps, [1, 2, 4, 8, 15, 15, 15, 15]);
  assert.equal(RETRY_MAX_MS, 15 * RETRY_MS);
});

test('a good list resets the backoff, and an empty or old answer counts as a failure', () => {
  resetRetries();
  let now = T0;
  for (let i = 0; i < 3; i++) { now = nextCheck(null, now, null, 'k'); noteFetch('k', null, now); }
  assert.equal(nextCheck(null, now, null, 'k') - now, 8 * RETRY_MS);
  noteFetch('k', { games: week(), fetchedAt: now }, now);
  assert.equal(nextCheck(null, now, null, 'k') - now, RETRY_MS, 'back to a minute');
  for (const bad of [{ games: [], fetchedAt: now }, { games: week(), fetchedAt: now - 10 * 60 * 1000 }, { games: 'x', fetchedAt: now }]) {
    resetRetries(); noteFetch('k', bad, now);
    assert.equal(nextCheck(null, now, null, 'k') - now, 2 * RETRY_MS, 'one failure noted: the next gap is doubled');
  }
});

test('the backoff is shared per request, and nothing is retried while the page is hidden', () => {
  resetRetries();
  noteFetch('a', null, T0); noteFetch('a', null, T0);
  assert.equal(nextCheck(null, T0, null, 'a') - T0, 4 * RETRY_MS);
  assert.equal(nextCheck(null, T0, null, 'b') - T0, RETRY_MS, 'another week has its own state');
  assert.equal(requestKey({ type: 'regular', season: '2026', week: 16 }), 'regular/2026/16');
  const was = globalThis.document;
  globalThis.document = { hidden: true, visibilityState: 'hidden' };
  try {
    assert.equal(nextCheck(null, T0, null, 'a'), null, 'hidden: no retry');
    assert.equal(nextCheck(week(), T0 - HOUR, T0 - HOUR, 'a'), T0, 'but a kick-off boundary is still waited for');
  } finally { globalThis.document = was; }
});
