// Independent checks of a-audit/combined/repairs.patch, written by the reviewer. Every player and league is invented.
// Each check runs the same situation against the untouched app (base) and the repaired app (fixed) and prints both answers.
//   FFCC_COPIES=/tmp/review3 node review/3/repairs-check.mjs [name]
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const root = process.env.FFCC_COPIES, only = process.argv[2];
if (!root) throw new Error('set FFCC_COPIES, see make-copies.sh');
const stored = new Map();
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, String(v)), removeItem: (k) => stored.delete(k), clear: () => stored.clear() };
export const disk = new Map(); let full = () => false;
globalThis.indexedDB = { open() { const req = {}; const db = { objectStoreNames: { contains: () => true }, close() {}, transaction() {
  const tx = { objectStore: () => ({
    put(v, k) { setTimeout(() => { if (full(k)) { tx.error = new Error('QuotaExceededError'); tx.onabort?.(); } else { disk.set(k, structuredClone(v)); tx.oncomplete?.(); } }); },
    get(k) { const r = {}; setTimeout(() => { r.result = disk.get(k); r.onsuccess?.(); }); return r; } }) }; return tx; } };
  setTimeout(() => { req.result = db; req.onsuccess?.(); }); return req; } };
const load = async (v) => { const m = (f) => import(pathToFileURL(join(root, v, 'js', f)).href);
  return { v, plan: await m('lib/actionplan.js'), lineup: await m('lib/lineup.js'), store: await m('store.js'), roll: await m('lib/rollover.js'), match: await m('lib/match.js'), sync: await m('rankingsync.js') }; };
const base = await load('base'), fixed = await load('fixed');
const P = (id, pos, rank, proj, more = {}) => ({ playerId: id, name: id.toUpperCase(), positions: Array.isArray(pos) ? pos : [pos], rank, startable: true, ...(proj == null ? {} : { weekly: { proj, rank: Math.round(300 - 5 * proj) } }), ...more });
const plan = (A, { slots, starters, players, weeklyWeek = 11, week = 11, display = week, settings = {}, others = [], ...more }) => A.plan.recommendActions({
  league: { roster_positions: slots, settings }, standings: [], myOwnerId: 'me', myRoster: { starters }, myPlayers: players, opponentPlayers: others, freeAgents: [],
  nflState: { season_type: 'regular', week, display_week: display },
  weekly: weeklyWeek == null ? null : { week: weeklyWeek, byPlayerId: new Map(players.concat(others).filter((p) => p.weekly).map((p) => [p.playerId, p.weekly])) }, ...more });
