// The history prototype (tools/history). Everything here is invented: league numbers, users, players and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { snapshot, historyLine, valueQuery, fileText } from '../tools/history/snapshot.mjs';
import { runJob } from '../tools/history/job.mjs';
import { asOf } from '../tools/history/asof.mjs';

const USER = '900000000000000001';
const league = (id, o = {}) => ({
  league_id: id, season: '2026', total_rosters: 2, status: 'in_season', previous_league_id: null,
  roster_positions: ['QB', 'RB', 'WR', 'SUPER_FLEX'], scoring_settings: { rec: 0.5 }, settings: { type: 2 }, ...o,
});
const players = Object.fromEntries(Array.from({ length: 1200 }, (_, i) => [`p${i}`, { team: 'AAA', status: 'Active', injury_status: i === 3 ? 'Out' : null }]));
const prices = Array.from({ length: 150 }, (_, i) => ({ player: { sleeperId: `p${i}` }, value: 1000 - i, redraftValue: 500 - i }));

// A small invented Sleeper + FantasyCalc. Change `w` to change the world between runs.
function world() {
  const w = {
    state: { season: '2026', league_season: '2026', week: 16, display_week: 16 },
    lists: { 2026: [league('101'), league('102', { settings: { type: 0 } })], 2025: [] },
    rosters: {
      101: [{ roster_id: 2, owner_id: USER, players: ['p3', 'p1'], starters: ['p1'], reserve: ['p3'], taxi: null }, { roster_id: 1, owner_id: '9', players: ['p2'] }],
      102: [{ roster_id: 1, owner_id: USER, players: ['p4'] }, { roster_id: 2, owner_id: '8', players: ['p5'] }],
    },
    picks: { 101: [] }, broken: new Set(), calls: [],
  };
  w.get = async (source, path) => {
    w.calls.push(path);
    for (const b of w.broken) if (path.includes(b)) throw new Error('error 500');
    if (source === 'fantasycalc') return prices;
    if (path === '/state/nfl') return w.state;
    if (path === '/players/nfl') return players;
    let m = path.match(/^\/user\/\d+\/leagues\/nfl\/(\d+)$/); if (m) return w.lists[m[1]] ?? null;
    m = path.match(/^\/league\/(\w+)\/(rosters|traded_picks)$/); if (m) return m[2] === 'rosters' ? w.rosters[m[1]] : w.picks[m[1]];
    throw new Error(`unknown ${path}`);
  };
  w.fetch = async (url) => {
    const u = new URL(url), source = u.hostname.includes('fantasycalc') ? 'fantasycalc' : 'sleeper';
    try { return { ok: true, status: 200, json: async () => w.get(source, u.pathname.replace(/^\/v1/, '') + u.search) }; } catch (e) { return { ok: false, status: 500 }; }
  };
  return w;
}
const memory = () => { const files = {}; return { files, save: async (p, v) => { files[p] = fileText(v); } }; };

test('history: saves rules, sorted rosters with reserve and taxi, picks for dynasty only, injury status and prices', async () => {
  const w = world(), { files, save } = memory();
  const r = await snapshot({ get: w.get, save, userId: USER });
  assert.deepEqual(r.failed, []);
  assert.equal(r.week, 16);
  const rosters = JSON.parse(files['history/101/rosters.json']);
  assert.deepEqual(rosters.map((x) => x.roster_id), [1, 2]);
  assert.deepEqual(rosters[1].players, ['p1', 'p3']);
  assert.deepEqual(rosters[1].reserve, ['p3']);
  assert.deepEqual(rosters[1].taxi, []);
  assert.ok(files['history/101/traded-picks.json'], 'dynasty: traded picks, even when there are none');
  assert.equal(files['history/102/traded-picks.json'], undefined, 'redraft: no picks');
  const status = JSON.parse(files['history/players-status.json']);
  assert.deepEqual(status.map((x) => x[0]), ['p1', 'p2', 'p3', 'p4', 'p5'], 'only rostered players');
  assert.equal(status.find((x) => x[0] === 'p3')[3], 'Out');
  assert.equal(w.calls.filter((p) => p === '/players/nfl').length, 1, 'the big player list once per run');
  assert.equal(Object.keys(files).filter((f) => f.startsWith('history/prices/')).length, 2, 'one price file per format');
});

test('history: one failure does not stop the rest; empty and short answers are failures', async () => {
  const w = world(), { files, save } = memory();
  w.broken.add('/league/101/rosters');
  w.rosters[102] = [w.rosters[102][0]];                                   // 1 roster in a league of 2
  const r = await snapshot({ get: w.get, save, userId: USER });
  assert.match(r.failed.join('; '), /rosters 101: error 500/);
  assert.match(r.failed.join('; '), /rosters 102: fewer than 2 rosters/);
  assert.ok(files['history/101/rules.json'] && files['history/101/traded-picks.json'], 'the other parts are saved');
  assert.equal(files['history/101/rosters.json'], undefined);
  assert.equal(files['history/players-status.json'], undefined, 'no rosters, no player look-up');

  const none = await snapshot({ get: async (s, p) => (p === '/state/nfl' ? w.state : []), save, userId: USER });
  assert.match(none.failed.join(), /leagues: empty answer/);
});

