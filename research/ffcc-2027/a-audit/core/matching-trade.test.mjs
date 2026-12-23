// Ranking import, identity matching, value comparison, Trade Finder, Targets, Free Agents.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setWorld, renderView, homePlan, leagueWorld, person } from './harness.mjs';
import { buildRankingLookup, buildPlayerIndex, matchName } from '../../../../js/lib/match.js';
import { computeArbitrage, describeWithValue } from '../../../../js/lib/tradevalue.js';
import { recommendActions } from '../../../../js/lib/actionplan.js';
import { leagueToConsensusParams, getTePremium } from '../../../../js/api/fantasycalc.js';
import { parseRankingsCsv, parseWeeklyRankingsCsv } from '../../../../js/lib/csv.js';
import { makeLeague, marketValue } from '../../shared/js/fixtures.mjs';
import { startingSlots, leaguePpg } from '../../shared/js/league.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';

const todo = { todo: true };
const row = (rank, name, pos, lifetimeValue = 9000 - 50 * rank, team = '') => ({ rank, name, pos, team, lifetimeValue });

// --- CORE-21, CORE-22: identity ------------------------------------------------------------------
const SLEEPER = { 7: person('7', 'Brix Ravensholt', 'RB', { team: 'WAS' }), 8: person('8', 'Audra Estime', 'RB'), 9: person('9', 'Tavo Quade', 'WR', { team: 'WAS' }), 10: person('10', 'Tim Quade', 'WR', { team: 'DAL' }) };
const incoming = [row(7, 'Bram Ravensholt', 'WR'), row(115, 'Brix Ravensholt', 'RB')]; // Bram: a prospect Sleeper does not list yet
test('DEFECT CORE-21 a prospect missing from Sleeper hands his top-10 rank and value to a veteran with the same initial and surname', () => {
  const { byPlayerId, diagnostic } = buildRankingLookup(incoming, SLEEPER);
  assert.deepEqual([byPlayerId.get('7').rank, byPlayerId.get('7').name, byPlayerId.get('7').pos], [7, 'Bram Ravensholt', 'WR'], 'a running back now carries a receiver\'s row');
  assert.equal(diagnostic.rate, 1, 'and the match report says 100%');
});
test('CORE-21 expected: the initial + surname fallback needs the same position and a compatible first name, else the row is reported as unmatched', todo, () => {
  const { byPlayerId, diagnostic } = buildRankingLookup(incoming, SLEEPER);
  assert.equal(byPlayerId.get('7').rank, 115);
  assert.deepEqual(diagnostic.unmatched, ['Bram Ravensholt']);
  assert.equal(matchName({ name: 'T. Quade', pos: 'WR', team: 'DAL' }, buildPlayerIndex(SLEEPER)), '10', 'real abbreviations keep working');
});
test('DEFECT CORE-22 an accent, or JAC/WSH/LA as the team code, breaks the match', () => {
  const ix = buildPlayerIndex(SLEEPER);
  assert.equal(matchName({ name: 'Audra Estimé', pos: 'RB' }, ix), null);
  assert.equal(matchName({ name: 'T. Quade', pos: 'WR', team: 'WSH' }, ix), null);
  assert.equal(matchName({ name: 'T. Quade', pos: 'WR', team: 'WAS' }, ix), '9');
});
const accentWorld = async () => { const w = leagueWorld(); const id = w.me.players[7]; w.rankings.find((r) => r.name === w.nameOf(id)).name = w.nameOf(id).replace('e', 'é'); w.add('RB', { rank: 100 }); await setWorld(w); return { w, id }; };
test('DEFECT CORE-22 and an unmatched player is treated as the worst man on your roster: the app proposes to drop him', async () => {
  const { w, id } = await accentWorld();
  assert.match((await renderView('rosterrank')).text(), new RegExp(`DROP${w.nameOf(id)}`), 'he is WR3, ranked #85 in the file');
});
test('CORE-22 expected: accents match, and a player without a rank is never a drop candidate by default', todo, async () => {
  assert.equal(matchName({ name: 'Audra Estimé', pos: 'RB' }, buildPlayerIndex(SLEEPER)), '8');
  const { w, id } = await accentWorld();
  assert.doesNotMatch((await renderView('rosterrank')).text(), new RegExp(`DROP${w.nameOf(id)}`));
});

