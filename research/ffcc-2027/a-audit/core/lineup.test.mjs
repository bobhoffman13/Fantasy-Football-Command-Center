// Lineup optimiser, startability and weekly projections (js/lib/lineup.js, players.js, weekly.js, the Lineup view).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setWorld, homePlan, renderView, leagueWorld, person, app } from './harness.mjs';
import { optimizeLineup, evaluateStartability, weeklyRankOf, findPickupUpgrades } from '../../../../js/lib/lineup.js';
import { applyTePremium, mergeWeeklySet, TE_REC_PER_POINT } from '../../../../js/lib/weekly.js';
import { enrichPlayer } from '../../../../js/lib/players.js';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { rng } from '../../shared/js/prng.mjs';

const todo = { todo: true };
const P = (id, positions, rank, extra = {}) => ({ playerId: id, name: id, positions: [].concat(positions), rank, startable: true, ...extra });
const total = (l) => l.starters.reduce((s, x) => s + (x.player ? 100 - x.player.rank : 0), 0);

// --- CORE-02 -----------------------------------------------------------------------------------
// Kansas City was off in week 5 of 2026.
const facts = JSON.parse(readFileSync(new URL('./results/sleeper_payload_facts.json', import.meta.url)));
const byeWeek = { season: '2026', season_type: 'regular', display_week: 5 };
test('DEFECT CORE-02 bye weeks: the app reads bye_week, a field Sleeper does not send, so nobody is ever on bye', () => {
  assert.equal(facts.players.objects_with_bye_week, 0);
  assert.ok(facts.players.player_objects > 300);
  const players = { 1: person('1', 'Tavo Okonrae', 'QB', { team: 'KC' }) };
  const p = enrichPlayer('1', players, new Map(), byeWeek, 'warn');
  assert.deepEqual([p.byeWeek, p.onBye, p.startable], [null, false, true]);
  assert.equal(enrichPlayer('1', { 1: { ...players[1], bye_week: 5 } }, new Map(), byeWeek, 'warn').startable, false, 'the rule itself works, it just never gets the data');
});
test('CORE-02 expected: a player whose team is off this week is on bye and not startable', todo, () => {
  const p = enrichPlayer('1', { 1: person('1', 'Tavo Okonrae', 'QB', { team: 'KC' }) }, new Map(), byeWeek, 'warn');
  assert.deepEqual([p.onBye, p.startable], [true, false]);
});
test('DEFECT CORE-02 with a fresh weekly file a lone quarterback on bye still "fills" the slot and Home stays silent', async () => {
  const w = leagueWorld(); const qb = w.me.players[0];
  w.me.players = w.me.players.filter((_, k) => k !== 8); // no backup
  await setWorld({ ...w, weekly: w.weeklyFile({ [qb]: null }) }); // on bye: not in this week's file
  assert.ok((await homePlan()).titles.every((t) => !/QB/.test(t)));
  const lineup = (await renderView('lineupview')).text();
  assert.doesNotMatch(lineup, /could not be filled/);
  assert.match(lineup, /Your current lineup already matches these rankings/);
});

// --- CORE-03 -----------------------------------------------------------------------------------
async function noWeeklyFile() {
  const w = leagueWorld(); const stash = w.add('WR', { rank: 6, age: 21, years_exp: 0, depth_chart_order: 4 }); w.me.players.push(stash);
  await setWorld(w);
  return { w, stash, h: await homePlan() };
}
test('DEFECT CORE-03 no weekly file in a dynasty league: long-term rank becomes a "Win now" start instruction', async () => {
  const { w, stash, h } = await noWeeklyFile();
  assert.match(h.titles[0], new RegExp(`^Start ${w.nameOf(stash)} over`), 'a rookie fourth on his depth chart');
  assert.equal(h.host.querySelector('.plan-action').querySelector('.pill').textContent, 'Win now');
  assert.match((await renderView('lineupview')).text(), new RegExp(`Changes to make1START${w.nameOf(stash)}`));
});
test('CORE-03 expected: dynasty rank alone never produces start/sit advice', todo, async () => {
  assert.ok((await noWeeklyFile()).h.titles.every((t) => !t.startsWith('Start ')));
});

// --- CORE-23 -----------------------------------------------------------------------------------
async function teProjection(assignWeeklyExplicitly) {
  const w = leagueWorld(); const te = w.me.players[5];
  await setWorld({ ...w, weekly: w.weeklyFile({ [te]: 10 }), assignWeeklyExplicitly, league: { scoring_settings: { rec: 0.5, bonus_rec_te: 0.5 } } });
  const row = (await renderView('lineupview')).host.querySelectorAll('.slot-row').find((r) => r.querySelector('.slot-tag').textContent === 'TE');
  return row.querySelector('.badge-proj').textContent;
}
test('DEFECT CORE-23 choosing the default weekly set by name in Setup silently removes the TE premium', async () => {
  assert.equal(await teProjection(false), '12.5 pts*');
  assert.equal(await teProjection(true), '10.0 pts', 'the same file, the same league');
});
test('CORE-23 expected: the premium depends on the file, not on how the league was pointed at it', todo, async () => {
  assert.equal(await teProjection(true), '12.5 pts*');
});

