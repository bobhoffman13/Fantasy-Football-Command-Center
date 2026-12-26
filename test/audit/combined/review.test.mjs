// What the independent software review found in the first version of repairs.patch. Every player and league is invented.
// Runs against a patched copy: prove.mjs sets FFCC_APP=<copy>/js. Without it there is nothing to test and everything is skipped.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const moved = import.meta.url.includes('/test/audit/'); // move-tests.mjs has put this file into the app
const root = process.env.FFCC_APP || (moved && fileURLToPath(new URL('../../../js/', import.meta.url))), skip = root ? false : 'needs FFCC_APP, see prove.mjs', app = (f) => import(pathToFileURL(join(root, f)).href);
const stored = new Map(), disk = new Map(); let full = () => false;
globalThis.window ??= globalThis;
globalThis.localStorage = { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, String(v)), removeItem: (k) => stored.delete(k) };
globalThis.indexedDB = { open() { const req = {}, db = { objectStoreNames: { contains: () => true }, close() {}, transaction() { const tx = { objectStore: () => ({
  put(v, k) { setTimeout(() => { if (full(k)) { tx.error = new Error('QuotaExceededError'); tx.onabort?.(); } else { disk.set(k, structuredClone(v)); tx.oncomplete?.(); } }); },
  get(k) { const r = {}; setTimeout(() => { r.result = disk.get(k); r.onsuccess?.(); }); return r; } }) }; return tx; } };
  setTimeout(() => { req.result = db; req.onsuccess?.(); }); return req; } };

const P = (id, pos, rank, proj) => ({ playerId: id, name: id.toUpperCase(), positions: [pos], rank, startable: true, ...(proj == null ? {} : { weekly: { proj, rank: Math.round(300 - 5 * proj) } }) });
const home = async ({ slots, starters, players, file = 11, week = 11, display = week, others = [] }) => (await app('lib/actionplan.js')).recommendActions({
  league: { roster_positions: slots, settings: {} }, standings: [], myOwnerId: 'me', myRoster: { starters }, myPlayers: players, opponentPlayers: others, freeAgents: [],
  nflState: { season_type: 'regular', week, display_week: display }, weekly: { week: file, byPlayerId: new Map([...players, ...others].filter((p) => p.weekly).map((p) => [p.playerId, p.weekly])) },
}).actions.map((a) => `${a.title} | ${a.detail}`);

