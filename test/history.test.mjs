// The history prototype (tools/history). Everything here is invented: league numbers, users, players and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { snapshot, historyLine, valueQuery, fileText } from '../tools/history/snapshot.mjs';
import { runJob } from '../tools/history/job.mjs';
import { asOf } from '../tools/history/asof.mjs';

const USER = '900000000000000001';
const CFG = { leagues: ['101', '102'] };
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

test('history: saves rules, sorted rosters with reserve and taxi, picks for dynasty only, injury status and (when switched on) prices', async () => {
  const w = world(), { files, save } = memory();
  const r = await snapshot({ get: w.get, save, userId: USER, config: { ...CFG, prices: true } });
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
  const r = await snapshot({ get: w.get, save, userId: USER, config: CFG });
  assert.match(r.failed.join('; '), /rosters 101: error 500/);
  assert.match(r.failed.join('; '), /rosters 102: fewer than 2 rosters/);
  assert.ok(files['history/101/rules.json'] && files['history/101/traded-picks.json'], 'the other parts are saved');
  assert.equal(files['history/101/rosters.json'], undefined);
  assert.equal(files['history/players-status.json'], undefined, 'no rosters, no player look-up');

  const none = await snapshot({ get: async (s, p) => (p === '/state/nfl' ? w.state : []), save, userId: USER, config: CFG });
  assert.match(none.failed.join(), /leagues: empty answer/);
});

test('history: a failed league list does not count the known leagues as gone', async () => {
  const w = world(), before = [{ id: '101', season: '2026' }, { id: '102', season: '2026', gone: 1 }];
  w.lists[2026] = null;
  const r = await snapshot({ get: w.get, save: memory().save, userId: USER, config: CFG, before });
  assert.deepEqual(r.leagues, before, 'carried unchanged, the gone counter is not raised');
  assert.match(r.failed.join(), /leagues: empty answer/);
  assert.doesNotMatch(r.failed.join(), /in no list/);
});

test('history: an odd league id never becomes a folder name', async () => {
  const w = world(), { files, save } = memory();
  w.lists[2026] = [league('../../etc'), league('101')];
  const r = await snapshot({ get: w.get, save, userId: USER, config: { leagues: ['101', '../../etc'] } });
  assert.deepEqual(r.tracked, ['101'], 'an odd id in the list of chosen leagues is dropped');
  assert.deepEqual(r.leagues.map((l) => l.id), ['101']);
  assert.ok(Object.keys(files).every((f) => !f.includes('..')));
  assert.ok(files['history/101/rules.json']);
});

test('history job: twice on one day changes nothing; season change keeps unrenewed leagues; a gone league is reported three runs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-history-')), w = world(), run = () => runJob(dir, USER, { fetch: w.fetch, pause: 0, config: CFG });
  try {
    const a = await run(), b = await run();
    assert.deepEqual([a.failed, b.failed], [[], []]);
    assert.ok(a.changed >= 6);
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
  
});

