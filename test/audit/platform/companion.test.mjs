// Waiver alerts (companion/ffcc-alerts.mjs, js/lib/alertconfig.js) and the rankings downloader's upload step.
// The real alert script runs as its own process with a pretend network. The downloader's login and download
// code is never run: only its syncToDataRepo() is, between throwaway git repositories on this disk.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, mkdirSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defect } from '../defect.mjs';
import { launch, phone, json } from './harness.mjs';

const ROOT = new URL('../../../', import.meta.url);
const SCRIPT = new URL('companion/ffcc-alerts.mjs', ROOT).pathname;

const dirs = [];
const temp = () => { const d = mkdtempSync(join(tmpdir(), 'a-platform-')); dirs.push(d); return d; };
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
beforeEach(() => phone.wipe());

// --- the alert script -------------------------------------------------------------------------------------
// world: { players, rosters: { leagueId: [[ids], ...] | status }, pushover: status }
const PRELOAD = `data:text/javascript,${encodeURIComponent(`
import { appendFileSync } from 'node:fs';
const w = JSON.parse(process.env.WORLD);
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes('pushover')) {
    if (w.pushover === 200) appendFileSync('pushed.log', init.body.get('title') + ' | ' + init.body.get('message') + '\\n');
    return new Response('{}', { status: w.pushover });
  }
  if (u.endsWith('/players/nfl')) return new Response(JSON.stringify(w.players));
  const r = w.rosters[/league\\/(\\w+)\\/rosters/.exec(u)[1]];
  return typeof r === 'number' ? new Response('', { status: r }) : new Response(JSON.stringify(r.map((players) => ({ players }))));
};`)}`;
const players = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`p${i + 1}`, { full_name: `Synthetic Player ${i + 1}`, fantasy_positions: ['WR'] }]));
const league = (leagueId, threshold = 10, n = 60) => ({ leagueId, name: `League ${leagueId}`, threshold, rankings: Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i + 1}`, i + 1])) });
const but = (...free) => [Object.keys(players).filter((p) => !free.includes(p))]; // everybody rostered except these

function machine(cfg) {
  const cwd = temp();
  writeFileSync(join(cwd, 'cfg.json'), JSON.stringify({ interest: [], pushover: { token: 't', user: 'u' }, ...cfg }));
  return (world) => {
    const r = spawnSync(process.execPath, ['--import', PRELOAD, SCRIPT, 'cfg.json'], { cwd, encoding: 'utf8', env: { ...process.env, WORLD: JSON.stringify({ players, pushover: 200, ...world }) } });
    const file = join(cwd, 'pushed.log');
    const pushed = existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n') : [];
    rmSync(file, { force: true });
    return { exit: r.status, log: r.stdout + r.stderr, pushed, state: existsSync(join(cwd, '.ffcc-alert-state.json')) ? JSON.parse(readFileSync(join(cwd, '.ffcc-alert-state.json'), 'utf8')) : null };
  };
}

defect('A3-18', 'if the push service refuses once, that alert is marked as sent and never comes', {
  run: () => {
    const go = machine({ leagues: [league('A')] });
    const first = go({ rosters: { A: but('p3') }, pushover: 500 });
    const second = go({ rosters: { A: but('p3') } });
    return { exit: first.exit, first: first.pushed.length, second: second.pushed.length };
  },
  now: (r) => assert.deepEqual(r, { exit: 0, first: 0, second: 0 }),
  want: (r) => assert.equal(r.second, 1),
});

defect('A3-19', 'one league that fails to load stops all later leagues, and the alerts already sent are sent again next time', {
  run: () => {
    const go = machine({ leagues: [league('A'), league('B'), league('C')] });
    const world = (B) => ({ rosters: { A: but('p3'), B, C: but('p5') } });
    const [first, second] = [go(world(503)), go(world(but()))];
    return { first: first.pushed, second: second.pushed };
  },
  now: (r) => {
    assert.deepEqual(r.first, ['League A — FA Alert | #3 Synthetic Player 3 (WR) is available!'], 'league C was not checked');
    assert.equal(r.second.filter((m) => m.startsWith('League A')).length, 1, 'league A again');
  },
  want: (r) => { assert.equal(r.first.length, 2); assert.equal(r.second.length, 0); },
});

defect('A3-20', 'the log of a run, public on GitHub, names leagues, the owner\'s private ranks and his targets', {
  run: () => machine({ leagues: [league('A')], interest: [{ id: 'p40', name: 'Synthetic Player 40', pos: 'WR' }] })({ rosters: { A: but('p3', 'p40') } }).log,
  now: (log) => { assert.match(log, /League A/); assert.match(log, /#3 Synthetic Player 3/); assert.match(log, /Target Alert.*Synthetic Player 40/); },
  want: (log) => assert.doesNotMatch(log, /League A|#3|Synthetic Player/),
});

defect('A3-21', 'the first run sends one push for every free player under the limit, and a watched player twice', {
  run: () => {
    const free = Array.from({ length: 40 }, (_, i) => `p${i + 1}`);
    return machine({ leagues: [league('A', 40)], interest: [{ id: 'p3', name: 'Synthetic Player 3', pos: 'WR' }] })({ rosters: { A: but(...free) } }).pushed;
  },
  now: (p) => { assert.equal(p.length, 41); assert.equal(p.filter((m) => m.includes('Player 3 ')).length, 2); },
  want: (p) => assert.ok(p.length <= 5, `${p.length} pushes`),
});

defect('A3-17', 'exporting the alert file before the player list has loaded gives a file that can never alert, with a success message', {
  run: async () => {
    const app = launch();
    const store = await app('store.js');
    const { buildAlertConfig } = await app('lib/alertconfig.js');
    const p = await store.addProfile({ name: 'R', type: 'redraft', rows: [{ rank: 1, name: 'Synthetic Player 1', pos: 'WR', team: '' }] });
    store.setSession({ leagues: [{ league_id: 'A', name: 'League A' }] });
    store.updateMap('thresholds', 'A', 50); store.updateMap('assignments', 'A', p.id);
    const early = buildAlertConfig().leagues[0];
    phone.routes = [[/players\/nfl/, () => json(players)]];
    await (await app('api/sleeper.js')).getPlayers();
    return { early: Object.keys(early.rankings).length, warned: 'warning' in early, later: Object.keys(buildAlertConfig().leagues[0].rankings).length };
  },
  now: (r) => assert.deepEqual(r, { early: 0, warned: false, later: 1 }),
  want: (r) => assert.ok(r.early === 1 || r.warned),
});

// The workflow keeps .ffcc-alert-state.json with actions/cache, which saves only when the job succeeds: a failing run would send the alerts that went out again, every run.
test('[right] one league fails and one push is refused: the run still exits 0, keeps the state, and the log warns with counts only', () => {
  const go = machine({ leagues: [league('A'), league('B')] });
  const r = go({ rosters: { A: but('p3'), B: 503 } });
  assert.equal(r.exit, 0);
  assert.equal(r.pushed.length, 1);
  assert.deepEqual(Object.keys(r.state.alerted), ['A:p3'], 'the alert that went out is recorded');
  assert.match(r.log, /::warning::1 league check/);
  assert.doesNotMatch(r.log, /League|Synthetic|#3/);
  const refused = machine({ leagues: [league('A')] })({ rosters: { A: but('p3') }, pushover: 500 });
  assert.equal(refused.exit, 0);
  assert.match(refused.log, /::warning::1 /);
  assert.deepEqual(refused.state.alerted, {}, 'a refused push is not recorded');
});

test('[right] more watched targets than the push cap: every target gets its own Target Alert, only ranked free agents are summarised', () => {
  const interest = [3, 4, 5, 6, 7, 8].map((n) => ({ id: `p${n}`, name: `Synthetic Player ${n}`, pos: 'WR' }));
  const r = machine({ leagues: [league('A', 40)], interest })({ rosters: { A: but(...Array.from({ length: 40 }, (_, i) => `p${i + 1}`)) } });
  const targets = r.pushed.filter((m) => m.includes('Target Alert'));
  assert.equal(targets.length, 6, 'all six targets, none left in the summary');
  assert.equal(r.pushed.length, 7, 'six targets and one summary of the ranked players');
  for (const n of [3, 4, 5, 6, 7, 8]) assert.ok(r.state.alerted[`A:int:p${n}`], `target p${n} recorded`);
});

test('[right] an alert comes once, stays quiet, and comes again after the player was rostered and dropped', () => {
  const go = machine({ leagues: [league('A'), league('B')] });
  const world = (free) => ({ rosters: { A: but(...free), B: but() } });
  const counts = [['p3'], ['p3'], [], ['p3'], ['p30']].map((free) => go(world(free)).pushed.length);
  assert.deepEqual(counts, [1, 0, 0, 1, 0], 'free, still free, rostered, dropped again, free but below the limit');
});

test('[right] the script offered in the app is the script in the repository', async () => {
  assert.equal((await launch()('lib/alertconfig.js')).ALERT_SCRIPT, readFileSync(SCRIPT, 'utf8'));
});

test('[right] no push keys in the config: the script says so in the log and does not crash', () => {
  const r = machine({ leagues: [league('A')], pushover: {} })({ rosters: { A: but('p3') } });
  assert.equal(r.exit, 0);
  assert.match(r.log, /no pushover creds/);
});

// --- the downloader's upload to the private data repository -----------------------------------------------
function pc() {
  const home = temp();
  const at = (...p) => join(home, ...p);
  // A copy of the real file whose last line runs the upload step instead of main().
  const source = readFileSync(new URL('tools/rankings-fetch/fetch.mjs', ROOT), 'utf8');
  const copy = source.replace(/^main\(\)\.catch.*$/m, 'syncToDataRepo();')
    .replace("'./schedule.mjs'", JSON.stringify(new URL('tools/rankings-fetch/schedule.mjs', ROOT).href))
    .replace("'../../js/lib/csv.js'", JSON.stringify(new URL('js/lib/csv.js', ROOT).href));
  assert.ok(copy.includes('\nsyncToDataRepo();') && !/^main\(\)/m.test(copy));
  writeFileSync(at('sync.mjs'), copy);
  writeFileSync(at('targets.json'), JSON.stringify({ weekly: [{ name: 'qb' }], dynasty: [] }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', FFCC_RANKINGS_DIR: at('rankings'), FFCC_DATA_REPO_DIR: at('clone') };
  for (const who of ['AUTHOR', 'COMMITTER']) { env[`GIT_${who}_NAME`] = 'Synthetic'; env[`GIT_${who}_EMAIL`] = 'synthetic@example.invalid'; }
  const git = (...a) => execFileSync('git', a, { cwd: home, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '--bare', '-b', 'main', 'remote.git');
  git('clone', '-q', 'remote.git', 'clone'); git('-C', 'clone', 'checkout', '-q', '-b', 'main');
  git('-C', 'clone', 'commit', '-q', '--allow-empty', '-m', 'start'); git('-C', 'clone', 'push', '-q', '-u', 'origin', 'main');
  const hook = at('remote.git', 'hooks', 'pre-receive');
  return {
    download(points) { mkdirSync(at('rankings', 'weekly', 'latest'), { recursive: true }); writeFileSync(at('rankings', 'weekly', 'latest', 'qb.csv'), `Player,Position,Week,Projected Points\nSynthetic QB,QB,11,${points}\n`); },
    uploadsWork(yes) { if (yes) rmSync(hook, { force: true }); else { mkdirSync(at('remote.git', 'hooks'), { recursive: true }); writeFileSync(hook, '#!/bin/sh\nexit 1\n'); chmodSync(hook, 0o755); } },
    sync: () => spawnSync(process.execPath, [at('sync.mjs')], { cwd: home, env, encoding: 'utf8' }).status,
    phoneSees() { try { return /QB,11,(\S+)/.exec(git('-C', 'remote.git', 'show', 'main:weekly/qb.csv'))[1]; } catch { return null; } },
  };
}

defect('A3-23', 'if one upload to the data repository fails, later runs never send that file', {
  run: () => {
    const c = pc();
    c.download(20); assert.equal(c.sync(), 0); assert.equal(c.phoneSees(), '20');
    c.download(25); c.uploadsWork(false); const failed = c.sync();
    c.uploadsWork(true); const retry = c.sync();
    return { failed: failed !== 0, retry, phoneSees: c.phoneSees() };
  },
  now: (r) => assert.deepEqual(r, { failed: true, retry: 0, phoneSees: '20' }),
  want: (r) => assert.equal(r.phoneSees, '25'),
});

test('[right] the next changed file repairs a missed upload', () => {
  const c = pc();
  c.download(20); c.uploadsWork(false); c.sync(); c.uploadsWork(true);
  c.download(30); assert.equal(c.sync(), 0);
  assert.equal(c.phoneSees(), '30');
});
