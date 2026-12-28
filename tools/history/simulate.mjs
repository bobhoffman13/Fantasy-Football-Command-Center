// A synthetic year for the history archive: no network, no live data. Invented leagues, ids, players and prices only.
//   node simulate.mjs [folder] [seed]      prints the measured results; the folder is created (default: a temporary one)
// It drives the real job (job.mjs -> snapshot.mjs) with a fake fetch and a fake clock, commits like history.yml's "Save" step, and
// then checks the archive against the ground truth the generator kept: restore, asOfDay for every day, check.mjs --audit, storage.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runJob } from './job.mjs';
import { valueQuery } from './snapshot.mjs';
import { asOfMany, runIndex } from './asof.mjs';
import { audit } from './check.mjs';

export const USER = '900000000000000001';
export const DAY = 864e5;

export function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  next.int = (n) => Math.floor(next() * n);
  next.pick = (xs) => xs[next.int(xs.length)];
  return next;
}
const dayStr = (ms) => new Date(ms).toISOString().slice(0, 10);

// Eastern-time offset of a moment ("-0400" / "-0500"), so commit dates cross both daylight-saving changes like a US machine's would.
const easternFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'longOffset' });
const easternOffset = (ms) => easternFmt.formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName').value.replace('GMT', '').replace(':', '') || '+0000';
const easternIso = (ms) => `${new Date(ms + parseInt(easternOffset(ms).slice(0, 3), 10) * 36e5).toISOString().slice(0, 19)}${easternOffset(ms)}`;

const POOL = 1200, TEAMS = 12, SIZE = 26;
const INJURY = [null, null, null, 'Questionable', 'Doubtful', 'Out', 'IR'];

// ---- the invented world ------------------------------------------------------------------------------------------------------
function buildWorld(r) {
  const w = { season: '2027', createSeason: '2027', leagues: [], injuries: {}, prices: {}, day: 0 };
  for (let i = 0; i < POOL; i++) w.injuries[`p${i}`] = [r() < 0.9 ? 'Active' : 'Inactive', INJURY[r.int(INJURY.length)]];
  for (const f of ['dyn', 'red']) w.prices[f] = Array.from({ length: 600 }, (_, i) => [`p${i}`, 500 + r.int(9500), 300 + r.int(5000)]);
  for (let i = 0; i < 5; i++) {
    const dynasty = i < 3, free = Array.from({ length: POOL }, (_, k) => `p${k}`).sort(() => r() - 0.5);
    w.leagues.push({
      idx: i, id: String(7710001 + i * 13), season: '2027', previous: null, dynasty, listed: true, deletedOn: null,
      rules: {
        league_id: String(7710001 + i * 13), season: '2027', total_rosters: TEAMS, status: 'in_season', previous_league_id: null,
        roster_positions: dynasty && i < 2 ? ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'SUPER_FLEX', 'BN', 'BN'] : ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'BN', 'BN'],
        scoring_settings: { rec: i % 2 ? 0.5 : 1, pass_td: 4 }, settings: { type: dynasty ? 2 : 0, num_teams: TEAMS },
      },
      rosters: Array.from({ length: TEAMS }, (_, t) => ({
        roster_id: t + 1, owner_id: t === 0 ? USER : String(800000000000000000 + i * 100 + t),
        players: free.splice(0, SIZE), starters: [], reserve: [], taxi: [], settings: { wins: 0, losses: 0 },
      })),
      picks: dynasty ? [] : null,
    });
  }
  return w;
}
const fmtOf = (l) => (l.dynasty ? 'dyn' : 'red');
const sortedPlayers = (x) => [...x].sort();

