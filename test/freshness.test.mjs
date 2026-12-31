// How current a list is said to be (js/lib/freshness.js) and the PC's records behind it (tools/rankings-fetch/schedule.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { sourceHealth, rankingHealth, weeklyHealth, manifestFacts, limits, tooOldToAct, scoringMismatch, listChanges, levelLabel } from '../js/lib/freshness.js';
import { buildManifest, recordCheck, seedChecks, dynastyDue, dueGroups, scopeGroups, columnProblem, checkedRecently } from '../tools/rankings-fetch/schedule.mjs';
import { recommendActions } from '../js/lib/actionplan.js';

const H = 3600000, D = 24 * H;
const NOW = new Date(2026, 11, 18, 12).getTime(); // a Friday, local noon
const iso = (ms) => new Date(NOW - ms).toISOString();
const DYN = 'dynasty/sf.csv', QB = 'weekly/qb.csv';

// cfg as the phone stores it after a sync. Ages in ms before NOW.
function cfg({ dyn = {}, qb = {}, checks = true, synced = H, ...rest } = {}) {
  const f = (kind, sha, o) => ({ kind, sha256: sha, rows: 100, savedAt: iso(o.changed ?? 2 * D) });
  const c = (o) => ({ provider: 'PlayerProfiler', scoring: null, attemptAt: iso(o.attempt ?? o.checked ?? H), ...(o.checked === null ? {} : { checkedAt: iso(o.checked ?? H) }), ...(o.error ? { error: o.error } : {}), ...(o.rejected ? { rejected: true } : {}) });
  const manifest = { version: 1, updatedAt: iso(H), files: { [DYN]: f('dynasty', 'd', dyn), [QB]: f('weekly', 'q', qb) }, ...(checks ? { checks: { [DYN]: c(dyn), [QB]: c(qb) } } : {}) };
  return { dynastyProfileId: 'p1', applied: { [DYN]: 'd', [QB]: 'q' }, held: {}, manifest: manifestFacts(manifest, NOW - synced),
    info: { [DYN]: { uploadedAt: NOW - (dyn.changed ?? 2 * D) }, [QB]: { uploadedAt: NOW - (qb.changed ?? 2 * D), label: 'QB' } }, ...rest };
}
const level = (path, o) => sourceHealth(path, cfg(o), NOW).level;

test('fresh weekly files with an old dynasty list, and the reverse: each source is judged by itself', () => {
  assert.deepEqual([level(DYN, { dyn: { checked: 8 * D } }), level(QB, { dyn: { checked: 8 * D } })], ['stale', 'ok']);
  assert.deepEqual([level(DYN, { qb: { checked: 5 * D } }), level(QB, { qb: { checked: 5 * D } })], ['ok', 'stale']);
  assert.equal(level(DYN, { dyn: { checked: 4 * D } }), 'warn', 'the reported case: four days without a check');
});

test('a successful check without changes makes an unchanged list current; the change time stays', () => {
  const h = sourceHealth(DYN, cfg({ dyn: { checked: H, changed: 20 * D } }), NOW);
  assert.equal(h.level, 'ok');
  assert.equal(h.changedAt, NOW - 20 * D);
  assert.equal(h.text, 'PC checked PlayerProfiler 1 h ago');
});

test('a recent phone sync never makes an old check look recent', () => {
  const h = sourceHealth(DYN, cfg({ dyn: { checked: 8 * D }, synced: 60000 }), NOW);
  assert.equal(h.level, 'stale');
  assert.match(h.text, /checked PlayerProfiler 8 days ago/);
});

test('a failed check keeps the time of the last good one and is shown', () => {
  const at = new Date(NOW - 5 * H), prev = recordCheck(null, { ok: true }, at);
  const next = recordCheck(prev, { ok: false, error: 'login failed' }, new Date(NOW));
  assert.equal(next.checkedAt, at.toISOString());
  assert.equal(next.attemptAt, new Date(NOW).toISOString());
  assert.equal(recordCheck(next, { ok: true }, new Date(NOW)).error, undefined, 'a success clears it');
  const h = sourceHealth(DYN, cfg({ dyn: { checked: 5 * H, attempt: H, error: 'login failed' } }), NOW);
  assert.deepEqual([h.level, h.failed, h.checkedAt], ['warn', true, NOW - 5 * H]);
  assert.match(h.problems.join(), /last try .* failed/);
  assert.equal(levelLabel(h), 'Needs a look');
});

test('never a successful check: unknown or worse, never current', () => {
  const h = sourceHealth(DYN, cfg({ dyn: { checked: null, attempt: H, error: 'x', changed: 9 * D } }), NOW);
  assert.equal(h.level, 'warn');
  assert.equal(h.checkedAt, null);
});

