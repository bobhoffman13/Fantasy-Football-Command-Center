// CSV import: delimiters, quoting, column aliases, rank fallback, weekly files, defenses.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseRankingsCsv, parseWeeklyRankingsCsv, inferDefense } from '../js/lib/csv.js';

test('season: comma file maps columns, upper-cases pos/team, sorts by rank', () => {
  const { rows, error } = parseRankingsCsv('Player,Rank,Pos,Team,Score\nB Player,2,wr,sf,80.5\nA Player,1,rb,kc,90\n');
  assert.equal(error, null);
  assert.deepEqual(rows.map((r) => r.name), ['A Player', 'B Player']);
  assert.equal(rows[0].pos, 'RB');
  assert.equal(rows[0].team, 'KC');
  assert.equal(rows[0].score, 90);
  assert.equal(rows[1].score, 80.5);
});

test('season: semicolon and tab delimiters are detected', () => {
  const semi = parseRankingsCsv('name;rank;pos\nA B;1;QB\nC D;2;RB');
  assert.deepEqual(semi.rows.map((r) => [r.name, r.rank, r.pos]), [['A B', 1, 'QB'], ['C D', 2, 'RB']]);
  const tab = parseRankingsCsv('name\trank\nA B\t3\nC D\t4');
  assert.deepEqual(tab.rows.map((r) => r.rank), [3, 4]);
});

test('season: quoted fields keep commas and escaped quotes', () => {
  const { rows } = parseRankingsCsv('player,rank\n"Smith, John",1\n"Dwayne ""The Rock"" J",2\n');
  assert.equal(rows[0].name, 'Smith, John');
  assert.equal(rows[1].name, 'Dwayne "The Rock" J');
});

test('season: every documented column alias is recognised', () => {
  const nameAliases = ['player', 'name', 'player_name', 'full_name'];
  for (const a of nameAliases) assert.equal(parseRankingsCsv(`${a}\nX Y`).rows[0].name, 'X Y', a);
  for (const a of ['overall_rank', 'rank', 'overall']) assert.equal(parseRankingsCsv(`name,${a}\nX Y,7`).rows[0].rank, 7, a);
  for (const a of ['position', 'pos']) assert.equal(parseRankingsCsv(`name,${a}\nX Y,te`).rows[0].pos, 'TE', a);
  for (const a of ['team', 'nfl_team']) assert.equal(parseRankingsCsv(`name,${a}\nX Y,dal`).rows[0].team, 'DAL', a);
  for (const a of ['composite_score', 'score', 'pp_score', 'composite']) assert.equal(parseRankingsCsv(`name,${a}\nX Y,12.5`).rows[0].score, 12.5, a);
});

test('season: headers are case/punctuation-insensitive ("Overall Rank", "NFL Team")', () => {
  const { rows } = parseRankingsCsv('Full Name,Overall Rank,NFL Team\nX Y,5,buf');
  assert.deepEqual([rows[0].rank, rows[0].team], [5, 'BUF']);
});

test('season: missing rank column falls back to row order, skipping nameless rows', () => {
  const { rows } = parseRankingsCsv('name,pos\nFirst One,QB\n,RB\nSecond Two,WR\nThird Three,TE');
  assert.deepEqual(rows.map((r) => [r.name, r.rank]), [['First One', 1], ['Second Two', 2], ['Third Three', 3]]);
});

test('season: an unparseable rank cell falls back to its row position', () => {
  const { rows } = parseRankingsCsv('name,rank\nA One,1\nB Two,n/a\nC Three,3');
  assert.equal(rows.find((r) => r.name === 'B Two').rank, 2);
});

test('season: lifetime value columns parse with currency/thousands noise; bad values are null', () => {
  const { rows } = parseRankingsCsv('name,lifetime_value,lifetime_value_change\nA One,"$1,234",+12\nB Two,-,N/A');
  assert.equal(rows[0].lifetimeValue, 1234);
  assert.equal(rows[0].lifetimeValueChange, 12);
  assert.equal(rows[1].lifetimeValue, null);
  assert.equal(rows[1].lifetimeValueChange, null);
});

test('season: generic "value" column feeds score, not lifetime value', () => {
  const { rows } = parseRankingsCsv('name,value\nA One,55');
  assert.equal(rows[0].score, 55);
  assert.equal(rows[0].lifetimeValue, null);
});

test('season: CRLF and blank lines are tolerated', () => {
  const { rows } = parseRankingsCsv('name,rank\r\nA One,1\r\n\r\nB Two,2\r\n');
  assert.equal(rows.length, 2);
});

