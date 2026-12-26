// What the Home plan does with a merged weekly set whose files are for different weeks (js/lib/weekly.js -> js/lib/actionplan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeWeeklySet } from '../js/lib/weekly.js';
import { recommendActions } from '../js/lib/actionplan.js';

const standing = (ownerId, wins) => ({ ownerId, wins, losses: 8 - wins, ties: 0 });
const standings = Array.from({ length: 8 }, (_, i) => standing(i === 0 ? 'me' : `o${i}`, 8 - i));
const P = (id, pos, rank, weekly) => ({ playerId: id, name: id, positions: [pos], rank, startable: true, questionable: false, weekly,
  lifetimeValue: null, lifetimeValueChange: null, consensus: null, consensusValueAdj: null, age: null, injuryStatus: null });
const NFL = { season_type: 'regular', display_week: 16, week: 16 };
const file = (id, label, week, uploadedAt, rows) => ({ id, label, week, uploadedAt, rows: rows.map(([name, pos, proj]) => ({ name, pos, proj, team: 'KC' })) });

// ids are the players' names; the merged rows decide who has a projection, as the real lookup does.
function plan(files, mine, slots, starters) {
  const merged = mergeWeeklySet({ files });
  const byId = new Map(merged.rows.map((r) => [r.name, { proj: r.proj, rank: r.rank, pos: r.pos, team: 'KC' }]));
  const players = mine.map(([id, pos]) => P(id, pos, 50, byId.get(id)));
  const res = recommendActions({ league: { roster_positions: slots, settings: { playoff_teams: 6 } }, myRoster: { starters }, myPlayers: players,
    nflState: NFL, weekly: { ...merged, byPlayerId: byId }, standings, myOwnerId: 'me' });
  return res.actions.map((a) => a.title);
}

test('an old QB file next to a current flex file: no point-based swap, and "Load your week 16 rankings"', () => {
  const titles = plan([
    file('q', 'QB', 15, 1, [['qb1', 'QB', 20]]),
    file('f', 'FLEX', 16, 2, [['rb1', 'RB', 5], ['rb3', 'RB', 15]]),
  ], [['qb1', 'QB'], ['rb1', 'RB'], ['rb3', 'RB']], ['QB', 'RB', 'BN'], ['qb1', 'rb1']);
  assert.ok(titles.includes('Load your week 16 rankings'), titles.join(' | '));
  assert.ok(!titles.some((t) => t.startsWith('Start ')), titles.join(' | '));
});

test('a week-15 defense file next to week-16 main files: no defense swap from those projections', () => {
  const titles = plan([
    file('f', 'FLEX', 16, 2, [['rb1', 'RB', 10]]),
    file('d', 'DST', 15, 3, [['d1', 'DEF', 3], ['d2', 'DEF', 12]]),
  ], [['rb1', 'RB'], ['d1', 'DEF'], ['d2', 'DEF']], ['RB', 'DEF', 'BN'], ['rb1', 'd1']);
  assert.ok(!titles.some((t) => /d2|d1/.test(t) && /^Start /.test(t)), titles.join(' | '));
  assert.ok(!titles.includes('Load your week 16 rankings'), 'the main files are current');
});
