// Runs inside a copy of the repository (see real-leagues.sh). Whole real leagues from other projects' public test files through all 15 screens
// of the app in Chromium. The leagues, names and texts stay outside the repository (/tmp/ffcc-real); only counts are printed.
//   node real-leagues.mjs <name> <leagues.json> <players.csv> <folder with values-YEAR.csv> [part/parts]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { openLab, go, settle, LEAGUES, DYNASTY, SCREENS, screenText } from '../platform/browser/lab.mjs';

const [name, leaguesFile, playersFile, valuesDir, part = '0/1'] = process.argv.slice(2), [k, n] = part.split('/').map(Number);
const csv = (p) => {
  const rows = readFileSync(p, 'utf8').trim().split('\n').map((l) => { const o = []; let c = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(c); c = ''; } else c += ch; } return [...o, c]; }), h = rows.shift();
  return rows.map((r) => Object.fromEntries(h.map((x, i) => [x, r[i]])));
};
const players = {}, byFp = new Map();
for (const r of csv(playersFile)) if (r.sleeper_id && r.sleeper_id !== 'NA') {
  const pos = { PK: 'K' }[r.position] ?? r.position, [first, ...rest] = r.name.split(' '), last = rest.join(' '), plain = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
  players[r.sleeper_id] = { player_id: r.sleeper_id, first_name: first, last_name: last, full_name: r.name, position: pos, fantasy_positions: [pos], team: /^(FA|NA|)$/.test(r.team) ? null : r.team, injury_status: null, status: 'Active', active: true, age: r.age === 'NA' ? null : Math.floor(+r.age), years_exp: null, search_rank: 9999, search_full_name: plain(r.name), search_first_name: plain(first), search_last_name: plain(last) };
  if (r.fantasypros_id !== 'NA') byFp.set(r.fantasypros_id, r.sleeper_id);
}
for (const t of 'ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS'.split(' ')) players[t] = { player_id: t, first_name: t, last_name: 'Defense', position: 'DEF', fantasy_positions: ['DEF'], team: t, active: true }; // Sleeper sends no full_name for a defence
const ALL = JSON.stringify(players), values = {}, valuesOf = (y) => (values[y] ??= csv(`${valuesDir}/values-${y}.csv`).map((r) => ({ id: byFp.get(r.fp_id), name: r.player, pos: r.pos, team: players[byFp.get(r.fp_id)]?.team ?? 'FA', value: +r.value_2qb })).filter((r) => r.id).sort((a, b) => b.value - a.value));
let seed = 1; const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647, me = '900000000000000001';
const STATE = { week: 15, season_type: 'regular', season: '2026', leg: 15, league_season: '2026', previous_season: '2025', season_start_date: '2026-09-09', display_week: 15, league_create_season: '2027', season_has_scores: true };
const WHEN = { complete: { week: 18, leg: 18, display_week: 18, season_type: 'post' }, post_season: { week: 16, leg: 16, display_week: 16 }, in_season: {}, pre_draft: { week: 1, leg: 1, display_week: 1, season_type: 'pre' }, drafting: { week: 1, leg: 1, display_week: 1, season_type: 'pre' } };
const world = (w, i) => {
  seed = 1000 + i; const type = w.league.settings.type, id = LEAGUES[type === 2 ? 0 : 1], year = Math.max(2020, Math.min(2026, +w.league.season)), rosters = structuredClone(w.rosters), started = !['pre_draft', 'drafting'].includes(w.league.status);
  const mine = rosters.find((r) => r.owner_id && r.players?.length) ?? rosters[0], old = mine.owner_id; mine.owner_id = me;
  let users = structuredClone(w.users?.length ? w.users : rosters.filter((r) => r.owner_id).map((r) => ({ user_id: r.owner_id, display_name: `manager${r.roster_id}`, metadata: {} }))); for (const u of users) if (u.user_id === old) u.user_id = me; if (!users.some((u) => u.user_id === me)) users.push({ user_id: me, display_name: 'me', metadata: {} });
  for (const r of rosters) r.league_id = id;
  const league = { ...structuredClone(w.league), league_id: id, season: '2026', previous_league_id: null, draft_id: '1100000000000000501' }, starts = league.roster_positions.filter((s) => s !== 'BN').length;
  const matchups = (week) => (started && week < (STATE.week + (w.league.status === 'complete' ? 3 : 1)) ? rosters.map((r, j) => { const starters = (r.starters?.length ? r.starters : r.players ?? []).slice(0, starts), pts = Object.fromEntries((r.players ?? []).map((p) => [p, Math.round(random() * 250) / 10])); return { roster_id: r.roster_id, matchup_id: rosters.length % 2 && j === rosters.length - 1 ? null : Math.floor(((j + (week % 2 ? 0 : j % 2 ? 1 : -1) + rosters.length) % rosters.length) / 2) + 1, starters, starters_points: starters.map((p) => pts[p] ?? 0), players: r.players ?? [], players_points: pts, points: starters.reduce((s, p) => s + (pts[p] ?? 0), 0), custom_points: null }; }) : []);
  const draft = { draft_id: league.draft_id, league_id: id, season: '2026', status: w.league.status === 'pre_draft' ? 'pre_draft' : w.league.status === 'drafting' ? 'drafting' : 'complete', type: type === 2 ? 'linear' : 'snake', sport: 'nfl', settings: { teams: rosters.length, rounds: type === 2 ? 4 : league.roster_positions.length }, draft_order: null, start_time: 1787616000000, metadata: { name: league.name } };
  return { id, league, year, state: { ...STATE, ...(WHEN[w.league.status] ?? {}) }, parts: { rosters, users, drafts: [draft], traded_picks: w.traded ?? [], transactions: [] }, matchups };
};
const line = (a) => a.map((x) => (/[",]/.test(x) ? `"${x}"` : x)).join(',');
const files = (y) => { const v = valuesOf(y), flex = v.filter((p) => p.pos !== 'QB'), H = 'Rank,"Full Name","Team Abbrev",Position,Week,Opponent,"Projected Points","Opponent Vs Position","Opponent Vs Position Rank","Implied Vegas Points","Snap Share","Last Week Points"', week = (l) => [H, ...l.slice(0, 200).map((p, i) => line([String(i + 1), p.name, p.team, p.pos, '15', 'OPP', (26 - i * 0.1).toFixed(1), '0', '16', '22.5', '-', '-']))].join('\n'); return { season: ['Rank,Player,Position,Team,Value,Lifetime Value', ...v.map((p, i) => line([String(i + 1), p.name, p.pos, p.team, String(Math.max(1, 300 - i)), String(p.value)]))].join('\n'), flex: week(flex), qb: week(v.filter((p) => p.pos === 'QB')) }; };

const OUT = `/tmp/ffcc-real/${name}`; mkdirSync(OUT, { recursive: true });
const ODD = /.{0,40}(\bundefined\b|\bNaN\b|\[object|\bnull\b|\bInfinity\b).{0,30}/, BROKEN = /.{0,60}(went wrong|could not (?:load|open)|failed to|is not a function|cannot read).{0,80}/i;
const all = JSON.parse(readFileSync(leaguesFile, 'utf8')), out = { name, leagues: 0, visits: 0, findings: [] };
for (const [i, raw] of all.entries()) {
  if (i % n !== k || raw.league.roster_positions.includes('PG')) continue; // one league plays basketball
  const w = world(raw, i), lab = await openLab({ leagues: 2, players: ALL }), page = await lab.phone(), note = (screen, kind, what) => out.findings.push({ i, screen, kind, what: String(what).replace(/\s+/g, ' ').slice(0, 220) });
  lab.api.body = (p) => {
    const [, first, id, piece, week] = p.split('/');
    if (p === '/state/nfl') return JSON.stringify(w.state);
    if (/^\/user\/\d+\/leagues\/nfl\//.test(p)) return p.endsWith('/2026') ? JSON.stringify([w.league]) : '[]';
    if (first === 'league' && piece === 'matchups') return JSON.stringify(id === w.id ? w.matchups(+week) : []);
    if (first === 'league' && piece) return JSON.stringify(id === w.id ? (w.parts[piece] ?? []) : []);
    if (first === 'draft' && !piece) return JSON.stringify(w.parts.drafts[0]);
    if (p.startsWith('/fantasycalc')) return JSON.stringify(valuesOf(w.year).map((v, j) => ({ player: { id: j + 1, name: v.name, sleeperId: v.id, position: v.pos, maybeTeam: v.team }, value: v.value, overallRank: j + 1, positionRank: null, trend30Day: 0 })));
    return null;
  };
  try {
    const f = files(w.year); await page.goto(lab.base); await page.waitForSelector('.app-content .view');
    await page.evaluate(async ({ f, id, dynasty }) => {
      const store = await import('/js/store.js'), csv = await import('/js/lib/csv.js'); store.setSettings({ username: 'smoketest', userId: '900000000000000001', season: '2026' });
      const p = await store.addProfile({ name: 'My rankings', type: dynasty ? 'dynasty' : 'redraft', rows: csv.parseRankingsCsv(f.season).rows }); store.updateMap('leagueTypes', id, dynasty ? 'dynasty' : 'redraft'); store.updateMap('assignments', id, p.id);
      const set = await store.addWeeklySet({ name: 'Week', file: { label: 'RB/TE/WR', rows: csv.parseWeeklyRankingsCsv(f.flex).rows, week: 15 } }); await store.addWeeklyFile(set.id, { label: 'QB', rows: csv.parseWeeklyRankingsCsv(f.qb).rows, week: 15 });
    }, { f, id: w.id, dynasty: DYNASTY.has(w.id) });
    await page.reload(); await settle(page); out.leagues++;
    for (const s of SCREENS) {
      const before = lab.problems.length; await go(page, s, w.id); out.visits++;
      if (s === 'home' && (await page.locator('.lc-toggle').count())) { await page.locator('.lc-toggle').first().click(); await settle(page); }
      const text = await screenText(page); writeFileSync(`${OUT}/${String(i).padStart(3, '0')}--${s.replace('/', '-')}.txt`, text);
      for (const x of lab.problems.slice(before)) note(s, 'crash', x);
      if (text.trim().length < 25) note(s, 'empty', JSON.stringify(text));
      if (ODD.test(text)) note(s, 'odd word', text.match(ODD)[0]);
      if (BROKEN.test(text)) note(s, 'says it failed', text.match(BROKEN)[0]);
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) note(s, 'sideways', 'the page can be pushed sideways');
    }
  } catch (e) { note('-', 'stopped', e.message); }
  if (lab.api.unknown.length) note('-', 'unknown address', [...new Set(lab.api.unknown)].join(' '));
  await lab.close().catch(() => {});
}
writeFileSync(`${OUT}/findings-${k}.json`, JSON.stringify(out, null, 1));
const count = {}; for (const x of out.findings) count[`${x.kind}: ${x.screen}`] = (count[`${x.kind}: ${x.screen}`] ?? 0) + 1;
console.log(JSON.stringify({ name, part, leagues: out.leagues, visits: out.visits, findings: count }));
