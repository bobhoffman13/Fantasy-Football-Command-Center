// An app left open across kick-off, with the real views and a clock the test moves: render FIRST, then let the kick-off pass
// and fire the timer or the foreground event. A fresh render after kick-off is covered elsewhere (lineupview-clock.test.mjs).
// Invented players and games only.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setWorld, renderView, settle, person, personName, extraRoutes, calls, advance } from './audit/core/harness.mjs';
import { game } from './helpers/games.mjs';
import { clearMemCache, askLeagueNow } from '../js/api/sleeper.js';
import { getState } from '../js/store.js';
import { resetRetries } from '../js/lib/gameclock.js';

const P = {}; const mk = (id, i, pos, team) => { P[id] = person(id, personName(i), pos, { team }); };
mk('q1', 1, 'QB', 'BUF'); mk('rEarly', 21, 'RB', 'DEN'); mk('rLate', 22, 'RB', 'MIA'); mk('rBench', 23, 'RB', 'SEA'); mk('w1', 41, 'WR', 'DAL');
mk('fOpen', 202, 'RB', 'NYJ'); mk('fEarly', 203, 'RB', 'LV'); mk('qBench', 5, 'QB', 'GB'); mk('qLate', 6, 'QB', 'ATL');
for (let i = 0; i < 6; i++) mk(`o${i}`, 100 + i, 'WR', 'KC');
const n = (id) => P[id].full_name;
const opp = { players: Object.keys(P).filter((k) => k[0] === 'o') };
// Ten spots between two players: a gap under 5 is no reason for a pickup.
const rank = (ids) => ids.map((id, i) => ({ rank: 10 * i + 1, name: n(id), pos: P[id].position, team: P[id].team, lifetimeValue: 5000 - 100 * i }));
const HOUR = 3600e3, MIN = 60e3;

// Fourteen games (4 byes) of the harness week (2027 week 10). `early` teams kick off `kick` from the real clock, all others a day later.
const PAIRS = [['BUF', 'NE'], ['DEN', 'KC'], ['DAL', 'PHI'], ['SEA', 'SF'], ['LV', 'LAC'], ['MIA', 'NYJ'], ['GB', 'CHI'], ['LAR', 'ARI'],
  ['ATL', 'TB'], ['CAR', 'NO'], ['CIN', 'PIT'], ['DET', 'MIN'], ['HOU', 'IND'], ['BAL', 'NYG']];
function games({ early = [], kick = 5 * HOUR, late = 29 * HOUR, over = {} } = {}) {
  const now = Date.now();
  return PAIRS.map(([h, a]) => {
    const at = now + (early.includes(h) ? kick : (over[h] ?? late));
    return game(h, a, { at, wk: 10, season: '2027' });
  });
}

// Timers and listeners the app registers, so the test can be the clock: nothing waits in real time.
let timers, docListeners, restore;
beforeEach(() => {
  resetRetries(); mark = calls.length; timers = []; docListeners = [];
  const st = globalThis.setTimeout, ct = globalThis.clearTimeout, ael = document.addEventListener, rel = document.removeEventListener;
  globalThis.setTimeout = (fn, ms, ...a) => { if (ms > 50) { const tm = { fn, ms, at: Date.now() }; timers.push(tm); return tm; } return st(fn, ms, ...a); };
  globalThis.clearTimeout = (id) => { if (id && typeof id === 'object' && 'fn' in id) id.cleared = true; else ct(id); };
  document.addEventListener = (type, fn) => { docListeners.push({ type, fn }); };
  document.removeEventListener = (type, fn) => { docListeners = docListeners.filter((l) => !(l.type === type && l.fn === fn)); };
  restore = () => { globalThis.setTimeout = st; globalThis.clearTimeout = ct; document.addEventListener = ael; document.removeEventListener = rel; document.visibilityState = 'visible'; };
});
afterEach(() => restore());

const pending = () => timers.filter((x) => !x.cleared && !x.done);
let mark = 0;
const scoreFetches = () => calls.slice(mark).filter((u) => /api\.sleeper\.com\/scores/.test(u)).length;
const waitsFor = (ms) => pending().length === 1 && Math.abs(pending()[0].ms - (ms + 250)) < 5000;
async function fireTimer() { const x = pending()[0]; x.done = true; await x.fn(); await settle(document.body, 3); }
async function foreground() { document.visibilityState = 'visible'; for (const l of docListeners.filter((d) => d.type === 'visibilitychange')) await l.fn(); await settle(document.body, 3); }
const slots = (v) => v.host.querySelectorAll('.slot-row').map((r) => r.textContent.replace(/\s+/g, ' '));
const pickup = (v) => (v.host.querySelectorAll('.card').find((c) => /Pickup upgrades/.test(c.textContent))?.textContent || '').replace(/\s+/g, ' ');
const changes = (v) => (v.host.querySelectorAll('.card').find((c) => /Changes to make/.test(c.textContent))?.textContent || '').replace(/\s+/g, ' ');

