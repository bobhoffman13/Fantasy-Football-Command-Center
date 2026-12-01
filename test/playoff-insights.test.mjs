// Playoff insights: remaining schedule, games that matter, points-for tiebreakers, and
// the hype-style league update built from them.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildSeasonModel, analyzeRace, currentStandings } from '../js/lib/playoffs.js';
import { simulatePlayoffs } from '../js/lib/playoffsim.js';
import { buildInsights, pfHoldChance, tieLine, tiebreakPhrase, firstRound, scheduleText, sosTag } from '../js/lib/playoffinsights.js';
import { buildLeagueUpdate } from '../js/lib/playoffmsg.js';

// 8 teams, top 4 in (no byes), 2 weeks left. pf in whole points; history drives the score model.
function league({ teams, future, past = 10, spots = 4, tiebreaker = 'pf' }) {
  const rosters = teams.map(([id, w, l, pf]) => ({ roster_id: id, owner_id: `u${id}`, settings: { wins: w, losses: l, ties: 0, fpts: pf, fpts_decimal: 0 } }));
  const mbw = {};
  for (let wk = 1; wk <= past; wk++) {
    // round-robin-ish history so every team has scores averaging pf/past with real spread
    mbw[wk] = teams.flatMap(([id, , , pf], i) => [{ roster_id: id, matchup_id: Math.floor(i / 2) + 1, points: pf / past + ((wk * 7 + id * 13) % 41) - 20 }]);
  }
  for (const [wk, pairs] of Object.entries(future)) {
    mbw[wk] = pairs.flatMap(([a, b], m) => [{ roster_id: a, matchup_id: m + 1, points: 0 }, { roster_id: b, matchup_id: m + 1, points: 0 }]);
  }
  const model = buildSeasonModel({ league: { settings: { playoff_teams: spots, playoff_week_start: past + Object.keys(future).length + 1 } }, rosters, matchupsByWeek: mbw, nameFor: (r) => `T${r.roster_id}` });
  const ranked = currentStandings(model, tiebreaker);
  const analysis = analyzeRace(model, tiebreaker);
  const odds = simulatePlayoffs(model, { iterations: 3000, tiebreaker });
  return { model, ranked, analysis, odds, ins: buildInsights({ model, ranked, analysis, odds, tiebreaker }) };
}

const base = () => league({
  teams: [[1, 9, 1, 1300], [2, 8, 2, 1250], [3, 6, 4, 1180], [4, 5, 5, 1210], [5, 5, 5, 1100], [6, 4, 6, 1150], [7, 2, 8, 990], [8, 1, 9, 950]],
  future: { 11: [[1, 2], [3, 4], [5, 6], [7, 8]], 12: [[1, 3], [2, 4], [5, 7], [6, 8]] },
});

test('a points-for lead turns into a realistic chance to hold', () => {
  const sm = { params: { 1: { mean: 110, sd: 25 }, 2: { mean: 110, sd: 25 } } };
  const A = { rosterId: 1 }; const B = { rosterId: 2 };
  // 76 PF with 3 weeks of ±25-pt weekly swings each: ~89%, not "locked".
  assert.ok(Math.abs(pfHoldChance(76, A, B, 3, sm) - 0.89) < 0.02);
  assert.equal(pfHoldChance(0, A, B, 2, sm), 0.5);
  assert.equal(pfHoldChance(5, A, B, 0, sm), 1, 'final once no weeks remain');
  // A better-scoring trailer is more likely to flip it.
  const hot = { params: { 1: { mean: 100, sd: 25 }, 2: { mean: 125, sd: 25 } } };
  assert.ok(pfHoldChance(40, A, B, 3, hot) < pfHoldChance(40, A, B, 3, sm));
});

test('remaining schedule and strength of schedule', () => {
  const { ins } = base();
  assert.equal(scheduleText(ins, 3), 'T4 (5-5), T1 (9-1)');
  // T2 and T3 both face T1 and T4 (the best scorers left): the two toughest paths.
  assert.ok([sosTag(ins, 2), sosTag(ins, 3)].includes('🧗 toughest schedule left'));
  assert.match(sosTag(ins, 2) + sosTag(ins, 3), /🧗.*🧗/);
  assert.match(sosTag(ins, 8) + sosTag(ins, 6) + sosTag(ins, 7), /🍰/);
});

test('games are ranked by how much they swing the race, with stakes', () => {
  const { ins } = base();
  assert.equal(ins.week, 11);
  assert.ok(ins.games.length === 4);
  for (let i = 1; i < ins.games.length; i++) assert.ok(ins.games[i - 1].leverage >= ins.games[i].leverage);
  const bubble = ins.games.find((g) => [g.a.rosterId, g.b.rosterId].sort().join() === '3,4');
  assert.equal(bubble.kind, 'bubble');
  assert.ok(ins.gameOfWeek, 'a game of the week is picked');
  const settled = ins.games.find((g) => [g.a.rosterId, g.b.rosterId].sort().join() === '1,2');
  assert.equal(settled.kind, 'other', 'two clinched teams with no byes at stake: not hyped');
});

