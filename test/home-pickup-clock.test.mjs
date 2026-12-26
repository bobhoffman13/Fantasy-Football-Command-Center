// Home, redraft leagues: the weekly free-player pickup against the kick-off clock. Never a move Sleeper would refuse,
// never a deadline that is not known. Invented players only.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { recommendActions } from '../js/lib/actionplan.js';
import { game, week, T0, HOUR } from './helpers/games.mjs';

const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'FLEX', 'BN', 'BN'];
const NOW = T0 - 2 * HOUR;
// id: [position, season rank, points this week]. Everybody plays for BUF unless a test says otherwise.
const MINE = { qb1: ['QB', 10, 20], rb1: ['RB', 5, 16], rb2: ['RB', 40, 11], wr1: ['WR', 8, 15], wr2: ['WR', 30, 12], wr3: ['WR', 60, 8], te1: ['TE', 90, 6], rb3: ['RB', 150, 4] };
const STARTERS = ['qb1', 'rb1', 'rb2', 'wr1', 'wr2', 'wr3'];
const started = (home, away) => game(home, away, { at: T0 - 3 * HOUR, started: true, live: true, status: 'in_game' });

function plan(free, { teams = {}, scores = week(), now = NOW, scoresAt = now, mine = MINE, noProj = [], extra = {}, slots = SLOTS, starters = STARTERS } = {}) {
  const all = { ...mine, ...free };
  const rows = new Map(Object.entries(all).filter(([id]) => !noProj.includes(id)).map(([id, r]) => [id, { proj: r[2], team: teams[id] || 'BUF' }]));
  const P = (id, [pos, rank]) => ({ playerId: id, name: id, positions: [pos], rank, team: teams[id] || 'BUF', startable: true, questionable: false, ...(extra[id] || {}) });
  const res = recommendActions({
    league: { roster_positions: slots, settings: {} }, isDynasty: false,
    myRoster: { starters },
    myPlayers: Object.entries(mine).map(([id, r]) => ({ ...P(id, r), weekly: rows.get(id) })),
    freeAgents: Object.entries(free).map(([id, r]) => P(id, r)),
    nflState: { season_type: 'regular', week: 10, display_week: 10 },
    weekly: { week: 10, byPlayerId: rows },
    scores, scoresAt, now,
  });
  return res.actions.filter((a) => a.category === 'freeagent');
}

test('a deadline from the kick-offs of the players involved', () => {
  const [a] = plan({ fa1: ['RB', 200, 14] });
  assert.equal(a.title, 'Add fa1 (RB)');
  assert.match(a.detail, /instead of wr3: about 6 points more\. Drop: rb3\. Make the change before /);
  assert.equal(a.must, true);
  assert.equal(typeof a.deadline, 'number');
});

test('a free player whose game has started is never suggested', () => {
  const scores = week([started('DAL', 'PHI')]);
  const [a, ...more] = plan({ fa1: ['RB', 200, 14], fa2: ['WR', 120, 10] }, { teams: { fa1: 'DAL' }, scores });
  assert.equal(more.length, 0);
  assert.equal(a.title, 'Add fa2 (WR)', 'the best one still to play');
});

test('a locked starter keeps his slot: the pickup replaces someone who can still be moved', () => {
  const scores = week([started('DAL', 'PHI')]);
  const [a] = plan({ fa1: ['RB', 200, 14] }, { teams: { wr3: 'DAL' }, scores });
  assert.ok(a, 'still worth it');
  assert.doesNotMatch(a.detail, /instead of wr3/);
  assert.match(a.detail, /instead of rb2: about 3 points more/);
});

test('a locked bench player is never the one to drop', () => {
  const scores = week([started('DAL', 'PHI')]);
  const [a] = plan({ fa1: ['RB', 200, 14] }, { teams: { rb3: 'DAL' }, scores });
  assert.match(a.detail, /Drop: te1\./);
});

test('every game over or started: no pickup at all', () => {
  const [a] = plan({ fa1: ['RB', 200, 14] }, { now: T0 + 1 * HOUR, scores: week().map((g) => ({ ...g, metadata: { ...g.metadata, has_started: true } })) });
  assert.equal(a, undefined);
});

