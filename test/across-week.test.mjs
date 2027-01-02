// "This week, all leagues" on Home, with the real views: one player in several leagues, each with its own answer, the same one as in
// the league's plan and on the Lineup tab. Invented players, leagues and games.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advance, extraRoutes } from './audit/core/harness.mjs';
import { several, view, home, lineupTab, planOf, until, comeBack, clean } from './helpers/leagues.mjs';
import { nextInLine } from '../js/lib/acrossleagues.js';
import { seasonOver } from '../js/lib/lineup.js';
import { LEAGUES, PEOPLE, starIs, sunday, name, HOUR } from './helpers/invented.mjs';

const OUT = starIs('Out'), QUESTIONABLE = starIs('Questionable');

test('a player ruled out: one entry, one row per league with its own answer, and the leagues where nothing has to happen', async () => {
  const w = await several({ leagues: LEAGUES, people: OUT, games: sunday() });
  const h = await home(), g = h.group(/Dario Quill/);
  assert.match(g.title, /^Dario Quill cannot play this week \(Out\)$/);
  assert.deepEqual(Object.keys(g.rows).sort(), ['Alpha', 'Bravo']);
  assert.match(g.rows.Bravo, /Start Evan Stroud over Dario Quill\. ?Do this before /);
  assert.match(g.rows.Alpha, /Start Hollis Crane over Dario Quill\./);
  assert.match(g.text, /Nothing to do in Carol \(on your bench\)/);
  assert.doesNotMatch(h.text(), /Delta/);
  assert.match(g.text, /Next on PHI's depth chart at Sleeper: Evan Stroud \(yours in Bravo; free in Alpha\)\. Your projections do not count on this\./);
  const add = h.group(/Evan Stroud is free/);
  assert.deepEqual(Object.keys(add.rows), ['Alpha'], 'not in Bravo, where he is on the bench, and not where somebody else has him');
  assert.match(add.rows.Alpha, /Add Evan Stroud\. Would start for you this week instead of \w+ \w+: about \d+ points more\. Drop: /);
  assert.match(h.text(), /^This week, all leagues\d+ things to do, first before /);
  assert.equal(w.store.getState().settings.forSale.length, 0);
});

test('Home\'s card, the league\'s plan and the Lineup tab name the same players', async () => {
  const w = await several({ leagues: LEAGUES, people: OUT, games: sunday() });
  const h = await home(), row = h.group(/Dario Quill/).rows;
  for (const league of ['Alpha', 'Bravo']) {
    const [, inn, out] = row[league].match(/Start (\w+ \w+) over (\w+ \w+)\./);
    const plan = (await planOf(h, league))();
    assert.ok(plan.some((a) => a.title === `Start ${inn} over ${out}`), `${league}: ${plan.map((a) => a.title)}`);
    const tab = await lineupTab(w.store, w.id(league));
    assert.ok(tab.changes().some((c) => c.startsWith(`START${inn}`) && c.includes(`SIT${out}`)), tab.changes().join(' | '));
    tab.cleanup();
  }
});

test('a change made in Sleeper: Check Sleeper moves it to done, the other league stays open, and a change taken back is asked for again', async () => {
  const w = await several({ leagues: LEAGUES, people: OUT, games: sunday() });
  const h = await home();
  const before = w.rosters[1][0].starters;
  w.rosters[1][0].starters = before.map((id) => (id === 'star' ? 'next' : id));
  advance(1000);
  await h.button(/Check Sleeper/).click();
  await h.ready();
  const g = h.group(/Dario Quill/);
  assert.deepEqual(Object.keys(g.rows), ['Alpha']);
  assert.match(g.text, /Nothing to do in .*Bravo \(on your bench\)/);
  assert.match(h.text(), /Done, seen in Sleeper at .*✓ Bravo: started Evan Stroud over Dario Quill/);
  const again = await home(); // the app opened again
  assert.match(again.text(), /✓ Bravo: started Evan Stroud over Dario Quill/);
  w.rosters[1][0].starters = before;
  advance(1000);
  await again.button(/Check Sleeper/).click();
  await again.ready();
  assert.deepEqual(Object.keys(again.group(/Dario Quill/).rows).sort(), ['Alpha', 'Bravo']);
  assert.doesNotMatch(again.text(), /✓ Bravo/);
});

test('left open across the kick-off: what Sleeper would refuse disappears by itself', async () => {
  await several({ leagues: LEAGUES, people: OUT, games: sunday({ early: 2 }) });
  const h = await home();
  assert.ok(h.group(/Dario Quill/));
  advance(2 * HOUR + 60e3); // PHI, BUF and DAL have kicked off; coming back to the app is enough
  comeBack();
  await until(() => !h.group(/Dario Quill cannot/));
  assert.doesNotMatch(h.text(), /over Dario Quill/);
  assert.match(h.text(), /Too late to change, the game has started: .*Dario Quill.*\(Alpha\)/, 'and is not taken for done');
  assert.doesNotMatch(h.text(), /✓ Nothing to change/);
  assert.doesNotMatch(h.text(), /Add Evan Stroud/, 'his game has started as well');
});

test('Questionable: what if, in every league; "is out" and "plays" count everywhere, for this week, and can be taken back', async () => {
  const w = await several({ leagues: LEAGUES, people: QUESTIONABLE, games: sunday({ early: 3 }) });
  const h = await home();
  assert.match(h.group(/Dario Quill/).title, /is Questionable$/);
  // Evan is better than the man in the FLEX anyway: that small change is named, because the answer builds on it.
  assert.match(h.group(/Dario Quill/).rows.Bravo, /If Dario Quill is out: Put Evan Stroud into RB and start Kellan Frost \(7\.0 projected\) at FLEX before /);
  assert.match(h.text(), /Start Evan Stroud over Kellan Frost/);
  assert.match(h.text(), /Carol›Start Dario Quill over Oren Tull/, 'better even when Questionable');
  assert.match(h.group(/Dario Quill/).rows.Carol, /If Dario Quill is out: Start Oren Tull \(8\.0 projected\) at FLEX before /, 'and the way back');
  h.button(/^Dario Quill is out$/).click();
  await until(() => /cannot play this week \(Out, you said so at /.test(h.group(/Dario Quill/)?.title || ''));
  assert.match(h.group(/Dario Quill/).rows.Bravo, /Start Evan Stroud over Dario Quill\./);
  const tab = await lineupTab(w.store, w.id('Bravo'));
  assert.ok(tab.changes().some((c) => /START\s?Evan Stroud.*SIT\s?Dario Quill/.test(c)), 'the Lineup tab knows it too');
  assert.match(tab.text(), /You said at .*: Dario Quill is out\./);
  tab.cleanup();
  const back = await home();
  back.button(/^Undo$/).click();
  await until(() => /is Questionable$/.test(back.group(/Dario Quill/)?.title || ''));
  back.button(/^Dario Quill plays$/).click();
  await until(() => !back.group(/Dario Quill/));
  assert.match(back.text(), /You said at .*: Dario Quill plays\./);
  // Sleeper's list says Out after all: that wins.
  w.players.star.injury_status = 'Out';
  advance(11 * 60e3);
  await back.button(/Check Sleeper/).click();
  await until(() => /cannot play this week \(Out\)$/.test(back.group(/Dario Quill/)?.title || ''));
});

test('what was said is for one week, travels with a backup, and damaged entries do no harm', async () => {
  const w = await several({ leagues: LEAGUES, people: QUESTIONABLE, games: sunday() });
  w.store.markPlayer('star', true);
  const file = JSON.parse(JSON.stringify(w.store.exportBackup()));
  w.store.unmarkPlayer('star');
  assert.equal(w.store.currentMarks(), null);
  await w.store.importBackup(file);
  assert.equal(w.store.currentMarks().get('star').out, true);
  const nfl = w.store.getState().session.nflState;
  w.store.setSession({ nflState: { ...nfl, week: 11, display_week: 11 } });
  assert.equal(w.store.currentMarks(), null, 'not in week 11');
  w.store.setSession({ nflState: { ...nfl, season_type: 'off' } });
  assert.equal(w.store.currentMarks(), null, 'not between the seasons');
  w.store.setSession({ nflState: nfl });
  w.store.setSettings({ marks: { star: null, next: 'yes', r2: { out: 'no', at: 1 }, r3: { out: true, at: Date.now() + 9e9, week: '2027-10' } } });
  assert.equal(w.store.currentMarks(), null);
  await assert.rejects(w.store.importBackup({ ...file, settings: { ...file.settings, marks: [1, 2] } }), /damaged/);
});

test('old facts are named on the card, and nothing is called confirmed', async () => {
  await several({ leagues: LEAGUES, people: { star: PEOPLE.star }, games: sunday({ early: 3 }) });
  advance(2 * HOUR); // 60 minutes before kick-off; the injuries are from before the inactive players were due
  const h = await home();
  assert.match(h.text(), /Inactive players for the .* kick-off were due at /);
  for (const g of h.groups()) assert.match(g.text, /Not confirmed: injuries read at /);
  assert.doesNotMatch(h.text(), /✓ Nothing to change/);
});

test('read after the inactive players were due and still Questionable: the question stays, on every screen, until he is listed as out', async () => {
  const w = await several({ leagues: LEAGUES, people: QUESTIONABLE, games: sunday({ early: 3 }) });
  advance(2 * HOUR); // 30 minutes after the inactive players were due: Sleeper may simply not have the news yet
  const h = await home();
  await h.button(/Check Sleeper/).click();
  await until(() => /read after that/.test(h.group(/Dario Quill/)?.text || ''));
  const g = h.group(/Dario Quill is Questionable$/);
  assert.match(g.text, /Inactive players were due at .*\. The injuries here were read after that, and Dario Quill is still listed as Questionable, not out\. That does not prove that he plays\./);
  assert.deepEqual(Object.keys(g.rows).sort(), ['Alpha', 'Bravo', 'Carol']);
  assert.doesNotMatch(g.text, /Now: /, 'a question, no longer a job');
  assert.ok(h.button(/^Dario Quill plays$/), 'the owner can close it');
  const plan = (await planOf(h, 'Alpha'))().map((a) => a.title).join(' | ');
  assert.match(plan, /If Dario Quill is out/);
  const tab = await lineupTab(w.store, w.id('Alpha'));
  assert.ok(tab.ifOut().some((t) => /Dario Quill/.test(t) && /does not prove/.test(t)), tab.ifOut().join(' | '));
  tab.cleanup();
  w.players.star.injury_status = 'Out';
  advance(11 * 60e3);
  const back = await home();
  await back.button(/Check Sleeper/).click();
  await until(() => /cannot play this week \(Out\)$/.test(back.group(/Dario Quill/)?.title || ''));
});

test('a league that cannot be read is named, the others are shown', async () => {
  const w = await several({ leagues: LEAGUES, people: OUT, games: sunday() });
  extraRoutes.unshift([new RegExp(`/league/${w.id('Alpha')}/rosters$`), undefined]);
  const h = await home();
  assert.match(h.text(), /Could not be read, so not in here: Alpha\./);
  assert.ok(h.group(/Dario Quill/).rows.Bravo);
  assert.equal(w.leagues.length, 4);
});

test('superflex, tight end premium and a deep bench each get their own answer for the same player', async () => {
  const qb = { star: ['Dario Quill', 'QB', 'PHI', 3, 23, { depth_chart_order: 1, injury_status: 'Out' }], next: ['Evan Stroud', 'QB', 'PHI', 180, 12, { depth_chart_order: 2 }] };
  const sf = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'SUPER_FLEX', 'BN', 'BN', 'BN'];
  const base = ['q1', 'r2', 'r3', 'w1', 'w2', 't1'];
  const two = { slots: sf, mine: [...base, 'star', 't2', 'w3'], starters: [...base, 'star'], theirs: ['next', 'q2', 'x1', 'x2', 'r4', 'w4'] };
  await several({ people: qb, games: sunday(), leagues: [
    { name: 'Superflex', slots: sf, mine: [...base, 'star', 'q2', 't2'], starters: [...base, 'star'], theirs: ['next', 'x1', 'x2', 'w3', 'r4', 'w4'] },
    { name: 'Normal', ...two }, { name: 'Premium', scoring: { bonus_rec_te: 1 }, ...two },
    { name: 'One quarterback', dynasty: true, mine: ['star', 'q2', 'r2', 'r3', 'w1', 'w2', 't1', 'x1'], starters: ['star', 'r2', 'r3', 'w1', 'w2', 't1', 'x1'], theirs: ['q1', 'next', 'x2', 'w3', 'r4', 'w4', 't2'] },
  ] });
  const g = (await home()).group(/Dario Quill/);
  assert.match(g.rows.Superflex, /Start Corin Vale over Dario Quill/);
  assert.match(g.rows.Normal, /Start Kellan Frost over Dario Quill/, '7.0 against 6.0');
  assert.match(g.rows.Premium, /Start Nolan Birch over Dario Quill/, 'the same two players, a point more per catch for a tight end');
  assert.match(g.rows['One quarterback'], /Start Corin Vale over Dario Quill/);
});

test('two questionable starters, one on the bench who can come in: promised once, and the free player who would cover both is named', async () => {
  const people = { ...QUESTIONABLE, r2: [...PEOPLE.r2.slice(0, 5), { injury_status: 'Questionable' }] };
  const mine = ['q1', 'star', 'r2', 'w1', 'w2', 't1', 'x1', 'r4'];
  const w = await several({ people, games: sunday({ early: 3 }), leagues: [{ name: 'Short', mine, starters: mine.slice(0, 7), theirs: ['x2', 'w3', 'w4'] }, { name: 'Delta', ...LEAGUES[3], mine: LEAGUES[3].mine.filter((id) => id !== 'r2') }] });
  const h = await home(), texts = [h.group(/Dario Quill/), h.group(/Felix Harrow/)].map((g) => g.rows.Short);
  assert.match(texts[0], /Now: Add Gideon Marsh \(8\.0 projected\) before .*You have a free spot\.If Dario Quill is out: Start Gideon Marsh \(8\.0 projected\) at RB before .*Without Gideon Marsh: start Hollis Crane/);
  assert.match(texts[1], /If Felix Harrow is out: Start Hollis Crane \(5\.0 projected\) at RB before .*If both are out, you also need Gideon Marsh \(see Dario Quill\)\./);
  const [add, start] = [...texts[0].matchAll(/before (\w+ \d+:\d+ [AP]M)/g)].map((m) => m[1]);
  assert.equal(add, start, 'he is of no use once the questionable man has locked the slot, however late his own game is');
  const tab = await lineupTab(w.store, w.id('Short'));
  assert.equal(tab.ifOut().length, 2);
  for (const t of texts) assert.ok(tab.ifOut().some((x) => x.includes(t.replace(/^Short›/, '').match(/is out: ([^.]+)\./)[1])), `${t}\n${tab.ifOut().join('\n')}`);
});

test('two free players for the same slot are a choice, and one free place is promised once', async () => {
  const mine = ['q1', 'star', 'r4', 'w1', 'w2', 't1', 'w4', 'x2', 't2'], short = { name: 'Short', mine, starters: mine.slice(0, 7) };
  await several({ games: sunday({ early: 3 }), leagues: [{ ...short, theirs: ['x1', 'w3', 'q2', 'next'] }, { ...short, name: 'Other', theirs: ['r2', 'x1', 'w3', 'q2'] }] });
  const h = await home(), adds = h.groups().filter((g) => /is free/.test(g.title));
  assert.match(h.group(/Felix Harrow is free/).rows.Short, /Add Felix Harrow/);
  assert.equal(adds.filter((g) => g.rows.Short && /instead of Hollis Crane/.test(g.rows.Short)).length, 1, adds.map((g) => g.text).join(' | '));
});

test('the team\'s next man gets no points from us: every number on the card is in the owner\'s file', async () => {
  await several({ leagues: LEAGUES, people: QUESTIONABLE, games: sunday({ early: 3 }) });
  const before = (await home()).text();
  await several({ leagues: LEAGUES, people: OUT, games: sunday({ early: 3 }) });
  const after = (await home()).text(), file = new Set(Object.values(PEOPLE).map((p) => p[4].toFixed(1)));
  const shown = [...`${before} ${after}`.matchAll(/\((\d+\.\d) projected\)/g)].map((m) => m[1]);
  assert.ok(shown.length);
  for (const n of shown) assert.ok(file.has(n), `${n} is nobody's projection`);
});

test('who is next by Sleeper\'s depth chart: only where there is an order, never a man who is no longer on the team\'s list', () => {
  const raw = (pos, order, extra) => ({ full_name: `${pos}${order}`, team: 'PHI', depth_chart_position: pos, depth_chart_order: order, active: true, ...extra });
  const league = (id, mine, rostered) => ({ id, name: id, view: { myPlayers: mine.map((playerId) => ({ playerId })) }, rostered: new Set(rostered) });
  const all = { a: raw('RB', 1), b: raw('RB', 2, { active: false }), c: raw('RB', 3), d: raw('RB', 4), e: raw('RB', 2, { team: 'DAL' }), w: raw('WR', 1), v: raw('WR', 2), k: raw('K', 1), n: raw('RB', null) };
  const ls = [league('A', ['c'], ['a', 'c']), league('B', [], []), league('C', [], ['c'])];
  assert.deepEqual(nextInLine({ playerId: 'a' }, all, ls), { player: { playerId: 'c', name: 'RB3', team: 'PHI' }, spots: [{ id: 'A', name: 'A', has: 'you' }, { id: 'B', name: 'B', has: 'free' }, { id: 'C', name: 'C', has: 'other' }] });
  for (const id of ['w', 'k', 'n', 'd', 'nobody']) assert.equal(nextInLine({ playerId: id }, all, ls), null, id);
});

test('between the seasons and with a single league there is no card', async () => {
  await several({ leagues: LEAGUES, games: undefined, nfl: { season_type: 'off', week: 0, display_week: 0 } });
  assert.equal((await home()).card(), null);
  await several({ leagues: LEAGUES.slice(0, 1), games: sunday() });
  assert.equal((await home()).card(), null);
});

test('in the NFL\'s playoffs there is no card: nobody sets a fantasy lineup any more', async () => {
  await several({ leagues: LEAGUES, people: OUT, games: sunday(), nfl: { season_type: 'post', week: 1, display_week: 1 } });
  assert.equal((await home()).card(), null);
});

test('a league that has played its final: nobody is asked to set a lineup there, the other leagues go on', async () => {
  const week18 = { season_type: 'regular', week: 18, display_week: 18 }, usual = { playoff_week_start: 15, playoff_teams: 6, playoff_round_type: 0 }; // final in week 17
  const start = async (change, nfl = week18) => {
    const w = await several({ leagues: LEAGUES, people: OUT, games: sunday({ week: nfl.week }), weeklyWeek: nfl.week, nfl });
    change(w.leagues);
    return [w, await home()];
  };
  const named = (h) => Object.keys(h.group(/Dario Quill cannot play/).rows).sort();
  let [w, h] = await start((l) => { Object.assign(l[0].settings, usual); });
  assert.deepEqual(named(h), ['Bravo'], 'Alpha ended in week 17; of Bravo the settings prove nothing');
  const shown = (l) => clean(h.host.querySelectorAll('.league-card').find((c) => c.textContent.includes(l)));
  assert.deepEqual((await planOf(h, 'Alpha'))(), [], 'nothing to set, add or trade in a redraft league that is over');
  assert.match(shown('Alpha'), /Season over ?This league has played its final/); assert.doesNotMatch(shown('Alpha'), /Next lock|playoff spot|No clear moves|⚠/);
  assert.ok((await planOf(h, 'Bravo'))().length); assert.match(shown('Bravo'), /Next lock/);
  // Its Lineup tab shows what Sleeper has, with no change, pickup or warning.
  const finished = async (l) => {
    const tab = await lineupTab(w.store, w.id(l));
    assert.match(clean(tab.host), /^The season is over in this league: no lineup has to be set any more\./);
    assert.doesNotMatch(clean(tab.host), /⚠|Changes to make|with the changes above|Suggested|Pickups|cannot play this week|Setup/);
    assert.match(tab.slots()[1], /^RB ?Dario Quill/, 'he stays where Sleeper has him');
    assert.equal(tab.slots().length, 7);
  };
  await finished('Alpha');
  // An old weekly file is nobody's problem there, and a free player no longer "would start".
  const fa = async (l) => { w.store.setGlobalLeague(w.id(l)); const v = await view('freeagents'); await until(() => v.host.querySelector('.player-row')); await new Promise((r) => { setTimeout(r, 40); }); return clean(v.host); };
  assert.doesNotMatch(await fa('Alpha'), /Would start/);
  [w, h] = await start((l) => { Object.assign(l[0].settings, usual); });
  w.store.getWeeklySets()[0].files[0].uploadedAt -= 30 * 24 * HOUR;
  h = await home();
  const about = async (l) => { await planOf(h, l); return clean(h.host.querySelectorAll('.league-card').find((c) => c.textContent.includes(l))); };
  assert.match(await about('Bravo'), /“Half PPR”/); assert.doesNotMatch(await about('Alpha'), /“Half PPR”/);
  w.store.getProfiles()[0].uploadedAt -= 60 * 24 * HOUR; // the season list as well, and everything was read an hour ago
  advance(HOUR);
  const opened = async (l, re) => { h = await home(); await until(() => re.test(shown(l)) || !h.host.querySelector('.plan-posture')); if (!re.test(shown(l))) await planOf(h, l); assert.match(shown(l), re); };
  await opened('Alpha', /Nothing to do before the next draft/);
  assert.doesNotMatch(shown('Alpha'), /were due|were last read|Not confirmed|does not update by itself/);
  // A dynasty league goes on with moves for next year, without a lineup job, the weekly file or the age of the injuries.
  w.store.updateMap('leagueTypes', w.id('Alpha'), 'dynasty');
  await opened('Alpha', /between two seasons/);
  const titles = h.host.querySelectorAll('.league-card').find((c) => c.textContent.includes('Alpha')).querySelectorAll('.plan-title').map(clean);
  assert.ok(titles.length); assert.ok(titles.every((t) => !/^(Start|Replace|Fill|If|Load|Check) /.test(t)), `${titles}`);
  assert.doesNotMatch(shown('Alpha'), /“Half PPR”|Next lock|Not confirmed|inactive/);
  w.store.updateMap('leagueTypes', w.id('Alpha'), 'redraft');
  w.store.getWeeklySets()[0].files[0].week = 17;
  await finished('Alpha');
  [w, h] = await start((l) => { l[1].status = 'complete'; });
  assert.match(await fa('Alpha'), /Would start/, 'and there it still does');
  assert.deepEqual(named(h), ['Alpha'], 'Sleeper says it is complete');
  [w, h] = await start((l) => { for (const x of l) Object.assign(x.settings, usual); }, { season_type: 'regular', week: 17, display_week: 17 });
  assert.deepEqual(named(h), ['Alpha', 'Bravo'], 'the final itself is still to be played');
  [w, h] = await start((l) => { for (const x of l) Object.assign(x.settings, usual); });
  assert.equal(h.card(), null, 'all of them are over');
  // The NFL's own playoffs, and Sleeper has not said "complete" yet: no lineup either.
  [w, h] = await start(() => {}, { season_type: 'post', week: 1, display_week: 1 });
  await planOf(h, 'Alpha'); assert.doesNotMatch(shown('Alpha'), /Next lock/);
  await finished('Alpha');
});

test('all winter: Lineup and Roster Rank of a finished redraft league ask for nothing, as Home; a dynasty league keeps its roster moves', async () => {
  const winter = async (change, nfl = { season_type: 'off', week: 0, display_week: 0 }) => {
    const w = await several({ leagues: LEAGUES, people: OUT, games: undefined, nfl });
    change(w.leagues[0], w);
    w.store.setGlobalLeague(w.id('Alpha'));
    const rr = await view('rosterrank');
    await until(() => rr.host.querySelector('.rr-row'));
    return { rank: clean(rr.host), swaps: rr.host.querySelectorAll('.swap-row').length, marks: rr.host.querySelectorAll('.rr-cut, .rr-bubble, .sbs-in').length, rows: rr.host.querySelectorAll('.rr-row').length,
      lineup: clean((await lineupTab(w.store, w.id('Alpha'))).host) };
  };
  const over = (l) => { l.status = 'complete'; }, quiet = /^The season is over in this league: no lineup has to be set any more\./;
  const redraft = await winter(over);
  assert.match(redraft.lineup, quiet); assert.doesNotMatch(redraft.lineup, /⚠|Changes to make|Suggested|Pickups/);
  assert.match(redraft.rank, /The season is over in this league: nothing to add or drop before the next draft\./);
  assert.deepEqual([redraft.swaps, redraft.marks], [0, 0]); assert.ok(redraft.rows >= 7, 'the ranked roster itself stays');
  const dynasty = await winter((l, w) => { over(l); w.store.updateMap('leagueTypes', w.id('Alpha'), 'dynasty'); });
  assert.match(dynasty.lineup, quiet);
  assert.ok(dynasty.swaps > 0); assert.doesNotMatch(dynasty.rank, /season is over/);
  const before = await winter((l) => { l.status = 'pre_draft'; }); // next year's league: everything as it was
  assert.doesNotMatch(before.lineup, quiet); assert.ok(before.swaps > 0); assert.doesNotMatch(before.rank, /season is over/);
});

test('only what is proved counts as over: with any other playoff settings, or an estimated week, the advice goes on', () => {
  const at = (week, display_week = week, more = {}) => ({ season_type: 'regular', week, display_week, ...more });
  const over = (settings, nfl = at(18), league = {}) => seasonOver({ status: 'in_season', total_rosters: 12, settings: { playoff_week_start: 15, playoff_teams: 6, playoff_round_type: 0, ...settings }, ...league }, nfl);
  for (const [what, is, want] of [
    ['three rounds from week 15, in week 18', over({}), true], ['the final itself', over({}, at(17)), false],
    ['Tuesday after it: Sleeper\'s week has moved, its display week not yet', over({}, at(18, 17)), true],
    ['two weeks for the final', over({ playoff_round_type: 1 }), false], ['two weeks a round', over({ playoff_round_type: 2 }), false],
    ['a type nobody knows', over({ playoff_round_type: 7 }), false], ['no type', over({ playoff_round_type: undefined }), false],
    ['a start in week 16', over({ playoff_week_start: 16 }), false], ['no start', over({ playoff_week_start: 0 }), false], ['no playoffs', over({ playoff_teams: 0 }), false],
    ['four of twelve: the other eight may play a round more', over({ playoff_week_start: 16, playoff_teams: 4 }), false], ['four of ten from week 15', over({ playoff_teams: 4 }, at(18), { total_rosters: 10 }), true],
    ['a week estimated from the calendar', over({}, at(undefined, 18, { _fallback: true })), false], ['no week', over({}, null), false],
    ['no settings', seasonOver({ status: 'in_season' }, at(18)), false], ['Sleeper says so', over({ playoff_round_type: 2 }, at(12), { status: 'complete' }), true],
  ]) assert.equal(is, want, what);
});

test('snoozed in the league\'s plan: gone from the card as well', async () => {
  await several({ leagues: LEAGUES, people: OUT, games: sunday() });
  const h = await home(), plan = await planOf(h, 'Bravo');
  const row = plan().find((a) => /over Dario Quill/.test(a.title)).el;
  await row.querySelector('.plan-x').click();
  await until(() => !h.group(/Dario Quill/).rows.Bravo);
  assert.ok(h.group(/Dario Quill/).rows.Alpha);
});

test('Free Agents marks who would start, Roster Rank never cuts a starter or a locked player', async () => {
  const w = await several({ leagues: LEAGUES, people: OUT, games: sunday({ early: -1, mid: 2, late: 6 }) });
  w.store.setGlobalLeague(w.id('Alpha'));
  const fa = await view('freeagents');
  await new Promise((r) => { setTimeout(r, 30); });
  const rowOf = (who) => fa.host.querySelectorAll('.player-row').find((r) => r.textContent.includes(name(who)));
  assert.doesNotMatch(clean(rowOf('next')), /Would start/, 'his game is running');
  const w2 = await several({ leagues: LEAGUES, people: OUT, games: sunday() });
  w2.store.setGlobalLeague(w2.id('Alpha'));
  const fa2 = await view('freeagents');
  await until(() => /Would start: \+\d+\.\d points over /.test(clean(fa2.host.querySelectorAll('.player-row').find((r) => r.textContent.includes(name('next'))))));
  const rr = await view('rosterrank');
  const cut = rr.host.querySelectorAll('.rr-row-cut').map(clean).join(' ');
  for (const id of LEAGUES[0].starters.filter((x) => x !== 'star')) assert.doesNotMatch(cut, new RegExp(name(id)));
});