// --- synthetic leagues as Sleeper worlds -----------------------------------------------------------
function world(preset, seed, { mine = null, pub = null } = {}) {
  const L = makeLeague(preset, { seed }), U = L.universe.byId, slots = startingSlots(L.league), val = (p) => leaguePpg(p, L.league);
  const own = mine || ((p) => marketValue(p, L.league)), market = pub || ((p) => marketValue(p, L.league));
  const pool = L.universe.players.filter((p) => market(p) > 0), ranked = [...pool].sort((a, b) => own(b) - own(a));
  const roster = (t) => t.players.map((x) => U.get(x));
  return {
    L, slots, val, own, ranked, roster,
    world: {
      league: { roster_positions: L.league.roster_positions, scoring_settings: L.league.scoring_settings, settings: L.league.settings },
      players: Object.fromEntries(L.universe.players.map((p) => [p.id, person(p.id, p.name, p.pos, { age: p.age })])),
      rosters: L.teams.map((t) => ({ players: t.players, taxi: t.taxi, starters: optimalLineup(roster(t), slots, val).starters.map((s) => s.player?.id || '0') })),
      rankings: ranked.map((p, i) => ({ rank: i + 1, name: p.name, pos: p.pos, team: 'KC', lifetimeValue: own(p), lifetimeValueChange: null })),
      market: Object.fromEntries(pool.map((p) => [p.id, market(p)])),
    },
  };
}

// --- CORE-10 ---------------------------------------------------------------------------------------
const recommendedPositions = async (mine) => {
  const x = world('dynasty1QbTep', 3, { mine });
  await setWorld(x.world);
  return (await renderView('targets')).host.querySelectorAll('.target-row').map((r) => r.querySelector('.pr-meta').textContent.split(' · ')[1]).slice(0, 25);
};
test('DEFECT CORE-10 the one automatic dynasty list (Superflex) in a 1QB league: every recommended target is a quarterback', async () => {
  const pos = await recommendedPositions((p) => p.market.superflex);
  assert.equal(pos.length, 25);
  assert.ok(pos.every((p) => p === 'QB'), pos.join());
  // The same opinions in this league's own format (1QB, TE premium 0.5 = the app's own +20%) give no target at all.
  assert.deepEqual(await recommendedPositions((p) => p.market.oneQb * (p.pos === 'TE' ? 1.2 : 1)), []);
});
test('CORE-10 expected: a list made for another format is flagged and not compared with the market', todo, async () => {
  assert.deepEqual(await recommendedPositions((p) => p.market.superflex), []);
});

// --- CORE-13 ---------------------------------------------------------------------------------------
async function packageOfBenchPlayers(seed) {
  const x = world('dynastySfTep', seed); await setWorld(x.world);
  const mine = x.roster(x.L.teams[0]), now = optimalLineup(mine, x.slots, x.val);
  const pkg = now.bench.sort((a, b) => x.own(b) - x.own(a)).slice(0, 4);
  const v = await renderView('tradefinder');
  for (const r of v.host.querySelectorAll('.tf-check-row')) { const i = r.querySelector('input'), want = pkg.some((p) => p.name === r.querySelector('.tf-check-name').textContent); if (i.checked !== want) { i.checked = want; await i.dispatch('change'); } }
  const top = v.host.querySelector('.tf-results').querySelector('.player-row');
  const target = x.L.universe.players.find((p) => p.name === top.querySelector('.pr-name').textContent);
  const them = x.L.teams[Number(top.querySelector('.pr-meta').textContent.match(/Manager (\d+)/)[1]) - 1], theirs = x.roster(them);
  return { overall: x.ranked.indexOf(target) + 1, tag: top.querySelector('.badge').textContent, gain: top.querySelector('.tf-gain-num').textContent, label: top.querySelector('.tf-gain-label').textContent,
    myLineup: optimalLineup([...mine.filter((p) => !pkg.includes(p)), target], x.slots, x.val).total - now.total,
    theirLineup: optimalLineup([...theirs.filter((p) => p !== target), ...pkg], x.slots, x.val).total - optimalLineup(theirs, x.slots, x.val).total,
    theirCuts: them.players.length - them.taxi.length + 3 - x.L.league.roster_positions.length };
}
test('DEFECT CORE-13 four bench players for a top-10 asset: "Fair market", "+2,785 net value", nothing about lineups or cuts', async () => {
  const t = await packageOfBenchPlayers(1);
  assert.deepEqual([t.overall, t.tag, t.gain, t.label], [8, 'Fair market', '+2,785', 'net value']);
  assert.ok(t.myLineup > 6 && t.theirLineup < -4, `mine ${t.myLineup.toFixed(1)}, theirs ${t.theirLineup.toFixed(1)} points per game`);
  assert.equal(t.theirCuts, 3, 'they would have to cut three players to accept');
});
test('CORE-13 expected: a deal the other side loses on every measure is not labelled fair', todo, async () => {
  const t = await packageOfBenchPlayers(1);
  assert.ok(!/Fair/.test(t.tag) || t.theirLineup > -1);
});