function mutate(w, r, { moves = 3, injuries = 25, prices = true } = {}) {
  for (const l of w.leagues) {
    if (!l.listed || !l.rosters.some((t) => t.players.length)) continue;
    const all = new Set(l.rosters.flatMap((t) => t.players));
    for (let m = 0; m < moves; m++) {
      const t = r.pick(l.rosters), out = r.pick(t.players);
      let inn; do { inn = `p${r.int(POOL)}`; } while (all.has(inn));
      all.delete(out); all.add(inn);
      t.players = t.players.map((p) => (p === out ? inn : p));
    }
    for (const t of l.rosters) {
      t.starters = t.players.slice(0, 9);
      t.reserve = t.players.filter((p) => w.injuries[p][1] === 'IR' || w.injuries[p][1] === 'Out').slice(0, 2);
      t.taxi = l.dynasty ? t.players.slice(-2) : [];
      t.settings = { wins: Math.min(14, Math.floor(w.day / 20)), losses: w.day % 3 };
    }
    if (l.dynasty && r() < 0.05) l.picks.push({ season: '2028', round: 1 + r.int(4), roster_id: 1 + r.int(TEAMS), previous_owner_id: 1 + r.int(TEAMS), owner_id: 1 + r.int(TEAMS) });
  }
  for (let k = 0; k < injuries; k++) { const p = `p${r.int(POOL)}`; w.injuries[p] = [w.injuries[p][0], INJURY[r.int(INJURY.length)]]; }
  if (prices) for (const f of Object.keys(w.prices)) w.prices[f] = w.prices[f].map(([id, v, rv]) => [id, Math.max(50, v + r.int(61) - 30), Math.max(50, rv + r.int(41) - 20)]);
}