test('rejected on the PC, held back on the phone, and not yet on the phone are three different messages', () => {
  assert.match(sourceHealth(DYN, cfg({ dyn: { checked: 5 * H, attempt: H, error: 'rejected: only 3 rows', rejected: true } }), NOW).problems.join(), /not accepted \(only 3 rows\)/);
  const held = sourceHealth(DYN, cfg({ applied: { [DYN]: 'old' }, held: { [DYN]: { sha: 'd', at: NOW } } }), NOW);
  assert.deepEqual([held.level, held.held], ['warn', true]);
  const behind = sourceHealth(DYN, cfg({ applied: { [DYN]: 'old' } }), NOW);
  assert.match(behind.problems.join(), /not on this phone yet/);
  assert.equal(behind.level, 'warn');
  assert.equal(level(DYN, { applied: { [DYN]: 'old' }, dyn: { changed: 9 * D, checked: H } }), 'stale', 'the PC is current, the phone is not');
});

test('a failed phone sync is named as that, and the source keeps its own time', () => {
  const h = sourceHealth(DYN, cfg({ synced: 3 * H, lastResult: { error: true, at: NOW, message: 'No connection to GitHub.' } }), NOW);
  assert.equal(h.level, 'warn');
  assert.match(h.problems.join(), /last sync failed: No connection/);
  assert.equal(h.checkedAt, NOW - H);
  assert.equal(level(DYN, { lastResult: { error: true, onlyHeld: true, at: NOW, message: 'x' } }), 'ok', 'a held file is not a failed sync');
});

test('PC off for a week: the list ages although nothing reports an error', () => {
  const c = cfg();
  for (const [days, want] of [[0, 'ok'], [2, 'warn'], [8, 'stale']]) assert.equal(sourceHealth(DYN, c, NOW + days * D).level, want);
});

test('missing or broken times are "unknown", never "current"', () => {
  assert.equal(level(DYN, { checks: false, dyn: { changed: 4 * D } }), 'unknown');
  assert.equal(level(DYN, { checks: false, dyn: { changed: 30 * D } }), 'unknown', 'an old manifest cannot prove it is old either');
  assert.equal(level(DYN, { checks: false, dyn: { changed: 3 * H } }), 'ok', 'a file downloaded three hours ago was looked at then');
  const c = cfg(); c.manifest.files[DYN].savedAt = 'nonsense'; c.manifest.checks = {};
  assert.equal(sourceHealth(DYN, c, NOW).level, 'unknown');
  assert.equal(sourceHealth(DYN, { applied: {} }, NOW).level, 'unknown', 'before the first sync with this version');
  assert.equal(sourceHealth(DYN, {}, NOW).level, 'unknown');
});

test('a wrong clock gives "unknown"; a few minutes of difference are fine', () => {
  assert.equal(level(DYN, { dyn: { checked: -2 * H } }), 'unknown');
  assert.equal(level(DYN, { dyn: { checked: -5 * 60000 } }), 'ok');
  assert.equal(rankingHealth({ id: 'x', uploadedAt: NOW + D }, {}, NOW).level, 'unknown');
});

test('weekly thresholds follow the download days: quiet from Sunday to Wednesday morning', () => {
  const sunday = new Date(2026, 11, 20, 9, 15).getTime(), at = (d, h) => new Date(2026, 11, d, h).getTime();
  const c = cfg(); c.manifest.checks[QB].checkedAt = new Date(sunday).toISOString(); c.manifest.checks[QB].attemptAt = c.manifest.checks[QB].checkedAt;
  c.manifest.readAt = sunday;
  assert.equal(sourceHealth(QB, c, at(21, 20)).level, 'ok');
  assert.equal(sourceHealth(QB, c, at(23, 6)).level, 'ok', 'Wednesday before the download');
  assert.equal(sourceHealth(QB, c, at(23, 20)).level, 'warn', 'Wednesday evening: that morning was missed');
  assert.equal(sourceHealth(QB, c, at(24, 12)).level, 'stale', 'Thursday: still last week’s look');
  assert.equal(limits('dynasty', at(21, 20)).warn, 36 * H);
});

