// Season rollover through the real start-up code (js/main.js), late league starts, and the alert companion.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setWorld, bootApp, settle, leagueWorld, app } from './harness.mjs';
import { mapRenewedLeagues, carryOverSettings, newerSeason } from '../../../../js/lib/rollover.js';
import { buildSeasonModel, analyzeRace } from '../../../../js/lib/playoffs.js';
import { ALERT_SCRIPT } from '../../../../js/lib/alertconfig.js';

const todo = { todo: true };

// --- CORE-12 ----------------------------------------------------------------------------------------
// Two dynasty leagues. One is renewed on Sleeper in January, the other in March. I tap "Switch to 2027" in between.
const lg = (league_id, name, season, previous_league_id = null) => ({ league_id, name, season, previous_league_id, total_rosters: 12, roster_positions: ['QB', 'RB', 'WR', 'BN'], scoring_settings: { rec: 0.5 }, settings: { type: 2, playoff_teams: 6 } });
async function twoStepRenewal() {
  const w = leagueWorld(); let renewed = [lg('201', 'Granite', '2027', '101')];
  const old = [lg('101', 'Granite', '2026'), lg('102', 'Harbor', '2026')];
  const { store } = await setWorld({ ...w, extraRoutes: [[/\/state\/nfl$/, { season: '2026', season_type: 'regular', display_week: 16, week: 16, league_season: '2026', league_create_season: '2027' }], [/\/user\/me\/leagues\/nfl\/2026$/, old], [/\/user\/me\/leagues\/nfl\/2027$/, () => renewed]] });
  const profile = await store.addProfile({ name: 'My dynasty list', type: 'dynasty', rows: w.rankings });
  store.setSettings({ season: '2026', leagueTypes: { 101: 'dynasty', 102: 'dynasty' }, assignments: { 101: profile.id, 102: profile.id }, thresholds: { 102: 60 } });
  let root = await bootApp();
  const card = root.querySelector('.rollover-card');
  const offer = card.textContent;
  await card.querySelector('.btn-primary').click();
  await settle(root);
  const afterSwitch = store.getState().session.leagues.map((l) => l.league_id);
  renewed = [renewed[0], lg('202', 'Harbor', '2027', '102')]; // March
  root = await bootApp();
  const cards = Object.fromEntries(root.querySelectorAll('.league-card').map((c) => [c.querySelector('.lc-name').textContent, c.querySelector('.pill').textContent]));
  return { offer, afterSwitch, cards, s: store.getState().settings, offeredAgain: Boolean(root.querySelector('.rollover-card')) };
}
test('DEFECT CORE-12 a league renewed after the switch to 2027 comes back as "redraft", without rankings or alert threshold', async () => {
  const x = await twoStepRenewal();
  assert.match(x.offer, /1 of your 2 leagues renewed/);
  assert.deepEqual(x.afterSwitch, ['201'], 'and the league still in its playoffs disappears from the app meanwhile');
  assert.deepEqual(x.cards, { Granite: 'dynasty', Harbor: 'redraft' });
  assert.deepEqual([x.s.leagueTypes[202], x.s.assignments[202], x.s.thresholds[202]], [undefined, undefined, undefined]);
  assert.equal(x.offeredAgain, false);
});
test('CORE-12 expected: settings follow previous_league_id whenever a renewed league first appears', todo, async () => {
  const x = await twoStepRenewal();
  assert.deepEqual(x.cards, { Granite: 'dynasty', Harbor: 'dynasty' });
  assert.ok(x.s.assignments[202]);
});
test('VERIFIED CORRECT: a league that is already renewed at the switch keeps type, rankings, alerts, tiebreakers; nothing is overwritten; the offer appears as soon as Sleeper opens the next season', () => {
  const map = mapRenewedLeagues([lg('101', 'a', '2026')], [lg('201', 'a', '2027', '101'), lg('300', 'new', '2027'), lg('301', 'x', '2027', '999')]);
  assert.deepEqual(map, { 101: '201' });
  const p = carryOverSettings({ leagueTypes: { 101: 'dynasty' }, assignments: { 101: 'p', 201: 'mine' }, tiebreakers: { 101: 'h2h' }, globalLeagueId: '101' }, map, '2027');
  assert.deepEqual([p.leagueTypes[201], p.assignments, p.tiebreakers[201], p.globalLeagueId, p.season], ['dynasty', undefined, 'h2h', '201', '2027']);
  assert.equal(newerSeason({ season: '2026', league_season: '2026', league_create_season: '2027' }, '2026'), '2027');
});

