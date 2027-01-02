// Pickups, the slots nobody can fill and who has to go: the cases an independent review found, each with one small invented league.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leagueAdvice, adviceContext } from '../js/lib/advice.js';
import { recommendActions } from '../js/lib/actionplan.js';
import { acrossLeagues } from '../js/lib/acrossleagues.js';
import { pickupText, costText, holeText, groupRowLines, groupTitle, ifOutTitle, swapReason } from '../js/lib/advicetext.js';
import { game, T0, HOUR } from './helpers/games.mjs';

const TEAMS = [['ATL', 'TB'], ['BUF', 'NE'], ['DAL', 'PHI'], ['DEN', 'KC'], ['GB', 'CHI']];
const P = (id, pos, rank, proj, extra = {}) => ({ playerId: id, name: id, positions: [pos], team: 'BUF', rank, startable: true, questionable: false, reason: '', onBye: false, age: 24,
  weekly: proj == null ? null : { proj, pos, team: extra.team || 'BUF' }, ...extra });
const out = { startable: false, injuryStatus: 'Out', reason: 'Out' }, bye = { startable: false, onBye: true, reason: 'On bye', team: 'CLE' };
// PHI and DAL play first, BUF and NE in the afternoon, DEN and KC at night.
const KICKOFF = { PHI: T0 + HOUR, BUF: T0 + 4 * HOUR, DEN: T0 + 8 * HOUR };
const games = (now = T0) => [['DAL', 'PHI', KICKOFF.PHI], ['BUF', 'NE', KICKOFF.BUF], ['DEN', 'KC', KICKOFF.DEN]]
  .map(([h, a, at]) => ({ ...game(h, a, { at, started: now >= at, live: now >= at, status: now >= at ? 'in_game' : 'pre_game' }), week: 10 }));
function league(slots, mine, starters, free, o = {}) {
  const rows = new Map([...mine, ...free, ...(o.opponentPlayers || [])].filter((p) => p.weekly).map((p) => [p.playerId, p.weekly])), now = o.now ?? T0;
  return { league: { roster_positions: slots, settings: { playoff_teams: 6 } }, isDynasty: false, myRoster: { starters, taxi: [], reserve: [] }, myPlayers: mine, opponentPlayers: [], freeAgents: free,
    nflState: { season_type: 'regular', week: 10, display_week: 10 }, weekly: { week: 10, byPlayerId: rows, rows: [...rows.values(), ...TEAMS.flat().map((t) => ({ pos: 'WR', team: t, proj: 1 }))] },
    scores: games(now), scoresAt: now - 1000, now, injuriesAt: now - 1000, ...o };
}
const plan = (w) => recommendActions({ ...w, planSize: 100 }).actions;
const card = (w, a = leagueAdvice(w)) => acrossLeagues([{ id: 'a', name: 'A', view: adviceContext(w), advice: a }]);

test('a starter is out, nobody on the bench can replace him, and the free player plays at night: the slot locks with the starter\'s own early game', () => {
  const mine = [P('qb', 'QB', 40, 18), P('outRB', 'RB', 20, null, { ...out, team: 'PHI' }), P('wr', 'WR', 30, 12), P('b1', 'WR', 60, 2)];
  const w = league(['QB', 'RB', 'WR', 'BN', 'BN'], mine, ['qb', 'outRB', 'wr'], [P('nightRB', 'RB', 80, 9, { team: 'DEN' })]), a = leagueAdvice(w);
  const [u] = a.pickups, [h] = a.holes;
  assert.equal(u.clock.deadline.getTime(), KICKOFF.PHI);
  assert.equal(u.sits.playerId, 'outRB'); assert.equal(u.out, null);
  assert.deepEqual(u.steps.map((s) => [s.player.playerId, s.from, s.to]), [['nightRB', null, 'RB']]);
  assert.match(pickupText(u), /^Would start for you this week \(9\.0 projected\) in place of outRB, in a slot nobody else can fill\. You have a free spot\.$/);
  // The hole carries his name, everywhere.
  assert.equal(h.player.playerId, 'outRB'); assert.equal(h.reason, 'idle'); assert.equal(h.clock.deadline.getTime(), KICKOFF.PHI);
  assert.equal(holeText(h), 'outRB cannot play this week (Out), and nobody on your bench can take the RB slot.');
  const actions = plan(w), named = actions.find((x) => x.title === 'Replace outRB at RB'), add = actions.find((x) => /^Add nightRB/.test(x.title));
  assert.ok(named.must && add.must); assert.equal(add.deadline, KICKOFF.PHI);
  const { groups, next } = card(w, a);
  assert.equal(groupTitle(groups[0]), 'outRB cannot play this week (Out)'); assert.equal(next, KICKOFF.PHI);
  assert.match(groupRowLines(groups[0].rows[0], T0).join(' '), /^Nobody on your bench can take the RB slot\. Add nightRB \(9\.0 projected\)\. You have a free spot\. Do this before /);
  // Left open: once his game runs, nothing is asked for any more, and the reason is said.
  const later = leagueAdvice({ ...w, now: KICKOFF.PHI, scoresAt: KICKOFF.PHI, scores: games(KICKOFF.PHI) });
  assert.deepEqual([later.pickups.length, later.adds.length, later.holes.length, [...later.late.keys()]], [0, 0, 0, ['outRB']]);
});