test('history: a failed league list does not count the known leagues as gone', async () => {
  const w = world(), before = [{ id: '101', season: '2026' }, { id: '102', season: '2026', gone: 1 }];
  w.lists[2026] = null;
  const r = await snapshot({ get: w.get, save: memory().save, userId: USER, before });
  assert.deepEqual(r.leagues, before, 'carried unchanged, the gone counter is not raised');
  assert.match(r.failed.join(), /leagues: empty answer/);
  assert.doesNotMatch(r.failed.join(), /in no list/);
});

test('history: an odd league id never becomes a folder name', async () => {
  const w = world(), { files, save } = memory();
  w.lists[2026] = [league('../../etc'), league('101')];
  const r = await snapshot({ get: w.get, save, userId: USER });
  assert.match(r.failed.join(), /not a Sleeper league number/);
  assert.ok(Object.keys(files).every((f) => !f.includes('..')));
  assert.ok(files['history/101/rules.json']);
});

test('history job: twice on one day changes nothing; season change keeps unrenewed leagues; a gone league is reported three runs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-history-')), w = world(), run = () => runJob(dir, USER, { fetch: w.fetch, pause: 0 });
  try {
    const a = await run(), b = await run();
    assert.deepEqual([a.failed, b.failed], [[], []]);
    assert.ok(a.changed >= 7);
    assert.equal(b.changed, 0, 'same content, same text');
    assert.ok(!existsSync(join(dir, 'history/101/rosters.json.part')));

    // The new season starts: only league 101 is renewed (as 201). League 102 is not renewed yet.
    w.state = { season: '2027', league_season: '2027', week: 0 };
    w.lists = { 2027: [league('201', { season: '2027', previous_league_id: '101' })], 2026: [league('101'), league('102', { settings: { type: 0 } })] };
    w.rosters[201] = w.rosters[101]; w.picks[201] = [];
    let r = await run();
    assert.deepEqual(r.leagues.map((l) => l.id).sort(), ['102', '201'], 'old 101 is replaced by 201; 102 is kept under its old number');
    assert.deepEqual(r.failed, []);

    // League 102 disappears.
    w.lists[2026] = [league('101')];
    for (const n of [1, 2, 3]) {
      r = await run();
      assert.match(r.failed.join(), /league 102: in no list/, `run ${n}`);
      assert.equal(historyLine(r).ok, false);
    }
    r = await run();
    assert.deepEqual(r.failed, [], 'after three runs it counts as left');
    assert.ok(existsSync(join(dir, 'history/102/rosters.json')), 'its saved files stay');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('history: asOf reads a file as it was at a moment from git', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-asof-'));
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@localhost', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@localhost' } });
  try {
    git('init', '-q');
    execFileSync('mkdir', ['-p', join(dir, 'history/101')]);
    const commit = (value, date) => {
      writeFileSync(join(dir, 'history/101/rosters.json'), fileText(value));
      git('add', '-A');
      execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'history'], { env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@localhost', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@localhost', GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
    };
    commit([{ roster_id: 1, players: ['p1'] }], '2027-10-13T12:00:00Z');
    commit([{ roster_id: 1, players: ['p2'] }], '2027-10-15T12:00:00Z');
    assert.equal(asOf(dir, 'history/101/rosters.json', '2027-10-12T00:00:00Z'), null, 'nothing saved yet');
    assert.deepEqual(asOf(dir, 'history/101/rosters.json', '2027-10-14T23:59:59Z')[0].players, ['p1']);
    assert.deepEqual(asOf(dir, 'history/101/rosters.json', '2027-10-16T00:00:00Z')[0].players, ['p2']);
    assert.throws(() => asOf(dir, '../secret.json', '2027-10-16'), /not a history file/);
    assert.throws(() => asOf(dir, 'history/101/rosters.json', 'soon'), /not a date/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('history: the status line and the format question', () => {
  const at = Date.parse('2027-03-05T13:00:00Z');
  assert.match(historyLine({ ranAt: '2027-03-01T12:00:00Z', failed: [], leagues: [] }, at).text, /stopped: last copy 4 days ago/);
  assert.match(historyLine({ ranAt: '2027-03-05T06:00:00Z', failed: [], leagues: [{ id: '1' }, { id: '2', gone: 1 }] }, at).text, /^History: 1 league, last copy today/);
  assert.match(historyLine({ ranAt: '2027-03-05T06:00:00Z', failed: ['x', 'y'], leagues: [] }, at).text, /incomplete: 2 parts/);
  assert.equal(historyLine(null).ok, false);
  assert.equal(historyLine({ ranAt: 'soon' }).ok, false);
  assert.equal(valueQuery(league('1')), 'isDynasty=true&numQbs=2&numTeams=2&ppr=0.5');
  assert.equal(valueQuery(league('1', { roster_positions: ['QB'], scoring_settings: { rec: 1 }, settings: { type: 0 } })), 'isDynasty=false&numQbs=1&numTeams=2&ppr=1');
  assert.equal(readFileSync(new URL('../tools/history/snapshot.mjs', import.meta.url), 'utf8').includes('PROTOTYPE'), true);
});