// ---- activation safeguards (owner's conditions, 2026-12-26)
test('history: prices are off unless switched on exactly; off means no FantasyCalc request and no price file', async () => {
  for (const prices of [undefined, false, 'true', 1, 'yes', null]) {
    const w = world(), { files, save } = memory();
    const r = await snapshot({ get: w.get, save, userId: USER, config: { ...CFG, ...(prices === undefined ? {} : { prices }) } });
    assert.deepEqual(r.failed, [], String(prices));
    assert.equal(w.calls.filter((p) => p.startsWith('/values')).length, 0, `no FantasyCalc call with prices=${prices}`);
    assert.equal(Object.keys(files).filter((f) => f.includes('prices')).length, 0);
    assert.equal(r.prices, false);
  }
  // The job: with prices off even a FantasyCalc request made by mistake is refused before the network.
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-history-')), w = world(), hosts = [];
  const fetch = async (url) => { hosts.push(new URL(url).hostname); return w.fetch(url); };
  try {
    const r = await runJob(dir, USER, { fetch, pause: 0, config: CFG });
    assert.deepEqual(r.failed, []); assert.deepEqual([...new Set(hosts)], ['api.sleeper.app']);
    assert.ok(!existsSync(join(dir, 'history/prices')));
    const on = await runJob(dir, USER, { fetch, pause: 0, config: { ...CFG, prices: true } });
    assert.deepEqual(on.failed, []); assert.ok(hosts.includes('api.fantasycalc.com'), 'switched on, it asks');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('history: only the chosen leagues; nothing at all without a list', async () => {
  const w = world(); w.lists[2026].push(league('103'), league('104', { previous_league_id: '999' }));
  w.rosters[103] = w.rosters[101]; w.rosters[104] = w.rosters[101]; w.picks[103] = []; w.picks[104] = [];
  const { files, save } = memory();
  const r = await snapshot({ get: w.get, save, userId: USER, config: { leagues: ['101'] } });
  assert.deepEqual(r.leagues.map((l) => l.id), ['101']);
  assert.ok(Object.keys(files).every((f) => !/\/10[234]\//.test(f)), 'other leagues of the same account are never saved');
  assert.ok(!w.calls.some((p) => /\/league\/10[234]\//.test(p)), 'nor even asked for');
  const players = JSON.parse(files['history/players-status.json']).map((x) => x[0]);
  assert.deepEqual(players, ['p1', 'p2', 'p3'], 'injury status of the chosen leagues\' players only');
  for (const config of [{}, { leagues: [] }, { leagues: ['../x', 'abc'] }, null]) {
    const w2 = world(), m = memory(), n = await snapshot({ get: w2.get, save: m.save, userId: USER, config });
    assert.equal(Object.keys(m.files).length, 0); assert.equal(w2.calls.length, 0, 'not one request'); assert.match(n.failed.join(), /no leagues listed/);
  }
});

test('history: a renewal is followed, staggered renewals work, a stranger\'s league claiming an old id is not', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-history-')), w = world(), run = () => runJob(dir, USER, { fetch: w.fetch, pause: 0, config: CFG });
  try {
    await run();
    // January: 101 renewed as 201; 102 not yet. A league 301 claims 777 as its predecessor (not ours): ignored.
    w.state = { season: '2027', league_season: '2027', week: 0 };
    w.lists = { 2027: [league('201', { season: '2027', previous_league_id: '101' }), league('301', { season: '2027', previous_league_id: '777' })], 2026: [league('101'), league('102', { settings: { type: 0 } })] };
    w.rosters[201] = w.rosters[101]; w.picks[201] = []; w.rosters[301] = w.rosters[101]; w.picks[301] = [];
    let r = await run();
    assert.deepEqual(r.leagues.map((l) => l.id).sort(), ['102', '201']); assert.deepEqual(r.failed, []);
    assert.ok(r.tracked.includes('201') && !r.tracked.includes('301'));
    // February: 102 renewed as 202. Later renewals of 201 (as 401) are followed through the remembered list, not the config.
    w.lists = { 2027: [league('201', { season: '2027', previous_league_id: '101' }), league('202', { season: '2027', previous_league_id: '102', settings: { type: 0 } })], 2026: [league('101'), league('102', { settings: { type: 0 } })] };
    w.rosters[202] = w.rosters[102];
    r = await run();
    assert.deepEqual(r.leagues.map((l) => l.id).sort(), ['201', '202']); assert.deepEqual(r.failed, []);
    w.state = { season: '2028', league_season: '2028', week: 0 };
    w.lists = { 2028: [league('401', { season: '2028', previous_league_id: '201' })], 2027: [league('201', { season: '2027', previous_league_id: '101' }), league('202', { season: '2027', previous_league_id: '102', settings: { type: 0 } })] };
    w.rosters[401] = w.rosters[101]; w.picks[401] = [];
    r = await run();
    assert.deepEqual(r.leagues.map((l) => l.id).sort(), ['202', '401']);
    assert.ok(!existsSync(join(dir, 'history/301')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('history: no usernames, display names, avatars or team names are stored', async () => {
  const w = world();
  w.rosters[101] = w.rosters[101].map((r) => ({ ...r, metadata: { team_name: 'Invented Team Name' }, co_owners: ['42'], display_name: 'Invented Person', avatar: 'abc' }));
  w.lists[2026][0] = { ...w.lists[2026][0], name: 'Invented League Name', avatar: 'xyz', metadata: { note: 'x' } };
  const { files, save } = memory();
  await snapshot({ get: w.get, save, userId: USER, config: CFG });
  const all = Object.values(files).join('\n');
  for (const s of ['Invented Team Name', 'Invented Person', 'Invented League Name', 'co_owners', 'avatar', 'metadata', 'team_name']) assert.ok(!all.includes(s), s);
});

test('history job: writes only under history/ and status.json; never touches rankings files; unknown hosts refused', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-history-')), w = world();
  try {
    execFileSync('mkdir', ['-p', join(dir, 'weekly'), join(dir, 'dynasty')]);
    writeFileSync(join(dir, 'manifest.json'), '{"keep":1}\n'); writeFileSync(join(dir, 'weekly/qb.csv'), 'a,b\n');
    await runJob(dir, USER, { fetch: w.fetch, pause: 0, config: CFG });
    assert.equal(readFileSync(join(dir, 'manifest.json'), 'utf8'), '{"keep":1}\n'); assert.equal(readFileSync(join(dir, 'weekly/qb.csv'), 'utf8'), 'a,b\n');
    const listing = execFileSync('find', [dir, '-type', 'f'], { encoding: 'utf8' }).split('\n').filter(Boolean).map((f) => f.slice(dir.length + 1)).sort();
    assert.ok(listing.every((f) => f.startsWith('history/') || ['status.json', 'manifest.json', 'weekly/qb.csv'].includes(f)), listing.join());
    const { HISTORY_PATH } = await import('../tools/history/job.mjs');
    for (const bad of ['manifest.json', 'weekly/qb.json', 'history/../manifest.json', 'history/x.csv', '/history/a.json']) assert.equal(HISTORY_PATH.test(bad) && !bad.includes('..'), false, bad);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('history job: a failure mid-run keeps every good file; a retry repairs it; a crash leaves no half file under a real name', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-history-')), w = world(), run = () => runJob(dir, USER, { fetch: w.fetch, pause: 0, config: CFG });
  try {
    await run();
    const good = readFileSync(join(dir, 'history/101/rosters.json'), 'utf8');
    w.broken.add('/league/101/rosters'); w.rosters[102] = [];
    const r = await run();
    assert.equal(r.failed.length, 2);
    assert.equal(readFileSync(join(dir, 'history/101/rosters.json'), 'utf8'), good, 'an error never replaces a good file');
    assert.ok(readFileSync(join(dir, 'history/102/rosters.json'), 'utf8').includes('p4'), 'an empty answer never replaces a good file');
    w.broken.clear(); w.rosters[102] = [{ roster_id: 1, owner_id: USER, players: ['p4'] }, { roster_id: 2, owner_id: '8', players: ['p6'] }];
    const fixed = await run(); assert.deepEqual(fixed.failed, []);
    assert.ok(readFileSync(join(dir, 'history/102/rosters.json'), 'utf8').includes('p6'));
    assert.equal(execFileSync('find', [dir, '-name', '*.part'], { encoding: 'utf8' }), '');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('history: a git bundle of the archive restores every day, and asOf reads from the restored copy', () => {
  const base = mkdtempSync(join(tmpdir(), 'ffcc-restore-')), src = join(base, 'src'), out = join(base, 'out'), bundle = join(base, 'history.bundle');
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@localhost', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@localhost' };
  const git = (d, ...a) => execFileSync('git', ['-C', d, ...a], { encoding: 'utf8', env });
  try {
    execFileSync('mkdir', ['-p', join(src, 'history/101')]); git(src, 'init', '-q', '-b', 'history');
    for (const [day, p] of [['2027-01-02', 'p1'], ['2027-01-03', 'p2'], ['2027-01-04', 'p3']]) {
      writeFileSync(join(src, 'history/101/rosters.json'), fileText([{ roster_id: 1, players: [p] }])); git(src, 'add', '-A');
      execFileSync('git', ['-C', src, 'commit', '-q', '-m', `History ${day}`], { env: { ...env, GIT_AUTHOR_DATE: `${day}T12:00:00Z`, GIT_COMMITTER_DATE: `${day}T12:00:00Z` } });
    }
    git(src, 'bundle', 'create', bundle, '--all');
    execFileSync('git', ['clone', '-q', '-b', 'history', bundle, out], { env });
    assert.equal(git(out, 'rev-list', '--count', 'HEAD').trim(), '3');
    assert.deepEqual(asOf(out, 'history/101/rosters.json', '2027-01-03T23:00:00Z')[0].players, ['p2']);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('history check: fine, stopped after two days, incomplete, never ran', async () => {
  const { check } = await import('../tools/history/check.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-check-'));
  try {
    assert.equal(check(dir).code, 2);
    const at = Date.parse('2027-03-05T13:00:00Z');
    writeFileSync(join(dir, 'status.json'), JSON.stringify({ ranAt: '2027-03-05T10:41:00Z', failed: [], leagues: [{ id: '1' }] }));
    assert.deepEqual(check(dir, at), { code: 0, text: 'History: 1 league, last copy today.' });
    assert.equal(check(dir, at + 2 * 864e5).code, 1, 'a skipped schedule is seen as a stopped copy');
    writeFileSync(join(dir, 'status.json'), JSON.stringify({ ranAt: '2027-03-05T10:41:00Z', failed: ['rosters 1: error 500'], leagues: [] }));
    assert.equal(check(dir, at).code, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('history workflow template: least privilege, one run at a time, pinned code, history branch only, counts-only log', () => {
  const y = readFileSync(new URL('../tools/history/history.yml', import.meta.url), 'utf8').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.match(y, /^permissions:\n  contents: write\n/m);
  assert.doesNotMatch(y, /secrets\./, 'no secret is needed');
  assert.match(y, /cancel-in-progress: false/);
  assert.match(y, /ref: TOOLS_SHA/);
  assert.match(y, /HEAD:history/); assert.doesNotMatch(y, /HEAD:main|push[^\n]*main/);
  assert.match(y, /git add -A history status\.json/);
  assert.doesNotMatch(y, /cat |echo \$|status\.json \|/, 'nothing from the archive is printed');
});

// ---- Defects found by the synthetic year (test/history-year.test.mjs); each fails without its fix ----------------------------------

test('history: a failed league does not shrink players-status (it is skipped and reported, the good file stays)', async () => {
  const w = world(), { files, save } = memory();
  await snapshot({ get: w.get, save, userId: USER, config: CFG });
  const good = files['history/players-status.json'];
  assert.deepEqual(JSON.parse(good).map((x) => x[0]), ['p1', 'p2', 'p3', 'p4', 'p5']);
  w.broken.add('/league/101/rosters');
  const r = await snapshot({ get: w.get, save, userId: USER, config: CFG });
  assert.match(r.failed.join('; '), /players: skipped/);
  assert.equal(files['history/players-status.json'], good, 'the narrower list never replaces the full one');
});

test('history: a roster answer with the wrong shape is a failure, not a file', async () => {
  for (const bad of [(r) => [null, ...r.slice(1)], (r) => r.map((x, i) => (i ? x : { ...x, players: 'p1,p2' })), (r) => r.map((x, i) => (i ? x : { ...x, roster_id: 'x' }))]) {
    const w = world(), { files, save } = memory();
    w.rosters[101] = bad(w.rosters[101]);
    const r = await snapshot({ get: w.get, save, userId: USER, config: CFG });
    assert.match(r.failed.join('; '), /rosters 101: malformed rosters/);
    assert.equal(files['history/101/rosters.json'], undefined);
  }
});

test('history job: a run killed before a rename leaves a *.part file; it is never committed and the next run removes it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-history-')), w = world(), run = () => runJob(dir, USER, { fetch: w.fetch, pause: 0, config: CFG });
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@localhost', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@localhost' };
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', env });
  try {
    git('init', '-q', '-b', 'history');
    await run();
    writeFileSync(join(dir, 'history/101/rosters.json.part'), '[\n{"roster_id":1');
    writeFileSync(join(dir, 'history/stale.json.part'), '{');
    git('add', '-A', 'history', 'status.json');                      // what history.yml's Save step does after a killed job
    assert.doesNotMatch(git('diff', '--cached', '--name-only'), /\.part/, 'a half-written file is never staged');
    await run();
    assert.equal(execFileSync('find', [dir, '-name', '*.part'], { encoding: 'utf8' }), '', 'the next run clears them');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('history check: a damaged status.json is reported as damaged, not as "never ran"', async () => {
  const { check } = await import('../tools/history/check.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-check-'));
  try {
    writeFileSync(join(dir, 'status.json'), '{"ranAt": "2027-0');
    const r = check(dir);
    assert.equal(r.code, 1);
    assert.match(r.text, /damaged/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// A tiny archive in git for asOfDay: one run a day on 3 January and 5 January; 4 January missing; 5 January's rosters part failed.
test('history asOfDay: exact, stale with the reason, gap with its neighbours, none before the first file, corrupt, and never a neighbouring day passed off', async () => {
  const { asOfDay } = await import('../tools/history/asof.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-asofday-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@localhost', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@localhost' };
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', env });
  const day = (d, status, files) => {
    mkdirSync(join(dir, 'history/101'), { recursive: true });
    for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, f), text);
    writeFileSync(join(dir, 'status.json'), JSON.stringify({ ranAt: `${d}T10:41:00.000Z`, failed: [], leagues: [{ id: '101', season: '2027' }], ...status }));
    git('add', '-A'); execFileSync('git', ['-C', dir, 'commit', '-q', '-m', d], { env: { ...env, GIT_AUTHOR_DATE: `${d}T10:42:00Z`, GIT_COMMITTER_DATE: `${d}T10:42:00Z` } });
  };
  const R = 'history/101/rosters.json';
  try {
    git('init', '-q', '-b', 'history');
    day('2027-01-03', {}, { [R]: fileText([{ roster_id: 1, players: ['p1'] }]) });
    day('2027-01-05', { failed: ['rosters 101: error 500'] }, {});
    assert.deepEqual(asOfDay(dir, R, '2027-01-02'), { status: 'gap', day: '2027-01-02', value: null, lastRun: null, nextRun: '2027-01-03' });
    const a = asOfDay(dir, R, '2027-01-03');
    assert.equal(a.status, 'exact'); assert.equal(a.value[0].players[0], 'p1');
    const g = asOfDay(dir, R, '2027-01-04');
    assert.deepEqual([g.status, g.value, g.lastRun, g.nextRun], ['gap', null, '2027-01-03', '2027-01-05'], 'a missing day is a gap, not the day before');
    const s = asOfDay(dir, R, '2027-01-05');
    assert.equal(s.status, 'stale'); assert.match(s.reason, /rosters 101: error 500/); assert.equal(s.value[0].players[0], 'p1');
    assert.equal(s.savedAt, '2027-01-03T10:42:00Z');
    assert.equal(asOfDay(dir, 'history/101/traded-picks.json', '2027-01-03').status, 'none');
    day('2027-01-06', {}, { [R]: '[\n{"roster_id":1,"pla' });
    assert.equal(asOfDay(dir, R, '2027-01-06').status, 'corrupt');
    assert.throws(() => asOfDay(dir, R, 'last tuesday'), /not a day/);
    assert.throws(() => asOfDay(dir, '../x.json', '2027-01-03'), /not a history file/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
