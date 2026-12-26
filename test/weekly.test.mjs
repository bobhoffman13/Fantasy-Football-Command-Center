// Weekly rankings: parsing, merging, and the lineup ordering they produce.
// Run with: node --test test/
//
// Fixtures are invented files in the shape of a real export: a flex file (RB/WR/TE) and a quarterback
// file, both for week 1. Each file restarts its own Rank column at 1, which is the
// central hazard this feature has to handle correctly.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { parseWeeklyRankingsCsv, parseRankingsCsv } from '../js/lib/csv.js';
import { mergeWeeklySet, weeklySetUpdatedAt } from '../js/lib/weekly.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (n) => readFileSync(join(here, 'fixtures', n), 'utf8');

const FLEX = fixture('flex-week1-half.csv');
const QB = fixture('qb-week1-half.csv');

// --- parsing ---

test('parses the flex file: rows, week, positions, projections', () => {
  const r = parseWeeklyRankingsCsv(FLEX);
  assert.equal(r.error, null);
  assert.equal(r.rows.length, 220);
  assert.equal(r.week, 1);
  assert.deepEqual(r.positions, ['RB', 'TE', 'WR']);

  const gibbs = r.rows.find((x) => x.name === 'Jahmyr Gibbs');
  assert.equal(gibbs.proj, 25.1);
  assert.equal(gibbs.pos, 'RB');
  assert.equal(gibbs.team, 'DET');       // from the "Team Abbrev" header
  assert.equal(gibbs.opponent, 'NO');
  assert.equal(gibbs.oppRankVsPos, 11);
  assert.equal(gibbs.impliedTotal, 27.5);
});

test('parses the quarterback file', () => {
  const r = parseWeeklyRankingsCsv(QB);
  assert.equal(r.error, null);
  assert.equal(r.rows.length, 32);
  assert.equal(r.week, 1);
  assert.deepEqual(r.positions, ['QB']);
  assert.equal(r.rows.find((x) => x.name === 'Justin Herbert').proj, 23);
});

test('placeholder dashes become null rather than zero', () => {
  // Snap share and last-week points are "-" in a week 1 file. Zero would be a lie:
  // it would read as "played no snaps" instead of "not measured yet".
  const gibbs = parseWeeklyRankingsCsv(FLEX).rows.find((x) => x.name === 'Jahmyr Gibbs');
  assert.equal(gibbs.snapShare, null);
  assert.equal(gibbs.lastWeekPoints, null);
});

test('a file without projections is rejected with an actionable message', () => {
  const csv = 'Rank,Player,Position\n1,Some Guy,RB\n';
  const r = parseWeeklyRankingsCsv(csv);
  assert.equal(r.rows.length, 0);
  assert.match(r.error, /projected points/i);
});

test('season parser still works and now reads "Team Abbrev"', () => {
  const csv = 'Rank,Player,Team Abbrev,Position\n1,Jahmyr Gibbs,DET,RB\n2,Bijan Robinson,ATL,RB\n';
  const r = parseRankingsCsv(csv);
  assert.equal(r.error, null);
  assert.equal(r.rows[0].team, 'DET');
  assert.equal(r.rows[0].rank, 1);
});

// --- merging: the per-file Rank collision ---

function buildSet() {
  const flex = parseWeeklyRankingsCsv(FLEX);
  const qb = parseWeeklyRankingsCsv(QB);
  return {
    id: 'w1',
    name: 'Half PPR',
    files: [
      { id: 'f1', label: 'RB/TE/WR', rows: flex.rows, week: flex.week, uploadedAt: 1000 },
      { id: 'f2', label: 'QB', rows: qb.rows, week: qb.week, uploadedAt: 2000 },
    ],
  };
}

test('merging keeps every player from both files', () => {
  const m = mergeWeeklySet(buildSet());
  assert.equal(m.rows.length, 252); // 220 flex + 32 quarterbacks
  assert.equal(m.week, 1);
  assert.equal(m.mixedWeeks, null);
  assert.deepEqual(m.countsByPosition, { RB: 80, WR: 100, TE: 40, QB: 32 });
});

