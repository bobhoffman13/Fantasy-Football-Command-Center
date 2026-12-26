// League action plan: posture (win now vs build) and the top-5 recommendations.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { leaguePosture, recommendActions, PLAN_SIZE } from '../js/lib/actionplan.js';

// --- fixtures ---------------------------------------------------------------------

const standing = (ownerId, wins, losses = 0, ties = 0) => ({ ownerId, wins, losses, ties });
// 8 teams, me ("me") at the given 1-based seed; leader has 8 wins, everyone else drops one win per seed.
const table = (mySeed, { leaderWins = 8, myWins = null } = {}) => Array.from({ length: 8 }, (_, i) => {
  const wins = i + 1 === mySeed && myWins != null ? myWins : Math.max(0, leaderWins - i);
  return standing(i + 1 === mySeed ? 'me' : `o${i + 1}`, wins, 8 - wins);
});

const REG = { season_type: 'regular', display_week: 5 };
const P = (id, pos, rank, extra = {}) => ({
  playerId: id, name: id, positions: [pos], rank, startable: true, questionable: false,
  lifetimeValue: null, lifetimeValueChange: null, consensus: null, consensusValueAdj: null, age: null, injuryStatus: null,
  ...extra,
});
const league = (roster_positions, playoff_teams = 6) => ({ roster_positions, settings: { playoff_teams } });
const byKey = (res, key) => res.actions.find((a) => a.key === key);
const keys = (res) => res.actions.map((a) => a.key);

// --- leaguePosture ------------------------------------------------------------------

test('redraft is pure win-now regardless of the standings', () => {
  const p = leaguePosture({ isDynasty: false, standings: table(8), myOwnerId: 'me', inSeason: true, week: 12 });
  assert.equal(p.key, 'redraft');
  assert.deepEqual([p.wNow, p.wFuture], [1, 0]);
});

test('dynasty before the season (or with no games played) is balanced', () => {
  const pre = leaguePosture({ isDynasty: true, standings: table(1), myOwnerId: 'me', inSeason: false });
  assert.equal(pre.key, 'bubble');
  assert.equal(pre.label, 'Balanced');
  const noGames = leaguePosture({ isDynasty: true, standings: [standing('me', 0, 0), standing('o', 0, 0)], myOwnerId: 'me', inSeason: true, week: 1 });
  assert.equal(noGames.label, 'Balanced');
  const unknownOwner = leaguePosture({ isDynasty: true, standings: table(1), myOwnerId: 'nobody', inSeason: true, week: 9 });
  assert.equal(unknownOwner.label, 'Balanced');
});

test('top seeds are contending, and the weights lean win-now', () => {
  for (const seed of [1, 2, 3]) {
    const p = leaguePosture({ isDynasty: true, standings: table(seed), myOwnerId: 'me', playoffSpots: 6, inSeason: true, week: 6 });
    assert.equal(p.key, 'contending', `seed ${seed}`);
    assert.ok(p.wNow > p.wFuture);
  }
  const p = leaguePosture({ isDynasty: true, standings: table(3), myOwnerId: 'me', playoffSpots: 6, inSeason: true, week: 6 });
  assert.match(p.detail, /3rd seed/);
});

test('contending cutoff follows playoff size: half the field, at least 3', () => {
  const four = (seed) => leaguePosture({ isDynasty: true, standings: table(seed), myOwnerId: 'me', playoffSpots: 8, inSeason: true, week: 6 }).key;
  assert.equal(four(4), 'contending');
  assert.equal(four(5), 'bubble');
  const small = leaguePosture({ isDynasty: true, standings: table(3), myOwnerId: 'me', playoffSpots: 2, inSeason: true, week: 6 });
  assert.equal(small.key, 'contending', 'minimum of 3 seeds');
});

test('mid-table is on the bubble', () => {
  const p = leaguePosture({ isDynasty: true, standings: table(5), myOwnerId: 'me', playoffSpots: 6, inSeason: true, week: 6 });
  assert.equal(p.key, 'bubble');
  assert.equal(p.label, 'On the bubble');
  assert.deepEqual([p.wNow, p.wFuture], [0.55, 0.45]);
});