const lines = (r) => r.actions.map((a) => `${a.title} | ${a.detail}`);
const checks = {
  'tuesday: new weekly file, display_week still on last week': () => {
    const o = { slots: ['QB', 'RB', 'BN'], starters: ['qb1', 'rb1'], players: [P('qb1', 'QB', 5, 20), P('rb1', 'RB', 20, 6), P('rb2', 'RB', 30, 14)], weeklyWeek: 12, week: 12, display: 11 };
    return [base, fixed].map((A) => lines(plan(A, o)));
  },
  'only the quarterback file is loaded, a star receiver holds the Superflex slot': () => {
    const o = { slots: ['QB', 'RB', 'WR', 'SUPER_FLEX', 'BN'], starters: ['qb1', 'rb1', 'wr1', 'wr2'], players: [P('qb1', 'QB', 5, 21), P('rb1', 'RB', 8), P('wr1', 'WR', 1), P('wr2', 'WR', 3), P('qb3', 'QB', 160, 4.5)] };
    return [base, fixed].map((A) => lines(plan(A, o)));
  },
  'three starters cannot play and nobody can replace them': () => {
    const o = { slots: ['QB', 'RB', 'RB', 'WR', 'BN'], starters: ['qb1', 'rb1', 'rb2', 'wr1'], players: [P('qb1', 'QB', 5, 21), P('rb1', 'RB', 8), P('rb2', 'RB', 12), P('wr1', 'WR', 9)],
      others: [P('x1', 'RB', 7, 15), P('x2', 'WR', 6, 15)] };
    return [base, fixed].map((A) => lines(plan(A, o)));
  },
  'settings the owner removed this season come back once': () => {
    const s = { thresholds: { L26: 100 }, assignments: { L26: 'profile-old' }, commishFlags: { L26: true }, leagueTypes: { L26: 'dynasty', L27: 'dynasty' }, globalLeagueId: 'L27' }, leagues = [{ league_id: 'L27', previous_league_id: 'L26' }];
    const f = fixed.roll.inheritPatch(s, leagues); return ['nothing happens at launch', { thresholds: f.thresholds, assignments: f.assignments, commishFlags: f.commishFlags }];
  },
  'two stores, one flag: rankings that were not saved are reported, then forgotten': async () => {
    const out = [];
    for (const A of [base, fixed]) { disk.clear(); full = (k) => k === 'profiles'; const seen = [];
      const big = await soon(A.store.addProfile({ name: 'Big list', type: 'dynasty', rows: [{ name: 'A', rank: 1 }] })); if (big === 'never answers') { full = () => false; out.push('saving never answers (a defect the patch repairs)'); continue; } seen.push(['after the list that did not fit', A.store.getState().session.notSaved ?? null]);
      await A.store.addWeeklySet({ name: 'Week', file: { label: 'QB', rows: [{ name: 'B', rank: 1 }], week: 11 } }); seen.push(['after a small weekly file that did fit', A.store.getState().session.notSaved ?? null]);
      seen.push(['the big list is on the phone', disk.has('profiles')]); full = () => false; out.push(seen); }
    return out;
  },
  'rankings check without a connection, twice within a minute': async () => {
    const out = [];
    for (const A of [base, fixed]) { let calls = 0; globalThis.fetch = async () => { calls++; throw new TypeError('Failed to fetch'); };
      A.store.setSettings({ autoRankings: { ...A.store.getState().settings.autoRankings, repo: 'someone/data', lastCheck: 0 } }); A.sync.setToken('t');
      const r = [await A.sync.syncRankings(), await A.sync.syncRankings()]; out.push({ calls, answers: r.map((x) => [!!x.error, x.message]) }); }
    return out;
  },
  'nicknames in a file without teams': () => {
    const pairs = [['Mike', 'Michael'], ['Joe', 'Joseph'], ['Jake', 'Jacob'], ['Jimmy', 'James'], ['Tommy', 'Thomas'], ['Gabe', 'Gabriel'], ['Josh', 'Joshua']];
    return [base, fixed].map((A) => pairs.map(([a, b], i) => { const players = { 1: { full_name: `${b} Dunmarrow`, position: 'WR', fantasy_positions: ['WR'], team: 'KC', active: true } };
      const r = A.match.buildRankingLookup([{ name: `${a} Dunmarrow`, pos: 'WR', rank: 10 + i }], players); return `${a}/${b} ${r.byPlayerId.size ? 'found' : 'LOST'}`; }).join(', '));
  },
  'a backup with one empty field': async () => {
    const out = [];
    for (const A of [base, fixed]) { const b = A.store.exportBackup(); b.settings = { ...b.settings, forSale: null, username: 'kept' }; try { await A.store.importBackup(b); out.push('restored'); } catch (e) { out.push(e.message); } }
    return out;
  },
  // --- second look: aimed at what the corrected patch added (lineupWeek, coveredPositions, weeklyOrder, first-run rule, persist, repeated)
  'second look: a passer who may also play tight end, only the quarterback file is loaded': () => {
    const team = [P('qb1', 'QB', 5, 21), P('rb1', 'RB', 8), P('wr1', 'WR', 1), P('te1', 'TE', 4), P('duo', ['QB', 'TE'], 190, 6)].map((p) => (p.weekly ? { ...p, weekly: { ...p.weekly, pos: 'QB' } } : p));
    const slots = ['QB', 'RB', 'WR', 'TE', 'BN'], starters = ['qb1', 'rb1', 'wr1', 'te1'];
    return [base, fixed].map((A) => ({ 'on my bench': lines(plan(A, { slots, starters, players: team })), 'on the opponent\'s team': lines(plan(A, { slots, starters, players: team.slice(0, 4), others: [team[4]] })) }));
  },
  'second look: a starter who is ruled out at a position without a file': () => {
    const o = { slots: ['QB', 'RB', 'WR', 'BN'], starters: ['qb1', 'rb1', 'wr1'], players: [P('qb1', 'QB', 5, 21), P('rb1', 'RB', 8, 14), P('wr1', 'WR', 1, null, { startable: false, injuryStatus: 'Out' }), P('wr5', 'WR', 90)] };
    return [base, fixed].map((A) => ({ 'files for QB and RB loaded': lines(plan(A, o)), 'no weekly file at all': lines(plan(A, { ...o, weeklyWeek: null })) }));
  },
  'second look: one file of last week and one of this week in one set': async () => {
    const out = [], players = { 1: { full_name: 'Quill Dunmarrow', position: 'QB', fantasy_positions: ['QB'], team: 'KC', active: true }, 2: { full_name: 'Rook Dunmarrow', position: 'RB', fantasy_positions: ['RB'], team: 'KC', active: true } };
    for (const v of ['base', 'fixed']) { const A = v === 'base' ? base : fixed, m = await import(pathToFileURL(join(root, v, 'js/lib/players.js')).href); full = () => false;
      const set = await soon(A.store.addWeeklySet({ name: 'Mine', file: { label: 'RB/TE/WR', week: 11, rows: [{ name: 'Rook Dunmarrow', pos: 'RB', team: 'KC', proj: 15 }] } })); await A.store.addWeeklyFile(set.id, { label: 'QB', week: 12, rows: [{ name: 'Quill Dunmarrow', pos: 'QB', team: 'KC', proj: 20 }] });
      A.store.setSettings({ weeklyDefaultId: set.id }); const w = m.getWeeklyLookup('L1', players); await A.store.addWeeklyFile(set.id, { label: 'RB/TE/WR', week: 13, rows: [{ name: 'Rook Dunmarrow', pos: 'RB', team: 'KC', proj: 15 }] }); const w2 = m.getWeeklyLookup('L1', players);
      out.push({ 'flex of week 11, quarterbacks of week 12: the set counts as week': w.week, 'flex of week 13, quarterbacks of week 12: the set counts as week': w2.week }); }
    return out;
  },
  'second look: the key for the rankings has expired, one launch a day for two weeks': async () => {
    const out = [], real = Date.now;
    for (const A of [base, fixed]) { let day = 0, said = 0; Date.now = () => real() + day * 864e5; globalThis.fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
      A.store.setSettings({ autoRankings: { ...A.store.getState().settings.autoRankings, repo: 'someone/data', lastCheck: 0, lastResult: null } }); A.sync.setToken('t');
      let text = ''; for (; day < 14; day++) { const r = await A.sync.syncRankings(); if (r.error && !r.repeated) { said++; text = r.message; } } out.push(`${said} of 14 answers are marked for the owner's eyes: "${text}"`); }
    Date.now = real; return out;
  },
  'second look: the owner repaired one lost setting by hand before the update': () => {
    const s = { leagueTypes: { L26: 'dynasty', L27: 'dynasty' }, thresholds: { L26: 100 }, assignments: { L26: 'my-list' }, commishFlags: { L26: true }, tiebreakers: { L26: 'h2h' } }, leagues = [{ league_id: 'L27', previous_league_id: 'L26' }];
    const f = fixed.roll.inheritPatch(s, leagues); return ['all lost', Object.fromEntries(Object.keys(s).map((k) => [k, (f[k] || s[k]).L27 ?? 'still missing']))];
  },
  'second look: Home and the Lineup page name the same changes': () => {
    const SF = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX', 'BN'], D = { QB: 3, RB: 6, WR: 7, TE: 3 }; let seed = 7; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    return [base, fixed].map((A) => { seed = 7; let n = 0, other = 0, fewer = 0, ex = null; const order = (ps, now) => (A.lineup.weeklyOrder ? A.lineup.weeklyOrder({ byPlayerId: new Map() }, ps, now) : A.lineup.weeklyRankOf);
      for (let t = 0; t < 1500; t++) { let k = 0; const ps = Object.entries(D).flatMap(([pos, c]) => Array.from({ length: c }, () => P(`p${++k}`, pos, k, Math.round((3 + 17 * r()) * 10) / 10)));
        const past = ps.map((p) => ({ ...p, weekly: { ...p.weekly, proj: p.weekly.proj + 8 * (r() - 0.5) } })), now = A.lineup.optimizeLineup(past, SF, { rankOf: A.lineup.weeklyRankOf }).starters.map((s) => s.player?.playerId ?? '0');
        const best = A.lineup.optimizeLineup(ps, SF, { rankOf: order(ps, now) }).starters, ids = new Set(best.map((s) => s.player?.playerId)), cur = new Set(now), inn = best.map((s) => s.player).filter((p) => p && !cur.has(p.playerId)).sort((a, b) => a.weekly.rank - b.weekly.rank), sit = ps.filter((p) => cur.has(p.playerId) && !ids.has(p.playerId)).sort((a, b) => b.weekly.rank - a.weekly.rank);
        if (inn.length < 2 || inn.length > 4) continue; n++; const page = A.lineup.pairLineupChanges(inn, sit, { starters: best, current: now }).map((x) => `${x.inP.name}>${x.outP?.name}`), home = lines(plan(A, { slots: SF, starters: now, players: ps })).map((l) => l.match(/^Start (\S+) over (\S+)/)).filter(Boolean).map((m) => `${m[1]}>${m[2]}`);
        if (home.some((x) => !page.includes(x))) { other++; ex ??= { home, page }; } else if (home.length < page.length) { fewer++; ex ??= { home, page }; } }
      return { 'line-ups with 2 to 4 changes': n, 'Home names another pair': other, 'Home names fewer': fewer, example: ex }; });
  },
};
const soon = (p) => Promise.race([p, new Promise((ok) => setTimeout(() => ok('never answers'), 400))]);
for (const [name, f] of Object.entries(checks)) { if (only && !name.includes(only)) continue; const [b, x] = await f(); console.log(`\n## ${name}\n  base : ${JSON.stringify(b)}\n  fixed: ${JSON.stringify(x)}`); }
process.exit(0);