// q1 (BUF) and rEarly (DEN) kick off first, rLate (MIA) a day later. The free agent fOpen (NYJ) plays later too; fEarly (LV) early.
async function openLineup({ early = ['BUF', 'DEN', 'LV'], routes = () => games({ early }), positions = ['QB', 'RB', 'RB', 'BN', 'BN'], starters = ['q1', 'rEarly', 'rLate'], players = ['q1', 'rEarly', 'rLate', 'w1'], ids } = {}) {
  await setWorld({
    players: P, rankings: rank(ids || ['q1', 'rEarly', 'fOpen', 'fEarly', 'rLate', 'w1', 'rBench', 'qBench', 'qLate']),
    rosters: [{ players, starters }, opp], league: { roster_positions: positions },
  });
  extraRoutes.length = 0;
  extraRoutes.push([/api\.sleeper\.com\/scores\/nfl\/regular\/2027\/10$/, routes()]);
  return renderView('lineupview');
}

test('Lineup left open: a pickup that bumps a starter is withdrawn when that starter kicks off, with no new render', async () => {
  const v = await openLineup({ early: ['BUF', 'DEN', 'LV', 'MIA'], routes: () => games({ early: ['DEN', 'LV'], over: { MIA: 9 * HOUR } }) });
  assert.match(pickup(v), new RegExp(`bumping ${n('rEarly')}|bumping ${n('rLate')}`), 'before kick-off a pickup is offered');
  assert.equal(pending().length >= 1, true, 'one timer waits for the first kick-off');
  assert.ok(waitsFor(20 * MIN), `a timer is set to the next moment that matters: the rosters turning 20 minutes old (${pending().map((x) => x.ms)})`);
  const fetchesBefore = scoreFetches();

  advance(5 * HOUR + MIN); // DEN and LV have kicked off
  await fireTimer();

  assert.equal(scoreFetches(), fetchesBefore + 1, 'the scores list is asked for once, and only now');
  assert.doesNotMatch(pickup(v), new RegExp(`bumping ${n('rEarly')}`), 'a locked starter can no longer be bumped');
  assert.doesNotMatch(pickup(v), new RegExp(n('fEarly')), 'a free agent whose game has started cannot be added');
  assert.match(slots(v).join(' | '), new RegExp(`${n('rEarly')}.*Locked`), 'and the row says Locked');
  assert.ok(pending().length >= 1, 'a timer waits for the next boundary');
});

test('Lineup left open: a recommended bench player becomes locked, and a swap that needs him disappears', async () => {
  // rBench (SEA) is the better back on the bench; rLate (MIA) the weaker starter. Both still ahead of kick-off at first.
  const ids = ['q1', 'rBench', 'rEarly', 'rLate', 'w1'];
  const v = await openLineup({ early: ['SEA'], routes: () => games({ early: ['SEA'], over: { MIA: 9 * HOUR } }), starters: ['q1', 'rEarly', 'rLate'], players: ['q1', 'rEarly', 'rLate', 'rBench', 'w1'], ids, positions: ['QB', 'RB', 'RB', 'BN'] });
  assert.match(changes(v), new RegExp(`${n('rBench')}`), 'the swap is offered while rBench can still be moved');
  advance(5 * HOUR + MIN);
  await fireTimer();
  assert.doesNotMatch(changes(v), new RegExp(`START.*${n('rBench')}`), 'rBench is locked on the bench: no swap may start him');
  assert.doesNotMatch(slots(v).join(' | '), new RegExp(`RB.*${n('rBench')}`), 'and the suggested starters do not contain him');
});

test('Lineup left open and backgrounded: the timer never fired (suspended by iOS) but coming back to the app is enough', async () => {
  const v = await openLineup({ early: ['BUF', 'DEN', 'LV'], routes: () => games({ early: ['DEN', 'LV'], over: { MIA: 9 * HOUR } }) });
  const before = pickup(v);
  document.visibilityState = 'hidden';
  advance(5 * HOUR + 2 * MIN); // kick-off passed while hidden; nobody ran the timer
  await foreground();
  assert.notEqual(pickup(v), before, 'the card was recalculated on return, well inside the 10 minute account reload threshold');
  assert.match(slots(v).join(' | '), new RegExp(`${n('rEarly')}.*Locked`));
  assert.doesNotMatch(pickup(v), new RegExp(n('fEarly')));
});