test('several profiles: automatic only while it still holds the downloaded list; a list loaded by hand is judged by its own age', () => {
  const c = cfg({ dyn: { checked: 8 * D, changed: 9 * D } });
  assert.equal(rankingHealth({ id: 'p1', uploadedAt: NOW - 9 * D }, c, NOW).level, 'stale');
  const byHand = rankingHealth({ id: 'p1', uploadedAt: NOW - H }, c, NOW);
  assert.deepEqual([byHand.manual, byHand.level], [true, 'ok'], 'replaced by hand in the same profile');
  const other = rankingHealth({ id: 'p2', uploadedAt: NOW - 9 * D }, c, NOW);
  assert.deepEqual([other.manual, other.level], [true, 'ok'], 'another profile with the same date');
  const old = rankingHealth({ id: 'p2', uploadedAt: NOW - 90 * D }, c, NOW);
  assert.deepEqual([old.level, tooOldToAct(old)], ['warn', false], 'your own list warns, but is never switched off');
  assert.equal(rankingHealth(null, c, NOW), null);
  // An install from before the phone kept `info`.
  const before = { ...c, info: undefined };
  assert.equal(rankingHealth({ id: 'p1', uploadedAt: NOW - 9 * D }, before, NOW).manual, undefined);
});

test('a weekly set is as current as its oldest file, and says which one', () => {
  const file = (label, at) => ({ id: label, label, uploadedAt: at, rows: [{}] });
  const c = cfg({ qb: { checked: 5 * D } });
  const set = (files) => weeklyHealth({ set: { id: 'w', files } }, c, NOW);
  const h = set([file('QB', NOW - 2 * D), file('K', NOW - H)]);
  assert.equal(h.level, 'stale');
  assert.match(h.text, /^QB: /);
  assert.deepEqual(h.parts.map((p) => !!p.manual), [false, true]);
  assert.equal(set([file('K', NOW - H)]).level, 'ok');
  assert.equal(set([]), null);
});

test('scoring that does not fit the league is named', () => {
  const lg = (pos, s) => ({ roster_positions: pos, scoring_settings: s });
  assert.equal(scoringMismatch('Superflex, TE premium', lg(['QB', 'SUPER_FLEX'], { bonus_rec_te: 0.5 })), null);
  assert.match(scoringMismatch('Superflex, TE premium', lg(['QB', 'RB'], {})), /one quarterback; .*TE premium/);
  assert.match(scoringMismatch('Half PPR', lg(['QB'], { rec: 1 })), /1 per catch/);
  assert.equal(scoringMismatch(null, lg([], {})), null);
});

test('what changed between two lists', () => {
  const r = (name, rank, lifetimeValue, pos = 'WR') => ({ name, pos, rank, lifetimeValue });
  const c = listChanges([r('A', 1, 9), r('B', 2, 8), r('C', 3, 7)], [r('A', 1, 9), r('B', 2, 7.5), r('D', 3, 7)]);
  assert.deepEqual([c.changed, c.added, c.removed], [1, 1, 1]);
  assert.deepEqual([c.has(r('A')), c.has(r('b')), c.has(r('D'))], [false, true, true]);
});

// --- the PC ---
const entry = (path, sha256) => ({ path, kind: path.split('/')[0], sha256, rows: 3 });
test('manifest: a check without changes moves the check time only; old apps and old manifests keep working', () => {
  const t1 = new Date(NOW - 3 * D), t2 = new Date(NOW), rec = (t) => ({ [DYN]: recordCheck(null, { ok: true }, t) });
  const old = buildManifest([entry(DYN, 'a')], null, t1).manifest;
  assert.equal('checks' in old, false);
  const a = buildManifest([entry(DYN, 'a')], old, t2, rec(t2));
  assert.deepEqual([a.changed, a.filesChanged, a.manifest.updatedAt, a.manifest.files[DYN].savedAt], [true, false, t1.toISOString(), t1.toISOString()]);
  assert.equal(a.manifest.checks[DYN].checkedAt, t2.toISOString());
  assert.equal(a.manifest.version, 1);
  assert.equal(buildManifest([entry(DYN, 'a')], a.manifest, t2, rec(t2)).changed, false, 'nothing new: no commit');
  assert.deepEqual(buildManifest([entry(DYN, 'b')], a.manifest, t2).manifest.checks, a.manifest.checks, 'a run without records keeps them');
});

test('first run after the update: the known times of the last good checks are carried over, not invented', () => {
  const targets = { weekly: [{ name: 'qb' }], dynasty: [{ name: 'sf', scoring: 'Superflex' }] };
  const c = seedChecks({ dynastyCheckedAt: NOW - 4 * D }, targets);
  assert.deepEqual(Object.keys(c), [DYN]);
  assert.equal(c[DYN].checkedAt, iso(4 * D));
  assert.equal(seedChecks({ dynastyCheckedAt: NOW, checks: { [DYN]: { checkedAt: 'kept' } } }, targets)[DYN].checkedAt, 'kept');
});