test('nobody free can take the slot either: it is still named, with the time until which somebody could be found', () => {
  const mine = [P('qb', 'QB', 40, 18), P('outRB', 'RB', 20, null, { ...out, team: 'PHI' }), P('wr', 'WR', 30, 12)];
  const w = league(['QB', 'RB', 'WR', 'BN'], mine, ['qb', 'outRB', 'wr'], []), row = card(w).groups[0].rows[0];
  assert.equal(row.fill, null); assert.equal(row.deadline, KICKOFF.PHI);
  assert.match(groupRowLines(row, T0).join(' '), /^Nobody on your bench can take the RB slot\. Look for a free agent\. Do this before /);
});

test('a free receiver closes the running back\'s slot because a back moves over from FLEX: both moves, both clocks', () => {
  const mine = [P('qb', 'QB', 40, 18), P('outRB', 'RB', 20, null, { ...out, team: 'BUF' }), P('flexRB', 'RB', 50, 10, { team: 'PHI' }), P('wr', 'WR', 30, 12)];
  const w = league(['QB', 'RB', 'WR', 'FLEX', 'BN'], mine, ['qb', 'outRB', 'wr', 'flexRB'], [P('freeWR', 'WR', 90, 8, { team: 'DEN' })]), [u] = leagueAdvice(w).pickups;
  assert.deepEqual(u.steps.map((s) => [s.player.playerId, s.from, s.to]), [['flexRB', 'FLEX', 'RB'], ['freeWR', null, 'FLEX']]);
  assert.equal(u.clock.deadline.getTime(), KICKOFF.PHI, 'the back who moves over locks first');
  assert.match(plan(w).find((x) => /^Add freeWR/.test(x.title)).detail, /2 moves in Sleeper: flexRB from FLEX to RB, then freeWR into FLEX\./);
  const gone = leagueAdvice({ ...w, now: KICKOFF.PHI, scoresAt: KICKOFF.PHI, scores: games(KICKOFF.PHI) });
  assert.deepEqual(gone.pickups.map((x) => x.player.playerId), [], 'the back is locked in FLEX: no way in for a receiver');
  assert.deepEqual(gone.holes.map((h) => h.player.playerId), ['outRB'], 'and the slot is still named: its own game has not started');
});

