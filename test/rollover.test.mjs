import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upcomingSeason, newerSeason, mapRenewedLeagues, carryOverSettings, CARRIED_MAPS } from '../js/lib/rollover.js';

test('upcomingSeason takes the later of league_season and season', () => {
  assert.equal(upcomingSeason({ season: '2026', league_season: '2027' }), '2027');
  assert.equal(upcomingSeason({ season: '2026' }), '2026');
  // Real /state/nfl shape from December 2026.
  assert.equal(upcomingSeason({ season: '2026', league_season: '2026', league_create_season: '2027' }), '2027');
  assert.equal(upcomingSeason(null), null);
  assert.equal(upcomingSeason({}), null);
});

test('newerSeason only reports a season after the current one', () => {
  assert.equal(newerSeason({ season: '2026', league_season: '2027' }, '2026'), '2027');
  assert.equal(newerSeason({ season: '2026', league_season: '2026' }, '2026'), null);
  assert.equal(newerSeason({ season: '2026' }, '2027'), null, 'never offers to go back');
  assert.equal(newerSeason({ season: '2026' }, 'junk'), '2026');
  assert.equal(newerSeason(null, '2026'), null);
});

test('mapRenewedLeagues links new leagues to known old ones by previous_league_id', () => {
  const old = [{ league_id: 'a' }, { league_id: 'b' }];
  const neu = [
    { league_id: 'a2', previous_league_id: 'a' },
    { league_id: 'c2', previous_league_id: 'c' }, // renewed from a league we never had
    { league_id: 'd2', previous_league_id: null }, // brand-new league
    { league_id: 'b', previous_league_id: 'b' }, // defensive: same id
  ];
  assert.deepEqual(mapRenewedLeagues(old, neu), { a: 'a2' });
  assert.deepEqual(mapRenewedLeagues([], neu), {});
});

test('carryOverSettings copies per-league settings to the renewed league id', () => {
  const settings = {
    season: '2026',
    leagueTypes: { a: 'dynasty', b: 'redraft' },
    commishFlags: { a: true },
    assignments: { a: 'p1', b: 'p2' },
    thresholds: { a: 40 },
    weeklyAssignments: { a: 'none' },
    tiebreakers: { a: 'h2h' },
    divisionModes: { b: 'none' },
    duesByLeague: { a: { amount: 100, paid: { u: true } } },
    snoozes: { a: { x: { n: 1, until: 5 } } },
    globalLeagueId: 'a',
    lastLeagueByView: { lineup: 'a', draft: 'z' },
  };
  const patch = carryOverSettings(settings, { a: 'a2' }, '2027');
  assert.equal(patch.season, '2027');
  assert.equal(patch.leagueTypes.a2, 'dynasty');
  assert.equal(patch.leagueTypes.a, 'dynasty', 'old entries are kept');
  assert.equal(patch.commishFlags.a2, true);
  assert.equal(patch.assignments.a2, 'p1');
  assert.equal(patch.thresholds.a2, 40);
  assert.equal(patch.weeklyAssignments.a2, 'none');
  assert.equal(patch.tiebreakers.a2, 'h2h');
  assert.equal('divisionModes' in patch, false, 'untouched maps are not in the patch');
  assert.equal('duesByLeague' in patch, false, 'dues are per season');
  assert.equal('snoozes' in patch, false);
  assert.equal(patch.globalLeagueId, 'a2');
  assert.deepEqual(patch.lastLeagueByView, { lineup: 'a2', draft: 'z' });
  assert.ok(CARRIED_MAPS.includes('assignments'));
});

test('carryOverSettings never overwrites a value the new league already has', () => {
  const patch = carryOverSettings({ leagueTypes: { a: 'dynasty', a2: 'redraft' } }, { a: 'a2' }, '2027');
  assert.equal('leagueTypes' in patch, false);
});

test('carryOverSettings with no renewed leagues only switches the season', () => {
  assert.deepEqual(carryOverSettings({ leagueTypes: { a: 'dynasty' } }, {}, '2027'), { season: '2027' });
});
