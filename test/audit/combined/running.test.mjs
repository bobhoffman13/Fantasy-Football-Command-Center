// The repaired app while it runs: coming back after days, a slow answer, no connection. Found by the independent software review.
// Runs against a patched copy: prove.mjs sets FFCC_APP=<copy>/js. Every player and league is invented.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const skip = process.env.FFCC_APP || import.meta.url.includes('/test/audit/') ? false : 'needs FFCC_APP, see prove.mjs', heard = [];
globalThis.addEventListener = (type, fn) => heard.push([type, fn]);
const { app, setWorld, homePlan, renderView, launchApp, settle, advance, extraRoutes, ME } = await import('../core/harness.mjs');
document.addEventListener = (type, fn) => heard.push([type, fn]);
const pause = (ms = 40) => new Promise((ok) => setTimeout(ok, ms)), happens = (type) => Promise.all(heard.filter(([t]) => t === type).map(([, fn]) => fn({})));
const person = (name, pos) => ({ full_name: `Syn ${name}`, first_name: 'Syn', last_name: name, position: pos, fantasy_positions: [pos], team: 'DET', active: true, status: 'Active', injury_status: null });
const points = { 1: 25, 3: 18, 4: 16, 5: 12, 6: 17, 7: 15, 8: 11, 9: 9 };
async function sunday(more = {}) {
  const players = { 1: person('Quarterone', 'QB'), 3: person('Runone', 'RB'), 4: person('Runtwo', 'RB'), 5: person('Runthree', 'RB'), 6: person('Wideone', 'WR'), 7: person('Widetwo', 'WR'), 8: person('Widethree', 'WR'), 9: person('Tightone', 'TE'), 20: person('Otherone', 'QB'), 30: person('Kickerone', 'K'), 31: person('Freeone', 'WR') };
  const rows = Object.entries(points).map(([id, proj]) => ({ name: players[id].full_name, pos: players[id].position, team: 'DET', proj }));
  const world = await setWorld({ players, rosters: [{ players: Object.keys(points), starters: ['1', '3', '4', '6', '7', '9', '8'] }, { players: ['20'], starters: ['20'] }], weekly: rows, rankings: rows.map((r, i) => ({ ...r, rank: i + 1 })), ...more });
  return { players, ...world };
}
const names = (host, who) => host.querySelectorAll('.plan-title').some((t) => t.textContent.includes(who));

