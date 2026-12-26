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

function plan(free, { teams = {}, scores = week(), now = NOW, mine = MINE, noProj = [], extra = {}, slots = SLOTS, starters = STARTERS } = {}) {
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
    scores, scoresAt: now, now,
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