// --- CORE-25 -----------------------------------------------------------------------------------
async function fullbackWeek() {
  const store = await app('store.js'); await store.clearAllData();
  const row = (name, pos, proj) => ({ name, pos, team: 'KC', proj });
  const { positionsLabel } = { positionsLabel: (rows) => [...new Set(rows.map((r) => r.pos))].sort().join('/') }; // same rule as setup.js labelFor and rankingsync.js
  const wk15 = [row('Tavo Okonrae', 'RB', 18), row('Jorell Okonrae', 'WR', 12), row('Kesh Okonrae', 'TE', 9)];
  const wk16 = [row('Jorell Okonrae', 'WR', 11), row('Kesh Okonrae', 'TE', 8), row('Dray Okonrae', 'RB', 7), row('Marlo Okonrae', 'FB', 2)]; // Tavo is on bye
  const set = await store.addWeeklySet({ name: 'auto', file: { label: positionsLabel(wk15), rows: wk15, week: 15 } });
  await store.addWeeklyFile(set.id, { label: positionsLabel(wk16), rows: wk16, week: 16 });
  return store.resolveWeeklyForLeague('any');
}
test('DEFECT CORE-25 one fullback in the new file changes its label, so last week\'s file stays and its players keep last week\'s numbers', async () => {
  const m = await fullbackWeek();
  assert.deepEqual(m.mixedWeeks, [15, 16]);
  assert.equal(m.week, 15, 'the set is even presented as the old week');
  assert.deepEqual([m.rows[0].name, m.rows[0].proj], ['Tavo Okonrae', 18], 'the player on bye leads this week\'s ranking');
});
test('CORE-25 expected: when files disagree on the week, only the newest week is used', todo, async () => {
  const m = await fullbackWeek();
  assert.ok(m.rows.every((r) => r.name !== 'Tavo Okonrae'));
});

// --- CORE-28 -----------------------------------------------------------------------------------
test('DEFECT CORE-28 a narrow flex after FLEX (Sleeper\'s own order) leaves a better player on the bench', () => {
  const slots = ['FLEX', 'REC_FLEX'], team = [P('wr', 'WR', 10), P('rb', 'RB', 12), P('te', 'TE', 40)];
  const app1 = optimizeLineup(team, slots);
  assert.deepEqual(app1.starters.map((s) => s.player.playerId), ['wr', 'te']);
  assert.equal(optimalLineup(team, slots, (p) => 100 - p.rank).total - total(app1), 28);
});
test('DEFECT CORE-28 a running back who also counts as a receiver blocks the wrong slot', () => {
  const slots = ['RB', 'WR'], team = [P('both', ['RB', 'WR'], 1), P('rb', 'RB', 2), P('wr', 'WR', 60)];
  assert.deepEqual(optimizeLineup(team, slots).starters.map((s) => s.player.playerId), ['both', 'wr']);
});
test('CORE-28 expected: the optimiser equals the exact solver for every slot mix', todo, () => {
  for (const [slots, team] of [[['FLEX', 'REC_FLEX'], [P('wr', 'WR', 10), P('rb', 'RB', 12), P('te', 'TE', 40)]], [['RB', 'WR'], [P('both', ['RB', 'WR'], 1), P('rb', 'RB', 2), P('wr', 'WR', 60)]]]) {
    assert.equal(total(optimizeLineup(team, slots)), optimalLineup(team, slots, (p) => 100 - p.rank).total);
  }
});

// --- CORE-34 -----------------------------------------------------------------------------------
test('DEFECT CORE-34 injury status "DNR" (seen in Sleeper data on a player after knee surgery) counts as healthy', () => {
  assert.equal(facts.players.injury_status_values.DNR, 1);
  assert.equal(evaluateStartability({ injuryStatus: 'DNR' }, 'sit').startable, true, 'even in the cautious mode');
});
test('CORE-34 expected: DNR is never startable', todo, () => assert.equal(evaluateStartability({ injuryStatus: 'DNR' }, 'start').startable, false));

// --- CORE-38 -----------------------------------------------------------------------------------
async function outText(weekly) { const w = leagueWorld(); w.players[w.me.players[1]].injury_status = 'Out'; await setWorld({ ...w, weekly: weekly ? w.weeklyFile() : null }); return (await renderView('lineupview')).text(); }
test('DEFECT CORE-38 benching an Out starter is explained as "-8.7 more projected points"', async () => {
  assert.match(await outText(true), /-8\.7 more projected points this week/);
  assert.match(await outText(false), /Ranked -72 spots higher/);
});
test('CORE-38 expected: the reason given is the injury', todo, async () => {
  const t = await outText(true);
  assert.doesNotMatch(t, /-\d+\.\d more projected/);
  assert.match(t, /Changes to make.*Out.*Pickup/);
});