test('rebuilding needs all three: late in the year, outside the playoff seeds, and too far behind the last seed for the games left', () => {
  const rebuild = (o) => leaguePosture({ isDynasty: true, standings: table(7, { myWins: 0 }), myOwnerId: 'me', playoffSpots: 6, inSeason: true, week: 9, ...o });
  const p = rebuild({});
  assert.equal(p.key, 'rebuilding');
  assert.ok(p.wFuture > p.wNow);
  assert.match(p.detail, /7th of 8/);
  assert.equal(rebuild({ week: 7 }).key, 'bubble', 'too early');
  assert.equal(rebuild({ week: null }).key, 'bubble', 'unknown week is not "late"');
  assert.equal(rebuild({ standings: table(6) }).key, 'bubble', 'still inside the playoff spots');
  assert.equal(rebuild({ standings: table(7, { myWins: 7 }) }).key, 'bubble', 'only one game back');
});

test('ordinal suffixes read correctly in the posture text', () => {
  const fx = (seed) => leaguePosture({ isDynasty: true, standings: table(seed), myOwnerId: 'me', playoffSpots: 8, inSeason: true, week: 6 }).detail;
  assert.match(fx(1), /1st seed/);
  assert.match(fx(2), /2nd seed/);
  assert.match(fx(4), /4th seed/);
});

// --- recommendActions: basics --------------------------------------------------------

test('no roster or no players yields an empty plan, never a throw', () => {
  assert.deepEqual(recommendActions({ league: league(['QB']), myRoster: null, myPlayers: [P('a', 'QB', 1)] }).actions, []);
  const none = recommendActions({ league: league(['QB']), myRoster: { starters: [] }, myPlayers: [] });
  assert.deepEqual([none.actions, none.candidates], [[], 0]);
  assert.deepEqual(recommendActions().actions, []);
  assert.deepEqual(recommendActions(undefined).posture.key, 'redraft');
});

test('an unfillable starting slot in season is the top recommendation', () => {
  const res = recommendActions({
    league: league(['QB', 'RB', 'K', 'BN']),
    myRoster: { starters: ['qb1', 'rb1'] },
    myPlayers: [P('qb1', 'QB', 10), P('rb1', 'RB', 5)],
    nflState: REG,
  });
  assert.equal(res.actions[0].key, 'slot:K');
  assert.equal(res.actions[0].category, 'lineup');
  assert.equal(res.actions[0].rank, 1);
  assert.equal(res.actions[0].cta.view, 'freeagents');
});

test('offseason produces no lineup actions', () => {
  const res = recommendActions({
    league: league(['QB', 'RB', 'K', 'BN']),
    myRoster: { starters: [] },
    myPlayers: [P('qb1', 'QB', 10), P('rb1', 'RB', 5)],
    nflState: { season_type: 'off', display_week: 1 },
  });
  assert.deepEqual(res.actions, []);
});

test('a bench player the rankings prefer over a starter triggers a start/sit swap', () => {
  const res = recommendActions({
    league: league(['QB', 'RB', 'RB', 'BN']),
    myRoster: { starters: ['qb1', 'rb1', 'rb2'] },
    myPlayers: [P('qb1', 'QB', 10), P('rb1', 'RB', 5), P('rb2', 'RB', 200), P('rb3', 'RB', 20)],
    nflState: REG,
  });
  const a = byKey(res, 'lineup:rb2>rb3');
  assert.ok(a, keys(res).join());
  assert.equal(a.title, 'Start rb3 over rb2');
  assert.match(a.detail, /180 spots higher/);
  assert.equal(a.nowImpact, 1);
});

test('no swap when the current starters are already the best available', () => {
  const res = recommendActions({
    league: league(['QB', 'RB', 'RB', 'BN']),
    myRoster: { starters: ['qb1', 'rb1', 'rb3'] },
    myPlayers: [P('qb1', 'QB', 10), P('rb1', 'RB', 5), P('rb2', 'RB', 200), P('rb3', 'RB', 20)],
    nflState: REG,
  });
  assert.equal(res.actions.filter((a) => a.key.startsWith('lineup:')).length, 0);
});