// What the fake Sleeper answers right now, for the faults of this run.
function server(w, faults) {
  const flaky = new Set(faults.filter((f) => f.kind === 'flaky').map((f) => f.what));
  const seen = new Map();
  const list = (year) => w.leagues.filter((l) => l.listed && l.season === String(year)).map((l) => ({ ...l.rules, league_id: l.id, season: l.season, previous_league_id: l.previous }));
  const has = (kind, what) => faults.some((f) => f.kind === kind && f.what === what);
  return async (url) => {
    const u = new URL(url), path = u.pathname.replace(/^\/v1/, '') + u.search;
    const res = (body) => ({ ok: true, status: 200, json: async () => body });
    const bad = { ok: false, status: 500, json: async () => { throw new Error('no body'); } };
    if (flaky.has(path) && !seen.get(path)) { seen.set(path, 1); return bad; }        // fails once, the retry succeeds
    if (u.hostname.includes('fantasycalc')) {
      const q = u.search, f = q.includes('isDynasty=true') ? 'dyn' : 'red';
      if (has('prices', f)) return bad;
      return res(w.prices[f].map(([id, value, redraftValue]) => ({ player: { sleeperId: id }, value, redraftValue })));
    }
    if (path === '/state/nfl') {
      if (has('state', 'empty')) return res({});
      return res({ season: w.season, league_season: w.season, league_create_season: w.createSeason, week: 8, display_week: 8 });
    }
    let m = path.match(/^\/user\/\d+\/leagues\/nfl\/(\d+)$/);
    if (m) return has('list', 'all') ? bad : res(list(m[1]));
    if (path === '/players/nfl') {
      if (has('players', 'down')) return bad;
      if (has('players', 'tiny')) return res({ p1: { team: 'AAA' } });
      return res(Object.fromEntries(Object.entries(w.injuries).map(([id, [status, inj]]) => [id, { team: 'AAA', status, injury_status: inj, injury_body_part: inj ? 'Knee' : null }])));
    }
    m = path.match(/^\/league\/(\d+)\/(rosters|traded_picks)$/);
    if (m) {
      const l = w.leagues.find((x) => x.id === m[1]);
      if (!l) return bad;
      if (m[2] === 'traded_picks') return has('picks', l.id) ? bad : res(l.picks ?? []);
      if (has('rosters500', l.id)) return bad;
      if (has('rosters-object', l.id)) return res({ error: 'rate limited' });
      if (has('rosters-null-entry', l.id)) return res([null, ...l.rosters.slice(1)]);
      if (has('rosters-string-players', l.id)) return res(l.rosters.map((t, i) => (i === 0 ? { ...t, players: 'p1,p2,p3' } : t)));
      if (has('rosters-short', l.id)) return res(l.rosters.slice(0, TEAMS - 1));
      if (has('rosters-garbage', l.id)) return { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected end of JSON input'); } };
      return res(l.rosters);
    }
    return bad;
  };
}

// ---- the year ------------------------------------------------------------------------------------------------------------------
// Returns { dir, truth, faults, runs, days, ... }. truth[day] = { runs, parts: { '<file path>': { status: 'exact'|'stale', value } } } for every day with a run.
export async function simulateYear({ dir, seed = 20270901, days = 365, start = '2027-09-01' } = {}) {
  const r = rng(seed), world = buildWorld(rng(seed ^ 0x5eed)), t0 = Date.parse(`${start}T00:00:00Z`);
  mkdirSync(dir, { recursive: true });
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 'history job', GIT_AUTHOR_EMAIL: 'history@localhost', GIT_COMMITTER_NAME: 'history job', GIT_COMMITTER_EMAIL: 'history@localhost' };
  const git = (...a) => spawnSync('git', ['-C', dir, ...a], { env, encoding: 'utf8' });
  git('init', '-q', '-b', 'history');
  const tracked = world.leagues.map((l) => l.id);
  writeFileSync(join(dir, 'history-config.json'), JSON.stringify({ leagues: tracked, prices: true }));
  git('add', 'history-config.json');
  spawnSync('git', ['-C', dir, 'commit', '-q', '-m', 'config'], { env: { ...env, GIT_AUTHOR_DATE: `${start}T00:00:00Z`, GIT_COMMITTER_DATE: `${start}T00:00:00Z` } });

  // The plan, drawn up front from the seed.
  const specials = new Map();           // day -> [what]
  const plan = (day, what) => specials.set(day, [...(specials.get(day) || []), what]);
  const outages = [[22, 3], [88, 6], [141, 1], [205, 2], [262, 4], [320, 5]];   // [first day, length]
  const outageDays = new Set(outages.flatMap(([d, n]) => Array.from({ length: n }, (_, i) => d + i)));
  const free = (d) => d >= 1 && d < days - 1 && ![d - 1, d, d + 1].some((x) => outageDays.has(x) || specials.has(x));
  const pickDay = () => { for (let i = 0; i < 5000; i++) { const d = 1 + r.int(days - 2); if (free(d)) return d; } throw new Error('the year is too short for the planned faults'); };
  for (const what of ['rosters500', 'rosters500', 'rosters-object', 'rosters-null-entry', 'rosters-string-players', 'rosters-short', 'rosters-garbage', 'picks', 'players-down', 'players-tiny', 'prices', 'list', 'state']) plan(pickDay(), what);
  for (let i = 0; i < 12; i++) plan(pickDay(), 'duplicate');
  for (let i = 0; i < 6; i++) plan(pickDay(), 'flaky');
  const unchanged = pickDay(); plan(unchanged, 'unchanged');
  const skewDays = [pickDay(), pickDay(), pickDay()]; plan(skewDays[0], 'skew+late'); plan(skewDays[1], 'skew-early'); plan(skewDays[2], 'skew-back');
  const killedDay = pickDay(); plan(killedDay, 'killed');
  const killedDay2 = pickDay(); plan(killedDay2, 'killed-before-rename');
  const deleteDay = 100, createDay = 150, renewDyn = 175, renewRed = 190;

  const truth = {}, faults = [], runs = [];
  let leftReports = 0;
  const lastGood = {};                    // path -> last exact value
  const inList = (l) => l.listed && !world.leagues.some((x) => x.previous === l.id && x.listed);
  const config = () => JSON.parse(readFileSync(join(dir, 'history-config.json'), 'utf8'));

  for (let d = 0; d < days; d++) {
    const dayMs = t0 + d * DAY, what = specials.get(d) || [];
    world.day = d;
    // Events of the world, independent of whether a run happens.
    if (d === deleteDay) { const l = world.leagues[2]; l.listed = false; l.deletedOn = d; }
    if (d === createDay) world.createSeason = '2028';
    const renew = (idx, players) => {
      const old = world.leagues[idx], id = String(7720001 + idx * 13);
      world.leagues.push({
        idx: world.leagues.length, id, season: '2028', previous: old.id, dynasty: old.dynasty, listed: true, deletedOn: null,
        rules: { ...old.rules, league_id: id, season: '2028', status: 'pre_draft', previous_league_id: old.id },
        rosters: old.rosters.map((t) => ({ ...t, players: players ? [...t.players] : [], starters: [], reserve: [], taxi: [] })), picks: old.dynasty ? [] : null,
      });
    };
    if (d === renewDyn) renew(0, true);
    if (d === renewRed) renew(3, false);
    if (d === renewRed + 25) for (const t of world.leagues.at(-1).rosters) t.players = Array.from({ length: SIZE }, () => `p${r.int(POOL)}`).filter((p, i, a) => a.indexOf(p) === i);
    if (!what.includes('unchanged')) mutate(world, r);
    if (outageDays.has(d)) { faults.push({ day: dayStr(dayMs), kind: 'outage' }); continue; }

    const runCount = what.includes('duplicate') ? 2 : 1;
    for (let k = 0; k < runCount; k++) {
      const f = [];
      const add = (kind, what2) => f.push({ kind, what: what2 });
      const league = (i) => world.leagues.find((l) => l.idx === i)?.id;
      for (const x of what) {
        if (x === 'rosters500') add('rosters500', league(r.int(2)));
        else if (x.startsWith('rosters-')) add(x, league(r.int(2)));
        else if (x === 'picks') add('picks', league(0));
        else if (x === 'players-down') add('players', 'down');
        else if (x === 'players-tiny') add('players', 'tiny');
        else if (x === 'prices') add('prices', 'dyn');
        else if (x === 'list') add('list', 'all');
        else if (x === 'state') add('state', 'empty');
        else if (x === 'flaky') add('flaky', '/players/nfl');
      }
      // Faults that only exist for a league that is in the list that day.
      const faulty = f.filter((x) => x.kind !== 'flaky').filter((x) => {
        const l = world.leagues.find((y) => y.id === x.what);
        return !l || inList(l) || ['players', 'prices', 'list', 'state'].includes(x.kind);
      });
      // The time of the run: 10:41 UTC plus GitHub's delay; the special days run around midnight with a wrong clock.
      let real = dayMs + (10 * 60 + 41) * 60e3 + r.int(40) * 60e3, clock = real;
      if (what.includes('skew+late')) { real = dayMs + (23 * 60 + 52) * 60e3; clock = real + 15 * 60e3; faults.push({ day: dayStr(clock), kind: 'clock', realDay: dayStr(real) }); }
      if (what.includes('skew-early')) { real = dayMs + (0 * 60 + 6) * 60e3 + DAY; clock = real - 20 * 60e3; faults.push({ day: dayStr(clock), kind: 'clock', realDay: dayStr(real) }); }
      if (what.includes('skew-back')) { clock = real - 3 * 3600e3; faults.push({ day: dayStr(clock), kind: 'clock', realDay: dayStr(real) }); }
      if (k === 1) {                                         // the second run of the day: later, and the world moved a little in between
        real += 6 * 3600e3; clock = real; mutate(world, r, { moves: 1, injuries: 3, prices: false });
        faults.push({ day: dayStr(clock), kind: 'duplicate' });
      }
      const label = dayStr(clock);
      const killedRun = what.includes('killed') || what.includes('killed-before-rename');
      if (world.leagues[2].deletedOn !== null && !faulty.some((x) => x.kind === 'list' || x.kind === 'state') && !killedRun && leftReports < 3) { leftReports++; faults.push({ day: label, kind: 'failed', what: 'left' }); }
      for (const x of faulty) faults.push({ day: label, kind: 'failed', what: x.kind === 'players' ? `players:${x.what}` : x.kind, league: x.what });

      // Expectation, from the generator's own knowledge (not from the archive).
      const wholeFail = faulty.some((x) => x.kind === 'list' || x.kind === 'state');
      const collected = world.leagues.filter(inList);
      const rosterBroken = (l) => faulty.some((x) => x.what === l.id && x.kind.startsWith('rosters'));
      const anyRosterBroken = collected.some(rosterBroken);
      const parts = {};
      const part = (path, ok, value) => { parts[path] = { fresh: !wholeFail && ok, value: structuredClone(value) }; };
      for (const l of world.leagues) {
        const here = collected.includes(l);
        const base = `history/${l.id}`;
        part(`${base}/rules.json`, here, rulesOf(l));
        part(`${base}/rosters.json`, here && !rosterBroken(l), rostersOf(l));
        if (l.dynasty) part(`${base}/traded-picks.json`, here && !faulty.some((x) => x.kind === 'picks' && x.what === l.id), l.picks);
      }
      const rostered = new Set(collected.flatMap((l) => l.rosters.flatMap((t) => t.players)));
      const playersOk = !anyRosterBroken && !faulty.some((x) => x.kind === 'players') && rostered.size > 0;
      part('history/players-status.json', playersOk, [...rostered].sort().map((id) => [id, 'AAA', world.injuries[id][0], world.injuries[id][1], world.injuries[id][1] ? 'Knee' : null]));
      const fileOf = (l) => valueQuery(l.rules).replace(/[=&]/g, '-'), live = new Set(collected.map(fileOf));
      for (const file of new Set(world.leagues.map(fileOf))) {
        const fm = world.leagues.find((l) => fileOf(l) === file);
        part(`history/prices/${file}.json`, live.has(file) && !(faulty.some((x) => x.kind === 'prices') && fm.dynasty), world.prices[fmtOf(fm)].map(([id, v, rv]) => [id, v, rv]).sort((a, b) => a[0].localeCompare(b[0])));
      }

      // Run the real job against the fake world.
      const fetch = server(world, [...faulty, ...f.filter((x) => x.kind === 'flaky')]);
      const killed = what.includes('killed') || what.includes('killed-before-rename');
      const before = killed ? snapshotFiles(dir) : null;
      const res = await runJob(dir, USER, { fetch, pause: 0, now: () => new Date(clock), config: config(), durable: false });
      runs.push({ label, real: new Date(real).toISOString(), failed: res.failed.length });
      if (killed && k === 0) {
        // The run died partway: some files written, one of them cut short (or a *.part never renamed), status.json not written.
        killRun(dir, before, what.includes('killed') ? 'truncate' : 'part');
        faults.push({ day: dayStr(real), kind: 'killed' });
        // The workflow's Save step still commits (if: always()).
        commit(dir, env, real);
        continue;
      }
      commit(dir, env, real);
      // Record the truth for this label day. A later run of the same day overrides the part only if it read it fresh.
      const t = truth[label] ||= { runs: 0, parts: {} };
      t.runs++;
      for (const [path, p] of Object.entries(parts)) {
        if (p.fresh) { t.parts[path] = { status: 'exact', value: p.value }; lastGood[path] = p.value; }
        else if (!t.parts[path] || t.parts[path].status !== 'exact') t.parts[path] = { status: 'stale', value: lastGood[path] ?? null };
      }
    }
  }
  // A killed run is not a run: its day has no status.json commit. Remove it from the truth when it was the only run of that day.
  return { dir, truth, faults, runs, days, start, outageDays: [...outageDays].map((x) => dayStr(t0 + x * DAY)), unchanged: dayStr(t0 + unchanged * DAY), env };
}