// --- what is right --------------------------------------------------------------------------------
test('VERIFIED CORRECT: with FLEX and SUPER_FLEX in Sleeper\'s order the optimiser equals the exact solver (6,000 random rosters)', () => {
  const r = rng(77), POS = ['QB', 'RB', 'WR', 'TE'];
  for (const slots of [['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'], ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX'], ['QB', 'QB', 'RB', 'WR', 'TE', 'FLEX']]) for (let k = 0; k < 2000; k++) {
    const team = Array.from({ length: 6 + Math.floor(r() * 14) }, (_, i) => P(`p${i}`, POS[Math.floor(r() * 4)], Math.round(r() * 9900) / 100));
    const a = optimizeLineup(team, slots), b = optimalLineup(team, slots, (p) => 100 - p.rank);
    assert.ok(Math.abs(total(a) - b.total) < 1e-6 && a.unfilled.length === b.unfilled.length);
  }
});
test('VERIFIED CORRECT: Out, Doubtful, IR, PUP, NA, Sus and COV never start; Questionable follows the risk setting; taxi and IR slots are blocked on the Lineup tab', async () => {
  for (const s of ['Out', 'Doubtful', 'IR', 'PUP', 'NA', 'Sus', 'COV']) assert.equal(evaluateStartability({ injuryStatus: s }, 'start').startable, false, s);
  assert.deepEqual(['start', 'warn', 'sit'].map((m) => evaluateStartability({ injuryStatus: 'Questionable' }, m).startable), [true, true, false]);
  const w = leagueWorld(); const [a, b] = [w.add('WR', { rank: 1 }), w.add('RB', { rank: 2 })]; w.me.players.push(a, b); w.me.taxi = [a]; w.me.reserve = [b];
  await setWorld(w);
  const t = (await renderView('lineupview')).text();
  assert.match(t, /\(Taxi squad\)/); assert.match(t, /\(IR slot\)/); assert.match(t, /already matches these rankings/);
});
test('VERIFIED CORRECT: TE premium is added once, only to tight ends, from real receptions when the file has them, and re-ranks everybody', () => {
  const rows = [{ name: 'a', pos: 'WR', proj: 11, rec: 6 }, { name: 'b', pos: 'TE', proj: 10, rec: null }, { name: 'c', pos: 'TE', proj: 10, rec: 7 }, { name: 'd', pos: 'TE', proj: null }];
  const out = applyTePremium({ rows }, 0.5);
  assert.deepEqual(out.rows.map((r) => [r.name, r.proj, r.rank]), [['c', 13.5, 1], ['b', 12.5, 2], ['a', 11, 3], ['d', null, 4]]);
  assert.equal(TE_REC_PER_POINT, 0.5, 'measured on 2020-2026 results: 0.496 receptions per half-PPR point');
  assert.equal(rows[1].proj, 10, 'the stored file is untouched, so a second league cannot get it twice');
});
test('VERIFIED CORRECT: files of one week merge into one order by projected points, a re-upload replaces the old rows', () => {
  const m = mergeWeeklySet({ files: [{ id: 1, label: 'QB', week: 3, uploadedAt: 1, rows: [{ name: 'Q', pos: 'QB', proj: 20 }] }, { id: 2, label: 'RB', week: 3, uploadedAt: 2, rows: [{ name: 'R Jr.', pos: 'RB', proj: 21 }, { name: 'S', pos: 'RB', proj: 5 }] }, { id: 3, label: 'x', week: 3, uploadedAt: 3, rows: [{ name: 'R', pos: 'RB', proj: 19 }] }] });
  assert.deepEqual(m.rows.map((r) => [r.name, r.rank, r.posRank]), [['Q', 1, 1], ['R', 2, 1], ['S', 3, 2]]);
  assert.equal(m.mixedWeeks, null);
});
test('VERIFIED CORRECT: a pickup is only suggested when he would start, and the player he really pushes out is named', () => {
  const slots = ['QB', 'RB', 'WR', 'FLEX', 'SUPER_FLEX'], team = [P('q', 'QB', 5), P('r', 'RB', 10), P('w', 'WR', 20), P('f', 'WR', 30), P('s', 'RB', 60)];
  const res = findPickupUpgrades(team, [P('q2', 'QB', 40), P('no', 'WR', 90), P('hurt', 'RB', 1, { startable: false })], slots);
  assert.deepEqual(res.map((x) => [x.player.playerId, x.slot, x.displaced.playerId]), [['q2', 'SUPER_FLEX', 's']]);
  assert.equal(weeklyRankOf({ rank: 3, weekly: null }) > weeklyRankOf({ rank: 900, weekly: { rank: 400 } }), true, 'no projection sorts behind any projection');
});
