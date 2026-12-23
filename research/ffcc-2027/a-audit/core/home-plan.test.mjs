// Home action plan, run through the real Home view (js/views/home.js -> js/lib/actionplan.js).
// "DEFECT" tests pin today's wrong behaviour; the { todo } test beside each states what should happen.
// When a fix lands the DEFECT test fails and the todo test passes: delete the first, drop `todo` on the second.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setWorld, homePlan, renderView, settle, leagueWorld, NO_MOVES, app, ME } from './harness.mjs';
import { recommendActions, leaguePosture } from '../../../../js/lib/actionplan.js';

const todo = { todo: true };
const outStarter = async (weekly) => { const w = leagueWorld(); const star = w.me.players[1]; w.players[star].injury_status = 'Out'; await setWorld({ ...w, weekly: weekly ? w.weeklyFile() : null }); return { w, star, h: await homePlan() }; };

// --- CORE-01 -----------------------------------------------------------------------------------
for (const weekly of [true, false]) test(`DEFECT CORE-01 a starter ruled Out: Home says the lineup is optimal (${weekly ? 'weekly file' : 'season ranks'})`, async () => {
  const { h } = await outStarter(weekly);
  assert.deepEqual(h.titles, []);
  assert.match(h.text(), NO_MOVES);
  const lineup = await renderView('lineupview'); // the Lineup tab does know
  assert.match(lineup.text(), /Changes to make1START/);
});
test('CORE-01 expected: replacing an Out starter is the first thing Home says', todo, async () => {
  const { w, star, h } = await outStarter(true);
  assert.match(h.titles[0] || '', new RegExp(w.nameOf(star)));
});
test('DEFECT CORE-01 an empty starting slot in Sleeper that the bench could fill: Home says the lineup is optimal', async () => {
  const w = leagueWorld(); w.me.starters[6] = '0';
  await setWorld({ ...w, weekly: w.weeklyFile() });
  const h = await homePlan();
  assert.deepEqual(h.titles, []);
  assert.match(h.text(), NO_MOVES);
});
test('CORE-01 expected: Home asks to fill the empty slot from the bench', todo, async () => {
  const w = leagueWorld(); w.me.starters[6] = '0';
  await setWorld({ ...w, weekly: w.weeklyFile() });
  assert.ok((await homePlan()).titles.length > 0);
});
test('DEFECT CORE-01 a starter with no projection this week (bye, inactive) is never flagged', async () => {
  const w = leagueWorld(); const te = w.me.players[2];
  await setWorld({ ...w, weekly: w.weeklyFile({ [te]: null }) });
  assert.match((await homePlan()).text(), NO_MOVES);
});

