// Kick-off clock: every state, and "unknown" for anything the feed does not say clearly.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { gameStatus, gameLabel, nextLock, gamesRequest, formatKickoff, POSTPONED_AFTER_MS, STALE_AFTER_MS } from '../js/lib/gameclock.js';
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

test('bye: team absent from a full list, and can be moved freely', () => {
  const s = gameStatus(week(), 'CLE', before, before);
  assert.equal(s.state, 'bye');
  assert.equal(s.locked, false);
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
  assert.equal(gameLabel(gameStatus(week(), 'CLE', before, before)), 'Bye');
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