test('Lineup: returning to the app before any kick-off asks for nothing and leaves the page alone', async () => {
  const v = await openLineup({ early: ['BUF', 'DEN', 'LV'], routes: () => games({ early: ['DEN', 'LV'], over: { MIA: 9 * HOUR } }) });
  const textBefore = v.text(), fetches = scoreFetches();
  const card = v.host.querySelector('.card');
  advance(10 * MIN);
  await foreground();
  assert.equal(scoreFetches(), fetches);
  assert.equal(v.text(), textBefore);
  assert.equal(v.host.querySelector('.card'), card, 'the same elements: no disruptive re-render');
});

test('Lineup: a kick-off moved LATER after the first load is picked up when the old time arrives (no false lock)', async () => {
  const v = await openLineup({ early: ['BUF', 'DEN', 'LV'], routes: () => games({ early: ['DEN', 'LV'], over: { MIA: 9 * HOUR } }) });
  // Sleeper moves the DEN game to the evening before the old kick-off arrives.
  extraRoutes.length = 0;
  extraRoutes.push([/api\.sleeper\.com\/scores\/nfl\/regular\/2027\/10$/, games({ early: ['BUF', 'LV'], over: { DEN: 12 * HOUR, MIA: 9 * HOUR } })]);
  advance(5 * HOUR + MIN);
  await fireTimer();
  assert.doesNotMatch(slots(v).join(' | '), new RegExp(`${n('rEarly')}.*Locked`), 'the new schedule says he has not kicked off');
  assert.match(slots(v).join(' | '), new RegExp(`${n('q1')}.*Locked`), 'while the game that did start is locked');
});

test('Lineup: a failed refresh at kick-off keeps the old list, and the clock still locks the player who kicked off', async () => {
  const v = await openLineup({ early: ['BUF', 'DEN', 'LV'], routes: () => games({ early: ['DEN', 'LV'], over: { MIA: 9 * HOUR } }) });
  extraRoutes.length = 0; // every request now answers 404
  advance(5 * HOUR + MIN);
  await fireTimer();
  assert.match(slots(v).join(' | '), new RegExp(`${n('rEarly')}.*Locked`), 'old list, new time: locked');
});

test('Lineup: the page stops watching when it is left', async () => {
  const v = await openLineup({ early: ['DEN'], routes: () => games({ early: ['DEN'] }) });
  assert.equal(typeof v.cleanup, 'function');
  assert.ok(docListeners.some((l) => l.type === 'visibilitychange'));
  v.cleanup();
  assert.equal(pending().length, 0);
  assert.equal(docListeners.filter((l) => l.type === 'visibilitychange').length, 0);
});

test('Lineup with SUPER_FLEX: a locked starter in SUPER_FLEX keeps it, and the move for the open slots stays legal', async () => {
  const ids = ['q1', 'qBench', 'qLate', 'rEarly', 'rLate', 'rBench'];
  const v = await openLineup({
    early: ['GB'], routes: () => games({ early: ['GB'], over: { ATL: 9 * HOUR } }), ids,
    positions: ['QB', 'RB', 'SUPER_FLEX', 'BN', 'BN'], starters: ['q1', 'rLate', 'qBench'], players: ['q1', 'qBench', 'qLate', 'rLate', 'rBench'],
  });
  advance(5 * HOUR + MIN);
  await fireTimer();
  const rows = slots(v);
  assert.match(rows[2], new RegExp(`SUPER_FLEX.*${n('qBench')}`), 'the locked quarterback stays in the slot he occupies');
  assert.match(rows[2], /Locked/);
  const ok = new Set(['QB', 'RB', 'WR', 'TE']);
  assert.ok(rows.every((r) => [...ok].some((p) => r.includes(p))), 'every slot holds a legal position');
});

// --- Home: the action plan left open ---------------------------------------------------------------------------------

async function openHome({ early, over = {}, starters = ['q1', 'rEarly', 'rLate'], players = ['q1', 'rEarly', 'rLate', 'rBench'], nfl = {}, scores } = {}) {
  await setWorld({
    players: P, rankings: rank(['q1', 'rBench', 'rEarly', 'rLate', 'w1']), nfl,
    rosters: [{ players, starters }, opp], league: { roster_positions: ['QB', 'RB', 'RB', 'BN', 'BN'] },
  });
  extraRoutes.length = 0;
  if (scores !== undefined || early) extraRoutes.push([/api\.sleeper\.com\/scores\/nfl\/(regular|post)\/\d+\/\d+$/, scores !== undefined ? scores : games({ early, over })]);
  clearMemCache(); mark = calls.length; // Home rebuilds plans it had open in earlier tests while the world is set up; start from no scores list
  const v = await renderView('home');
  await v.host.querySelector('.lc-toggle').click();
  await settle(v.host);
  const plan = () => ({
    titles: v.host.querySelectorAll('.plan-title').map((x) => x.textContent),
    text: v.host.querySelectorAll('.plan-action').map((r) => r.textContent.replace(/\s+/g, ' ')).join(' | '),
    lock: v.host.querySelector('.plan-lock')?.textContent || '',
  });
  return { v, plan };
}
const swapTitle = (titles) => titles.find((t) => new RegExp(n('rBench')).test(t) && /start|bench|swap|over/i.test(t));