test('weekly projections drive the swap and the gap is stated in points', () => {
  const W = (proj) => ({ rank: 1000 - proj, proj, opponent: 'DEN' });
  const res = recommendActions({
    league: league(['QB', 'RB', 'BN']),
    myRoster: { starters: ['qb1', 'rb1'] },
    myPlayers: [
      P('qb1', 'QB', 10, { weekly: W(20) }),
      P('rb1', 'RB', 5, { weekly: W(8) }),
      P('rb2', 'RB', 90, { weekly: W(15) }),
    ],
    nflState: REG,
    weekly: { week: 5 },
  });
  // The recommendation only exists if the weekly path engages (season ranks alone would keep rb1).
  const a = byKey(res, 'lineup:rb1>rb2');
  assert.ok(a, keys(res).join());
  assert.match(a.detail, /7\.0 more points in week 5/);
  assert.ok(a.why.some((w) => /draws DEN/.test(w)));
});

// --- free agents / needs -------------------------------------------------------------

test('a free agent far better than your worst starter at the position is recommended', () => {
  const res = recommendActions({
    league: league([]),
    myRoster: { starters: ['wr1', 'wr2'] },
    myPlayers: [P('wr1', 'WR', 10), P('wr2', 'WR', 100)],
    freeAgents: [P('fa1', 'WR', 40, { age: 22 }), P('fa2', 'WR', 30)],
    nflState: REG,
  });
  const a = byKey(res, 'fa:fa1') || byKey(res, 'fa:fa2');
  assert.ok(a);
  assert.equal(res.actions.filter((x) => x.category === 'freeagent').length, 1, 'one add per position');
  assert.match(a.detail, /spots better than your weakest starting WR/);
});

test('a free agent less than 15 spots better is not worth a move', () => {
  const res = recommendActions({
    league: league([]),
    myRoster: { starters: ['wr1'] },
    myPlayers: [P('wr1', 'WR', 50)],
    freeAgents: [P('fa1', 'WR', 36)],
  });
  assert.deepEqual(res.actions, []);
  const res15 = recommendActions({ league: league([]), myRoster: { starters: ['wr1'] }, myPlayers: [P('wr1', 'WR', 50)], freeAgents: [P('fa1', 'WR', 35)] });
  assert.equal(res15.actions.length, 1, '15 spots is the threshold');
});

test('unranked free agents and non-skill positions are never suggested', () => {
  const res = recommendActions({
    league: league([]),
    myRoster: { starters: ['wr1'] },
    myPlayers: [P('wr1', 'WR', 200)],
    freeAgents: [P('fa1', 'WR', null), P('fa2', 'K', 1)],
  });
  assert.deepEqual(res.actions, []);
});

test('young free agents in dynasty carry future value; in redraft they do not', () => {
  const input = {
    league: league([]),
    myRoster: { starters: ['wr1'] },
    myPlayers: [P('wr1', 'WR', 100)],
    freeAgents: [P('fa1', 'WR', 10, { age: 22 })],
  };
  const dyn = recommendActions({ ...input, isDynasty: true });
  assert.equal(byKey(dyn, 'fa:fa1').horizon, 'both');
  const red = recommendActions({ ...input, isDynasty: false });
  assert.equal(byKey(red, 'fa:fa1').horizon, 'now');
  assert.equal(red.posture.wFuture, 0);
});

test('a position group in the bottom third of the league is flagged as a need', () => {
  const opp = (rosterId, rbLv) => P(`opp${rosterId}`, 'RB', 50, { rosterId, lifetimeValue: rbLv });
  const res = recommendActions({
    league: league(['QB', 'RB', 'WR']),
    myRoster: { starters: ['rb1'] },
    myPlayers: [P('rb1', 'RB', 90, { lifetimeValue: 100 })],
    opponentPlayers: [opp(1, 500), opp(2, 400), opp(3, 300), opp(4, 200)],
  });
  const a = byKey(res, 'need:RB');
  assert.ok(a);
  assert.match(a.detail, /5th of 5/);
  assert.equal(a.category, 'need');
  assert.equal(a.horizon, 'both');
});

