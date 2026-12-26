// Who does a ranking row land on? SYNTHETIC names; the counts on real names are in results/matching.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defect } from '../defect.mjs';
import { app } from './harness.mjs';

const { buildRankingLookup } = await app('lib/match.js');
const { parseRankingsCsv, parseWeeklyRankingsCsv } = await app('lib/csv.js');
const { mergeWeeklySet } = await app('lib/weekly.js');
const p = (full_name, pos, team, extra = {}) => ({ full_name, position: pos, fantasy_positions: [pos], team, active: true, ...extra });
const row = (rank, name, pos, team) => ({ rank, name, pos, team });

defect('A1-04', 'a rookie Sleeper does not list yet hands his rank to a veteran with the same initial and last name, even at another position', {
  run: () => buildRankingLookup([row(5, 'Jorvik Lovell', 'RB', 'ARI'), row(40, 'Brisco Tamber', 'WR', 'CHI')], { 1: p('Jalen Lovell', 'QB', 'GB'), 2: p('Bodhi Tamber', 'WR', 'NYG') }),
  now: ({ byPlayerId, diagnostic }) => { assert.equal(byPlayerId.get('1').rank, 5); assert.equal(byPlayerId.get('2').rank, 40); assert.deepEqual([diagnostic.rate, diagnostic.unmatched], [1, []]); },
  want: ({ byPlayerId, diagnostic }) => { assert.equal(byPlayerId.size, 0); assert.deepEqual(diagnostic.unmatched, ['Jorvik Lovell', 'Brisco Tamber']); },
});

defect('A1-04', 'two rows of the file end on one player: the better rank wins and the page still says 100% matched', {
  run: () => buildRankingLookup([row(8, 'Jorvik Lovell', 'WR', 'ARI'), row(90, 'Jalen Lovell', 'WR', 'GB')], { 1: p('Jalen Lovell', 'WR', 'GB') }),
  now: ({ byPlayerId, diagnostic }) => { assert.equal(byPlayerId.get('1').rank, 8); assert.equal(diagnostic.rate, 1); },
  want: ({ byPlayerId }) => assert.equal(byPlayerId.get('1').rank, 90),
});

defect('A1-12', 'an accent in the ranking file ("Estimé") makes the player unmatched', {
  run: () => buildRankingLookup([row(150, 'Rémy Estimé', 'RB', 'DEN'), row(160, 'Josué Muñoz', 'WR', 'NYJ')], { 1: p('Remy Estime', 'RB', 'DEN'), 2: p('Josue Munoz', 'WR', 'NYJ') }),
  now: ({ diagnostic }) => assert.deepEqual(diagnostic.unmatched, ['Rémy Estimé', 'Josué Muñoz']),
  want: ({ byPlayerId }) => assert.deepEqual([byPlayerId.get('1')?.rank, byPlayerId.get('2')?.rank], [150, 160]),
});

test('[right] suffixes, dots, apostrophes, short first names, a namesake at another position and defenses by nickname all land correctly', () => {
  const db = { 1: p('Kendrick Wallis', 'WR', 'NYG'), 2: p('Kendrick Wallis III', 'RB', 'SEA'), 3: p('AJ Bronwyn', 'WR', 'NE'), 4: p("De'Marco Oyelar", 'RB', 'MIA'), 5: p('Gabriel Dunmarrow', 'WR', 'JAX'), 6: p('Jonah Allerton', 'LB', 'JAX'), 7: p('Jonah Allerton', 'QB', 'BUF'), KC: { first_name: 'Kansas City', last_name: 'Chiefs', position: 'DEF', fantasy_positions: ['DEF'], team: 'KC' } };
  const r = buildRankingLookup([row(1, 'Kendrick Wallis', 'RB', 'SEA'), row(2, 'A.J. Bronwyn', 'WR', 'NE'), row(3, 'DeMarco Oyelar Jr.', 'RB', 'MIA'), row(4, 'Gabe Dunmarrow', 'WR', 'JAX'), row(5, 'Jonah Allerton', 'QB', 'BUF'), row(6, 'Chiefs D/ST', '', '')], db);
  assert.deepEqual([...r.byPlayerId].map(([id, x]) => [id, x.rank]).sort((a, b) => a[1] - b[1]).map(([id]) => id), ['2', '3', '4', '5', '7', 'KC']);
  assert.equal(r.diagnostic.rate, 1);
});

test('[right] a corrected weekly file replaces its rows instead of doubling them; two weeks in one set are reported', () => {
  const file = (label, week, at, rows) => ({ id: label + at, label, week, uploadedAt: at, rows });
  const m = mergeWeeklySet({ files: [file('FLEX', 10, 1, [{ name: 'Jalen Lovell', pos: 'WR', proj: 9 }]), file('FLEX2', 11, 2, [{ name: 'Jalen Lovell Jr.', pos: 'WR', proj: 12 }])] });
  assert.deepEqual(m.rows.map((r) => r.proj), [12]); assert.deepEqual(m.mixedWeeks, [10, 11]);
});

test('[checked, harmless] "1.01" style ranks keep their order (only the badge says #1); "$1,234" reads 1234', () => {
  const r = parseRankingsCsv('Rank,Player,Lifetime Value\n1.01,Ann Alder,"$1,234"\n1.02,Bo Birch,900\n1.03,Cy Cedar,800').rows;
  assert.deepEqual(r.map((x) => [x.rank, x.name.split(' ')[0]]), [[1, 'Ann'], [1, 'Bo'], [1, 'Cy']]); assert.equal(r[0].lifetimeValue, 1234);
  assert.equal(parseWeeklyRankingsCsv('Player,Projected Points\nAnn Alder,-\nBo Birch,8.4').rows.length, 1); // no projection, no rank
});