test('a missing position file: Home asks for it and does not bench a star for a backup quarterback', { skip }, async () => {
  const lines = await home({ slots: ['QB', 'RB', 'WR', 'SUPER_FLEX', 'BN'], starters: ['qb1', 'rb1', 'wr1', 'wr2'], players: [P('qb1', 'QB', 5, 21), P('rb1', 'RB', 8), P('wr1', 'WR', 1), P('wr2', 'WR', 3), P('qb3', 'QB', 160, 4.5)] });
  assert.equal(lines.length, 1); assert.match(lines[0], /no RB, WR/);
});
test('the quarterback file is missing in Superflex: the second quarterback stays in the lineup', { skip }, async () => {
  const L = await app('lib/lineup.js'), players = [P('qb1', 'QB', 5), P('qb2', 'QB', 20), P('rb1', 'RB', 9, 14), P('wr1', 'WR', 11, 13), P('wr2', 'WR', 60, 8)], now = ['qb1', 'rb1', 'wr1', 'qb2'];
  const weekly = { byPlayerId: new Map(players.filter((p) => p.weekly).map((p) => [p.playerId, p.weekly])) };
  const ids = L.optimizeLineup(players, ['QB', 'RB', 'WR', 'SUPER_FLEX', 'BN'], { rankOf: L.weeklyOrder(weekly, players, now) }).starters.map((s) => s.player.playerId);
  assert.deepEqual(ids, now);
  assert.match((await home({ slots: ['QB', 'RB', 'WR', 'SUPER_FLEX', 'BN'], starters: now, players }))[0], /no QB/);
});
test('Tuesday, new file, Sleeper still displays last week: Home gives advice for the new week', { skip }, async () => {
  const lines = await home({ slots: ['QB', 'RB', 'BN'], starters: ['qb1', 'rb1'], players: [P('qb1', 'QB', 5, 20), P('rb1', 'RB', 20, 6), P('rb2', 'RB', 30, 14)], file: 12, week: 12, display: 11 });
  assert.match(lines[0], /^Start RB2 over RB1/);
});
test('three starters who cannot play and have no replacement are three lines', { skip }, async () => {
  const lines = await home({ slots: ['QB', 'RB', 'RB', 'WR', 'BN'], starters: ['qb1', 'rb1', 'rb2', 'wr1'], players: [P('qb1', 'QB', 5, 21), P('rb1', 'RB', 8), P('rb2', 'RB', 12), P('wr1', 'WR', 9)], others: [P('x1', 'RB', 7, 15), P('x2', 'WR', 6, 15)] });
  for (const n of ['RB1', 'RB2', 'WR1']) assert.ok(lines.some((l) => l.includes(`${n} has no projection`)), n);
});
test('Home and Lineup name the same pairs', { skip }, async () => {
  const { optimizeLineup, weeklyOrder, pairLineupChanges } = await app('lib/lineup.js'), slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'BN', 'BN', 'BN', 'BN', 'BN'];
  let seed = 7, compared = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 200; n++) {
    const players = ['QB', 'QB', 'QB', 'RB', 'RB', 'RB', 'RB', 'WR', 'WR', 'WR', 'WR', 'TE', 'TE'].map((pos, i) => P(`p${i}`, pos, i + 1, 3 + Math.round(rnd() * 200) / 10));
    const starters = optimizeLineup(players, slots, { rankOf: (p) => (p.playerId.charCodeAt(1) * 7919 * (n + 1)) % 101 }).starters.map((s) => s.player.playerId);
    const weekly = { byPlayerId: new Map(players.map((p) => [p.playerId, p.weekly])) }, best = optimizeLineup(players, slots, { rankOf: weeklyOrder(weekly, players, starters) }).starters;
    const key = (p) => p.weekly.rank, bringIn = best.map((s) => s.player).filter((p) => !starters.includes(p.playerId)).sort((a, b) => key(a) - key(b)), sit = players.filter((p) => starters.includes(p.playerId) && !best.some((s) => s.player === p)).sort((a, b) => key(b) - key(a));
    const page = pairLineupChanges(bringIn, sit, { starters: best, current: starters }).filter(({ inP, outP }) => inP.weekly.proj > outP.weekly.proj).map(({ inP, outP }) => `Start ${inP.name} over ${outP.name}`);
    const lines = (await home({ slots, starters, players })).filter((l) => l.startsWith('Start ')).map((l) => l.split(' | ')[0]);
    for (const l of lines) { assert.ok(page.includes(l), `${l} is not on the Lineup page: ${page}`); compared++; }
  }
  assert.ok(compared > 200);
});
test('settings removed in a league that already has its own do not come back; a new league still inherits', { skip }, async () => {
  const { inheritPatch } = await app('lib/rollover.js'), base = { thresholds: { L26: 100 }, assignments: { L26: 'old' }, leagueTypes: { L26: 'dynasty', L27: 'dynasty' } }, leagues = [{ league_id: 'L27', previous_league_id: 'L26' }];
  const kept = { ...base, ...inheritPatch(base, leagues) }; assert.ok(!('L27' in kept.thresholds) && !('L27' in kept.assignments));
  const later = { ...kept, ...inheritPatch(kept, [{ league_id: 'L28', previous_league_id: 'L26' }]) }; assert.equal(later.thresholds.L28, 100);
  const fresh = { thresholds: { L26: 100 }, assignments: {}, leagueTypes: { L26: 'dynasty' } }; assert.equal(({ ...fresh, ...inheritPatch(fresh, leagues) }).thresholds.L27, 100);
});
test('a list that was not saved stays reported when another one fits', { skip }, async () => {
  const S = await app('store.js'); full = (k) => k === 'profiles'; await S.addProfile({ name: 'Big', type: 'dynasty', rows: [{ name: 'A', rank: 1 }] });
  await S.addWeeklySet({ name: 'Week', file: { label: 'QB', rows: [{ name: 'B', rank: 1 }], week: 11 } }); assert.equal(S.getState().session.notSaved, true);
  full = () => false; await S.addProfile({ name: 'Small', type: 'dynasty', rows: [{ name: 'A', rank: 1 }] }); assert.equal(S.getState().session.notSaved, false);
});
test('a backup with an empty field is restored with the default', { skip }, async () => {
  const S = await app('store.js'), b = S.exportBackup(); await S.importBackup({ ...b, settings: { ...b.settings, forSale: null, username: 'kept' } });
  assert.equal(S.getState().settings.username, 'kept'); await assert.rejects(S.importBackup({ ...b, settings: { ...b.settings, assignments: 'x' } }), /damaged/);
});
test('rankings check without a connection: plain words, said once', { skip }, async () => {
  const S = await app('store.js'), R = await app('rankingsync.js'); let calls = 0; globalThis.fetch = async () => { calls++; throw new TypeError('Failed to fetch'); };
  S.setSettings({ autoRankings: { ...S.getState().settings.autoRankings, repo: 'someone/data', lastCheck: 0 } }); R.setToken('t');
  const first = await R.syncRankings(), again = await R.syncRankings(); assert.match(first.message, /^No connection/); assert.ok(!first.repeated); assert.equal(again.repeated, true); assert.equal(calls, 2);
});
test('short first names still match when the file has no team', { skip }, async () => {
  const { buildRankingLookup } = await app('lib/match.js');
  for (const [a, b] of [['Mike', 'Michael'], ['Joe', 'Joseph'], ['Jake', 'Jacob'], ['Jimmy', 'James'], ['Tommy', 'Thomas'], ['Gabe', 'Gabriel']]) {
    const r = buildRankingLookup([{ name: `${a} Dunmarrow`, pos: 'WR', rank: 10 }], { 1: { full_name: `${b} Dunmarrow`, position: 'WR', fantasy_positions: ['WR'], team: 'KC', active: true } }); assert.equal(r.byPlayerId.size, 1, `${a} and ${b}`);
  }
  assert.equal(buildRankingLookup([{ name: 'Jordan Dunmarrow', pos: 'WR', rank: 1 }], { 1: { full_name: 'Jeremiyah Dunmarrow', position: 'WR', fantasy_positions: ['WR'], team: 'KC', active: true } }).byPlayerId.size, 0);
});
// --- second look at the corrected version ---
test('a starter who is ruled out is named although the file for his position is missing', { skip }, async () => {
  const lines = await home({ slots: ['QB', 'WR', 'WR', 'BN'], starters: ['qb1', 'wr1', 'wr2'], players: [P('qb1', 'QB', 5, 21), { ...P('wr1', 'WR', 3), startable: false }, P('wr2', 'WR', 20), P('wr5', 'WR', 60)] });
  assert.ok(lines.some((l) => /no WR/.test(l))); assert.ok(lines.some((l) => /^Start WR5 over WR1 \| WR1 cannot play/.test(l)), lines.join('\n'));
  assert.ok(!lines.some((l) => /over WR2/.test(l)));
});
test('a passer who may also play tight end does not make tight ends "covered"', { skip }, async () => {
  const { coveredPositions } = await app('lib/lineup.js'), duo = { playerId: 'duo', positions: ['TE', 'QB'], weekly: { proj: 18, pos: 'QB' } };
  assert.deepEqual([...coveredPositions({ byPlayerId: new Map([['duo', duo.weekly]]) }, [duo])], ['QB']);
});
test('an expired key is said once a day, not once and never again', { skip }, async () => {
  const S = await app('store.js'), R = await app('rankingsync.js'), real = Date.now, start = real(); let hours = 0; globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({}), text: async () => '' });
  S.setSettings({ autoRankings: { ...S.getState().settings.autoRankings, repo: 'someone/data', lastCheck: 0, lastResult: null } }); R.setToken('t'); Date.now = () => start + hours * 3600e3;
  try { const said = []; for (hours of [0, 1, 5, 24, 25, 48]) said.push(!(await R.syncRankings()).repeated); assert.deepEqual(said, [true, false, false, true, false, true]); } finally { Date.now = real; }
});
test('"this year is gone" counts two games a week in a median league', { skip }, async () => {
  const { leaguePosture } = await app('lib/actionplan.js'), standings = [9, 8, 8, 7, 7, 7, 5, 4].map((wins, i) => ({ ownerId: `u${i}`, wins, losses: 9, ties: 0 }));
  const me = { isDynasty: true, standings, myOwnerId: 'u7', playoffSpots: 6, week: 10, inSeason: true, playoffWeekStart: 15 }; // three games back, five weeks left
  assert.equal(leaguePosture(me).key, 'rebuilding'); assert.equal(leaguePosture({ ...me, gamesPerWeek: 2 }).key, 'bubble');
});
// --- third look, after the review of data reliability (review/5-data-privacy.md rows 17 to 19): answers that lie ---
const answers = (f) => { globalThis.fetch = async (url) => { const x = f(String(url)); return { ok: true, status: 200, headers: new Headers(), json: async () => (typeof x === 'string' ? JSON.parse(x) : structuredClone(x)), text: async () => (typeof x === 'string' ? x : JSON.stringify(x)) }; }; };
test('an empty or half player list never replaces a good one, and its age stays the true one', { skip }, async () => {
  const S = await app('api/sleeper.js'), all = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`x${i}`, { full_name: `Syn ${i}`, position: 'WR' }])), size = async () => Object.keys(await S.getPlayers({ force: true })).length, real = Date.now;
  answers(() => all); assert.equal(await size(), 300); const at = S.playersFetchedAt();
  try { Date.now = () => real() + 36e5; for (const bad of [{}, null, [], Object.fromEntries(Object.entries(all).slice(0, 150))]) { answers(() => bad); assert.equal(await size(), 300); assert.equal(S.playersFetchedAt(), at); }
    answers(() => Object.fromEntries(Object.entries(all).slice(0, 290))); assert.equal(await size(), 290, 'a few names less is an ordinary day');
    Date.now = () => real() + 100 * 36e5; answers(() => Object.fromEntries(Object.entries(all).slice(0, 100))); assert.equal(await size(), 100, 'after three days the short list is believed'); } finally { Date.now = real; }
});
test('null or [] for the rosters of a league is no answer', { skip }, async () => {
  const S = await app('api/sleeper.js'); for (const [i, bad] of [null, []].entries()) { answers(() => bad); await assert.rejects(S.getRosters(`lying${i}`), /empty answer/); }
  answers(() => [{ roster_id: 1 }]); assert.equal((await S.getRosters('honest')).length, 1); S.askSleeperAgain(); answers(() => null); assert.equal((await S.getRosters('honest')).length, 1, 'the last good answer stays');
});
test('a rankings file that arrives cut off, or is much shorter than the last one, is not used and is fetched again', { skip }, async () => {
  const S = await app('store.js'), R = await app('rankingsync.js'), list = (n) => ['Player,Pos,Team,Projected Points', ...Array.from({ length: n }, (_, i) => `Syn Number${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))},WR,DET,${(30 - i / 10).toFixed(1)}`)].join('\n');
  let file = list(60), promised = 230, hash = 'a'; answers((u) => (u.includes('manifest.json') ? { version: 1, updatedAt: '2026-12-20T15:10:00Z', files: { 'weekly/flex.csv': { kind: 'weekly', sha256: hash, rows: promised, savedAt: '2026-12-20T15:10:00Z' } } } : file));
  S.setSettings({ autoRankings: { ...S.getState().settings.autoRankings, repo: 'someone/data', lastCheck: 0, lastResult: null, applied: {}, weeklySetId: null } }); R.setToken('t'); const rows = () => Math.max(0, ...S.getWeeklySets().flatMap((x) => x.files).filter((f) => f.uploadedAt === Date.parse('2026-12-20T15:10:00Z')).map((f) => f.rows.length));
  const cut = await R.syncRankings({ force: true }); assert.match(cut.message, /arrived incomplete \(60 of 230 rows\)/); assert.equal(rows(), 0);
  file = list(230); assert.equal((await R.syncRankings({ force: true })).applied.length, 1); assert.equal(rows(), 230);
  file = list(60); promised = 60; hash = 'b'; assert.match((await R.syncRankings({ force: true })).message, /has only 60 rows, the last one had 230/); assert.equal(rows(), 230);
  file = list(200); promised = 200; hash = 'c'; assert.equal((await R.syncRankings({ force: true })).applied.length, 1); assert.equal(rows(), 200);
});
// Lead's addition after the code review of 2026-12-26: one held file never stops the sync for good, nor the files after it.
test('a much shorter rankings file is held once, the other files still arrive, and the same file at a later check is used', { skip }, async () => {
  const S = await app('store.js'), R = await app('rankingsync.js'), real = Date.now;
  const list = (n, pos = 'WR') => ['Player,Pos,Team,Projected Points', ...Array.from({ length: n }, (_, i) => `Syn ${pos}${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))},${pos},DET,${(30 - i / 10).toFixed(1)}`)].join('\n');
  const files = { 'weekly/flex.csv': [list(230), 230, 'f1'], 'weekly/qb.csv': [list(40, 'QB'), 40, 'q1'] };
  answers((u) => (u.includes('manifest.json')
    ? { version: 1, updatedAt: '2026-12-20T15:10:00Z', files: Object.fromEntries(Object.entries(files).map(([path, [, rows, sha]]) => [path, { kind: 'weekly', sha256: sha, rows, savedAt: '2026-12-20T15:10:00Z' }])) }
    : files[Object.keys(files).find((k) => u.includes(k))][0]));
  S.setSettings({ autoRankings: { ...S.getState().settings.autoRankings, repo: 'someone/data', lastCheck: 0, lastResult: null, applied: {}, held: {}, weeklySetId: null } }); R.setToken('t');
  const count = (pos) => S.getWeeklySets().flatMap((x) => x.files).filter((f) => f.rows.some((r) => r.pos === pos)).reduce((a, f) => Math.max(a, f.rows.length), 0);
  assert.equal((await R.syncRankings({ force: true })).applied.length, 2);
  files['weekly/flex.csv'] = [list(90), 90, 'f2']; files['weekly/qb.csv'] = [list(38, 'QB'), 38, 'q2'];
  try {
    let r = await R.syncRankings({ force: true });
    assert.match(r.message, /flex\.csv has only 90 rows, the last one had 230/); assert.equal(count('WR'), 230, 'held');
    assert.equal(count('QB'), 38, 'the file after it still arrived');
    r = await R.syncRankings({ force: true }); assert.equal(count('WR'), 230, 'a minute later: still held');
    Date.now = () => real() + 31 * 60 * 1000;
    r = await R.syncRankings({ force: true }); assert.equal(count('WR'), 90, 'same file half an hour later: used'); assert.ok(!r.error, r.message);
  } finally { Date.now = real; }
});
test('a held file is remembered even when a later file fails in the same run, so it is used half an hour later', { skip }, async () => {
  const S = await app('store.js'), R = await app('rankingsync.js'), real = Date.now;
  const list = (n) => ['Player,Pos,Team,Projected Points', ...Array.from({ length: n }, (_, i) => `Syn Held${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))},WR,DET,${(30 - i / 10).toFixed(1)}`)].join('\n');
  let flex = [list(230), 230, 'h1'], broken = false;
  answers((u) => (u.includes('manifest.json')
    ? { version: 1, updatedAt: '2026-12-20T15:10:00Z', files: { 'weekly/flex.csv': { kind: 'weekly', sha256: flex[2], rows: flex[1], savedAt: '2026-12-20T15:10:00Z' }, ...(broken ? { 'weekly/zz.csv': { kind: 'weekly', sha256: 'z', rows: 5, savedAt: '2026-12-20T15:10:00Z' } } : {}) } }
    : u.includes('zz.csv') ? 'not a rankings file' : flex[0]));
  S.setSettings({ autoRankings: { ...S.getState().settings.autoRankings, repo: 'someone/data', lastCheck: 0, lastResult: null, applied: {}, held: {}, weeklySetId: null } }); R.setToken('t');
  const wr = () => S.getWeeklySets().flatMap((x) => x.files).filter((f) => f.rows.some((r) => /^Syn Held/.test(r.name))).reduce((a, f) => Math.max(a, f.rows.length), 0);
  await R.syncRankings({ force: true }); assert.equal(wr(), 230);
  flex = [list(90), 90, 'h2']; broken = true;
  try {
    const r = await R.syncRankings({ force: true }); assert.ok(r.error); assert.equal(wr(), 230);
    assert.equal(S.getState().settings.autoRankings.held['weekly/flex.csv']?.sha, 'h2', 'remembered although the run failed');
    Date.now = () => real() + 31 * 60 * 1000;
    await R.syncRankings({ force: true }); assert.equal(wr(), 90, 'used half an hour later');
  } finally { Date.now = real; }
});
test('FantasyCalc with a renamed field or a turned order gives no tags; a good answer is kept for the next start', { skip }, async () => {
  const load = (n) => import(`${pathToFileURL(join(root, 'api/fantasycalc.js')).href}?start=${n}`), good = Array.from({ length: 80 }, (_, i) => ({ player: { sleeperId: String(i + 1) }, value: 10000 - 100 * i, overallRank: i + 1 })), ask = { isDynasty: true, numQbs: 2, numTeams: 12, ppr: 0.5 };
  let n = 0; const from = (x) => answers(() => { n++; return x; }), one = await load(1);
  from(good.map(({ value, ...x }) => ({ ...x, tradeValue: value }))); assert.equal(await one.getConsensusValues(ask), null);
  from(good.map((x, i) => ({ ...x, value: good.at(-1 - i).value }))); assert.equal(await one.getConsensusValues(ask), null);
  from(good); assert.equal((await one.getConsensusValues(ask)).get('1').value, 10000); await new Promise((ok) => setTimeout(ok, 20));
  n = 0; const two = await load(2); assert.equal((await two.getConsensusValues(ask)).size, 80); assert.equal(n, 0, 'opened again: no second request');
});