// --- CORE-30 ----------------------------------------------------------------------------------------
// The league started in week 3, so in week 14 (the last one) everybody has played 11 games.
function lateStart() {
  const games = (w) => (w % 3 === 0 ? [[1, 2], [3, 4]] : w % 3 === 1 ? [[1, 3], [2, 4]] : [[1, 4], [2, 3]]), by = {};
  for (let w = 1; w <= 14; w++) by[w] = w < 3 ? [] : games(w).flatMap(([a, b], m) => [{ roster_id: a, matchup_id: m + 1, points: w < 14 ? 100 + a : 0 }, { roster_id: b, matchup_id: m + 1, points: w < 14 ? 100 + b : 0 }]);
  const rosters = [[9, 2], [7, 4], [5, 6], [1, 10]].map(([wins, losses], i) => ({ roster_id: i + 1, owner_id: `u${i}`, settings: { wins, losses, ties: 0, fpts: 1000, fpts_decimal: 0 } }));
  const m = buildSeasonModel({ league: { settings: { playoff_teams: 2, playoff_week_start: 15, start_week: 3 } }, rosters, matchupsByWeek: by, nameFor: (r) => `T${r.roster_id}` });
  return { m, second: analyzeRace(m).get(2) };
}
test('DEFECT CORE-30 a league that started in week 3: two finished weeks are played again, so a clinched team is "in control"', () => {
  const { m, second } = lateStart();
  assert.deepEqual(m.remainingWeeks, [12, 13, 14]);
  assert.equal(second.status, 'control'); // 7 wins, third place can reach 6
});
test('CORE-30 expected: finished weeks = start_week - 1 + games played', todo, () => {
  const { m, second } = lateStart();
  assert.deepEqual(m.remainingWeeks, [14]);
  assert.equal(second.status, 'clinched');
});

// --- CORE-35 ----------------------------------------------------------------------------------------
const script = fileURLToPath(new URL('../../../../companion/ffcc-alerts.mjs', import.meta.url));
function companion(runs) { // each run: { leagueId: rosters | null (= server error) }
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-alerts-'));
  writeFileSync(join(dir, 'cfg.json'), JSON.stringify({ pushover: { token: 't', user: 'u' }, interest: [], leagues: [{ leagueId: '1', name: 'One', threshold: 50, rankings: { 10: 5, 11: 80 } }, { leagueId: '2', name: 'Two', threshold: 50, rankings: {} }] }));
  writeFileSync(join(dir, 'stub.mjs'), `const R = JSON.parse(process.env.ROSTERS); globalThis.fetch = async (u) => { u = String(u); if (u.includes('pushover')) { console.log('PUSH'); return { ok: true }; } if (u.endsWith('/players/nfl')) return { ok: true, json: async () => ({ 10: { full_name: 'Tavo Okonrae', fantasy_positions: ['WR'] } }) }; const r = R[u.match(/league\\/(\\d+)/)[1]]; return { ok: r !== null, status: r === null ? 500 : 200, json: async () => r }; };`);
  return { dir, out: runs.map((r) => { const p = spawnSync(process.execPath, ['--import', `file://${join(dir, 'stub.mjs')}`, script, 'cfg.json'], { cwd: dir, env: { PATH: process.env.PATH, ROSTERS: JSON.stringify(r) }, encoding: 'utf8' }); return { code: p.status, pushes: (p.stdout.match(/PUSH/g) || []).length }; }) };
}
test('DEFECT CORE-35 one league that fails to load makes the companion repeat every alert it already sent, each run', () => {
  const { dir, out } = companion([{ 1: [], 2: null }, { 1: [], 2: null }]);
  assert.deepEqual(out, [{ code: 1, pushes: 1 }, { code: 1, pushes: 1 }]);
  assert.equal(existsSync(join(dir, '.ffcc-alert-state.json')), false, 'what was sent is only saved after the last league');
});
test('CORE-35 expected: sent alerts are remembered even if another league fails', todo, () => {
  assert.deepEqual(companion([{ 1: [], 2: null }, { 1: [], 2: null }]).out.map((o) => o.pushes), [1, 0]);
});
test('VERIFIED CORRECT: the companion alerts once per available player under the threshold, again only after he was rostered and dropped; the in-app download is the same script', () => {
  const has = [{ players: ['10'] }];
  assert.deepEqual(companion([{ 1: [], 2: [] }, { 1: [], 2: [] }, { 1: has, 2: [] }, { 1: [], 2: [] }]).out.map((o) => o.pushes), [1, 0, 0, 1]);
  const code = (t) => t.replace(/^\s*\/\/.*$/gm, '').replace(/\s+/g, ' ').trim();
  assert.equal(code(ALERT_SCRIPT), code(readFileSync(script, 'utf8')));
});

// --- CORE-37 ----------------------------------------------------------------------------------------
async function offlineWeek(iso) {
  const sleeper = await app('api/sleeper.js'), keepFetch = globalThis.fetch, RealDate = Date, keepNow = Date.now;
  sleeper.clearMemCache(); globalThis.fetch = async () => { throw new Error('no network'); };
  mock.timers.enable({ apis: ['Date'], now: new RealDate(iso) });
  try { return await sleeper.getNflState(); } finally { mock.timers.reset(); globalThis.fetch = keepFetch; Date.now = keepNow; }
}
test('DEFECT CORE-37 when Sleeper can\'t be reached in January, the calendar guess says week 1', async () => {
  const s = await offlineWeek('2027-01-03T18:00:00Z'); // the Sunday of week 17, 2026 season
  assert.deepEqual([s.season, s.display_week, s.season_type], ['2026', 1, 'post']);
  const d = await offlineWeek('2026-12-20T18:00:00Z');
  assert.deepEqual([d.season, d.display_week, d.season_type], ['2026', 15, 'regular'], 'December is right');
});
test('CORE-37 expected: January counts from the previous September', todo, async () => {
  assert.equal((await offlineWeek('2027-01-03T18:00:00Z')).display_week, 17);
});
