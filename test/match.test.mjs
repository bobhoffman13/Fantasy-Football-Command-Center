// Fuzzy matching of ranking rows to Sleeper players.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildPlayerIndex, matchName, buildRankingLookup } from '../js/lib/match.js';

const pl = (id, full_name, position, team, extra = {}) => ({
  player_id: id, full_name, position, fantasy_positions: [position], team, active: true, ...extra,
});

const players = {
  1: pl('1', 'Josh Allen', 'QB', 'BUF'),
  2: pl('2', 'Josh Allen', 'OL', 'JAX', { fantasy_positions: ['OL'] }),
  3: pl('3', 'Kenneth Walker III', 'RB', 'SEA'),
  4: pl('4', 'Kenneth Walker', 'WR', 'FA', { active: false }),
  5: pl('5', "Ja'Marr Chase", 'WR', 'CIN'),
  6: pl('6', 'Amon-Ra St. Brown', 'WR', 'DET'),
  7: pl('7', 'Marvin Harrison Jr.', 'WR', 'ARI'),
  8: pl('8', 'Marvin Harrison', 'WR', 'FA', { active: false }),
  9: pl('9', 'D.K. Metcalf', 'WR', 'SEA'),
  KC: { player_id: 'KC', first_name: 'Kansas City', last_name: 'Chiefs', position: 'DEF', fantasy_positions: ['DEF'], team: 'KC', active: true },
  10: pl('10', 'Michael Pittman', 'WR', 'IND'),
  11: pl('11', 'Mark Ingram', 'RB', 'NO'),
  12: pl('12', 'Mike Evans', 'WR', 'TB'),
  13: pl('13', 'Matt Evans', 'WR', 'DAL'),
  14: { player_id: '14', first_name: 'Cooper', last_name: 'Kupp', position: 'WR', fantasy_positions: ['WR'], team: 'SEA', active: true },
};
const index = buildPlayerIndex(players);
const m = (row) => matchName(row, index);

test('exact name matches', () => {
  assert.equal(m('Josh Allen'), '1', 'a bare string is accepted; fantasy-relevant player beats the lineman');
  assert.equal(m({ name: 'Mike Evans' }), '12');
});

test('case, punctuation, apostrophes and hyphens do not matter', () => {
  assert.equal(m('JA’MARR CHASE'), '5');
  assert.equal(m("ja'marr chase"), '5');
  assert.equal(m('Jamarr Chase'), '5', 'apostrophe dropped entirely');
  assert.equal(m('Amon Ra St Brown'), '6');
  assert.equal(m('DK Metcalf'), '9', 'periods stripped');
});

test('generational suffixes are ignored in either direction', () => {
  assert.equal(m('Kenneth Walker'), '3', 'CSV has no suffix, Sleeper has III: the active RB wins over the inactive WR');
  assert.equal(m('Kenneth Walker III'), '3');
  assert.equal(m({ name: 'Marvin Harrison', pos: 'WR', team: 'ARI' }), '7', 'team picks the Jr.');
  assert.equal(m('Marvin Harrison Jr'), '7');
  assert.equal(m('Marvin Harrison II'), '7', 'suffix stripped, team-less: active beats inactive');
});

test('position and team disambiguate duplicate names', () => {
  assert.equal(m({ name: 'Josh Allen', pos: 'QB', team: 'BUF' }), '1');
  assert.equal(m({ name: 'Josh Allen', pos: 'OL' }), '2', 'explicit position wins even for a non-fantasy position');
  assert.equal(m({ name: 'Kenneth Walker', pos: 'WR' }), '4', 'position outranks the suffix-stripped RB');
});

test('ranking positions with depth numbers (RB12) and aliases still disambiguate', () => {
  assert.equal(m({ name: 'Kenneth Walker', pos: 'RB12' }), '3');
  assert.equal(m({ name: 'Kenneth Walker', pos: 'WR3' }), '4');
});

test('players without full_name use first + last', () => {
  assert.equal(m('Cooper Kupp'), '14');
});

test('first-initial + last-name fallback only fires when unambiguous', () => {
  assert.equal(m('M. Pittman'), '10');
  // M Evans is ambiguous (Mike Evans / Matt Evans) with identical scores: no wild guess.
  assert.equal(m('Mitch Evans'), null);
  // Position/team can break the tie.
  assert.equal(m({ name: 'Mitch Evans', team: 'TB' }), '12');
});

test('unknown players and empty input return null', () => {
  assert.equal(m('Nobody Atall'), null);
  assert.equal(m({ name: '' }), null);
  assert.equal(m(null), null);
  assert.equal(m({}), null);
});

test('team defenses match by team, whatever the name style', () => {
  for (const name of ['Chiefs', 'Chiefs D/ST', 'Kansas City Chiefs', 'KC Defense']) {
    assert.equal(m({ name, pos: '' }), 'KC', name);
  }
  assert.equal(m({ name: 'Chiefs', pos: 'DST' }), 'KC');
  assert.equal(m({ name: 'Whatever', pos: 'DEF', team: 'KAN' }), 'KC', 'alias abbreviations normalise');
});

test('a defense whose Sleeper entry is missing still resolves to the team abbreviation', () => {
  assert.equal(matchName({ name: 'Ravens D/ST' }, buildPlayerIndex({})), 'BAL');
});

test('buildPlayerIndex copes with an empty/undefined map', () => {
  assert.equal(matchName('Josh Allen', buildPlayerIndex(undefined)), null);
});

test('buildRankingLookup: maps ids, reports diagnostics, lists unmatched names', () => {
  const rows = [
    { rank: 1, name: 'Josh Allen', pos: 'QB', team: 'BUF' },
    { rank: 2, name: "Ja'Marr Chase", pos: 'WR', team: 'CIN' },
    { rank: 3, name: 'Nobody Atall', pos: 'WR', team: '' },
    { rank: 4, name: 'Chiefs', pos: 'DEF', team: 'KC' },
  ];
  const { byPlayerId, diagnostic } = buildRankingLookup(rows, players);
  assert.equal(byPlayerId.get('1').rank, 1);
  assert.equal(byPlayerId.get('5').name, "Ja'Marr Chase");
  assert.equal(byPlayerId.get('KC').rank, 4);
  assert.deepEqual(diagnostic, { total: 4, matched: 3, rate: 0.75, unmatched: ['Nobody Atall'] });
});

test('buildRankingLookup: duplicate player keeps the best (lowest) rank regardless of order', () => {
  const rows = [
    { rank: 50, name: 'Josh Allen', pos: 'QB' },
    { rank: 5, name: 'Josh Allen', pos: 'QB' },
    { rank: 70, name: 'Josh Allen', pos: 'QB' },
  ];
  const { byPlayerId } = buildRankingLookup(rows, players);
  assert.equal(byPlayerId.get('1').rank, 5);
  assert.equal(byPlayerId.size, 1);
});

test('buildRankingLookup: empty rankings give rate 0, not NaN', () => {
  const { diagnostic } = buildRankingLookup([], players);
  assert.deepEqual(diagnostic, { total: 0, matched: 0, rate: 0, unmatched: [] });
});
