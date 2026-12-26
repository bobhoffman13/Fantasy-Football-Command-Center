// Kick-off clock: every state, and "unknown" for anything the feed does not say clearly.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { gameStatus, gameLabel, nextLock, nextBoundary, gamesRequest, gamesExpected, formatKickoff, POSTPONED_AFTER_MS, STALE_AFTER_MS } from '../js/lib/gameclock.js';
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

// --- a bye is claimed only when the list is plausibly the whole week ---------------------------------------------------

const ALL_TEAMS = ['ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB', 'HOU', 'IND', 'JAX', 'KC',
  'LAC', 'LAR', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB', 'TEN', 'WAS'];
// A whole week invented from the 32 teams: `byes` of them do not play. Games are stamped with the given week.
function fullWeek({ byes = [], wk = 10, type = 'regular' } = {}) {
  const playing = ALL_TEAMS.filter((t) => !byes.includes(t));
  const out = [];
  for (let i = 0; i < playing.length; i += 2) out.push({ ...game(playing[i], playing[i + 1]), week: wk, season_type: type });
  return out;
}
const isBye = (scores, t = 'CLE') => gameStatus(scores, t, before, before).state === 'bye';

test('bye: a whole week with 2, 4 or 6 byes proves the bye, and the six-bye maximum is allowed', () => {
  for (const byes of [['CLE', 'TEN'], ['CLE', 'TEN', 'JAX', 'WAS'], ['CLE', 'TEN', 'JAX', 'WAS', 'NYJ', 'LAC']]) {
    const w = fullWeek({ byes });
    assert.equal(isBye(w), true, `${byes.length} byes`);
    assert.equal(gameStatus(w, 'DAL', before, before).state, 'upcoming', 'a team that plays is not a bye');
  }
  for (const wk of [5, 14]) assert.equal(isBye(fullWeek({ byes: ['CLE', 'TEN'], wk })), true, `week ${wk}`);
});

test('bye: eight valid games of a larger schedule, or twelve of sixteen, prove nothing', () => {
  const w = fullWeek({ byes: ['CLE', 'TEN', 'JAX', 'WAS'] }); // 14 games
  assert.equal(isBye(w.slice(0, 8)), false, 'eight games');
  assert.equal(gameStatus(w.slice(0, 8), 'CLE', before, before).state, 'unknown');
  assert.equal(isBye(fullWeek({ byes: ['CLE', 'TEN', 'JAX', 'WAS', 'NYJ', 'LAC'] }).slice(0, 12)), false, 'twelve of sixteen');
  assert.equal(isBye(w.slice(0, 12)), false, 'ten missing teams');
  assert.equal(isBye(w.slice(0, 11)), false, 'an odd game count leaves no sensible number of byes');
});

test('bye: a whole kick-off window missing from the list is not a bye week', () => {
  const w = fullWeek({ byes: ['CLE', 'TEN'] }); // 15 games
  const noEarlyWindow = w.filter((g, i) => i >= 7); // seven early games gone: 16 missing teams
  assert.equal(isBye(noEarlyWindow), false);
  assert.equal(gameStatus(noEarlyWindow, 'ARI', before, before).state, 'unknown', 'ARI played in the missing window')
  assert.equal(isBye(w.filter((g, i) => i >= 3)), false, 'three games gone: eight missing teams');
});

test('bye: an odd or oversized number of missing teams, junk entries, duplicates and unknown teams all give unknown', () => {
  const base = fullWeek({ byes: ['CLE', 'TEN', 'JAX', 'WAS'] });
  assert.equal(isBye(base), true, 'the control: this list is trusted');
  assert.equal(isBye(fullWeek({ byes: ['CLE', 'TEN', 'JAX', 'WAS', 'NYJ', 'LAC', 'DEN', 'KC'] })), false, 'eight byes never happen');
  assert.equal(isBye([...base, null]), false, 'a null entry');
  assert.equal(isBye([...base, { metadata: { home_team: 'DAL' } }]), false, 'a game with one team');
  assert.equal(isBye([...base, 'x']), false);
  assert.equal(isBye([...base, base[0]]), false, 'the same game twice');
  assert.equal(isBye(base.map((g, i) => (i === 0 ? { ...g, metadata: { ...g.metadata, away_team: base[1].metadata.home_team } } : g))), false, 'a team in two games');
  assert.equal(isBye(base.map((g, i) => (i === 0 ? { ...g, metadata: { ...g.metadata, away_team: 'ZZZ' } } : g))), false, 'a team nobody knows');
  assert.equal(isBye(base.map((g, i) => (i === 0 ? { ...g, metadata: { ...g.metadata, away_team: g.metadata.home_team } } : g))), false, 'a team against itself');
  assert.equal(isBye(base.map((g, i) => (i === 0 ? { ...g, week: 11 } : g))), false, 'games of two different weeks');
  assert.equal(isBye(base.map(({ week: _w, ...g }) => g)), false, 'no week on the games');
});

test('bye: only in weeks that can have byes; elsewhere a missing team is unknown, never a bye', () => {
  const byes = ['CLE', 'TEN'];
  for (const wk of [1, 2, 3, 4, 15, 16, 17, 18]) assert.equal(isBye(fullWeek({ byes, wk })), false, `week ${wk}`);
  assert.equal(gameStatus(fullWeek({ byes, wk: 18 }), 'CLE', before, before).state, 'unknown');
  for (const wk of [1, 2, 3, 4, 10, 18]) assert.equal(isBye(fullWeek({ byes, wk, type: 'post' })), false, `post-season ${wk}`);
  // the post-season list of one game: the team that is out is not "on bye"
  assert.equal(isBye([{ ...game('KC', 'BUF'), week: 1, season_type: 'post' }]), false);
});

test('bye: a team that is not an NFL team (free agent, unknown) is never on bye', () => {
  const w = fullWeek({ byes: ['CLE', 'TEN'] });
  for (const t of ['FA', 'XYZ', 'TBD']) assert.equal(gameStatus(w, t, before, before).state, 'unknown', t);
});

test('team abbreviations: the list and the app may disagree (JAC/JAX, WSH/WAS, LA/LAR) without making a team look missing', () => {
  const w = fullWeek({ byes: ['CLE', 'TEN'] }).map((g) => {
    const m = { ...g.metadata };
    for (const k of ['home_team', 'away_team']) m[k] = { JAX: 'JAC', WAS: 'WSH', LAR: 'LA' }[m[k]] || m[k];
    return { ...g, metadata: m };
  });
  for (const t of ['JAX', 'JAC', 'WAS', 'WSH', 'LAR', 'LA']) assert.equal(gameStatus(w, t, before, before).state, 'upcoming', t);
  assert.equal(isBye(w), true, 'and the list still proves the real bye');
});

test('bye: a list that shrinks to a real bye is still handled the way real Sleeper lists are shaped (a legitimate week 10 sample)', () => {
  // Real week-17 shapes have all 16 games; the same shape minus two games, restamped as week 10, is a bye week of four teams.
  const w = fullWeek({ byes: [] }).slice(2).map((g) => ({ ...g, week: 10 }));
  assert.equal(w.length, 14);
  const gone = ALL_TEAMS.filter((t) => !w.some((g) => g.metadata.home_team === t || g.metadata.away_team === t));
  assert.equal(gone.length, 4);
  assert.equal(isBye(w, gone[0]), true);
});

test('nextBoundary: the earliest kick-off still ahead, or when the list turns old, never the past', () => {
  const w = week([game('DAL', 'PHI', { at: T0 + 3 * HOUR }), game('SEA', 'SF', { at: T0 + 8 * HOUR })]);
  assert.equal(nextBoundary(w, T0 - HOUR, T0 - HOUR), T0, 'the early games');
  assert.equal(nextBoundary(w, T0 + HOUR, T0 + HOUR), T0 + 3 * HOUR, 'the next one after the early games');
  assert.equal(nextBoundary(w, T0 + 4 * HOUR, T0 + 4 * HOUR), T0 + 8 * HOUR);
  assert.equal(nextBoundary(w, T0 + 9 * HOUR, T0 + 9 * HOUR), null, 'everything has kicked off');
  assert.equal(nextBoundary(w, T0 - HOUR, T0 - 6.5 * HOUR), T0 - HOUR / 2 + 1, 'the list turns old (6 hours) before the kick-off')
  assert.equal(nextBoundary(null, T0), null);
  assert.equal(nextBoundary([], T0), null);
  const c = week([game('DAL', 'PHI', { canceled: true, at: T0 - 5 * HOUR }), game('SEA', 'SF', { status: 'complete', at: T0 - 6 * HOUR })]);
  assert.equal(nextBoundary(c, T0 - 10 * HOUR), T0, 'a canceled or finished game is not a boundary');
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
