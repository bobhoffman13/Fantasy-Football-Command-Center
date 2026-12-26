// Start/sit advice against the kick-off clock: never a move Sleeper would refuse.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { recommendActions } from '../js/lib/actionplan.js';
import { game, week, T0, HOUR } from './helpers/games.mjs';

const REG = { season_type: 'regular', display_week: 5 };
const P = (id, pos, rank, team, extra = {}) => ({
  playerId: id, name: id, positions: [pos], rank, team, startable: true, questionable: false,
  lifetimeValue: null, lifetimeValueChange: null, consensus: null, consensusValueAdj: null, age: null, injuryStatus: null, ...extra,
});
const league = (roster_positions) => ({ roster_positions, settings: { playoff_teams: 6 } });
const NOW = T0 - 2 * HOUR; // two hours before the early games
// rb2 (DAL) is the weak starter, rb3 (DEN) the better bench back. Teams are set per test.
function run({ scores, teams = {}, positions = ['QB', 'RB', 'RB', 'BN'], starters = ['qb1', 'rb1', 'rb2'], extra = [], freeAgents = [], now = NOW, scoresAt = NOW } = {}) {
  const t = { qb1: 'DAL', rb1: 'DAL', rb2: 'DAL', rb3: 'DAL', ...teams };
  return recommendActions({
    league: league(positions), myRoster: { starters }, nflState: REG,
    myPlayers: [P('qb1', 'QB', 10, t.qb1), P('rb1', 'RB', 5, t.rb1), P('rb2', 'RB', 200, t.rb2), P('rb3', 'RB', 20, t.rb3), ...extra],
    freeAgents, scores, scoresAt, now,
  });
}
const swap = (res) => res.actions.find((a) => a.key === 'lineup:rb2>rb3');
const notice = (res) => res.actions.find((a) => a.key.startsWith('locked:'));

test('without scores at all the plan behaves as before', () => {
  const a = swap(run({}));
  assert.ok(a);
  assert.equal(a.deadline, undefined);
  assert.doesNotMatch(a.detail, /Kick-off|before/);
});

test('both unlocked: the swap stays, with a deadline at the first kick-off', () => {
  const a = swap(run({ scores: week() }));
  assert.ok(a);
  assert.equal(a.must, swap(run({})).must, 'the clock changes nothing else');
  assert.equal(a.deadline, T0);
  assert.match(a.detail, /Make the change before \w{3} /);
});

test('late swap: the bench player plays later, the starter locks first, and it says so', () => {
  const scores = week([game('DAL', 'PHI', { at: T0 }), game('SEA', 'SF', { at: T0 + 8 * HOUR })]);
  const a = swap(run({ scores, teams: { rb3: 'SEA', rb1: 'DAL', rb2: 'DAL' } }));
  assert.ok(a);
  assert.equal(a.deadline, T0, 'the earlier of the two kick-offs');
  assert.ok(a.why.some((w) => /Late swap: rb3 plays after rb2/.test(w)));
});