test('the two "rank 1" players from different files get distinct overall ranks', () => {
  // This is the whole point. Gibbs is rank 1 of the flex file at 25.1 projected and
  // Herbert is rank 1 of the quarterback file at 23. Trusting either file's own
  // Rank column would tie them and make every FLEX and SUPER_FLEX pick a coin flip.
  const m = mergeWeeklySet(buildSet());
  const gibbs = m.rows.find((r) => r.name === 'Jahmyr Gibbs');
  const herbert = m.rows.find((r) => r.name === 'Justin Herbert');
  assert.equal(gibbs.rank, 1);
  assert.equal(herbert.rank, 2);   // 23 projected, immediately behind Gibbs at 25.1
  assert.notEqual(gibbs.rank, herbert.rank);
  assert.ok(gibbs.proj > herbert.proj);
});

test('overall rank is strictly ordered by projection, descending', () => {
  const m = mergeWeeklySet(buildSet());
  for (let i = 1; i < m.rows.length; i++) {
    assert.ok(m.rows[i - 1].proj >= m.rows[i].proj, `row ${i} out of order`);
    assert.equal(m.rows[i].rank, i + 1);
  }
});

test('positional rank restarts per position', () => {
  const m = mergeWeeklySet(buildSet());
  const topBy = (pos) => m.rows.filter((r) => r.pos === pos).sort((a, b) => a.posRank - b.posRank)[0];
  assert.equal(topBy('RB').name, 'Jahmyr Gibbs');
  assert.equal(topBy('QB').name, 'Justin Herbert');
  assert.equal(topBy('QB').posRank, 1);
  assert.equal(topBy('TE').name, 'Brock Bowers');
  // Every position numbers from 1 with no gaps.
  for (const pos of ['QB', 'RB', 'WR', 'TE']) {
    const ranks = m.rows.filter((r) => r.pos === pos).map((r) => r.posRank).sort((a, b) => a - b);
    assert.deepEqual(ranks, ranks.map((_, i) => i + 1));
  }
});

test('re-uploading a file replaces its rows instead of duplicating them', () => {
  const set = buildSet();
  const flex = parseWeeklyRankingsCsv(FLEX);
  // Same label, later timestamp, one row trimmed off — simulates next week's file.
  set.files = set.files.filter((f) => f.label !== 'RB/TE/WR');
  set.files.push({ id: 'f3', label: 'RB/TE/WR', rows: flex.rows.slice(0, 100), week: 2, uploadedAt: 3000 });
  const m = mergeWeeklySet(set);
  assert.equal(m.rows.length, 132); // 100 flex + 32 quarterbacks, no duplicates
});

test('mixed weeks across files are reported so the UI can warn', () => {
  const set = buildSet();
  set.files[1] = { ...set.files[1], week: 2 };
  const m = mergeWeeklySet(set);
  assert.deepEqual(m.mixedWeeks, [1, 2]);
});

test('name suffixes collapse so one player cannot appear twice', () => {
  const set = {
    id: 'x',
    files: [
      { id: 'a', label: 'A', week: 1, uploadedAt: 1, rows: [{ name: 'Kenneth Walker III', pos: 'RB', proj: 12 }] },
      { id: 'b', label: 'B', week: 1, uploadedAt: 2, rows: [{ name: 'Kenneth Walker', pos: 'RB', proj: 15 }] },
    ],
  };
  const m = mergeWeeklySet(set);
  assert.equal(m.rows.length, 1);
  assert.equal(m.rows[0].proj, 15); // the later file wins
});

test('weeklySetUpdatedAt reports the newest file', () => {
  assert.equal(weeklySetUpdatedAt(buildSet()), 2000);
});

// --- TE premium ---

import { applyTePremium, TE_REC_PER_POINT } from '../js/lib/weekly.js';

const flexSet = () => mergeWeeklySet({ files: [
  { id: 'f', label: 'Flex', rows: parseWeeklyRankingsCsv(FLEX).rows, week: 1, uploadedAt: 1 },
] });

test('TE premium: no bonus leaves the set untouched', () => {
  const m = flexSet();
  assert.equal(applyTePremium(m, 0), m);
});