const rulesOf = (l) => ({ roster_positions: l.rules.roster_positions, scoring_settings: l.rules.scoring_settings, settings: l.rules.settings, total_rosters: l.rules.total_rosters, status: l.rules.status, season: l.season, previous_league_id: l.previous ?? null });
const rostersOf = (l) => l.rosters.map((t) => ({ roster_id: t.roster_id, owner_id: t.owner_id, players: sortedPlayers(t.players), starters: t.starters, reserve: t.reserve, taxi: t.taxi, settings: t.settings }));

// history.yml's "Save" step, in JavaScript: add, skip when nothing changed, commit.
function commit(dir, env, realMs) {
  const git = (...a) => spawnSync('git', ['-C', dir, ...a], { env, encoding: 'utf8' });
  git('add', '-A', 'history', 'status.json');
  if (git('diff', '--cached', '--quiet').status === 0) return false;
  const date = easternIso(realMs + 60e3);
  spawnSync('git', ['-C', dir, 'commit', '-q', '-m', `History ${dayStr(realMs)}`], { env: { ...env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
  return true;
}

function snapshotFiles(dir) {
  const out = {};
  const walk = (d) => { for (const n of readdirSync(d)) { if (n === '.git') continue; const f = join(d, n); statSync(f).isDirectory() ? walk(f) : (out[f] = readFileSync(f)); } };
  walk(dir);
  return out;
}
// Put the folder into the state a killed run leaves behind.
function killRun(dir, before, how) {
  const now = snapshotFiles(dir);
  const changed = Object.keys(now).filter((f) => f.includes('/history/') && (!before[f] || !before[f].equals(now[f]))).sort();
  const statusFile = join(dir, 'status.json');
  if (before[statusFile]) writeFileSync(statusFile, before[statusFile]); else rmSync(statusFile, { force: true });
  rmSync(`${statusFile}.part`, { force: true });
  if (how === 'truncate') { const f = changed.find((x) => x.endsWith('rosters.json')); if (f) writeFileSync(f, now[f].subarray(0, Math.floor(now[f].length / 2))); }
  else { const f = changed.find((x) => x.endsWith('rosters.json')); if (f) { writeFileSync(`${f}.part`, now[f].subarray(0, Math.floor(now[f].length / 3))); if (before[f]) writeFileSync(f, before[f]); else rmSync(f); } }
  // Files after the kill point were never written: put the older copy back for the later half.
  for (const f of changed.slice(Math.ceil(changed.length / 2))) { if (f.endsWith('rosters.json')) continue; if (before[f]) writeFileSync(f, before[f]); else rmSync(f, { force: true }); }
}

// ---- verification ------------------------------------------------------------------------------------------------------------------
export function fingerprint(dir) {
  const h = createHash('sha256');
  const files = [];
  const walk = (d) => { for (const n of readdirSync(d).sort()) { if (n === '.git') continue; const f = join(d, n); statSync(f).isDirectory() ? walk(f) : files.push(f); } };
  walk(dir);
  for (const f of files) h.update(f.slice(dir.length)).update('\0').update(readFileSync(f)).update('\0');
  return { files: files.length, sha256: h.digest('hex') };
}

export function restoreRoundTrip(dir, tmp) {
  const git = (d, ...a) => execFileSync('git', ['-C', d, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const bundle = join(tmp, 'history.bundle'), back = join(tmp, 'restored');
  const dirty = git(dir, 'status', '--porcelain').trim();
  const before = { fp: fingerprint(dir), head: git(dir, 'rev-parse', 'HEAD').trim(), commits: Number(git(dir, 'rev-list', '--count', '--all')), trees: git(dir, 'log', '--all', '--format=%H %T %cI').trim() };
  git(dir, 'bundle', 'create', bundle, '--all');
  git(dir, 'bundle', 'verify', bundle);
  const bundleBytes = statSync(bundle).size;
  rmSync(dir, { recursive: true, force: true });                                       // the wipe
  execFileSync('git', ['clone', '-q', '-b', 'history', bundle, back], { env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' } });
  const after = { fp: fingerprint(back), head: git(back, 'rev-parse', 'HEAD').trim(), commits: Number(git(back, 'rev-list', '--count', '--all')), trees: git(back, 'log', '--all', '--format=%H %T %cI').trim() };
  const fsck = spawnSync('git', ['-C', back, 'fsck', '--strict'], { encoding: 'utf8' });
  return { clean: dirty === "", byteIdentical: before.fp.sha256 === after.fp.sha256 && before.fp.files === after.fp.files, sameHistory: before.head === after.head && before.trees === after.trees, commits: after.commits, files: after.fp.files, fsckOk: fsck.status === 0, bundleBytes, back };
}

// Every day of the year, every part: archive answer against the generator's truth.
export function verifyAsOf(dir, sim) {
  const index = runIndex(dir);
  const paths = new Set(); for (const t of Object.values(sim.truth)) for (const p of Object.keys(t.parts)) paths.add(p);
  const t0 = Date.parse(`${sim.start}T00:00:00Z`);
  const tally = { exact: 0, stale: 0, gap: 0, none: 0, wrong: [], silent: [] };
  const runDays = new Set(index.filter((x) => x.day).map((x) => x.day));
  const leagueDays = {};
  const questions = [];
  for (let d = 0; d < sim.days + 1; d++) for (const path of paths) { questions.push([path, dayStr(t0 + d * DAY)]); }
  const answers = asOfMany(dir, questions, { index, savedAt: false });
  let qi = 0;
  for (let d = 0; d < sim.days + 1; d++) {
    const day = dayStr(t0 + d * DAY), t = sim.truth[day];
    for (const path of paths) {
      const got = answers[qi++];
      const want = t ? (t.parts[path] ?? { status: 'none', value: null }) : { status: 'gap', value: null };
      // The league has no file before its first collection: truth has no entry yet, or the last good value only after.
      let expect = want;
      if (t && !t.parts[path]) expect = { status: got.status === 'stale' || got.status === 'exact' ? 'unexpected' : got.status, value: null };
      if (!t && runDays.has(day)) tally.wrong.push({ day, path, got: 'a run exists but truth has none (killed run counted as a run?)' });
      tally[got.status] = (tally[got.status] || 0) + 1;
      if (got.status !== expect.status && !(expect.status === 'none' && got.status === 'none')) tally.wrong.push({ day, path, want: expect.status, got: got.status, reason: got.reason });
      else if (expect.status === 'exact' || expect.status === 'stale') {
        if (JSON.stringify(strip(got.value)) !== JSON.stringify(strip(expect.value))) tally.wrong.push({ day, path, want: 'content differs', got: got.status });
      }
      if (got.status === 'gap' && got.value !== null) tally.silent.push({ day, path });
      leagueDays[path] = (leagueDays[path] || 0) + 1;
    }
  }
  return tally;
}
// The file keeps entries in the saved shape; the truth keeps the generator's. Compare the fields the archive promises.
const canon = (x) => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x);
function strip(v) {
  return canon(strip0(v));
}
function strip0(v) {
  if (!Array.isArray(v) || !v.length || !v[0] || typeof v[0] !== 'object' || !('roster_id' in v[0])) return v;
  return v.map((t) => ({ roster_id: t.roster_id, owner_id: t.owner_id, players: [...(t.players || [])].sort(), starters: t.starters, reserve: t.reserve || [], taxi: t.taxi || [] }));
}

// check.mjs --audit against the faults the generator injected.
export function verifyCheck(dir, sim) {
  const found = audit(dir).filter((f) => f.severity === 'error');
  const has = (kind, day) => found.some((f) => f.kind === kind && (day == null || f.day === day));
  const missed = [];
  for (const day of sim.outageDays) if (!found.some((f) => f.kind === 'gap' && f.detail.includes(day) || (f.kind === 'gap' && inRange(f.detail, day)))) missed.push({ kind: 'outage', day });
  for (const f of sim.faults) {
    if (f.kind === 'failed' && !has('failed', f.day)) missed.push(f);
    if (f.kind === 'clock' && !has('clock', f.day)) missed.push(f);
    if (f.kind === 'killed' && !has('killed', f.day)) missed.push(f);
  }
  // The deleted league is reported for three runs, then counted as left.
  const left = found.filter((f) => f.kind === 'failed' && /in no list of Sleeper any more/.test(f.detail)).length;
  const dups = audit(dir).filter((f) => f.kind === 'duplicate').map((f) => f.day);
  for (const f of sim.faults.filter((x) => x.kind === 'duplicate')) if (!dups.includes(f.day)) missed.push(f);
  return { findings: found.length, byKind: found.reduce((a, f) => ({ ...a, [f.kind]: (a[f.kind] || 0) + 1 }), {}), missed, leftReports: left, duplicatesNoted: dups.length };
}
const inRange = (detail, day) => { const m = detail.match(/\((\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})\)/); return !!m && m[1] <= day && day <= m[2]; };

export function storage(dir) {
  execFileSync('git', ['-C', dir, 'gc', '-q', '--aggressive', '--prune=now'], { env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' } });
  const size = (d) => { let n = 0; for (const x of readdirSync(d)) { const f = join(d, x); n += statSync(f).isDirectory() ? size(f) : statSync(f).size; } return n; };
  const current = size(join(dir, 'history')) + (existsSync(join(dir, 'status.json')) ? statSync(join(dir, 'status.json')).size : 0);
  return { gitBytes: size(join(dir, '.git')), currentBytes: current };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const dir = process.argv[2] || join(mkdtempSync(join(tmpdir(), 'ffcc-year-')), 'archive');
  const seed = Number(process.argv[3]) || 20270901;
  const t = Date.now();
  const sim = await simulateYear({ dir, seed });
  const a = verifyAsOf(dir, sim), c = verifyCheck(dir, sim), s = storage(dir);
  const rr = restoreRoundTrip(dir, join(dir, '..'));
  console.log(JSON.stringify({ seconds: Math.round((Date.now() - t) / 1000), runs: sim.runs.length, asOf: { exact: a.exact, stale: a.stale, gap: a.gap, none: a.none, wrong: a.wrong.length, silent: a.silent.length }, check: { findings: c.findings, missed: c.missed.length, byKind: c.byKind }, restore: rr, storage: s }, null, 1));
}