test('a strong position group, or too few opponents, is not flagged', () => {
  const opp = (rosterId, rbLv) => P(`opp${rosterId}`, 'RB', 50, { rosterId, lifetimeValue: rbLv });
  const strong = recommendActions({
    league: league(['QB', 'RB', 'WR']),
    myRoster: { starters: ['rb1'] },
    myPlayers: [P('rb1', 'RB', 1, { lifetimeValue: 900 })],
    opponentPlayers: [opp(1, 500), opp(2, 400), opp(3, 300), opp(4, 200)],
  });
  assert.equal(byKey(strong, 'need:RB'), undefined);
  const few = recommendActions({
    league: league(['QB', 'RB', 'WR']),
    myRoster: { starters: ['rb1'] },
    myPlayers: [P('rb1', 'RB', 90, { lifetimeValue: 100 })],
    opponentPlayers: [opp(1, 500), opp(2, 400)],
  });
  assert.equal(byKey(few, 'need:RB'), undefined, 'need at least 3 other teams to compare');
});

// --- market arbitrage ------------------------------------------------------------------

// Pool of six rated players: x is mine at Lifetime-Value rank 6 but public rank 1 (arbDelta -5).
const arbPool = () => [
  P('x', 'WR', 80, { lifetimeValue: 10, consensusValueAdj: 100, consensus: { value: 100, overallRank: 4, trend: 250 } }),
  P('o1', 'WR', 10, { lifetimeValue: 60, consensusValueAdj: 90 }),
  P('o2', 'WR', 11, { lifetimeValue: 50, consensusValueAdj: 80 }),
  P('o3', 'WR', 12, { lifetimeValue: 40, consensusValueAdj: 70 }),
  P('o4', 'WR', 13, { lifetimeValue: 30, consensusValueAdj: 60 }),
  P('o5', 'WR', 14, { lifetimeValue: 20, consensusValueAdj: 50 }),
];