// --- CORE-04, CORE-05 ---------------------------------------------------------------------------
test('DEFECT CORE-04 last week\'s file still drives Home, without a warning (the Lineup tab does warn)', async () => {
  const w = leagueWorld();
  await setWorld({ ...w, weekly: w.weeklyFile({ [w.me.players[7]]: 25 }), weeklyWeek: 9, nfl: { display_week: 10 } });
  const h = await homePlan();
  assert.equal(h.titles[0], `Start ${w.nameOf(w.me.players[7])} over ${w.nameOf(w.me.players[6])}`);
  assert.match(h.rows[0].detail, /in week 9/);
  assert.doesNotMatch(h.text(), /⚠/);
  assert.match((await renderView('lineupview')).text(), /⚠ These rankings are for week 9, but it's week 10/);
});
test('CORE-04 expected: a file for another week gives no start/sit advice on Home, or an explicit warning', todo, async () => {
  const w = leagueWorld();
  await setWorld({ ...w, weekly: w.weeklyFile({ [w.me.players[7]]: 25 }), weeklyWeek: 9, nfl: { display_week: 10 } });
  const h = await homePlan();
  assert.ok(h.titles.every((t) => !t.startsWith('Start ')) || /⚠/.test(h.text()));
});

async function newWeeklyFileWhileHomeIsOpen() {
  const w = leagueWorld(); const [a, b] = [w.me.players[7], w.me.players[9]];
  const { store } = await setWorld({ ...w, weekly: w.weeklyFile({ [a]: 25 }) });
  const h = await homePlan();
  const set = store.getWeeklySets()[0];
  await store.addWeeklyFile(set.id, { label: set.files[0].label, rows: w.weeklyFile({ [b]: 25 }), week: 10 }); // what rankingsync.js does
  (await app('lib/players.js')).clearLookupCache();
  await settle(h.host);
  const t = h.host.querySelector('.lc-toggle'); await t.click(); await t.click(); await settle(h.host); // close and reopen
  return { w, a, b, h, titles: h.host.querySelectorAll('.plan-title').map((x) => x.textContent) };
}
test('DEFECT CORE-05 new weekly rankings arrive, Home keeps the old plan while saying it rebuilds by itself', async () => {
  const { w, a, h, titles } = await newWeeklyFileWhileHomeIsOpen();
  assert.match(titles[0], new RegExp(`Start ${w.nameOf(a)}`), 'still yesterday\'s advice');
  assert.match(h.text(), /Rebuilds automatically when your rankings change/);
});
test('CORE-05 expected: the plan follows the new weekly file', todo, async () => {
  const { w, b, titles } = await newWeeklyFileWhileHomeIsOpen();
  assert.match(titles[0], new RegExp(`Start ${w.nameOf(b)}`));
});

// --- CORE-06 -------------------------------------------------------------------------------------
const taxiWorld = async () => { const w = leagueWorld(); const rookie = w.add('WR', { rank: 5, age: 22, years_exp: 0 }); w.me.players.push(rookie); w.me.taxi = [rookie]; await setWorld(w); return { w, rookie }; };
test('DEFECT CORE-06 Home says to start a taxi-squad rookie; the Lineup tab says nothing needs changing', async () => {
  const { w, rookie } = await taxiWorld();
  assert.match((await homePlan()).titles[0], new RegExp(`^Start ${w.nameOf(rookie)} over`));
  assert.match((await renderView('lineupview')).text(), /Your current lineup already matches these rankings/);
});
test('CORE-06 expected: taxi and IR-slot players are never start advice on Home', todo, async () => {
  const { w, rookie } = await taxiWorld();
  assert.ok((await homePlan()).titles.every((t) => !t.includes(w.nameOf(rookie))));
});

// --- CORE-07 -------------------------------------------------------------------------------------
const standings = (wins) => wins.map((w, i) => ({ ownerId: `o${i + 1}`, wins: w, losses: 10 - w, ties: 0 }));
const seventh = () => leaguePosture({ isDynasty: true, standings: standings([8, 7, 7, 6, 6, 6, 6, 5, 4, 3, 1, 1]), myOwnerId: 'o7', playoffSpots: 6, week: 11, inSeason: true });
test('DEFECT CORE-07 level on wins with the last playoff team and 3 weeks to go, Home says "This year is gone"', () => {
  assert.equal(seventh().key, 'rebuilding');
  assert.match(seventh().detail, /This year is gone; play for next year/);
});
test('CORE-07 expected: games back are counted from the playoff line, not from first place', todo, () => {
  assert.notEqual(seventh().key, 'rebuilding');
});

// --- CORE-08 -------------------------------------------------------------------------------------
test('DEFECT CORE-08 rankings without a Lifetime Value column: Home invents "Upgrade at QB" and "Upgrade at RB"', async () => {
  await setWorld({ ...leagueWorld({ lv: false }), isDynasty: false });
  const h = await homePlan();
  assert.deepEqual(h.titles.slice(0, 2), ['Upgrade at QB', 'Upgrade at RB']);
  assert.match(h.rows[0].detail, /ranks 12th of 12 in this league by Lifetime Value \(0\)/);
  await setWorld({ ...leagueWorld(), rankings: null });
  const none = await homePlan();
  assert.deepEqual(none.titles, ['Upgrade at QB', 'Upgrade at RB']);
  assert.match(none.text(), /value-based moves are hidden/, 'the footer says the opposite');
});
test('CORE-08 expected: no Lifetime Values, no positional-weakness advice', todo, async () => {
  await setWorld({ ...leagueWorld({ lv: false }), isDynasty: false });
  assert.ok((await homePlan()).titles.every((t) => !t.startsWith('Upgrade at')));
});

// --- CORE-09 -------------------------------------------------------------------------------------
async function afterDeadline() {
  const w = leagueWorld();
  for (const r of w.rankings) { const id = Object.keys(w.players).find((k) => w.players[k].full_name === r.name); if (w.me.players.includes(id) && w.players[id].position === 'RB') r.lifetimeValue = 10; }
  await setWorld({ ...w, isDynasty: false, league: { settings: { trade_deadline: 11 } }, nfl: { display_week: 14 } });
  return homePlan();
}
test('DEFECT CORE-09 three weeks after the trade deadline Home still sends you to the Trade Finder', async () => {
  const h = await afterDeadline();
  assert.equal(h.titles[0], 'Upgrade at RB');
  assert.match(h.host.querySelector('.plan-action').textContent, /Open trade finder/);
});
test('CORE-09 expected: no trade advice between the deadline and the end of the season', todo, async () => {
  assert.doesNotMatch((await afterDeadline()).text(), /Open trade finder/);
});

// --- CORE-11 -------------------------------------------------------------------------------------
async function namedDynasty() {
  const w = leagueWorld();
  const { store, leagueId } = await setWorld({ ...w, rankings: null, setLeagueType: false, league: { name: 'Granite Dynasty', settings: { type: 2 } }, settings: { legacyRankings: { dynasty: { rows: w.rankings, uploadedAt: 1 }, redraft: null } } });
  const setup = (await renderView('setup')).host.querySelector('.league-config');
  return { store, leagueId, active: setup.querySelectorAll('.seg').filter((s) => s.classList.contains('active')).map((s) => s.textContent), dropdown: setup.querySelector('option').textContent, h: await homePlan() };
}
test('DEFECT CORE-11 Setup shows "Dynasty" (guessed from the name), the rest of the app treats the league as redraft', async () => {
  const x = await namedDynasty();
  assert.deepEqual(x.active, ['Dynasty']);
  assert.equal(x.dropdown, 'Default (legacy dynasty)');
  assert.match(x.h.posture, /Redraft league/);
  assert.equal(x.store.resolveRankingForLeague(x.leagueId), null, 'the dynasty rankings Setup promises are not used');
});
test('CORE-11 expected: one resolver (stored flag, else Sleeper settings.type) for Setup and everything else', todo, async () => {
  const x = await namedDynasty();
  assert.doesNotMatch(x.h.posture, /Redraft league/);
  assert.ok(x.store.resolveRankingForLeague(x.leagueId));
});

// --- CORE-19 -------------------------------------------------------------------------------------
async function noQuarterback() {
  const w = leagueWorld(); const m = w.me;
  m.players = m.players.filter((_, k) => k !== 8); // no backup
  w.players[m.players[0]].injury_status = 'Out';
  for (const r of w.rankings) { const id = Object.keys(w.players).find((k) => w.players[k].full_name === r.name); if (m.players.includes(id) && ['RB', 'WR'].includes(w.players[id].position)) { r.lifetimeValue = Math.round(r.lifetimeValue * 0.4); r.rank += 60; } }
  w.add('RB', { age: 23, rank: 40, lifetimeValue: 2500 }); w.add('WR', { age: 23, rank: 45, lifetimeValue: 2400 });
  m.wins = 4; m.losses = 5;
  const market = {}; Object.values(w.players).forEach((p, k) => { const x = Math.sin(k * 999) * 1e4; market[p.player_id] = Math.round((w.rankings.find((q) => q.name === p.full_name).lifetimeValue ?? 100) * Math.exp((x - Math.floor(x) - 0.5) * 1.2)); });
  await setWorld({ ...w, market, nfl: { display_week: 7 } });
  return homePlan();
}
test('DEFECT CORE-19 dynasty: no startable quarterback this week, and Home\'s five moves do not mention it', async () => {
  const h = await noQuarterback();
  assert.equal(h.titles.length, 5);
  assert.ok(h.titles.every((t) => !/QB slot/.test(t)), h.titles.join(' | '));
  assert.match((await renderView('lineupview')).text(), /could not be filled with a healthy, available player: QB/);
});
test('CORE-19 expected: a slot that scores zero this week comes first in any posture', todo, async () => {
  assert.match((await noQuarterback()).titles[0], /QB slot/);
});

// --- CORE-20 -------------------------------------------------------------------------------------
test('DEFECT CORE-20 Home recommends adding a free agent who is on injured reserve', async () => {
  const w = leagueWorld(); const fa = w.add('WR', { rank: 20, injury_status: 'IR' });
  await setWorld({ ...w, isDynasty: false });
  const h = await homePlan();
  assert.equal(h.titles[0], `Add ${w.nameOf(fa)} (WR)`);
  assert.ok(h.rows[0].why.some((x) => /listed IR/.test(x)));
});
test('DEFECT CORE-20 an unranked starter makes a free agent "99849 spots better"', async () => {
  const w = leagueWorld(); w.add('TE', { rank: 150 }); w.unrank(w.me.players[5]);
  await setWorld(w);
  assert.ok((await homePlan()).rows.some((r) => /99849 spots better than your weakest starting TE/.test(r.detail)));
});
test('DEFECT CORE-20 a free agent worse than a bench player is still sold as an upgrade', async () => {
  const w = leagueWorld(); const m = w.me; const fa = w.add('WR', { rank: 130 });
  m.starters = [m.players[0], m.players[1], m.players[3], m.players[2], m.players[9], m.players[5], m.players[6]]; // WR4 (#109) starts, WR2 and WR3 sit
  w.rankings.find((r) => r.name === w.nameOf(m.players[9])).rank = 160;
  await setWorld({ ...w, isDynasty: false });
  assert.ok((await homePlan()).titles.includes(`Add ${w.nameOf(fa)} (WR)`), 'although WR2 (#49) and WR3 (#85) are on the bench');
});
test('CORE-20 expected: free agents are judged like the Lineup tab does (startable, and they would crack the best lineup)', todo, async () => {
  const w = leagueWorld(); const fa = w.add('WR', { rank: 20, injury_status: 'IR' });
  await setWorld({ ...w, isDynasty: false });
  assert.ok((await homePlan()).titles.every((t) => !t.includes(w.nameOf(fa))));
});

// --- CORE-24 -------------------------------------------------------------------------------------
const hurt = async () => { const w = leagueWorld(); w.players[w.me.players[9]].injury_status = 'IR'; await setWorld({ ...w, league: { settings: { reserve_slots: 2 } } }); return { w, h: await homePlan() }; };
test('DEFECT CORE-24 an injured bench player and two open IR slots: Home never suggests the IR move', async () => {
  const { h } = await hurt();
  assert.ok(h.titles.every((t) => !/to IR/.test(t)));
  // The rule itself works, but only for a league shape Sleeper never sends (0 of 131 real leagues list IR as a roster position).
  const act = (league) => recommendActions({ league, myRoster: { starters: [], reserve: [] }, myPlayers: [{ playerId: 'x', name: 'x', positions: ['WR'], rank: 9, startable: false, injuryStatus: 'IR' }] }).actions.map((a) => a.key);
  assert.deepEqual(act({ roster_positions: ['BN', 'IR'], settings: {} }), ['ir:x']);
  assert.deepEqual(act({ roster_positions: ['BN'], settings: { reserve_slots: 2 } }), []);
});
test('CORE-24 expected: IR room comes from league.settings.reserve_slots', todo, async () => {
  const { w, h } = await hurt();
  assert.ok(h.titles.includes(`Move ${w.nameOf(w.me.players[9])} to IR`));
});

// --- CORE-32 -------------------------------------------------------------------------------------
async function divisionLeader() {
  const w = leagueWorld();
  w.rosters.forEach((r, i) => { r.settings = { division: i < 6 ? 1 : 2 }; r.wins = i === 0 ? 5 : i < 6 ? 3 : 8; r.losses = 9 - r.wins; });
  await setWorld({ ...w, league: { settings: { divisions: 2, playoff_teams: 6 } } });
  const v = await renderView('home');
  return v.host.querySelector('.lc-stats').textContent;
}
test('DEFECT CORE-32 a division leader is shown as "Outside" on Home', async () => {
  assert.equal(await divisionLeader(), '5-47th of 12Outside');
  const { currentStandings } = await app('lib/playoffs.js');
  const T = Array.from({ length: 12 }, (_, i) => ({ rosterId: i + 1, division: i < 6 ? 1 : 2, wp: 2 * (i === 0 ? 5 : i < 6 ? 3 : 8), pf: 1000 - i }));
  assert.equal(currentStandings({ teams: T, divisions: true, spots: 6, h2h: {} }).findIndex((t) => t.rosterId === 1) + 1, 2, 'the Playoff Race tool seeds the same team second');
});
test('CORE-32 expected: Home uses the Playoff Race seeding', todo, async () => {
  assert.match(await divisionLeader(), /In playoff spot/);
});

// --- what is right ---------------------------------------------------------------------------------
test('VERIFIED CORRECT: a healthy, optimal lineup gives no lineup advice, and a better bench player gives the right swap with the right gap', async () => {
  const w = leagueWorld({ teams: 10 }); // another league size: no public values cached from the tests above
  await setWorld({ ...w, weekly: w.weeklyFile() });
  assert.deepEqual((await homePlan()).titles, []);
  const v = leagueWorld({ teams: 10 });
  await setWorld({ ...v, weekly: v.weeklyFile({ [v.me.players[7]]: 25 }) });
  const h = await homePlan();
  assert.equal(h.titles[0], `Start ${v.nameOf(v.me.players[7])} over ${v.nameOf(v.me.players[6])}`);
  assert.match(h.rows[0].detail, /projects 10\.2 more points in week 10/);
  assert.equal(ME, 'me');
});