test('Home left open: a start/sit move that needs a starter who then kicks off is replaced by "Too late to change"', async () => {
  const { v, plan } = await openHome({ early: ['MIA', 'SEA'] });
  assert.ok(swapTitle(plan().titles), `the move is offered first: ${plan().titles}`);
  assert.match(plan().text, /Make the change before/);
  assert.match(plan().lock, /Next lock/);
  assert.ok(waitsFor(20 * MIN), 'one timer, long before the kick-off');
  const fetches = scoreFetches();
  advance(5 * HOUR + MIN);
  await fireTimer();
  assert.equal(scoreFetches(), fetches + 1);
  assert.equal(swapTitle(plan().titles), undefined, 'the expired move is gone');
  assert.match(plan().titles.join(' | '), /Too late to change/);
  assert.doesNotMatch(plan().text, /Make the change before/);
  assert.ok(v.host.querySelector('.plan-action'), 'the card was updated in place');
});

test('Home left open: the recommended bench player locks first, and the move that starts him is withdrawn', async () => {
  const { plan } = await openHome({ early: ['SEA'], over: { MIA: 9 * HOUR } });
  assert.ok(swapTitle(plan().titles));
  advance(5 * HOUR + MIN);
  await fireTimer();
  assert.equal(swapTitle(plan().titles), undefined);
  assert.match(plan().text, new RegExp(`Too late to change: ${n('rBench')}`));
});

test('Home backgrounded across kick-off with the timer suspended: returning to the app is enough', async () => {
  const { plan } = await openHome({ early: ['MIA', 'SEA'] });
  assert.ok(swapTitle(plan().titles));
  document.visibilityState = 'hidden';
  advance(5 * HOUR + 3 * MIN); // reopened three minutes after kick-off, far inside the ten-minute account reload threshold
  await foreground();
  assert.equal(swapTitle(plan().titles), undefined);
  assert.match(plan().titles.join(' | '), /Too late to change/);
});

test('Home: nothing changes on screen when a kick-off passes that no shown move depends on', async () => {
  const { v, plan } = await openHome({ early: [], over: { GB: 5 * HOUR } });
  const before = plan().text;
  const row = v.host.querySelector('.plan-action');
  advance(5 * HOUR + MIN);
  await fireTimer();
  assert.equal(v.host.querySelector('.plan-action'), row, 'not repainted');
  assert.equal(plan().text, before);
  assert.doesNotMatch(plan().text, /Too late/);
});

test('an estimated NFL week (calendar fallback) in season shows the unknown-kick-off warning instead of silence', async () => {
  const { plan } = await openHome({ nfl: { _fallback: true } });
  assert.ok(swapTitle(plan().titles), 'the advice is still given');
  assert.match(plan().text, /Kick-off times unavailable: check Sleeper before changing/);
  assert.equal(scoreFetches(), 0, 'and nothing was asked for with an estimated week');
});

test('out of season there is no clock and no warning', async () => {
  const { plan } = await openHome({ nfl: { season_type: 'off' } });
  assert.doesNotMatch(plan().text, /Kick-off times unavailable/);
});

test('Lineup with an estimated NFL week warns that kick-offs are unknown', async () => {
  await setWorld({
    players: P, rankings: rank(['q1', 'fOpen', 'rEarly', 'rLate', 'w1']), nfl: { _fallback: true },
    rosters: [{ players: ['q1', 'rEarly', 'rLate', 'w1'], starters: ['q1', 'rEarly', 'rLate'] }, opp], league: { roster_positions: ['QB', 'RB', 'RB', 'BN', 'BN'] },
  });
  extraRoutes.length = 0;
  const v = await renderView('lineupview');
  assert.match(pickup(v), /Kick-off times unavailable: check Sleeper before changing/);
});

// --- review follow-ups ---------------------------------------------------------------------------------------------------