test('kick-off times unavailable: a warning, no insisting, no deadline', () => {
  const [a] = plan({ fa1: ['RB', 200, 14] }, { scores: null });
  assert.equal(a.must, false);
  assert.equal(a.deadline, undefined);
  assert.match(a.detail, /Kick-off times unavailable: check Sleeper before changing\./);
});

test('a team missing from the list is not taken for a bye: it warns', () => {
  const [a] = plan({ fa1: ['RB', 200, 14] }, { teams: { fa1: 'JAX' } }); // JAX has no game in the invented week
  assert.equal(a.must, false);
  assert.match(a.detail, /No game found for fa1 this week \(bye\?\): check Sleeper before changing\./);
});

// The kicker is the only one who can fill K: whatever his projection, he is in the lineup the pickup is compared with.
const K = { mine: { ...MINE, k1: ['K', 20, 8] }, slots: [...SLOTS.slice(0, 6), 'K', 'BN', 'BN', 'BN'], starters: [...STARTERS, 'k1'] };

test('a healthy starter without a projection: the gain is unknown, no insisting', () => {
  const [a] = plan({ k2: ['K', 25, 9] }, { ...K, noProj: ['k1'] });
  assert.equal(a.title, 'Add k2 (K)');
  assert.match(a.detail, /instead of k1: k1 has no projection in your file, so the gain is unknown: check him first\./);
  assert.doesNotMatch(a.detail, /points more/);
  assert.equal(a.must, false);
});

test('a starter Sleeper shows on bye scores nothing: the plain claim stands', () => {
  const [a] = plan({ k2: ['K', 25, 9] }, { ...K, noProj: ['k1'], extra: { k1: { onBye: true, byeWeek: 10 } } });
  assert.match(a.detail, /instead of k1: about 9 points more/);
  assert.equal(a.must, true);
});

test('a full roster without a drop candidate says so', () => {
  const unranked = Object.fromEntries(Object.entries(MINE).map(([id, [pos, , pts]]) => [id, [pos, null, pts]]));
  const [a] = plan({ fa1: ['RB', 200, 14] }, { mine: unranked });
  assert.match(a.detail, /Your roster is full: pick someone to drop\./);
});

// --- the whole transaction: the add, the starter who goes out, everyone who changes slot, and the drop ----------------------
// Sleeper locks a player at his own kick-off: from then on he can be neither moved nor dropped. So the move is only possible
// until the earliest kick-off among everybody it touches. Times: T0 is 10:00 AM Pacific.
const at = (mins) => T0 + mins * 60 * 1000;
const times = (o) => week(Object.entries(o).map(([team, m]) => game(team, { DAL: 'PHI', SEA: 'SF', LV: 'LAC', DEN: 'KC', GB: 'CHI' }[team], { at: at(m) })));

test('the drop kicks off first: the deadline is his kick-off, not the starter\'s', () => {
  // fa1 5:20 PM, wr3 (displaced) 1:25 PM, rb3 (drop) 10:00 AM; rb2 moves RB -> FLEX and plays at 5:20 PM too.
  const scores = times({ DAL: 0, SEA: 205, LV: 440 });
  const [a] = plan({ fa1: ['RB', 200, 14] }, { scores, teams: { rb3: 'DAL', wr3: 'SEA', fa1: 'LV', rb2: 'LV' } });
  assert.match(a.detail, /Drop: rb3\./);
  assert.equal(a.deadline, at(0));
});

test('the add can take the slot of the one who goes out: nobody else has to move, so nobody else sets the deadline', () => {
  // fa1 (RB) can go straight into wr3's FLEX slot; that the optimizer would rather put rb2 there is no move Sleeper needs.
  const scores = times({ DAL: 0, SEA: 205, LV: 440 });
  const [a] = plan({ fa1: ['RB', 200, 14] }, { scores, teams: { rb2: 'DAL', wr3: 'SEA', fa1: 'LV', rb3: 'LV' } });
  assert.equal(a.deadline, at(205));
});