// --- CORE-14 ---------------------------------------------------------------------------------------
// 200 players; I disagree with the market on two of mine: my star by 3 places (2,000 points), a scrub by 25 places (6 points).
function twoOpinions() {
  const v = (r) => Math.round(10000 * Math.exp(-0.025 * r) * 100) / 100, all = [];
  for (let r = 1; r <= 200; r++) all.push({ playerId: `p${r}`, name: `p${r}`, positions: ['WR'], rank: r, startable: true, lifetimeValue: v(r), consensusValueAdj: v(r), consensus: { value: v(r), overallRank: r, trend: 0 }, rosterId: 2, owner: 'x' });
  const star = all[1], scrub = all[169];
  star.lifetimeValue = v(5.5); scrub.lifetimeValue = v(195.5);
  return { mine: [star, scrub], others: all.filter((p) => p !== star && p !== scrub), star, scrub };
}
test('DEFECT CORE-14 sell-high and buy-low count rank places, so a worthless player beats a star', () => {
  const { mine, others, star, scrub } = twoOpinions();
  const plan = recommendActions({ league: { roster_positions: [], settings: {} }, isDynasty: true, myRoster: { starters: [] }, myPlayers: mine, opponentPlayers: others });
  assert.deepEqual(plan.actions.filter((a) => a.category === 'sell').map((a) => a.key), [`sell:${scrub.playerId}`]);
  assert.ok(star.consensusValueAdj - star.lifetimeValue > 700 && scrub.consensusValueAdj - scrub.lifetimeValue < 80, 'yet the star is where the money is');
});
test('DEFECT CORE-14 players with the same value get different ranks, which alone looks like a market gap', () => {
  const pool = Array.from({ length: 60 }, (_, i) => ({ playerId: i, lifetimeValue: i < 20 ? 100 - i : 0, consensusValueAdj: 100 - i })).reverse();
  computeArbitrage(pool);
  assert.equal(Math.max(...pool.map((p) => p.arbDelta)), 39, 'all of these have a Lifetime Value of 0');
});
test('CORE-14 expected: the biggest disagreement in value comes first', todo, () => {
  const { mine, others, star } = twoOpinions();
  const plan = recommendActions({ league: { roster_positions: [], settings: {} }, isDynasty: true, myRoster: { starters: [] }, myPlayers: mine, opponentPlayers: others });
  assert.equal(plan.actions.find((a) => a.category === 'sell')?.key, `sell:${star.playerId}`);
});

// --- CORE-26 ---------------------------------------------------------------------------------------
async function offerForReceiver() {
  const w = leagueWorld(); const target = w.rosters[3].players[2]; const m = w.me;
  m.players = m.players.filter((_, k) => k !== 8); // one quarterback, no backup
  for (const r of w.rankings) if (r.name === w.nameOf(target)) r.lifetimeValue = 7000; else if (r.name === w.nameOf(m.players[0])) r.lifetimeValue = 7100; else if (m.players.some((id) => w.nameOf(id) === r.name)) r.lifetimeValue = 500;
  await setWorld({ ...w, settings: { interestPlayers: [target] } });
  return { w, offer: (await renderView('targets')).host.querySelector('.int-offer').textContent };
}
test('DEFECT CORE-26 Targets offers your only quarterback for a receiver and says nothing about the empty slot', async () => {
  const { w, offer } = await offerForReceiver();
  assert.equal(offer, `Offer: ${w.nameOf(w.me.players[0])} (LV 7,100)Package LV 7,100 · +100 over their value`);
});
test('CORE-26 expected: an offer that leaves a starting slot empty is avoided or says so', todo, async () => {
  const { w, offer } = await offerForReceiver();
  assert.ok(!offer.includes(w.nameOf(w.me.players[0])) || /QB/.test(offer));
});

// --- CORE-33, CORE-36 --------------------------------------------------------------------------------
test('DEFECT CORE-33 a rolling-waiver league is shown with "FAAB: $100 of $100 left"', async () => {
  await setWorld({ ...leagueWorld(), league: { settings: { waiver_type: 0, waiver_budget: 100 } } }); // as Sleeper sends it: 38 of 39 non-FAAB leagues
  assert.match((await renderView('freeagents')).text(), /FAAB: \$100 of \$100 left/);
});
test('CORE-33 expected: FAAB only when settings.waiver_type is 2', todo, async () => {
  await setWorld({ ...leagueWorld(), league: { settings: { waiver_type: 0, waiver_budget: 100 } } });
  assert.match((await renderView('freeagents')).text(), /Rolling waivers/);
});
const deepLeague = async () => { const w = leagueWorld(); const fa = w.add('WR', { rank: 251 }); w.rankings.find((r) => r.name === w.nameOf(w.me.players[9])).rank = 300; await setWorld(w); return { w, fa }; };
test('DEFECT CORE-36 a free agent ranked 251st does not exist on Free Agents, while Roster Rank says to add him', async () => {
  const { w, fa } = await deepLeague();
  assert.match((await renderView('freeagents')).text(), /No matching free agents/);
  assert.match((await renderView('rosterrank')).text(), new RegExp(`ADD${w.nameOf(fa)}`));
});
test('CORE-36 expected: the free-agent list depends on who is rostered, not on a fixed rank', todo, async () => {
  const { w, fa } = await deepLeague();
  assert.match((await renderView('freeagents')).text(), new RegExp(w.nameOf(fa)));
});