test('TE premium: estimates receptions and raises only TE projections', () => {
  const m = flexSet();
  const adj = applyTePremium(m, 0.5);
  const before = m.rows.find((r) => r.name === 'Brock Bowers');
  const after = adj.rows.find((r) => r.name === 'Brock Bowers');
  assert.equal(after.projBase, 12.4);
  assert.equal(after.tePremium, Math.round(12.4 * TE_REC_PER_POINT * 0.5 * 10) / 10); // 3.1
  assert.equal(after.proj, 15.5);
  assert.equal(after.tePremiumEstimated, true);
  assert.ok(after.rank < before.rank, 'boosted TE climbs the overall ranking');
  assert.equal(after.posRank, before.posRank, 'TE order among TEs is unchanged');

  const gibbs = adj.rows.find((r) => r.name === 'Jahmyr Gibbs');
  assert.equal(gibbs.proj, 25.1);
  assert.equal(gibbs.tePremium, undefined);

  // Ranks stay a clean 1..n ordered by projection.
  adj.rows.forEach((r, i) => assert.equal(r.rank, i + 1));
  for (let i = 1; i < adj.rows.length; i++) assert.ok(adj.rows[i - 1].proj >= adj.rows[i].proj);
  // Input set is not mutated.
  assert.equal(before.proj, 12.4);
});

test('TE premium: uses a receptions column when the file has one', () => {
  const csv = 'Name,Position,Projected Points,Receptions\nTight End,TE,10,6.2\nWide Out,WR,12,7\n';
  const parsed = parseWeeklyRankingsCsv(csv);
  assert.equal(parsed.rows[0].rec, 6.2);
  const adj = applyTePremium(mergeWeeklySet({ files: [{ id: 'a', rows: parsed.rows, uploadedAt: 1 }] }), 0.5);
  const te = adj.rows.find((r) => r.pos === 'TE');
  assert.equal(te.proj, 13.1);
  assert.equal(te.tePremiumEstimated, false);
  assert.equal(te.rank, 1); // overtakes the WR
});

test('an old kicker or defense file does not make the whole set old, and its rows are left out', () => {
  const row = (name, pos, proj) => ({ name, pos, proj });
  const set = { files: [
    { id: 'k', label: 'K', week: 15, uploadedAt: 1, rows: [row('Kicker One', 'K', 8)] },
    { id: 'd', label: 'DST', week: 15, uploadedAt: 2, rows: [{ name: 'Example Defense', pos: 'DEF', team: 'AAA', proj: 7 }] },
    { id: 'q', label: 'QB', week: 16, uploadedAt: 3, rows: [row('Quarterback One', 'QB', 20)] },
    { id: 'f', label: 'FLEX', week: 16, uploadedAt: 4, rows: [row('Runner One', 'RB', 15)] },
  ] };
  const m = mergeWeeklySet(set);
  assert.equal(m.week, 16, 'the set keeps the main files’ week');
  assert.equal(m.mixedWeeks, null);
  assert.deepEqual(m.stalePositions, { DEF: 15, K: 15 });
  assert.deepEqual(m.rows.map((r) => r.pos).sort(), ['QB', 'RB'], 'old K and DST rows do not drive advice');
  // Newer than the main files is not "stale".
  set.files[0].week = 17; set.files[1].week = 17;
  const n = mergeWeeklySet(set);
  assert.equal(n.stalePositions, null);
  assert.equal(n.rows.length, 4);
});

test('main files disagreeing: the set counts as the OLDEST week, and says so', () => {
  const set = { files: [
    { id: 'q', label: 'QB', week: 15, uploadedAt: 1, rows: [{ name: 'Quarterback One', pos: 'QB', proj: 20 }] },
    { id: 'f', label: 'FLEX', week: 16, uploadedAt: 2, rows: [{ name: 'Runner One', pos: 'RB', proj: 15 }] },
  ] };
  const m = mergeWeeklySet(set);
  assert.equal(m.week, 15);
  assert.deepEqual(m.mixedWeeks, [15, 16]);
});