test('a starter whose game has started is not swapped out, and it is said once', () => {
  const scores = week([game('DAL', 'PHI', { status: 'in_game', started: true, live: true })]);
  const res = run({ scores, teams: { rb3: 'DEN' } });
  assert.equal(swap(res), undefined);
  assert.equal(res.actions.filter((a) => a.key.startsWith('lineup:')).length, 0);
  assert.match(notice(res).detail, /rb2's game has started: locked/);
});

test('a locked starter is locked by the clock too, even if the feed still says pre game', () => {
  const res = run({ scores: week(), now: T0 + 60 * 1000, scoresAt: T0 - HOUR });
  assert.equal(swap(res), undefined);
  assert.ok(notice(res));
});

test('a locked bench player is not suggested', () => {
  const scores = week([game('DEN', 'KC', { status: 'complete', over: true })]);
  const res = run({ scores, teams: { rb3: 'DEN', rb2: 'DAL' }, now: T0 + 6 * HOUR, scoresAt: T0 + 6 * HOUR });
  assert.equal(swap(res), undefined);
  assert.match(notice(res).title, /rb3/);
});

test('both locked: one notice naming both', () => {
  const res = run({ scores: week(), now: T0 + HOUR, scoresAt: T0 });
  assert.equal(res.actions.filter((a) => a.key.startsWith('locked:')).length, 1);
});

test('unknown kick-off data (fetch failed): the swap stays but is not a must, with a warning', () => {
  const a = swap(run({ scores: null }));
  assert.ok(a);
  assert.equal(a.must, false);
  assert.match(a.detail, /Kick-off times unavailable: check Sleeper before changing/);
  assert.ok(a.why.some((w) => /Kick-off times unavailable/.test(w)));
});

test('unknown kick-offs take away the insisting, not the place in the plan', () => {
  const a = swap(run({ scores: null, positions: ['QB', 'RB', 'RB', 'BN'] }));
  const idle = recommendActions({
    league: league(['QB', 'RB', 'BN']), nflState: REG, scores: null, now: NOW, myRoster: { starters: ['qb1', 'rb1'] },
    myPlayers: [P('qb1', 'QB', 10, 'DAL'), P('rb1', 'RB', 5, 'DAL', { startable: false, reason: 'Out' }), P('rb2', 'RB', 40, 'DEN')],
  }).actions.find((x) => x.key === 'lineup:rb1>rb2');
  assert.equal(idle.must, false);
  assert.equal(idle.rankAsMust, true);
  assert.ok(idle.score >= 1, 'still ranked as a must');
  assert.equal(a.rankAsMust, false);
});

test('one player with no game in a short list is enough to warn, in words that name him', () => {
  const a = swap(run({ scores: [game('DAL', 'PHI')] , teams: { rb3: 'CLE' } }));
  assert.equal(a.must, false);
  assert.match(a.detail, /No game found for rb3 this week \(bye\?\): check Sleeper/);
});

test('postponed game: warned, never presented as certain', () => {
  const scores = week([game('DAL', 'PHI', { canceled: true })]);
  const a = swap(run({ scores }));
  assert.equal(a.must, false);
  assert.match(a.detail, /looks postponed or delayed/);
});

test('stale game data about games still to come: warned', () => {
  const a = swap(run({ scores: week(), scoresAt: NOW - 24 * HOUR }));
  assert.equal(a.must, false);
  assert.match(a.detail, /Kick-off times unavailable/);
});

test('no warning noise when nothing is suggested', () => {
  const res = run({ scores: null, starters: ['qb1', 'rb1', 'rb3'] });
  assert.deepEqual(res.actions.filter((a) => a.key.startsWith('lineup:') || a.key.startsWith('locked:')), []);
});

test('a team missing from the list is never a bye by itself: unknown, warned, not a must', () => {
  const a = swap(run({ scores: week(), teams: { rb2: 'CLE', rb3: 'DAL' } }));
  assert.ok(a);
  assert.equal(a.must, false);
  assert.match(a.detail, /No game found for rb2 this week \(bye\?\): check Sleeper before changing/);
});

// A bye the user's own weekly file shows (no row for his team, none for him): the plan names him and insists, exactly as before the clock.
const TEAMS28 = ['ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'DAL', 'DEN', 'DET', 'GB', 'HOU', 'IND', 'KC', 'LAC', 'LAR', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB']; // every team but CLE, JAX, TEN, WAS
function byeRun(scores, { teams = TEAMS28 } = {}) {
  const row = (team) => ({ pos: 'RB', proj: 10, team });
  const W = { week: 5, rows: teams.map(row), byPlayerId: new Map([['rb1', { pos: 'RB', proj: 12, team: 'DAL' }], ['rb3', { pos: 'RB', proj: 11, team: 'DEN' }], ['qb1', { pos: 'QB', proj: 20, team: 'DAL' }]]) };
  return recommendActions({
    league: league(['QB', 'RB', 'RB', 'BN']), myRoster: { starters: ['qb1', 'rb1', 'rb2'] }, nflState: REG, weekly: W, lineupWeek: 5,
    myPlayers: [P('qb1', 'QB', 10, 'DAL', { weekly: { pos: 'QB', proj: 20 } }), P('rb1', 'RB', 5, 'DAL', { weekly: { pos: 'RB', proj: 12 } }),
      P('rb2', 'RB', 20, 'CLE'), P('rb3', 'RB', 25, 'DEN', { weekly: { pos: 'RB', proj: 11 } })],
    scores, scoresAt: NOW, now: NOW,
  });
}
const byeSwap = (res) => res.actions.find((a) => a.key === 'lineup:rb2>rb3');

test('a small top-N weekly file proves no bye: the missing team is unknown, warned, and not a must', () => {
  const a = byeSwap(byeRun(week(), { teams: ['DAL', 'DEN', 'KC', 'BUF', 'SEA'] }));
  assert.ok(a);
  assert.equal(a.must, false);
  assert.match(a.detail, /No game found for rb2 this week \(bye\?\)/);
  const started = byeSwap(byeRun([game('DAL', 'PHI', { started: true }), game('DEN', 'KC')], { teams: ['DAL', 'DEN'] }));
  assert.equal(started?.must ?? false, false, 'a game missing from the list while others started: never insisted on');
});

test('a starter on bye per the weekly file is still named and insisted on, with or without a scores list (as before the clock)', () => {
  const base = byeSwap(byeRun(undefined));
  assert.ok(base, 'the baseline (no clock) names the bye starter');
  assert.equal(base.must, true);
  const twoByes = week().filter((g) => !['LV', 'LAC', 'BAL', 'NYG'].includes(g.metadata.home_team)); // some games missing too
  for (const scores of [week(), week().slice(0, 13), twoByes, [game('DAL', 'PHI'), game('DEN', 'KC')]]) {
    const a = byeSwap(byeRun(scores));
    assert.ok(a, 'the bye starter is still replaced');
    assert.equal(a.must, base.must, `and still a must: ${a.detail}`);
    assert.doesNotMatch(a.detail, /No game found for rb2|Kick-off times unavailable/, 'without a warning about him');
  }
});

test('FLEX takes only an eligible position: a QB cannot go into the FLEX of a flex-only league', () => {
  // qb2 is the best player on the bench, but the slot he would take (rb2's FLEX) does not accept a QB.
  const res = recommendActions({
    league: league(['QB', 'RB', 'FLEX', 'BN']), nflState: REG, scores: week(), scoresAt: NOW, now: NOW,
    myRoster: { starters: ['qb1', 'rb1', 'rb2'] },
    myPlayers: [P('qb1', 'QB', 50, 'DAL'), P('rb1', 'RB', 5, 'DAL'), P('rb2', 'RB', 200, 'DAL'), P('qb2', 'QB', 1, 'DAL')],
  });
  assert.equal(res.actions.some((a) => /qb2/.test(a.title) && /FLEX/.test(a.title)), false);
  const a = res.actions.find((x) => x.key === 'lineup:qb1>qb2');
  if (a) assert.equal(a.must && /FLEX/.test(a.detail), false);
});

test('FLEX accepts an eligible bench player', () => {
  const res = recommendActions({
    league: league(['QB', 'RB', 'FLEX', 'BN']), nflState: REG, scores: week(), scoresAt: NOW, now: NOW,
    myRoster: { starters: ['qb1', 'rb1', 'wr1'] },
    myPlayers: [P('qb1', 'QB', 10, 'DAL'), P('rb1', 'RB', 5, 'DAL'), P('wr1', 'WR', 200, 'DAL'), P('te1', 'TE', 30, 'DEN')],
  });
  const a = res.actions.find((x) => x.key === 'lineup:wr1>te1');
  assert.ok(a, res.actions.map((x) => x.key).join());
  assert.equal(a.deadline, T0);
});

test('a slot that does not take the incoming player makes it a warned chain, not a sure move', () => {
  // Starter order is [RB, FLEX]: the optimiser puts wr2 in FLEX and moves wr1... construct a direct mismatch:
  const res = recommendActions({
    league: league(['QB', 'RB', 'BN']), nflState: REG, scores: week(), scoresAt: NOW, now: NOW,
    myRoster: { starters: ['qb1', 'rb1'] },
    myPlayers: [P('qb1', 'QB', 10, 'DAL'), P('rb1', 'RB', 5, 'DAL'), P('rb2', 'RB', 1, 'DAL')],
  });
  const a = res.actions.find((x) => x.key === 'lineup:rb1>rb2');
  assert.ok(a);
  assert.equal(a.must === true && a.deadline == null, false);
});

test('an empty starting slot whose only candidate has locked is not suggested as fillable', () => {
  const league1 = league(['QB', 'RB', 'TE', 'BN']);
  const base = {
    league: league1, nflState: REG, myRoster: { starters: ['qb1', 'rb1'] },
    myPlayers: [P('qb1', 'QB', 10, 'DAL'), P('rb1', 'RB', 5, 'DAL')],
  };
  const fa = (team) => [P('te9', 'TE', 40, team)];
  const open = recommendActions({ ...base, scores: week(), scoresAt: NOW, now: NOW, freeAgents: fa('DEN') });
  assert.ok(open.actions.some((a) => a.key === 'slot:TE'), 'an unlocked free agent can fill it');
  const shut = recommendActions({ ...base, scores: week(), scoresAt: T0, now: T0 + HOUR, freeAgents: fa('DEN') });
  assert.equal(shut.actions.some((a) => a.key === 'slot:TE'), false);
  const off = recommendActions({ ...base, freeAgents: fa('DEN') });
  assert.ok(off.actions.some((a) => a.key === 'slot:TE'), 'clock off: as before');
});

test('an empty slot is still reported when the data is unknown', () => {
  const res = recommendActions({
    league: league(['QB', 'RB', 'TE', 'BN']), nflState: REG, scores: null, now: NOW,
    myRoster: { starters: ['qb1', 'rb1'] }, myPlayers: [P('qb1', 'QB', 10, 'DAL'), P('rb1', 'RB', 5, 'DAL')],
    freeAgents: [P('te9', 'TE', 40, 'DEN')],
  });
  assert.ok(res.actions.some((a) => a.key === 'slot:TE'));
});

test('an injured starter whose game has started cannot be replaced: no fill suggestion, named once', () => {
  const scores = week([game('DAL', 'PHI', { started: true })]);
  const res = recommendActions({
    league: league(['QB', 'RB', 'BN']), nflState: REG, scores, scoresAt: NOW, now: NOW,
    myRoster: { starters: ['qb1', 'rb1'] },
    myPlayers: [P('qb1', 'QB', 10, 'DEN'), P('rb1', 'RB', 5, 'DAL', { startable: false, reason: 'Out' })],
  });
  assert.equal(res.actions.some((a) => a.key.startsWith('slot:RB')), false);
  assert.match(notice(res).detail, /rb1/);
});

test('an empty slot filled by a bench player who has not locked: kept, with a deadline', () => {
  const res = recommendActions({
    league: league(['QB', 'RB', 'RB', 'BN']), nflState: REG, scores: week(), scoresAt: NOW, now: NOW,
    myRoster: { starters: ['qb1', 'rb1', null] },
    myPlayers: [P('qb1', 'QB', 10, 'DAL'), P('rb1', 'RB', 5, 'DAL'), P('rb3', 'RB', 20, 'DEN')],
  });
  const a = res.actions.find((x) => x.key.startsWith('lineup:empty>rb3'));
  assert.ok(a, res.actions.map((x) => x.key).join());
  assert.equal(a.deadline, T0);
  const locked = recommendActions({
    league: league(['QB', 'RB', 'RB', 'BN']), nflState: REG, scores: week(), scoresAt: T0, now: T0 + HOUR,
    myRoster: { starters: ['qb1', 'rb1', null] },
    myPlayers: [P('qb1', 'QB', 10, 'DAL'), P('rb1', 'RB', 5, 'DAL'), P('rb3', 'RB', 20, 'DEN')],
  });
  assert.equal(locked.actions.some((x) => x.key.startsWith('lineup:empty>')), false);
});

// --- free agents, alternatives, chains ---------------------------------------------------

const faRun = (scores, faTeam, now = NOW, scoresAt = NOW) => recommendActions({
  league: league(['QB', 'RB', 'BN']), nflState: REG, scores, scoresAt, now,
  myRoster: { starters: ['qb1', 'rb1'] },
  myPlayers: [P('qb1', 'QB', 10, 'DAL'), P('rb1', 'RB', 300, 'DAL')],
  freeAgents: [P('rbfa', 'RB', 20, faTeam)],
});

test('a free agent whose game has started is not suggested', () => {
  assert.ok(faRun(week(), 'DEN').actions.some((a) => a.key === 'fa:rbfa'), 'unlocked: suggested');
  assert.equal(faRun(week(), 'DEN', T0 + HOUR, T0).actions.some((a) => a.key === 'fa:rbfa'), false);
  assert.ok(faRun(undefined, 'DEN', T0 + HOUR).actions.some((a) => a.key === 'fa:rbfa'), 'clock off: as before');
});

test('a free agent with unknown kick-off: kept, not a must, with the warning', () => {
  const a = faRun(null, 'DEN').actions.find((x) => x.key === 'fa:rbfa');
  assert.ok(a);
  assert.equal(a.must, false);
  assert.match(a.detail, /Kick-off times unavailable: check Sleeper before changing/);
});

test('the best bench player is locked: the best unlocked eligible one is offered instead', () => {
  // rb3 (best, DEN) has played; rb4 (DEN is over, KC not yet... use SEA) is next best and can still start.
  const scores = week([game('DEN', 'KC', { status: 'complete', over: true }), game('SEA', 'SF', { at: T0 + 20 * HOUR })]);
  const res = run({
    scores, teams: { rb3: 'DEN', rb2: 'DAL' }, now: T0 + 6 * HOUR, scoresAt: T0 + 6 * HOUR,
    extra: [P('rb4', 'RB', 60, 'SEA')],
  });
  assert.equal(swap(res), undefined, 'not the locked one');
  assert.ok(res.actions.some((a) => a.key === 'lineup:rb2>rb4' || a.key === 'lineup:rb1>rb4'), res.actions.map((a) => a.key).join());
});

test('a chain never moves a locked player: the locked one stays and the move is a legal single swap', () => {
  // RB slot holds rbA (locked), FLEX holds wr (not). Bench rbB is best: unconstrained, rbA would slide into FLEX.
  const scores = week([game('DEN', 'KC', { started: true })]);
  const res = recommendActions({
    league: league(['RB', 'FLEX', 'BN']), nflState: REG, scores, scoresAt: NOW, now: NOW,
    myRoster: { starters: ['rbA', 'wr'] },
    myPlayers: [P('rbA', 'RB', 10, 'DEN'), P('wr', 'WR', 50, 'DAL'), P('rbB', 'RB', 5, 'SEA'), P('wrC', 'WR', 30, 'SEA')],
  });
  const keys = res.actions.map((a) => a.key);
  assert.ok(keys.includes('lineup:wr>rbB'), keys.join());
  assert.equal(keys.some((k) => /rbA/.test(k) && k.startsWith('lineup:')), false);
});

test('a locked starter is not the incumbent a free-agent add is measured against', () => {
  const mkRun = (now, scoresAt) => recommendActions({
    league: league(['QB', 'RB', 'BN']), nflState: REG, scores: week([game('SEA', 'SF', { at: T0 + 20 * HOUR })]), scoresAt, now,
    myRoster: { starters: ['qb1', 'rb1'] },
    myPlayers: [P('qb1', 'QB', 10, 'DAL'), P('rb1', 'RB', 300, 'DEN')],
    freeAgents: [P('rbfa', 'RB', 20, 'SEA')],
  });
  assert.ok(mkRun(NOW, NOW).actions.some((a) => a.key === 'fa:rbfa'), 'unlocked starter: the add helps');
  assert.equal(mkRun(T0 + HOUR, T0).actions.some((a) => a.key === 'fa:rbfa'), false, 'rb1 has locked: nobody can take his place this week');
});

test('a provisional kick-off gives no firm deadline', () => {
  const scores = week([game('DAL', 'PHI', { scheduled: 'flex-schedule' })]);
  const a = swap(run({ scores }));
  assert.ok(a);
  assert.equal(a.deadline, undefined);
  assert.match(a.detail, /not final yet/);
  assert.doesNotMatch(a.detail, /Make the change before/);
});

test('"Move X to IR" says so when his game has started', () => {
  const mk = (now) => recommendActions({
    league: { roster_positions: ['QB', 'RB', 'BN'], settings: { playoff_teams: 6, reserve_slots: 1 } }, nflState: REG, scores: week(), scoresAt: NOW, now,
    myRoster: { starters: ['qb1', 'rb1'], reserve: [] },
    myPlayers: [P('qb1', 'QB', 10, 'DAL'), P('rb1', 'RB', 5, 'DEN'), P('hurt', 'WR', 90, 'DAL', { injuryStatus: 'Out', startable: false })],
  }).actions.find((x) => x.key === 'ir:hurt');
  assert.ok(mk(NOW));
  assert.doesNotMatch(mk(NOW).detail, /refuse/);
  assert.match(mk(T0 + HOUR).detail, /Sleeper may refuse the move/);
});