// --- what is right ------------------------------------------------------------------------------------
test('VERIFIED CORRECT: Superflex, PPR and team count reach the public-value query; TE premium lifts only tight ends, only on the public side', () => {
  const lg = (roster_positions, rec, bonus_rec_te, total_rosters = 12) => ({ roster_positions, total_rosters, scoring_settings: { rec, bonus_rec_te } });
  assert.deepEqual(leagueToConsensusParams(lg(['QB', 'SUPER_FLEX'], 0.5), true), { isDynasty: true, numQbs: 2, numTeams: 12, ppr: 0.5 });
  assert.deepEqual(leagueToConsensusParams(lg(['QB', 'QB', 'FLEX'], 1, 0, 10), false), { isDynasty: false, numQbs: 2, numTeams: 10, ppr: 1 });
  assert.equal(leagueToConsensusParams(lg(['QB', 'FLEX'], 0), true).numQbs, 1);
  assert.equal(leagueToConsensusParams(lg(['QB', 'FLEX'], 0), true).ppr, 0);
  assert.deepEqual([getTePremium(lg([], 1, 0.5)), getTePremium(lg([], 1, undefined)), getTePremium(null)], [0.5, 0, 0]);
  const ctx = { players: { 1: person('1', 'a b', 'TE'), 2: person('2', 'c d', 'WR') }, rankingLookup: new Map([['1', { rank: 1, lifetimeValue: 50 }]]), nflState: null, riskMode: 'warn' }, pub = new Map([['1', { value: 100 }], ['2', { value: 100 }]]);
  assert.deepEqual([describeWithValue('1', ctx, pub, 1.2).consensusValueAdj, describeWithValue('1', ctx, pub, 1.2).lifetimeValue, describeWithValue('2', ctx, pub, 1.2).consensusValueAdj], [120, 50, 100]);
});
test('VERIFIED CORRECT: imports survive quotes, thousands separators, semicolons, tabs, a byte-order mark and missing ranks', () => {
  const a = parseRankingsCsv('\ufeffRank;Player;Position;Team;Lifetime Value\r\n2;"Okonrae, Jr";WR;kc;"$1,234"\r\n1;Tavo Quade;TE1;SF;7\r\n');
  assert.deepEqual(a.rows.map((r) => [r.rank, r.name, r.pos, r.team, r.lifetimeValue]), [[1, 'Tavo Quade', 'TE1', 'SF', 7], [2, 'Okonrae, Jr', 'WR', 'KC', 1234]]);
  assert.deepEqual(parseRankingsCsv('Player\tTeam\nA B\tKC\nC D\tSF').rows.map((r) => r.rank), [1, 2]);
  const w = parseWeeklyRankingsCsv('Rank,"Full Name",Week,"Projected Points","Last Week Points"\n1,A B,7,12.5,30\n2,C D,7,-,4');
  assert.deepEqual([w.week, w.rows.length, w.rows[0].proj], [7, 1, 12.5], 'last week\'s points are not mistaken for the projection');
});
test('VERIFIED CORRECT: suffixes, punctuation, same-name players at other positions and team defenses match', async () => {
  const ix = buildPlayerIndex({ 1: person('1', 'Kenneth Umberfield III', 'RB', { team: 'SEA' }), 2: person('2', 'Kenneth Umberfield', 'WR', { active: false }), 3: person('3', "D'Marlo St. Quade", 'WR'), JAX: { first_name: 'Jacksonville', last_name: 'Jaguars', position: 'DEF', fantasy_positions: ['DEF'], team: 'JAX', active: true } });
  assert.deepEqual(['Kenneth Umberfield', 'Kenneth Umberfield Jr.'].map((name) => matchName({ name, pos: 'RB' }, ix)), ['1', '1']);
  assert.equal(matchName({ name: 'Dmarlo St Quade', pos: 'WR' }, ix), '3');
  assert.deepEqual([{ name: 'Jaguars', pos: 'DST', team: 'JAC' }, { name: 'Jacksonville Jaguars', pos: '' }].map((r) => matchName(r, ix)), ['JAX', 'JAX']);
  assert.ok((await homePlan()).text().length > 0);
});