test('full roster: the locked wording only when every droppable bench player is locked', () => {
  // te1 locked but rb3 unranked and free to go: the reason is the missing rank, not the lock.
  const scores = times({ DAL: 0, SEA: 205, LV: 440 }).map((g) => g.metadata.home_team === 'DAL'
    ? { ...g, status: 'in_game', metadata: { ...g.metadata, has_started: true, is_in_progress: true } } : g);
  const mine = { ...MINE, wr3: ['WR', null, 8], rb3: ['RB', null, 4] };
  const [a] = plan({ fa1: ['RB', 200, 14] }, { mine, scores, now: at(30), teams: { te1: 'DAL', wr3: 'SEA', fa1: 'LV', rb2: 'LV', rb3: 'LV' } });
  assert.match(a.detail, /Your roster is full: pick someone to drop\./);
});

test('after the first drop locks, the next one is named and the deadline moves on', () => {
  const scores = times({ DAL: 0, SEA: 205, LV: 440 }).map((g) => g.metadata.home_team === 'DAL'
    ? { ...g, status: 'in_game', metadata: { ...g.metadata, has_started: true, is_in_progress: true } } : g);
  const [a] = plan({ fa1: ['RB', 200, 14] }, { scores, now: at(30), teams: { rb3: 'DAL', wr3: 'SEA', fa1: 'LV', rb2: 'LV', te1: 'LV' } });
  assert.match(a.detail, /Drop: te1\./);
  assert.equal(a.deadline, at(205));
});

test('a drop whose kick-off is unknown, provisional or postponed: a warning, no firm deadline', () => {
  const unknown = plan({ fa1: ['RB', 200, 14] }, { teams: { rb3: 'JAX' } })[0]; // JAX has no game in the list
  assert.match(unknown.detail, /No game found for rb3 this week \(bye\?\)/);
  assert.equal(unknown.must, false);
  assert.equal(unknown.deadline, undefined);

  const tbc = week([game('DAL', 'PHI', { at: T0, scheduled: 'flex-schedule' })]);
  const provisional = plan({ fa1: ['RB', 200, 14] }, { scores: tbc, teams: { rb3: 'DAL' } })[0];
  assert.match(provisional.detail, /Kick-off time is not final yet/);
  assert.equal(provisional.deadline, undefined);

  const late = week([game('DAL', 'PHI', { at: NOW - 5 * HOUR })]); // still "pre_game" five hours after its time
  const postponed = plan({ fa1: ['RB', 200, 14] }, { scores: late, teams: { rb3: 'DAL' } })[0];
  assert.match(postponed.detail, /rb3's game looks postponed or delayed/);
  assert.equal(postponed.deadline, undefined);
});

test('a drop Sleeper shows on bye has no kick-off: it does not hold the move back', () => {
  const [a] = plan({ fa1: ['RB', 200, 14] }, { teams: { rb3: 'JAX' }, extra: { rb3: { onBye: true, byeWeek: 10 } } });
  assert.match(a.detail, /Drop: rb3\./);
  assert.equal(typeof a.deadline, 'number');
  assert.equal(a.must, true);
});

test('a full roster with every bench player locked: no drop named, and the reason', () => {
  // fa1 fills the empty QB slot; the whole bench (te1, rb3, wr4) has kicked off.
  const scores = times({ DAL: 0, SEA: 205, LV: 440 }).map((g) => g.metadata.home_team === 'DAL'
    ? { ...g, status: 'in_game', metadata: { ...g.metadata, has_started: true, is_in_progress: true } } : g);
  const { qb1, ...rest } = MINE; void qb1;
  const mine = { ...rest, wr4: ['WR', 100, 3] };
  const [a] = plan({ fa1: ['QB', 200, 15] }, { mine, scores, now: at(30), starters: ['0', 'rb1', 'rb2', 'wr1', 'wr2', 'wr3'],
    teams: { te1: 'DAL', rb3: 'DAL', wr4: 'DAL', fa1: 'LV', rb1: 'LV', rb2: 'LV', wr1: 'LV', wr2: 'LV', wr3: 'LV' } });
  assert.doesNotMatch(a.detail, /Drop: /);
  assert.match(a.detail, /Your roster is full and nobody on your bench can be dropped before their game: pick someone whose game has not started\./);
});
