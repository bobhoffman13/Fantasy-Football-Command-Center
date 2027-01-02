// "This week, all leagues" on Home, with the real views: one player in several leagues, each with its own answer, the same one as in
// the league's plan and on the Lineup tab. Invented players, leagues and games.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advance, extraRoutes } from './audit/core/harness.mjs';
import { several, view, home, lineupTab, planOf, until, comeBack, clean, sunday, name, HOUR, PEOPLE } from './helpers/leagues.mjs';

const OUT = { star: [...PEOPLE.star.slice(0, 5), { depth_chart_order: 1, injury_status: 'Out' }] };
const QUESTIONABLE = { star: [...PEOPLE.star.slice(0, 5), { depth_chart_order: 1, injury_status: 'Questionable' }] };
const START = ['q1', 'star', 'r2', 'w1', 'w2', 't1', 'w3'];
const LEAGUES = [
  { name: 'Alpha', mine: [...START, 'r4', 'w4', 't2'], starters: START, theirs: ['x1', 'x2', 'r3', 'q2'] },                       // the backup is free here
  { name: 'Bravo', mine: [...START, 'next', 'w4'], starters: START, theirs: ['x1', 'x2', 'r3', 'q2', 'r4', 't2'] },                // ... on the bench here
  { name: 'Carol', dynasty: true, mine: ['q1', 'r2', 'r3', 'w1', 'w2', 't1', 'x1', 'star'], starters: ['q1', 'r2', 'r3', 'w1', 'w2', 't1', 'x1'], theirs: ['next', 'w3', 'x2', 'q2'] },
  { name: 'Delta', mine: ['q2', 'r2', 'r3', 'w1', 'w2', 't1', 'x1'], starters: ['q2', 'r2', 'r3', 'w1', 'w2', 't1', 'x1'], theirs: ['star', 'next', 'w3', 'x2', 'q1', 'r4', 'w4', 't2'] },
];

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
  const w = await several({ people: qb, games: sunday(), leagues: [
    { name: 'Superflex', slots: sf, mine: [...base, 'star', 'q2', 't2'], starters: [...base, 'star'], theirs: ['next', 'x1', 'x2', 'w3', 'r4', 'w4'] },
    { name: 'Premium', slots: sf, scoring: { bonus_rec_te: 1 }, mine: [...base, 'star', 't2', 'w3'], starters: [...base, 'star'], theirs: ['next', 'q2', 'x1', 'x2', 'r4', 'w4'] },
    { name: 'One quarterback', dynasty: true, mine: ['star', 'q2', 'r2', 'r3', 'w1', 'w2', 't1', 'x1'], starters: ['star', 'r2', 'r3', 'w1', 'w2', 't1', 'x1'], theirs: ['q1', 'next', 'x2', 'w3', 'r4', 'w4', 't2'] },
  ] });
  const g = (await home()).group(/Dario Quill/);
  assert.match(g.rows.Superflex, /Start Corin Vale over Dario Quill/);
  assert.match(g.rows.Premium, /Start (Nolan Birch|Kellan Frost) over Dario Quill/);
  assert.match(g.rows['One quarterback'], /Start Corin Vale over Dario Quill/);
  assert.equal(w.leagues.length, 3);
});

test('between the seasons and with a single league there is no card', async () => {
  await several({ leagues: LEAGUES, games: undefined, nfl: { season_type: 'off', week: 0, display_week: 0 } });
  assert.equal((await home()).card(), null);
  await several({ leagues: LEAGUES.slice(0, 1), games: sunday() });
  assert.equal((await home()).card(), null);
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