test('daily dynasty checks: once per local day, only when switched on', () => {
  const at = (d, h, m = 0) => new Date(2026, 11, d, h, m);
  assert.equal(dynastyDue(at(19, 7, 13), at(18, 7, 14).getTime()), false, 'weekly by default');
  assert.equal(dynastyDue(at(19, 7, 13), at(18, 7, 14).getTime(), 'daily'), true);
  assert.equal(dynastyDue(at(19, 6), at(18, 7).getTime(), 'daily'), false);
  assert.equal(dynastyDue(at(19, 21), at(19, 7).getTime(), 'daily'), false);
  assert.equal(dynastyDue(at(19, 7), at(25, 7).getTime()), true, 'a check from the future is no reason to wait for it');
});

test('daily checks over the two clock changes: neither skipped nor doubled', () => {
  const src = `import { dynastyDue } from ${JSON.stringify(new URL('../tools/rankings-fetch/schedule.mjs', import.meta.url).href)};
    const out = [];
    for (const [y, m, d] of [[2026, 9, 30], [2027, 2, 12]]) { // the days around 1 Nov 2026 and 14 Mar 2027
      let last = new Date(y, m, d, 7, 14).getTime(), n = 0;
      for (let t = last + 3600e3; t < new Date(y, m, d + 4, 0).getTime(); t += 3600e3) if (dynastyDue(new Date(t), last, 'daily')) { n++; last = t; }
      out.push(n);
    }
    console.log(JSON.stringify(out));`;
  for (const TZ of ['America/Los_Angeles', 'Europe/Berlin', 'UTC']) {
    assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', src], { env: { ...process.env, TZ }, encoding: 'utf8' }).trim(), '[3,3]', TZ);
  }
});

test('scopes: only three words; a dynasty refresh never touches weekly files', () => {
  assert.deepEqual([scopeGroups('dynasty'), scopeGroups('weekly'), scopeGroups('all')], [['dynasty'], ['weekly'], ['weekly', 'dynasty']]);
  for (const bad of ['', 'x', 'toString', '__proto__', 'constructor', undefined, 'dynasty;ls']) assert.equal(scopeGroups(bad), null);
  assert.deepEqual(dueGroups(new Date(2026, 11, 20, 9), {}, { only: ['dynasty'] }), ['dynasty'], 'also when weekly files are due');
  assert.equal(checkedRecently({ dynastyCheckedAt: NOW - 60000 }, 'dynasty', new Date(NOW)), true);
  assert.equal(checkedRecently({ dynastyCheckedAt: NOW + D }, 'dynasty', new Date(NOW)), false);
});

test('a file with the wrong scoring inside is refused', () => {
  const csv = (t) => `Rank,"Full Name",Type\n1,"Syn, A",2qbtep\n2,Syn B,${t}\n`;
  assert.equal(columnProblem(csv('2qbtep'), { Type: '2qbtep' }), null);
  assert.match(columnProblem(csv('1qb'), { Type: '2qbtep' }), /wrong scoring/);
  assert.match(columnProblem('Rank,Name\n1,A', { Type: '2qbtep' }), /no Type column/);
});

test('Home: an old list gives nothing by rank or value; a starter who cannot play is still named', () => {
  const p = (id, pos, rank, o = {}) => ({ playerId: id, name: `Syn ${id}`, positions: [pos], team: 'DET', rank, lifetimeValue: 500 - rank, startable: true, age: 24, ...o });
  const input = { league: { roster_positions: ['WR', 'BN'], settings: {} }, isDynasty: true, myRoster: { players: ['a', 'b'], starters: ['b'] },
    myPlayers: [p('a', 'WR', 5), p('b', 'WR', 200)], freeAgents: [p('f', 'WR', 10)], nflState: { season_type: 'regular', week: 5, display_week: 5 } };
  const keys = (o) => recommendActions({ ...input, ...o }).actions.map((x) => x.key.split(':')[0]);
  assert.ok(keys({}).includes('fa'), JSON.stringify(keys({})));
  assert.ok(!keys({ oldRankings: true }).includes('fa'));
  assert.ok(keys({}).includes('lineup'));
  assert.ok(!keys({ oldRankings: true }).includes('lineup'), 'both can play: only the old ranks say who is better');
  const hurt = { ...input, myPlayers: [input.myPlayers[0], { ...input.myPlayers[1], startable: false, injuryStatus: 'Out' }] };
  assert.ok(recommendActions({ ...hurt, oldRankings: true }).actions.some((x) => x.key.startsWith('lineup')));
});