test('Lineup: the first scores fetch failed; a minute later it succeeds and the locks appear without a reload', async () => {
  const v = await openLineup({ routes: () => null }); // the scores route answers 404 (null is not a list)
  extraRoutes.length = 0; // every scores request is a 404 now
  assert.doesNotMatch(slots(v).join(' | '), /Locked/);
  assert.match(pickup(v), /Kick-off times unavailable/);
  assert.ok(pending().some((x) => Math.abs(x.ms - 60_250) < 1000), `a retry is armed for a minute (${pending().map((x) => x.ms)})`);
  extraRoutes.push([/api\.sleeper\.com\/scores\/nfl\/regular\/2027\/10$/, games({ early: ['DEN'], kick: -HOUR, over: {} })]);
  advance(61_000);
  await fireTimer();
  assert.match(slots(v).join(' | '), new RegExp(`${n('rEarly')}.*Locked`), 'the locks appeared without a reload');
  assert.ok(scoreFetches() >= 2);
});

test('Lineup: a retry is not a loop: a good list arms the next kick-off, not another minute', async () => {
  const v = await openLineup({ routes: () => games({ early: ['DEN'] }) });
  assert.ok(pending().every((x) => Math.abs(x.ms - 60_250) > 1000));
  assert.ok(v.host);
});

test('Lineup: an older load that finishes last (league switched while it loaded) neither stops the newer watcher nor mounts old data', async () => {
  const view = await import('../js/views/lineupview.js');
  const w = await setWorld({
    players: P, rankings: rank(['q1', 'rEarly', 'fOpen', 'fEarly', 'rLate', 'w1']),
    rosters: [{ players: ['q1', 'rEarly', 'rLate', 'w1'], starters: ['q1', 'rEarly', 'rLate'] }, opp], league: { roster_positions: ['QB', 'RB', 'RB', 'BN', 'BN'] },
  });
  const second = { ...w.league, league_id: '999000000000000001', name: 'Second league' };
  w.store.setSession({ leagues: [w.league, second] });
  w.store.updateMap('assignments', second.league_id, w.store.getProfiles()[0].id);
  w.store.updateMap('leagueTypes', second.league_id, 'dynasty');
  let release; const gate = new Promise((r) => { release = r; });
  extraRoutes.length = 0;
  extraRoutes.push(
    [/api\.sleeper\.com\/scores\/nfl\/regular\/2027\/10$/, games({ early: ['DEN', 'LV'], over: { MIA: 9 * HOUR } })],
    [/\/league\/(\d+)\/rosters$/, async (id) => { if (id === w.leagueId) await gate; return w.rosters; }], // only the first league is slow
  );
  const mkHost = () => { document.body.childNodes = []; const h = document.createElement('main'); document.body.appendChild(h); return h; };
  w.store.setGlobalLeague(w.leagueId);
  const h1 = mkHost(); view.render(h1);
  w.store.setGlobalLeague(second.league_id);
  const h2 = mkHost(); view.render(h2); // the league was switched while the first one is still loading
  await settle(h2);
  release(); // the older load finishes now, last
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(docListeners.filter((l) => l.type === 'visibilitychange').length, 1, 'exactly one watcher, the newest');
  advance(5 * HOUR + MIN);
  await fireTimer();
  assert.match(h2.textContent, /Locked/, 'the page on screen is the one being kept up to date');
});

// --- bye evidence on the Lineup tab, and leaving the screen ------------------------------------------------------------------