test('season: errors for empty file, header-only, and no name column', () => {
  assert.match(parseRankingsCsv('').error, /empty/i);
  assert.match(parseRankingsCsv('   \n ').error, /empty/i);
  assert.match(parseRankingsCsv('name,rank').error, /header row and at least one data row/);
  const noName = parseRankingsCsv('foo,bar\n1,2');
  assert.match(noName.error, /No name column/);
  assert.match(noName.error, /foo, bar/, 'lists the columns it found');
  assert.deepEqual(noName.rows, []);
  assert.match(parseRankingsCsv('name,rank\n,1\n,2').error, /No valid rows/);
});

test('season: defense rows with no position are tagged DEF and get their team', () => {
  const { rows } = parseRankingsCsv('name,rank\nChiefs,1\nChiefs D/ST,2');
  assert.deepEqual(rows.map((r) => [r.pos, r.team]), [['DEF', 'KC'], ['DEF', 'KC']]);
});

test('inferDefense leaves rows with an explicit position, and ordinary players, alone', () => {
  assert.deepEqual(inferDefense({ name: 'Chiefs', pos: 'WR', team: '' }), { name: 'Chiefs', pos: 'WR', team: '' });
  assert.deepEqual(inferDefense({ name: 'Patrick Mahomes', pos: '', team: 'KC' }), { name: 'Patrick Mahomes', pos: '', team: 'KC' });
  assert.deepEqual(inferDefense({ name: 'Bears', pos: '', team: '' }), { name: 'Bears', pos: 'DEF', team: 'CHI' });
  assert.equal(inferDefense({ name: 'Bears', pos: '', team: 'chi' }).team, 'chi', 'existing team is kept');
});

// --- weekly ---------------------------------------------------------------------

test('weekly: parses projections and context, ignores the Rank column', () => {
  const csv = 'Player,Rank,Pos,Team,Week,Projected Points,Opponent,Receptions\nAaa Bbb,1,rb,kc,5,18.4,den,4.5\nCcc Ddd,1,qb,buf,5,22.1,mia,\n';
  const res = parseWeeklyRankingsCsv(csv);
  assert.equal(res.error, null);
  assert.equal(res.week, 5);
  assert.deepEqual(res.positions, ['QB', 'RB']);
  assert.equal(res.rows[0].proj, 18.4);
  assert.equal(res.rows[0].opponent, 'DEN');
  assert.equal(res.rows[0].rec, 4.5);
  assert.equal(res.rows[1].rec, null);
  assert.ok(!('rank' in res.rows[0]), 'no rank: duplicate ranks across files are meaningless');
});

test('weekly: projection aliases; rows without a projection are dropped', () => {
  for (const a of ['projected_points', 'proj_pts', 'projected', 'projection', 'fpts', 'pts']) {
    assert.equal(parseWeeklyRankingsCsv(`name,${a}\nX Y,9.5`).rows[0].proj, 9.5, a);
  }
  const res = parseWeeklyRankingsCsv('name,proj\nA One,10\nB Two,-\nC Three,\nD Four,N/A\nE Five,0');
  assert.deepEqual(res.rows.map((r) => r.name), ['A One', 'E Five'], 'zero is a real projection');
});

test('weekly: a file without a projection column is rejected with a clear error', () => {
  const res = parseWeeklyRankingsCsv('name,rank\nA One,1');
  assert.deepEqual(res.rows, []);
  assert.match(res.error, /No projected points column/);
});

test('weekly: no-name-column, empty, and all-rows-invalid errors', () => {
  assert.match(parseWeeklyRankingsCsv('foo,proj\n1,2').error, /No name column/);
  assert.match(parseWeeklyRankingsCsv('').error, /empty/i);
  assert.match(parseWeeklyRankingsCsv('name,proj\nA One,-').error, /No valid rows/);
});

test('weekly: file week is the value most rows agree on; none when absent', () => {
  assert.equal(parseWeeklyRankingsCsv('name,proj,wk\nA,1,3\nB,2,4\nC,3,4').week, 4);
  assert.equal(parseWeeklyRankingsCsv('name,proj\nA,1').week, null);
});

test('weekly: numeric cleanup handles signs and thousands separators', () => {
  const res = parseWeeklyRankingsCsv('name,proj,implied_total,snap_share\nA One,"1,000.5",24.5,85%');
  assert.equal(res.rows[0].proj, 1000.5);
  assert.equal(res.rows[0].impliedTotal, 24.5);
  assert.equal(res.rows[0].snapShare, 85);
});

test('weekly: defense rows with no position are tagged DEF', () => {
  const res = parseWeeklyRankingsCsv('name,proj\nChiefs,8.2\nPatrick Mahomes,22');
  assert.deepEqual([res.rows[0].pos, res.rows[0].team], ['DEF', 'KC']);
  assert.equal(res.rows[1].pos, '');
});