test('a defense on bye goes for the free one, never a young running back; without one the price is said and nobody insists in a dynasty league', () => {
  const base = [P('qb', 'QB', 40, 18), P('rb', 'RB', 20, 14), P('wr', 'WR', 30, 12)], free = [P('freeDEF', 'DEF', null, 7, { team: 'DEN' })], slots = ['QB', 'RB', 'WR', 'DEF', 'BN'];
  const withDef = league(slots, [...base, P('byeDEF', 'DEF', null, null, bye), P('youngRB', 'RB', 60, 3, { age: 21 })], ['qb', 'rb', 'wr', 'byeDEF'], free, { isDynasty: true });
  const [u] = leagueAdvice(withDef).pickups;
  assert.equal(u.drop.playerId, 'byeDEF'); assert.equal(costText(u, u.player), null); assert.ok(u.insist);
  const onBench = league(slots, [...base, P('byeDEF', 'DEF', null, null, bye), P('youngRB', 'RB', 60, 3)], ['qb', 'rb', 'wr', '0'], free, { isDynasty: true });
  assert.equal(leagueAdvice(onBench).pickups[0].drop.playerId, 'byeDEF', 'also when he is on the bench already');

  const none = [...base, P('youngRB', 'RB', 60, 3), P('youngWR', 'WR', 55, 3)];
  const w = league(slots, none, ['qb', 'rb', 'wr', '0'], free, { isDynasty: true }), [v] = leagueAdvice(w).pickups;
  assert.equal(v.drop.playerId, 'youngRB'); assert.ok(v.unpriced && !v.insist);
  assert.equal(costText(v, v.player), 'Your season list has youngRB at #60 and does not know freeDEF: only worth it for this week.');
  const add = plan(w).find((x) => /^Add freeDEF/.test(x.title));
  assert.ok(!add.must); assert.match(add.detail, /Drop: youngRB\. Your season list has youngRB at #60/);
  assert.match(groupRowLines(card(w).groups.find((g) => g.kind === 'empty').rows[0], T0).join(' '), /Drop: youngRB\. Your season list has youngRB at #60/);
  assert.ok(leagueAdvice({ ...w, isDynasty: false }).pickups[0].insist, 'in a redraft league the week counts');
});

test('an add for next year never sends away the man who starts this week', () => {
  const mine = [P('qb', 'QB', 40, 18), P('lowRB', 'RB', 220, 15), P('wr', 'WR', 30, 12), P('b1', 'WR', 50, 3), P('b2', 'WR', 60, 2)];
  const of = (free, more = []) => plan(league(['QB', 'RB', 'WR', 'BN', 'BN', ...more.map(() => 'BN')], [...mine, ...more], ['qb', 'lowRB', 'wr'], free, { isDynasty: true })).filter((x) => x.category === 'freeagent');
  assert.deepEqual(of([P('stash', 'RB', 90, 0.5)]), []);
  assert.deepEqual(of([P('noFile', 'RB', 90, null)]), []);
  const [x] = of([P('stash', 'RB', 90, 0.5)], [P('deep', 'WR', 300, 1)]);
  assert.match(x.detail, /Drop: deep\./, 'somebody below him on the bench can go');
  const between = plan({ ...league(['QB', 'RB', 'WR', 'BN', 'BN'], mine, ['qb', 'lowRB', 'wr'], [P('stash', 'RB', 90, null)], { isDynasty: true, weekly: null }), nflState: { season_type: 'off', week: 0, display_week: 0 }, scores: undefined });
  assert.match(between.find((y) => /^Add stash/.test(y.title)).detail, /Drop: lowRB\./, 'between the seasons nobody starts');
});

test('the only one on the bench has no projection: better he than somebody who is out, and nobody claims a number', () => {
  const mine = [P('qb', 'QB', 40, 18), P('outRB', 'RB', 20, null, { ...out, team: 'PHI' }), P('wr', 'WR', 30, 12), P('unlisted', 'RB', 150, null, { team: 'DEN' })];
  const w = league(['QB', 'RB', 'WR', 'BN'], mine, ['qb', 'outRB', 'wr'], [], { opponentPlayers: [P('theirRB', 'RB', 70, 11)] }), a = leagueAdvice(w), [c] = a.changes;
  assert.deepEqual([c.in.playerId, c.out.playerId, c.compare, c.gain, c.reason, c.insist], ['unlisted', 'outRB', null, null, 'idle', true]);
  assert.equal(swapReason(c), 'outRB cannot play this week (Out) · unlisted has no projection in your file');
  assert.equal(c.clock.deadline.getTime(), KICKOFF.PHI);
  const x = plan(w).find((y) => y.title === 'Start unlisted over outRB');
  assert.match(x.detail, /^outRB cannot play this week \(Out\)\. unlisted can play, and is on your bench, but has no projection in your file\./);
  assert.ok(x.must);
});

// A back who is Questionable and plays first, nobody on the bench for him, a free one who plays at night.
const Q = { questionable: true, injuryStatus: 'Questionable', team: 'PHI' };
const uncovered = (now, o = {}) => league(['QB', 'RB', 'WR', 'BN'], [P('qb', 'QB', 40, 18), P('star', 'RB', 5, 19, Q), P('wr', 'WR', 30, 12)], ['qb', 'star', 'wr'], [P('nightRB', 'RB', 80, 9, { team: 'DEN' })], { now, ...o });

test('cover for a questionable starter is a job until the inactive players were due, and after that only an answer to "if he is out"', () => {
  const before = uncovered(T0 - HOUR), after = uncovered(T0); // the news is due 90 minutes before kick-off, half an hour before T0
  const [was] = leagueAdvice(before).ifOut, [is] = leagueAdvice(after).ifOut;
  assert.deepEqual([was.newsRead, is.newsRead], [false, true]);
  let c = card(before), row = c.groups[0].rows[0];
  assert.equal(c.todo, 1); assert.equal(c.next, KICKOFF.PHI); assert.equal(row.now, true);
  assert.equal(ifOutTitle(was), 'Cover for star: add nightRB now');
  assert.match(groupRowLines(row, T0 - HOUR).join(' '), /^Now: Add nightRB \(9\.0 projected\)/);
  c = card(after); row = c.groups[0].rows[0];
  assert.equal(c.todo, 0, 'nothing to do'); assert.equal(c.next, null);
  assert.equal(c.groups.length, 1, 'but the question is still there'); assert.equal(groupTitle(c.groups[0]), 'star is Questionable');
  assert.equal(ifOutTitle(is), 'If star is out: add nightRB');
  const lines = groupRowLines(row, T0).join(' ');
  assert.doesNotMatch(lines, /Now: /); assert.match(lines, /Add nightRB \(9\.0 projected\) before .* Start nightRB/);
  const [a] = plan(before).filter((x) => x.category === 'ifout'), [b] = plan(after).filter((x) => x.category === 'ifout');
  assert.match(a.detail, /Now: Add nightRB/); assert.doesNotMatch(b.detail, /Now: /); assert.match(b.detail, /If not: Add nightRB/);
  assert.ok(b.score < a.score, 'less urgent than before the news');
  // Not read again since then: the old state of things, still a job.
  const unread = card(uncovered(T0, { injuriesAt: T0 - HOUR }));
  assert.equal(unread.todo, 1);
});

test('after the news the add for its own sake is not hidden behind "if he is out"', () => {
  const rows = (now) => plan(uncovered(now, { isDynasty: true, myPlayers: [P('qb', 'QB', 40, 18), P('star', 'RB', 170, 19, Q), P('wr', 'WR', 30, 12)], freeAgents: [P('nightRB', 'RB', 50, 4, { team: 'DEN' })] }));
  assert.deepEqual(rows(T0 - HOUR).filter((x) => /nightRB/.test(x.title)).map((x) => x.category), ['ifout'], 'before: one line says everything');
  assert.deepEqual(rows(T0).filter((x) => /nightRB/.test(x.title)).map((x) => x.category).sort(), ['freeagent', 'ifout']);
});

test('a dynasty league after its final is judged as between two seasons, and its trade deadline still counts', () => {
  const me = { wins: 11, losses: 3, ties: 0, ownerId: 'me' }, standings = [me, ...Array.from({ length: 9 }, (_, i) => ({ wins: 7 - (i % 3), losses: 7, ties: 0, ownerId: `o${i}` }))];
  const at = (week, type = 'regular') => recommendActions({ ...uncovered(T0, { isDynasty: true, standings, myOwnerId: 'me', nflState: { season_type: type, week, display_week: week },
    myPlayers: [P('qb', 'QB', 40, 18), P('star', 'RB', 5, 19, { ...Q, age: 29, lifetimeValue: 60, lifetimeValueChange: 2 }), P('wr', 'WR', 30, 12)] }),
    league: { roster_positions: ['QB', 'RB', 'WR', 'BN'], settings: { playoff_teams: 6, playoff_week_start: 15, playoff_round_type: 0, trade_deadline: 11 } }, planSize: 100 });
  assert.equal(at(17).posture.label, 'Contending');
  assert.match(at(18).posture.detail, /between two seasons/);
  const trades = (r) => r.actions.filter((a) => ['need', 'sell', 'buy', 'age'].includes(a.category)).length;
  assert.equal(trades(at(18)), 0); assert.ok(trades(at(1, 'off')) > 0, 'an idea there is, once trades are open');
});

test('a redraft league that is over gets no moves at all; in a dynasty league the rosters are next year\'s', () => {
  const at = (week, isDynasty) => recommendActions({ ...league(['QB', 'RB', 'WR', 'BN', 'BN'], [P('qb', 'QB', 40, 18), P('weakRB', 'RB', 150, 5), P('wr', 'WR', 30, 12), P('hurt', 'RB', 90, null, out)], ['qb', 'weakRB', 'wr'],
    [P('freeRB', 'RB', 50, 9)], { isDynasty, nflState: { season_type: 'regular', week, display_week: week } }),
  league: { roster_positions: ['QB', 'RB', 'WR', 'BN', 'BN'], settings: { playoff_teams: 6, playoff_week_start: 15, playoff_round_type: 0, reserve_slots: 1 } }, planSize: 100 });
  const kinds = (r) => r.actions.map((a) => a.category);
  assert.ok(kinds(at(17, false)).includes('freeagent') && kinds(at(17, false)).includes('hygiene'), `${kinds(at(17, false))}`);
  assert.deepEqual([at(18, false).actions, at(18, false).over, at(18, false).posture.label], [[], true, 'Season over']);
  assert.ok(kinds(at(18, true)).includes('freeagent') && kinds(at(18, true)).includes('hygiene'));
  assert.ok(!at(18, true).over);
});

test('a small change the "if he is out" answer builds on is named before and after the news', () => {
  const mine = [P('qb', 'QB', 40, 18), P('star', 'RB', 5, 19, Q), P('r2', 'RB', 60, 10), P('b1', 'RB', 62, 10.6), P('wr', 'WR', 30, 12)];
  for (const now of [T0 - HOUR, T0]) {
    const w = league(['QB', 'RB', 'RB', 'WR', 'BN'], mine, ['qb', 'star', 'r2', 'wr'], [], { now }), c = card(w);
    assert.equal(leagueAdvice(w).ifOut[0].in.playerId, 'r2');
    assert.ok(c.groups.some((g) => g.kind === 'better' && g.rows[0].job.in.playerId === 'b1'), `b1 over r2 at ${now === T0 ? 'T0' : 'an hour before'}`);
    assert.equal(c.small.length, 0);
  }
});