test('sell high: a player of yours the public values far above your own rankings', () => {
  const res = recommendActions({ league: league([]), myRoster: { starters: [] }, myPlayers: arbPool() });
  const a = byKey(res, 'sell:x');
  assert.ok(a, keys(res).join());
  assert.equal(a.category, 'sell');
  assert.match(a.title, /Sell x/);
  assert.ok(a.why.some((w) => /5 spots higher/.test(w)));
  assert.ok(a.why.some((w) => /public rank #4/.test(w) && /up 250/.test(w)), 'cites the market trend');
  assert.equal(byKey(res, 'sell:o1'), undefined);
});

test('buy low: an opponent player your rankings like more than the public', () => {
  const pool = [
    P('y', 'WR', 5, { lifetimeValue: 80, consensusValueAdj: 10, owner: 'Bob', rosterId: 2 }),
    P('o1', 'WR', 10, { lifetimeValue: 60, consensusValueAdj: 90 }),
    P('o2', 'WR', 11, { lifetimeValue: 50, consensusValueAdj: 80 }),
    P('o3', 'WR', 12, { lifetimeValue: 40, consensusValueAdj: 70 }),
    P('o4', 'WR', 13, { lifetimeValue: 30, consensusValueAdj: 60 }),
    P('o5', 'WR', 14, { lifetimeValue: 20, consensusValueAdj: 50 }),
  ];
  const [y, ...mine] = pool;
  const res = recommendActions({ league: league([]), myRoster: { starters: [] }, myPlayers: mine, opponentPlayers: [y] });
  const a = byKey(res, 'buy:y');
  assert.ok(a, keys(res).join());
  assert.equal(a.title, 'Buy low on y from Bob');
  assert.equal(a.category, 'buy');
});

test('buy low skips players far outside what your roster could afford', () => {
  const pool = arbPool();
  const [x, ...rest] = pool;
  // y: valued 5x your best player; arbitrage says buy, affordability says no.
  const y = P('y', 'WR', 1, { lifetimeValue: 1000, consensusValueAdj: 1, rosterId: 2 });
  const res = recommendActions({ league: league([]), myRoster: { starters: [] }, myPlayers: [x, ...rest], opponentPlayers: [y] });
  assert.equal(byKey(res, 'buy:y'), undefined);
});

test('without consensus data there is no buy/sell advice, and the plan still works', () => {
  const pool = arbPool().map((p) => ({ ...p, consensusValueAdj: null }));
  const res = recommendActions({ league: league([]), myRoster: { starters: [] }, myPlayers: pool });
  assert.ok(res.actions.every((a) => a.category !== 'sell' && a.category !== 'buy'));
});

// --- dynasty-only, hygiene ------------------------------------------------------------

test('aging asset: past the positional cliff but still rising is a sell-before-it-drops action (dynasty only)', () => {
  const players = [
    P('old', 'RB', 30, { age: 28, lifetimeValue: 3000, lifetimeValueChange: 50 }),
    P('young', 'RB', 31, { age: 24, lifetimeValue: 3000, lifetimeValueChange: 50 }),
    P('fading', 'RB', 32, { age: 30, lifetimeValue: 3000, lifetimeValueChange: -50 }),
    P('worthless', 'RB', 33, { age: 30, lifetimeValue: 0, lifetimeValueChange: 5 }),
    P('qbold', 'QB', 34, { age: 33, lifetimeValue: 3000, lifetimeValueChange: 50 }),
  ];
  const dyn = recommendActions({ isDynasty: true, league: league([]), myRoster: { starters: [] }, myPlayers: players });
  assert.deepEqual(keys(dyn).filter((k) => k.startsWith('age:')), ['age:old']);
  assert.equal(byKey(dyn, 'age:old').horizon, 'future');
  const red = recommendActions({ isDynasty: false, league: league([]), myRoster: { starters: [] }, myPlayers: players });
  assert.equal(keys(red).filter((k) => k.startsWith('age:')).length, 0);
});

test('an injured player with an open IR slot is suggested for IR; a full IR is not', () => {
  const players = [P('hurt', 'WR', 20, { injuryStatus: 'IR' }), P('ok', 'WR', 30), P('q', 'WR', 40, { injuryStatus: 'Questionable' })];
  const open = recommendActions({ league: league(['WR', 'IR']), myRoster: { starters: [], reserve: [] }, myPlayers: players, nflState: REG });
  assert.equal(byKey(open, 'ir:hurt').title, 'Move hurt to IR');
  assert.equal(byKey(open, 'ir:q'), undefined, 'Questionable is not an IR case');
  const full = recommendActions({ league: league(['WR', 'IR']), myRoster: { starters: [], reserve: ['someone'] }, myPlayers: players, nflState: REG });
  assert.equal(byKey(full, 'ir:hurt'), undefined);
  const noSlot = recommendActions({ league: league(['WR']), myRoster: { starters: [], reserve: [] }, myPlayers: players, nflState: REG });
  assert.equal(byKey(noSlot, 'ir:hurt'), undefined);
});

// --- ordering, caps, snooze -----------------------------------------------------------

test('actions are ranked 1..n, best score first', () => {
  const res = recommendActions({
    league: league(['QB', 'RB', 'RB', 'K', 'DEF', 'IR']),
    myRoster: { starters: ['qb1', 'rb1', 'rb2'], reserve: [] },
    myPlayers: [P('qb1', 'QB', 10), P('rb1', 'RB', 5), P('rb2', 'RB', 200), P('rb3', 'RB', 20), P('hurt', 'WR', 50, { injuryStatus: 'Out' })],
    nflState: REG,
  });
  assert.ok(res.actions.length >= 3);
  res.actions.forEach((a, i) => assert.equal(a.rank, i + 1));
  for (let i = 1; i < res.actions.length; i++) assert.ok(res.actions[i - 1].score >= res.actions[i].score);
});

test('no more than two actions from one category, even when more qualify', () => {
  const res = recommendActions({
    league: league(['QB', 'RB', 'RB', 'K', 'DEF', 'BN']),
    myRoster: { starters: ['qb1', 'rb1', 'rb2'] },
    myPlayers: [P('qb1', 'QB', 10), P('rb1', 'RB', 5), P('rb2', 'RB', 200), P('rb3', 'RB', 20)],
    nflState: REG,
  });
  assert.equal(res.candidates, 3, 'K slot, DEF slot, and the RB swap all qualify');
  assert.equal(res.actions.length, 2);
  assert.ok(res.actions.every((a) => a.category === 'lineup'));
});

test('the plan holds at most PLAN_SIZE actions, or planSize when given', () => {
  assert.equal(PLAN_SIZE, 5);
  const input = {
    league: league(['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'IR']),
    myRoster: { starters: [], reserve: [] },
    myPlayers: [P('q', 'QB', 100, { injuryStatus: 'IR' })],
    nflState: REG,
  };
  const res = recommendActions(input);
  assert.ok(res.actions.length <= PLAN_SIZE);
  const one = recommendActions({ ...input, planSize: 1 });
  assert.equal(one.actions.length, 1);
  assert.equal(one.actions[0].key, res.actions[0].key);
});

test('snoozed actions are dropped and the next best one takes the place', () => {
  const input = {
    league: league(['QB', 'RB', 'K', 'DEF', 'BN']),
    myRoster: { starters: ['qb1', 'rb1'] },
    myPlayers: [P('qb1', 'QB', 10), P('rb1', 'RB', 5)],
    nflState: REG,
  };
  const all = recommendActions(input);
  assert.deepEqual(keys(all), ['slot:K', 'slot:DEF']);
  const snoozed = recommendActions({ ...input, isSnoozed: (k) => k === 'slot:K' });
  assert.deepEqual(keys(snoozed), ['slot:DEF']);
  assert.equal(snoozed.actions[0].rank, 1);
  assert.equal(snoozed.candidates, 1);
  assert.deepEqual(recommendActions({ ...input, isSnoozed: () => true }).actions, []);
});

// --- posture shapes the advice -------------------------------------------------------

test('redraft scores ignore the future entirely', () => {
  const res = recommendActions({ isDynasty: false, league: league([]), myRoster: { starters: [] }, myPlayers: arbPool() });
  const sell = byKey(res, 'sell:x');
  assert.equal(sell.score, sell.nowImpact);
  assert.equal(sell.guardrail, null);
  assert.equal(sell.horizon, 'now');
});

test('the same roster scores a sell differently for a contender and a rebuilder', () => {
  const run = (seed) => recommendActions({
    isDynasty: true, league: league([], 6), standings: table(seed, seed === 7 ? { myWins: 0 } : {}), myOwnerId: 'me', myRoster: { starters: [] }, myPlayers: arbPool(),
    nflState: { season_type: 'regular', display_week: 10 },
  });
  const contender = run(1);
  const rebuilder = run(7);
  assert.equal(contender.posture.key, 'contending');
  assert.equal(rebuilder.posture.key, 'rebuilding');
  assert.ok(byKey(rebuilder, 'sell:x').score > byKey(contender, 'sell:x').score);
});

test('guardrails: rebuilding warns on win-now moves, contending warns on selling producers', () => {
  const rebuild = recommendActions({
    isDynasty: true, league: league(['QB', 'RB', 'K', 'BN']), standings: table(7, { myWins: 0 }), myOwnerId: 'me',
    myRoster: { starters: ['qb1', 'rb1'] }, myPlayers: [P('qb1', 'QB', 10), P('rb1', 'RB', 5)],
    nflState: { season_type: 'regular', display_week: 10 },
  });
  assert.equal(rebuild.posture.key, 'rebuilding');
  assert.match(byKey(rebuild, 'slot:K').guardrail, /This year is likely gone/);

  const aging = [P('old', 'RB', 30, { age: 28, lifetimeValue: 3000, lifetimeValueChange: 50 })];
  const contend = recommendActions({
    isDynasty: true, league: league([]), standings: table(1), myOwnerId: 'me',
    myRoster: { starters: [] }, myPlayers: aging, nflState: { season_type: 'regular', display_week: 10 },
  });
  assert.equal(contend.posture.key, 'contending');
  assert.match(byKey(contend, 'age:old').guardrail, /contending/);
});

test('a dynasty plan that came out all win-now swaps in the best future-facing action', () => {
  const res = recommendActions({
    isDynasty: true,
    league: league(['QB', 'RB', 'K', 'DEF', 'BN']),
    myRoster: { starters: [] },
    myPlayers: [P('qb1', 'QB', 10), P('rb1', 'RB', 5, { age: 28, lifetimeValue: 100, lifetimeValueChange: 5 })],
    planSize: 2,
    nflState: REG,
  });
  assert.deepEqual(keys(res), ['slot:K', 'age:rb1'], 'second win-now slot gives way to the future action');
  assert.ok(res.actions.some((a) => a.horizon !== 'now'));
  // Redraft keeps both win-now actions.
  const red = recommendActions({
    isDynasty: false,
    league: league(['QB', 'RB', 'K', 'DEF', 'BN']),
    myRoster: { starters: [] },
    myPlayers: [P('qb1', 'QB', 10), P('rb1', 'RB', 5, { age: 28, lifetimeValue: 100, lifetimeValueChange: 5 })],
    planSize: 2,
    nflState: REG,
  });
  assert.deepEqual(keys(red), ['slot:K', 'slot:DEF']);
});

// --- after the code review of 2026-12-26 -------------------------------------------------
const wk = (proj, rank) => ({ weekly: { proj, rank, pos: 'RB' } });
const weeklyOf = (week, players) => ({ week, byPlayerId: new Map(players.filter((p) => p.weekly).map((p) => [p.playerId, { ...p.weekly, team: 'KC' }])) });

test('an old weekly file still names a starter who is ruled out, next to "Load your week N rankings"', () => {
  const rb1 = P('rb1', 'RB', 3, { startable: false, reason: 'Out', ...wk(15, 10) }), rb3 = P('rb3', 'RB', 30, wk(8, 40));
  const myPlayers = [rb1, rb3];
  const res = recommendActions({ league: league(['RB', 'BN']), myRoster: { starters: ['rb1'] }, myPlayers,
    nflState: { season_type: 'regular', display_week: 11, week: 11 }, weekly: weeklyOf(10, myPlayers), standings: table(1), myOwnerId: 'me' });
  const titles = res.actions.map((a) => a.title);
  assert.ok(titles.includes('Load your week 11 rankings'), titles.join(' | '));
  const swap = res.actions.find((a) => a.title === 'Start rb3 over rb1');
  assert.ok(swap, titles.join(' | '));
  assert.equal(swap.must, true);
  assert.match(swap.detail, /rb1 cannot play this week \(Out\)/);
});

test('an old weekly file asks for no swap of two healthy players', () => {
  const myPlayers = [P('rb1', 'RB', 30, wk(5, 60)), P('rb3', 'RB', 3, wk(15, 10))];
  const res = recommendActions({ league: league(['RB', 'BN']), myRoster: { starters: ['rb1'] }, myPlayers,
    nflState: { season_type: 'regular', display_week: 11, week: 11 }, weekly: weeklyOf(10, myPlayers), standings: table(1), myOwnerId: 'me' });
  assert.ok(!res.actions.some((a) => a.title.startsWith('Start ')), res.actions.map((a) => a.title).join(' | '));
});

test('Cautious mode: a Questionable starter "is Questionable, and you set Cautious", not "cannot play", and it is advice, not a must', () => {
  const myPlayers = [P('rb1', 'RB', 3, { startable: false, questionable: true, reason: 'Questionable (sat)' }), P('rb9', 'RB', 150)];
  const res = recommendActions({ league: league(['RB', 'BN']), myRoster: { starters: ['rb1'] }, myPlayers, nflState: REG, standings: table(1), myOwnerId: 'me' });
  const swap = res.actions.find((a) => a.title === 'Start rb9 over rb1');
  assert.ok(swap, res.actions.map((a) => a.title).join(' | '));
  assert.match(swap.detail, /rb1 is Questionable, and you set Cautious: Questionable players sit/);
  assert.doesNotMatch(swap.detail, /cannot play/);
  assert.equal(swap.must, false);
});
