// Team codes in ranking files (js/lib/teams.js, js/lib/csv.js). The real PlayerProfiler files use exactly the 32 standard
// Sleeper codes ("Team Abbrev" in weekly files, "Team" in the dynasty file) and "-" for a free agent. Invented players only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTeam, NFL_TEAMS } from '../js/lib/teams.js';
import { parseRankingsCsv, parseWeeklyRankingsCsv } from '../js/lib/csv.js';

const CODES = 'ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS'.split(' ');

test('all 32 standard Sleeper codes are known and map to themselves', () => {
  assert.equal(CODES.length, 32);
  assert.deepEqual(Object.keys(NFL_TEAMS).sort(), [...CODES].sort());
  for (const c of CODES) { assert.equal(normalizeTeam(c), c); assert.equal(normalizeTeam(c.toLowerCase()), c); }
});

test('older codes still map to the standard ones', () => {
  for (const [old, now] of [['JAC', 'JAX'], ['WSH', 'WAS'], ['LA', 'LAR'], ['OAK', 'LV'], ['SD', 'LAC'], ['STL', 'LAR']]) assert.equal(normalizeTeam(old), now, old);
});

test('a dash, blanks and junk are no team', () => {
  for (const v of ['-', '–', '', ' ', null, undefined, 'FA', 'N/A', '??']) assert.equal(normalizeTeam(v), '', String(v));
});

test('weekly file ("Team Abbrev"): every standard code is kept as it is', () => {
  const body = CODES.map((c, i) => `Player ${i},${c},WR,${10 + i},1`).join('\n');
  const { rows, error } = parseWeeklyRankingsCsv(`Full Name,Team Abbrev,Position,Projected Points,Week\n${body}\n`);
  assert.equal(error ?? null, null);
  assert.deepEqual(rows.map((r) => r.team), CODES);
  assert.ok(rows.every((r) => normalizeTeam(r.team) === r.team));
});

test('dynasty file ("Team"): codes are kept; "-" (free agent) becomes no team rather than a team named "-"', () => {
  const lines = [...CODES.map((c, i) => `Player ${i},${i + 1},WR,${c}`), 'Free Agent One,40,WR,-'].join('\n');
  const { rows, error } = parseRankingsCsv(`Player,Rank,Pos,Team\n${lines}\n`);
  assert.equal(error ?? null, null);
  assert.deepEqual(rows.slice(0, 32).map((r) => r.team), CODES);
  assert.equal(rows.find((r) => r.name === 'Free Agent One').team, '');
});

test('weekly file: a "-" team is no team either', () => {
  const { rows } = parseWeeklyRankingsCsv('Full Name,Team Abbrev,Position,Projected Points\nFree Agent Two,-,RB,5\n');
  assert.equal(rows[0].team, '');
});