test('a contender facing an eliminated team is a spoiler alert', () => {
  const { ins, analysis } = league({
    teams: [[1, 9, 1, 1300], [2, 8, 2, 1250], [3, 6, 4, 1180], [4, 5, 5, 1210], [5, 5, 5, 1100], [6, 4, 6, 1150], [7, 2, 8, 990], [8, 1, 9, 950]],
    future: { 11: [[1, 2], [3, 8], [4, 7], [5, 6]], 12: [[1, 3], [2, 4], [5, 7], [6, 8]] },
  });
  assert.equal(analysis.get(8).status, 'eliminated');
  const g = ins.games.find((x) => [x.a.rosterId, x.b.rosterId].sort().join() === '3,8');
  assert.equal(g.kind, 'spoiler');
});

test('tiebreaker watch covers the playoff line with real PF numbers', () => {
  const { ins } = base();
  const w = ins.tbWatch.find((x) => x.line === 'playoff');
  assert.ok(w, 'teams on either side of the line are within a game');
  const line = tieLine(w.inside, w.outside, w.detail);
  assert.match(line, /^a tie goes to T\d \(\+\d+\.\d PF, (~\d+% to hold|basically locked)\)$/);
  // From each side's point of view.
  assert.match(tiebreakPhrase(w.inside, w.outside, w.detail), /^(wins a tie with|loses a tie to) T\d/);
});

test('head-to-head tiebreaker shows the series instead of points', () => {
  const { model, ranked, analysis, odds } = base();
  model.h2h[4][5] = { w: 1, l: 0, t: 0 };
  model.h2h[5][4] = { w: 0, l: 1, t: 0 };
  const ins = buildInsights({ model, ranked: currentStandings(model, 'h2h'), analysis, odds, tiebreaker: 'h2h' });
  const w = ins.tbWatch.find((x) => x.line === 'playoff');
  assert.match(tieLine(w.inside, w.outside, w.detail), /series|toss-up/);
});

test('first-round matchups pair seeds around the byes', () => {
  const r = Array.from({ length: 8 }, (_, i) => ({ name: `S${i + 1}` }));
  assert.deepEqual(firstRound(r, 6, 2).map(([, , a, b]) => [a, b]), [[3, 6], [4, 5]]);
  assert.deepEqual(firstRound(r, 8, 0).map(([, , a, b]) => [a, b]), [[1, 8], [2, 7], [3, 6], [4, 5]]);
  assert.deepEqual(firstRound(r, 7, 1).map(([, , a, b]) => [a, b]), [[2, 7], [3, 6], [4, 5]]);
});

test('the league update is short, readable and stable', () => {
  const { model, ranked, analysis, odds } = base();
  const msg = buildLeagueUpdate({ leagueName: 'Rat Dick Dynasty', model, ranked, analysis, odds, tiebreaker: 'pf' });
  assert.match(msg, /^🏆 WEEK 11 PLAYOFF PICTURE\nRat Dick Dynasty · 2 weeks left · top 4 in\n/);
  assert.match(msg, /🔒 IN: /);
  assert.match(msg, /🫧 BUBBLE\n• /);
  assert.match(msg, /🔥 GAME OF THE WEEK: .+ vs .+\n.+/);
  assert.ok(msg.split('\n').length <= 25);
  assert.ok(!/\[[A-Z ]+\]/.test(msg), 'no unfilled placeholders');
  assert.equal(msg, buildLeagueUpdate({ leagueName: 'Rat Dick Dynasty', model, ranked, analysis, odds, tiebreaker: 'pf' }));
});

test('spoiler watch: eliminated teams that can wreck a contender this week come first', () => {
  const { model, ranked, analysis, odds } = league({
    teams: [[1, 9, 1, 1300], [2, 8, 2, 1250], [3, 6, 4, 1180], [4, 5, 5, 1210], [5, 5, 5, 1100], [6, 4, 6, 1150], [7, 2, 8, 990], [8, 1, 9, 950]],
    future: { 11: [[1, 2], [3, 8], [4, 7], [5, 6]], 12: [[1, 3], [2, 4], [5, 7], [6, 8]] },
  });
  const msg = buildLeagueUpdate({ leagueName: 'L', model, ranked, analysis, odds, tiebreaker: 'pf' });
  const block = msg.split('😈 SPOILER WATCH\n')[1].split('\n\n')[0].split('\n');
  assert.ok(block.length >= 2 && block.length <= 4);
  assert.match(block[0], /^• This week · T[78] can (end T\d’s season 💀|drop T\d to .+|wreck T\d)$/);
  assert.ok(block.some((l) => /^• Wk 12 · T[78] can wreck T[56] \(.+\)$/.test(l)), block.join('\n'));
});

test('final standings post shows the field and first-round matchups', () => {
  const { model } = league({
    teams: [[1, 12, 0, 1500], [2, 10, 2, 1400], [3, 8, 4, 1300], [4, 7, 5, 1250], [5, 6, 6, 1200], [6, 5, 7, 1150], [7, 2, 10, 1000], [8, 1, 11, 900]],
    future: {}, past: 12, spots: 6,
  });
  const ranked = currentStandings(model);
  const msg = buildLeagueUpdate({ leagueName: 'L', model, ranked, analysis: analyzeRace(model), odds: null, tiebreaker: 'pf' });
  assert.equal(msg, [
    '🏁 FINAL STANDINGS · L',
    '',
    '🎟️ IN: #1 T1 😴, #2 T2 😴, #3 T3, #4 T4, #5 T5, #6 T6',
    '🥊 ROUND 1: #3 T3 vs #6 T6 · #4 T4 vs #5 T5',
    '💀 OUT: T7, T8',
  ].join('\n'));
});
