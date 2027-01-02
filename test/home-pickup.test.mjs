// Home, redraft leagues: the free player who would start for you this week. Invented players only.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { recommendActions, PICKUP_MIN_GAIN } from '../js/lib/actionplan.js';

const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'FLEX', 'BN', 'BN'];
const P = (id, pos, rank, extra = {}) => ({
  playerId: id, name: id, positions: [pos], rank, startable: true, questionable: false, ...extra,
});
const MINE = { qb1: ['QB', 10, 20], rb1: ['RB', 5, 16], rb2: ['RB', 40, 11], wr1: ['WR', 8, 15], wr2: ['WR', 30, 12], wr3: ['WR', 60, 8], te1: ['TE', 90, 6], rb3: ['RB', 150, 4] };

// free: { id: [position, season rank, points this week] }
function plan(free, { mine = MINE, isDynasty = false, week = 8, slots = SLOTS, roster = {}, extra = {}, oldRankings = false } = {}) {
  const rows = new Map([...Object.entries(mine), ...Object.entries(free)].filter(([, r]) => r[2] != null).map(([id, r]) => [id, { proj: r[2] }]));
  const list = (o, withWeek) => Object.entries(o).map(([id, [pos, rank]]) => P(id, pos, rank, { ...(withWeek ? { weekly: rows.get(id) ?? null } : {}), ...(extra[id] || {}) }));
  const res = recommendActions({
    league: { roster_positions: slots, settings: {} }, isDynasty,
    myRoster: { starters: ['qb1', 'rb1', 'rb2', 'wr1', 'wr2', 'wr3'], ...roster },
    myPlayers: list(mine, true), freeAgents: list(free, false),
    nflState: { season_type: 'regular', week: 8, display_week: 8 },
    weekly: { week, byPlayerId: rows }, oldRankings,
  });
  return res.actions.filter((a) => a.category === 'freeagent');
}

test('names him, whom he replaces, how much it brings and whom to drop', () => {
  const [a, ...more] = plan({ fa1: ['RB', 200, 14], fa2: ['WR', 35, 9] });
  assert.equal(more.length, 0, 'one player a week');
  assert.equal(a.title, 'Add fa1 (RB)');
  assert.equal(a.detail, 'Would start for you this week instead of wr3: about 6 points more. Drop: rb3.');
  assert.equal(a.must, true);
});

test('the season rank does not decide, and a player without one counts too', () => {
  assert.equal(plan({ fa1: ['WR', 12, 5], fa2: ['WR', null, 13] })[0].title, 'Add fa2 (WR)');
});

test('less than a point is not worth a move', () => {
  assert.equal(PICKUP_MIN_GAIN, 1);
  assert.deepEqual(plan({ fa1: ['WR', 12, 8.9] }), []);
  assert.match(plan({ fa1: ['WR', 12, 9] })[0].detail, /about 1 point more/);
});

test('an empty slot, a free roster spot, a player who is out', () => {
  const { qb1, ...rest } = MINE; void qb1;
  const [a] = plan({ fa1: ['QB', 120, 15] }, { mine: rest, roster: { starters: ['0', 'rb1', 'rb2', 'wr1', 'wr2', 'wr3'] } });
  assert.equal(a.detail, 'Would start for you this week (15.0 projected), in a slot nobody else can fill. You have a free spot.');
  assert.deepEqual(plan({ fa1: ['RB', 20, 14] }, { extra: { fa1: { startable: false, injuryStatus: 'Out' } } }), []);
});

test('injured reserve needs no bench spot and is never dropped', () => {
  const [a] = plan({ fa1: ['RB', 200, 14] }, { mine: { ...MINE, ir1: ['RB', 300, null] }, roster: { reserve: ['ir1'] }, extra: { ir1: { startable: false } } });
  assert.match(a.detail, /Drop: rb3\./);
});

test('dynasty: worth a claim this week, the week names him; otherwise, and with an old weekly file, the season list does', () => {
  const free = { fa1: ['RB', 20, 14] };
  const [a, ...more] = plan(free, { isDynasty: true });
  assert.equal(more.length, 0, 'one card per player');
  assert.equal(a.detail, 'Would start for you this week instead of wr3: about 6 points more. Drop: rb3.');
  assert.ok(a.why.includes('Your season list has fa1 130 spots above rb3 as well.'), 'and the season list agrees');
  assert.match(plan({ fa1: ['RB', 20, 10] }, { isDynasty: true })[0].detail, /20 spots better than your weakest starting RB\. Drop: rb3\./);
  assert.match(plan(free, { week: 7 })[0].detail, /spots better than your weakest starting RB/);
});

test('a season list that is too old names nobody to drop; the pickup itself rests on the weekly file', () => {
  const [a] = plan({ fa1: ['RB', 200, 14] }, { oldRankings: true });
  assert.equal(a.title, 'Add fa1 (RB)');
  assert.match(a.detail, /decide yourself whom to drop/); assert.doesNotMatch(a.detail, /rb3/);
});