const ALL = ['ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB', 'HOU', 'IND', 'JAX', 'KC', 'LAC', 'LAR', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB', 'TEN', 'WAS'];
async function byeLineup(fileTeams) {
  const proj = { q1: 20, rEarly: 12, fEarly: 15, w1: 8 }; // rLate (MIA) has no projection: his team has no game and no row
  const weekly = [...Object.entries(proj).map(([id, p]) => ({ name: n(id), pos: P[id].position, team: P[id].team, proj: p, opponent: 'CHI' })),
    ...fileTeams.map((t, i) => ({ name: `Filler ${i}`, pos: 'RB', team: t, proj: 1, opponent: 'CHI' }))];
  await setWorld({
    players: P, rankings: rank(['q1', 'rEarly', 'fEarly', 'rLate', 'w1']), weekly,
    rosters: [{ players: ['q1', 'rEarly', 'rLate', 'w1'], starters: ['q1', 'rEarly', 'rLate'] }, opp], league: { roster_positions: ['QB', 'RB', 'RB', 'BN', 'BN'] },
  });
  extraRoutes.length = 0;
  extraRoutes.push([/api\.sleeper\.com\/scores\/nfl\/regular\/2027\/10$/, games({ early: [], over: {} }).filter((g) => g.metadata.home_team !== 'MIA')]); // no MIA-NYJ game
  clearMemCache(); // plans Home had open in earlier tests are rebuilt while the world is set up
  return renderView('lineupview');
}

test('Lineup: a player on bye per a file covering the league has no game and no warning; a small file proves nothing and warns', async () => {
  const wide = await byeLineup(ALL.filter((t) => !['MIA', 'CLE', 'JAX', 'WAS'].includes(t))); // 28 teams in the file
  assert.match(pickup(wide), new RegExp(`${n('fEarly')}`), 'the pickup is offered');
  assert.doesNotMatch(pickup(wide), /Kick-off times unavailable/, 'his bye is known from the file, as on Home');
  const small = await byeLineup(['DEN', 'BUF', 'LV']);
  assert.match(pickup(small), /No game found for .* this week \(bye\?\): check Sleeper/, 'a small file cannot say who is on bye');
});

test('Lineup: leaving the screen while a load is still running installs no watcher afterwards', async () => {
  const view = await import('../js/views/lineupview.js');
  const w = await setWorld({
    players: P, rankings: rank(['q1', 'rEarly', 'rLate']),
    rosters: [{ players: ['q1', 'rEarly', 'rLate'], starters: ['q1', 'rEarly', 'rLate'] }, opp], league: { roster_positions: ['QB', 'RB', 'RB', 'BN'] },
  });
  let release; const gate = new Promise((r) => { release = r; });
  extraRoutes.length = 0;
  extraRoutes.push([/api\.sleeper\.com\/scores\/nfl\/regular\/2027\/10$/, async () => { await gate; return games({ early: ['DEN'] }); }]);
  document.body.childNodes = [];
  const h = document.createElement('main'); document.body.appendChild(h);
  const cleanup = view.render(h);
  cleanup(); // the user left before the scores arrived
  release();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(docListeners.filter((l) => l.type === 'visibilitychange').length, 0);
  assert.equal(pending().length, 0, 'and no timer');
  assert.ok(w.leagueId);
});

test('Lineup: leaving the screen while it asks again after 20 minutes loads nothing and installs no watcher', async () => {
  const view = await import('../js/views/lineupview.js');
  await openLineup({ starters: ['q1', 'rLate', '0'], early: ['BUF', 'DEN'] });
  const h = document.createElement('main'); document.body.childNodes = []; document.body.appendChild(h);
  for (const t of pending()) t.cleared = true;
  const cleanup = view.render(h); await settle(h);
  const net = globalThis.fetch, held = [];
  globalThis.fetch = (u, init) => (/rosters|users/.test(u) ? new Promise((ok) => held.push(() => ok(net(u, init)))) : net(u, init));
  try {
    advance(20 * MIN + 1000); const x = pending()[0]; x.done = true; const going = x.fn(); await settle(h, 3);
    assert.equal(held.length, 2); cleanup(); held.forEach((f) => f()); await going; await settle(h, 3);
    assert.equal(pending().length, 0);
  } finally { globalThis.fetch = net; }
});

// Redraft, with this week's file: the free-player pickup on Home. The drop kicks off first (SEA), the starter who goes out and
// the free player a day later. Sleeper neither moves nor drops a locked player, so the drop's kick-off is the deadline; once he
// is locked the next drop is named and the deadline moves on.
test('Home left open, redraft pickup: the drop kicks off first, so his kick-off is the deadline; after it, another drop', async () => {
  await setWorld({
    players: P, isDynasty: false, profileType: 'redraft', rankings: rank(['q1', 'rEarly', 'rLate', 'fOpen', 'rBench']),
    rosters: [{ players: ['q1', 'rEarly', 'rLate', 'rBench'], starters: ['q1', 'rEarly', 'rLate'] }, opp],
    league: { roster_positions: ['QB', 'RB', 'RB', 'BN'] },
    weekly: [['q1', 20], ['rEarly', 15], ['rLate', 8], ['rBench', 4], ['fOpen', 14]]
      .map(([id, proj]) => ({ name: n(id), pos: P[id].position, team: P[id].team, proj })),
  });
  extraRoutes.length = 0;
  extraRoutes.push([/api\.sleeper\.com\/scores\/nfl\/(regular|post)\/\d+\/\d+$/, games({ early: ['SEA'] })]);
  clearMemCache(); mark = calls.length;
  const v = await renderView('home');
  await v.host.querySelector('.lc-toggle').click();
  await settle(v.host);
  const row = () => v.host.querySelectorAll('.plan-action').map((r) => r.textContent.replace(/\s+/g, ' ')).find((t) => t.includes(`Add ${n('fOpen')}`)) || '';
  const before = row();
  assert.match(before, new RegExp(`instead of ${n('rLate')}.*Drop: ${n('rBench')}\\.`), before);
  const deadline = (t) => t.match(/Make the change before ([^.]+)\./)?.[1];
  const soon = deadline(before);
  assert.ok(soon, 'a deadline is shown');
  assert.ok(waitsFor(20 * MIN), 'one timer, long before the drop\'s kick-off');

  advance(5 * HOUR + MIN);
  await fireTimer();
  const after = row();
  assert.doesNotMatch(after, new RegExp(`Drop: ${n('rBench')}`), 'a locked player is not the drop any more');
  assert.match(after, new RegExp(`Drop: ${n('rLate')}\\.`), after);
  assert.ok(deadline(after) && deadline(after) !== soon, `the deadline moved on: ${deadline(after)}`);
});

// The owner sets the lineup in Sleeper, with this app still open behind it.
const sleeperNow = (players, starters) => extraRoutes.unshift([/\/league\/\d+\/rosters$/, [{ roster_id: 1, owner_id: 'me', players, starters, settings: {} }, { roster_id: 2, owner_id: 'u2', players: opp.players, starters: [], settings: {} }]]);

test('Home left open: after 20 minutes it asks Sleeper for the rosters, and a move already made there is no longer asked for', async () => {
  const { v, plan } = await openHome({ early: ['MIA', 'SEA'] });
  assert.ok(swapTitle(plan().titles));
  sleeperNow(['q1', 'rEarly', 'rLate', 'rBench'], ['q1', 'rEarly', 'rBench']);
  advance(20 * MIN + 1000); await fireTimer();
  assert.equal(swapTitle(plan().titles), undefined, plan().titles.join(' | '));
  assert.equal(v.host.querySelectorAll('.age-notes').length, 0, 'the facts are current again');
  assert.equal(pending().length, 1, 'and it goes on watching');
});

test('Home left open, same advice after 20 minutes: nothing moves, only the time at the bottom', async () => {
  const { v, plan } = await openHome({ early: ['MIA', 'SEA'] });
  const row = v.host.querySelector('.plan-action'), before = plan().text;
  advance(20 * MIN + 1000); await fireTimer();
  assert.equal(v.host.querySelector('.plan-action'), row); assert.equal(plan().text, before);
  const now = new Date(Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  assert.ok(v.host.querySelector('.plan-read').textContent.includes(now), v.host.querySelector('.plan-read').textContent);
});

for (const [name, open] of [['Home', async () => (await openHome({ early: ['MIA', 'SEA'] })).v], ['Lineup', () => openLineup({ starters: ['q1', 'rLate', '0'], early: ['BUF', 'DEN', 'MIA'] })]]) {
  test(`${name} left open until the inactive players are due: it says that the injuries here are from before, on the advice itself, and never that the lists are out`, async () => {
    const v = await open();
    assert.doesNotMatch(v.host.textContent, /Inactive|Not confirmed/);
    advance(3.5 * HOUR + MIN); await fireTimer();
    assert.match(v.host.textContent, /Inactive players for the .* kick-off were due at .*The injuries here were read before that, at .*: refresh, or check Sleeper/);
    assert.match(v.host.textContent, /Not confirmed: injuries read at .*, before the inactive players were due/);
    assert.doesNotMatch(v.host.textContent, /(list|lists|inactives) (is|are) out/i);
  });
}

test('Lineup left open: after 20 minutes a change already made in Sleeper is gone from "Changes to make"', async () => {
  const v = await openLineup({ starters: ['q1', 'rLate', '0'], early: ['BUF', 'DEN'] });
  assert.match(changes(v), new RegExp(n('rEarly')));
  sleeperNow(['q1', 'rEarly', 'rLate', 'w1'], ['q1', 'rEarly', 'rLate']);
  advance(20 * MIN + 1000); await fireTimer();
  assert.doesNotMatch(changes(v), new RegExp(n('rEarly')));
  assert.ok(pending().length >= 1);
});

test('Lineup left open with Sleeper silent: the page stays, says how old the rosters are, and does not ask in a loop', async () => {
  const v = await openLineup({ starters: ['q1', 'rLate', '0'], early: ['BUF', 'DEN'] });
  const net = globalThis.fetch; let asked = 0;
  globalThis.fetch = async (u) => { if (/rosters/.test(u)) asked++; throw new TypeError('Load failed'); };
  try {
    advance(20 * MIN + 1000); await fireTimer();
    assert.match(changes(v), new RegExp(n('rEarly')), 'still there');
    assert.match(v.host.textContent, /Rosters and your lineup were last read .*Anything changed in Sleeper since then is not in here/);
    assert.ok(asked <= 2, `${asked} questions`);
    assert.ok(pending().every((x) => x.ms > 30e3), `no quick loop: ${pending().map((x) => x.ms)}`);
  } finally { globalThis.fetch = net; }
});

test('Home with nothing to change: when the injuries are from before the inactive players were due, it says so and does not call the lineup optimal', async () => {
  const { v, plan } = await openHome({ early: ['MIA', 'SEA'], starters: ['q1', 'rBench', 'rEarly'] });
  assert.deepEqual(plan().titles, []); assert.match(v.host.textContent, /No clear moves right now/);
  assert.equal(v.host.querySelectorAll('.age-notes').length, 0);
  advance(3.5 * HOUR + MIN); await fireTimer();
  assert.match(v.host.textContent, /Inactive players for the .* kick-off were due at/);
  assert.match(v.host.textContent, /No moves on what is known here\. Not confirmed: injuries read at/);
  assert.doesNotMatch(v.host.textContent, /optimal/);
});

for (const [name, open, row] of [['Home', async () => (await openHome({ early: ['MIA', 'SEA'] })).v, '.plan-action'],
  ['Lineup', () => openLineup({ starters: ['q1', 'rLate', '0'], early: ['BUF', 'DEN'] }), '.slot-row']]) {
  test(`${name} left open on a line that does not answer: after 20 minutes the page stays as it is until Sleeper answers, and then changes once`, async () => {
    const v = await open(), first = v.host.querySelector(row), text = v.host.textContent;
    const net = globalThis.fetch, held = [];
    globalThis.fetch = (u, init) => (/rosters|users/.test(u) ? new Promise((ok) => held.push(() => ok(net(u, init)))) : net(u, init));
    try {
      advance(20 * MIN + 1000);
      const x = pending()[0]; x.done = true; const going = x.fn(); await settle(document.body, 3);
      for (const t of pending().filter((y) => y.ms < 1000)) { t.done = true; t.fn(); } // nobody waits for it, so no patience runs out and no copy comes in between
      await settle(document.body, 3);
      assert.equal(v.host.querySelector(row), first, 'nothing moves'); assert.equal(v.host.textContent, text);
      assert.equal(held.length, 2, 'rosters and managers were asked for');
      held.splice(0).forEach((f) => f()); await going; await settle(document.body, 3);
      assert.equal(v.host.querySelectorAll('.age-notes').length, 0); assert.doesNotMatch(v.host.textContent, /Loading/);
    } finally { globalThis.fetch = net; }
  });
}

// Two ways in which Refresh can end: an answer, also when it belongs to a question that was on its way already, or none.
const toasts = () => document.body.querySelectorAll('.toast').map((t) => t.textContent).join(' | ');
const noToasts = () => document.body.querySelectorAll('.toast').forEach((t) => t.remove());
const refresh = async (v) => { v.host.querySelector('.plan-refresh').click(); await settle(document.body, 6); };
test('Home: Refresh while the rosters are being asked for already: the move just made in Sleeper is in it, and nobody claims that Sleeper cannot be reached', async () => {
  const { v, plan } = await openHome({ early: ['MIA', 'SEA'] }); noToasts();
  const net = globalThis.fetch, held = []; let holding = true;
  globalThis.fetch = async (u, init) => { const now = await net(u, init); return holding && /rosters|users/.test(u) ? new Promise((ok) => held.push(() => ok(now))) : now; }; // it answers with what Sleeper knew when it was asked
  try {
    advance(6 * MIN); askLeagueNow(getState().session.leagues[0].league_id); await settle(document.body, 3); assert.equal(held.length, 2);
    advance(3000); sleeperNow(['q1', 'rEarly', 'rLate', 'rBench'], ['q1', 'rEarly', 'rBench']); // made in Sleeper, then back here and Refresh
    await refresh(v); advance(500); holding = false; held.forEach((f) => f()); await settle(document.body, 8);
    assert.equal(swapTitle(plan().titles), undefined, plan().titles.join(' | '));
    assert.doesNotMatch(toasts(), /cannot be reached/);
  } finally { globalThis.fetch = net; }
});

test('Home: Refresh without an answer says so, and the plan stays', async () => {
  const { v, plan } = await openHome({ early: ['MIA', 'SEA'] }), net = globalThis.fetch; noToasts();
  globalThis.fetch = async () => { throw new TypeError('Load failed'); };
  try { advance(6 * MIN); await refresh(v); assert.ok(swapTitle(plan().titles)); assert.match(toasts(), /Sleeper cannot be reached\. This is still the old plan/); } finally { globalThis.fetch = net; }
});