test('back after three days: the old injuries are marked as old, and a starter ruled out meanwhile is named without pressing Refresh', { skip }, async () => {
  const { players } = await sunday(), first = await homePlan(); assert.ok(!names(first.host, 'Runone'));
  players[3].injury_status = 'Out'; advance(3 * 86400e3);
  const old = await renderView('home'); assert.match(old.host.textContent, /Injuries were last read .*Refresh before you set your lineup/); // the new list, 2.6 MB, is on its way
  await pause(); const again = await renderView('home'); // what js/main.js does when it has come (test/stale-start.test.mjs)
  await pause(); assert.ok(names(again.host, 'Runone'), again.host.textContent.slice(0, 400)); assert.doesNotMatch(again.host.textContent, /Injuries were last read/);
});
test('the plan is older than the player list: it is calculated again when Home opens', { skip }, async () => {
  const { players } = await sunday(); await homePlan(); players[6].injury_status = 'Out'; advance(1000);
  await (await app('api/sleeper.js')).getPlayers({ force: true }); // another league pressed Refresh
  const again = await renderView('home'); await pause(); assert.ok(names(again.host, 'Wideone'));
});
test('Refresh without a connection keeps the plan, its true age and the Lineup page', { skip }, async () => {
  await sunday(); const { host } = await homePlan(), before = host.querySelectorAll('.plan-action').length; assert.ok(before > 0);
  const real = globalThis.fetch; advance(3 * 3600e3); globalThis.fetch = async () => { throw new TypeError('Load failed'); };
  try {
    await host.querySelector('.plan-refresh').click(); await settle(host); await pause();
    assert.equal(host.querySelectorAll('.plan-action').length, before); const time = new Date(Date.now() - 3 * 3600e3).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); assert.ok(host.querySelector('.plan-freshness').textContent.includes(time), `${time}: ${host.querySelector('.plan-freshness').textContent}`);
    assert.equal(host.querySelector('.plan-refresh').disabled, false); assert.match((await renderView('lineupview')).text(), /Quarterone/);
  } finally { globalThis.fetch = real; }
});
test('a late answer for the season before does not replace the season chosen meanwhile', { skip }, async () => {
  const league = (id, name, season) => ({ league_id: id, name, season, settings: {}, roster_positions: [], scoring_settings: {} }), store = await app('store.js');
  await store.clearAllData(); store.setSettings({ userId: ME, username: 'tester', season: '2026' }); heard.length = 0;
  const { leagues } = await launchApp({ seasons: { 2026: [league('900000000000000910', 'Old year', '2026')] }, nfl: { season: '2026', season_type: 'regular', display_week: 10 } });
  assert.deepEqual(leagues(), ['Old year']); let answer; extraRoutes.unshift([/\/leagues\/nfl\/2026$/, () => new Promise((ok) => { answer = () => ok([league('900000000000000910', 'Old year', '2026')]); })]);
  advance(3600e3); const back = happens('visibilitychange'); await pause();
  store.setSettings({ season: '2027' }); store.setSession({ leagues: [league('900000000000000911', 'New year', '2027')] }); // Connect, while the old question is open
  answer(); await back; await pause(); assert.deepEqual(leagues(), ['New year']);
});
test('kickers are listed only in a league that starts one', { skip }, async () => {
  for (const [slots, want] of [[['QB', 'RB', 'WR', 'BN'], false], [['QB', 'RB', 'WR', 'K', 'BN'], true]]) { await sunday({ league: { roster_positions: slots } }); assert.equal(/Kickerone/.test((await renderView('freeagents')).text()), want, slots.join()); }
});
test('between two seasons Home says only what is so: no rank before the first game, no advice for an empty roster, and a co-owner sees the team', { skip }, async () => {
  const mine = { players: Object.keys(points), starters: [] }, other = { players: ['20'], starters: ['20'] }, off = { season_type: 'off', week: 0, display_week: 1 }, played = [{ ...mine, wins: 8, losses: 6, fpts: 1500 }, { ...other, wins: 6, losses: 8, fpts: 1400 }];
  const home = async (more, change = () => {}) => { change(await sunday(more)); const { host, posture } = await homePlan(); return { line: host.querySelector('.lc-stats')?.textContent, posture, all: host.textContent }; };
  const fresh = await home({ rosters: [mine, other], nfl: off }); assert.equal(fresh.line, 'No games yet'); assert.match(fresh.posture, /no results yet/);
  const done = await home({ rosters: played, league: { status: 'complete' }, nfl: off }); assert.equal(done.line, '8-61st of 2Season over'); assert.match(done.posture, /between two seasons/);
  assert.equal((await home({ rosters: played, league: { status: 'in_season' } })).line, '8-61st of 2In playoff spot');
  const empty = await home({ rosters: [{ players: [] }, { players: [] }], isDynasty: false, nfl: off }); assert.match(empty.all, /Your roster is still empty/); assert.doesNotMatch(empty.all, /optimal/);
  const shared = await home({ rosters: played }, (w) => Object.assign(w.rosters[0], { owner_id: 'u9', co_owners: [ME] })); assert.match(shared.line, /^8-61st of 2/); assert.doesNotMatch(shared.all, /No team found/);
});
test('an empty list of leagues after there were some is "could not be loaded", not "0 leagues"', { skip }, async () => {
  const league = { league_id: '900000000000000912', name: 'Known league', season: '2026', settings: {}, roster_positions: [], scoring_settings: {} }, store = await app('store.js');
  await store.clearAllData(); store.setSettings({ userId: ME, username: 'tester', season: '2026' }); extraRoutes.length = 0;
  const first = await launchApp({ seasons: { 2026: [league] }, nfl: { season: '2026', season_type: 'regular', display_week: 10 } }); assert.deepEqual(first.leagues(), ['Known league']);
  store.setSession({ leagues: [] }); const again = await launchApp({ seasons: { 2026: [] }, nfl: { season: '2026', season_type: 'regular', display_week: 10 } }); await pause();
  assert.match(document.getElementById('app').textContent, /could not be loaded|empty list of leagues/); assert.deepEqual(again.leagues(), []);
});
