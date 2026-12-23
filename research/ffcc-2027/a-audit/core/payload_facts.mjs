// REAL. What do Sleeper's answers actually look like? Reads payloads that other people saved as test fixtures in
// public GitHub repositories (raw files only) and keeps aggregated counts: no names, ids or league names are stored.
//   node research/ffcc-2027/a-audit/core/payload_facts.mjs        (needs the GitHub CLI for the search; about 2 minutes)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { newerSeason } from '../../../../js/lib/rollover.js';

const QUERIES = {
  players: ['"search_full_name" "fantasy_positions" "depth_chart_order" extension:json', '"fantasy_positions" "injury_status" "sportradar_id" "player_id" extension:json'],
  leagues: ['"roster_positions" "scoring_settings" "previous_league_id" extension:json', '"roster_positions" "league_average_match" "playoff_week_start" extension:json', '"SUPER_FLEX" "bonus_rec_te" "taxi_slots" extension:json', '"REC_FLEX" "roster_positions" "reserve_slots" extension:json', '"WRRB_FLEX" "roster_positions" "reserve_slots" extension:json'],
  state: ['"league_create_season" "display_week" "season_type" extension:json'],
  rosters: ['"starters" "reserve" "taxi" "owner_id" "fpts_decimal" extension:json'],
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const urls = new Set();
for (const qs of Object.values(QUERIES)) for (const q of qs) {
  try {
    const out = execFileSync('gh', ['api', '-X', 'GET', 'search/code', '-f', `q=${q}`, '-f', 'per_page=100', '--jq', '.items[].html_url'], { encoding: 'utf8', timeout: 40000, stdio: ['ignore', 'pipe', 'ignore'] });
    for (const u of out.split('\n').filter(Boolean)) if (!/bobhoffman13/i.test(u)) urls.add(u.replace('https://github.com/', 'https://raw.githubusercontent.com/').replace('/blob/', '/'));
  } catch { console.error('search failed:', q); }
  await sleep(7000); // GitHub allows ten code searches a minute
}
const players = new Map(), leagues = new Map(), states = [], rosters = []; let files = 0, playerFiles = 0;
const walk = (v, depth = 0) => {
  if (!v || typeof v !== 'object' || depth > 7) return;
  if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return; }
  if (Array.isArray(v.fantasy_positions) && v.player_id != null) players.set(JSON.stringify([v.player_id, Object.keys(v).length]), v);
  else if (Array.isArray(v.roster_positions) && v.scoring_settings && v.settings) { if (v.league_id != null) leagues.set(String(v.league_id), v); }
  else if (v.league_create_season != null && v.season_type) states.push(v);
  else if (Array.isArray(v.starters) && Array.isArray(v.players) && v.roster_id != null && 'owner_id' in v) rosters.push(v);
  else for (const x of Object.values(v)) walk(x, depth + 1);
};
for (const u of urls) {
  try { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) continue; const t = await r.text(); if (t.length > 3e7) continue; const n = players.size; walk(JSON.parse(t)); files++; if (players.size > n) playerFiles++; } catch { /* not JSON, or gone */ }
}
const count = (xs) => Object.fromEntries(Object.entries(xs.reduce((m, x) => ({ ...m, [x]: (m[x] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]));
const P = [...players.values()], L = [...leagues.values()].filter((l) => l.roster_positions.every((x) => typeof x === 'string'));
const at = (l, k) => Number(l.settings?.[k]), has = (l, s) => l.roster_positions.includes(s);
const flexBefore = (l, a, b) => l.roster_positions.indexOf(a) >= 0 && l.roster_positions.indexOf(a) < l.roster_positions.lastIndexOf(b);
// How well does Setup's guess from the league name agree with Sleeper's own league type?
const guess = (l) => (/(dynasty|keeper)/i.test(l.name || '') ? 'dynasty' : 'redraft');
const dyn = L.filter((l) => at(l, 'type') === 2), red = L.filter((l) => at(l, 'type') === 0), keep = L.filter((l) => at(l, 'type') === 1);
const READ = new Set(['rec', 'bonus_rec_te']);
const nonzero = (l, k) => Number(l.scoring_settings[k]) !== 0 && l.scoring_settings[k] != null;
const facts = {
  _meta: { label: 'REAL', script: 'payload_facts.mjs', readOn: new Date().toISOString().slice(0, 10), source: 'Sleeper API payloads saved as test fixtures in public GitHub repositories, read as raw files; aggregated counts only', filesRead: files, caveat: 'A convenience sample, not a random sample of Sleeper leagues, and some fixtures are trimmed or edited by their authors. Field names and value shapes are the point; prevalences are indicative.' },
  players: { files: playerFiles, objects: P.length, withAnyKeyContainingBye: P.filter((p) => Object.keys(p).some((k) => /bye/i.test(k))).length, moreThanOneFantasyPosition: P.filter((p) => p.fantasy_positions.length > 1).length, twoOffensivePositions: P.filter((p) => p.fantasy_positions.filter((x) => ['QB', 'RB', 'WR', 'TE'].includes(x)).length > 1).length, namesWithAccents: P.filter((p) => /[^\x00-\x7f]/.test(p.full_name || '')).length, injuryStatus: count(P.map((p) => String(p.injury_status))) },
  leagues: { distinct: L.length, irOrTaxiInsideRosterPositions: L.filter((l) => has(l, 'IR') || has(l, 'TAXI')).length, reserveSlotsInSettings: L.filter((l) => l.settings.reserve_slots != null).length, taxiSlotsAbove0: L.filter((l) => at(l, 'taxi_slots') > 0).length, slotTypes: count(L.flatMap((l) => [...new Set(l.roster_positions)])),
    superFlex: L.filter((l) => has(l, 'SUPER_FLEX')).length, superFlexListedBeforeFlex: L.filter((l) => flexBefore(l, 'SUPER_FLEX', 'FLEX')).length, narrowFlexWithFlex: L.filter((l) => has(l, 'FLEX') && (has(l, 'REC_FLEX') || has(l, 'WRRB_FLEX'))).length, narrowFlexListedBeforeFlex: L.filter((l) => flexBefore(l, 'REC_FLEX', 'FLEX') || flexBefore(l, 'WRRB_FLEX', 'FLEX')).length,
    medianGame: L.filter((l) => at(l, 'league_average_match') === 1).length, startWeekAfter1: L.filter((l) => at(l, 'start_week') > 1).length, divisions2plus: L.filter((l) => at(l, 'divisions') >= 2).length, oddNumberOfTeams: L.filter((l) => Number(l.total_rosters) % 2).length, playoffRoundType: count(L.map((l) => String(l.settings.playoff_round_type))), playoffTeams: count(L.map((l) => String(l.settings.playoff_teams))), previousLeagueId: count(L.map((l) => (l.previous_league_id == null ? 'null' : String(l.previous_league_id) === '0' ? '"0"' : 'an id'))) },
  leagueTypeGuess: { sleeperSaysDynasty: dyn.length, ofThoseNameGuessSaysRedraft: dyn.filter((l) => guess(l) === 'redraft').length, sleeperSaysRedraft: red.length, ofThoseNameGuessSaysDynasty: red.filter((l) => guess(l) === 'dynasty').length, sleeperSaysKeeper: keep.length, note: 'Many fixture names were changed by their authors, so read this as "names are not a reliable source", not as an error rate.' },
  scoring: { rec: count(L.map((l) => String(l.scoring_settings.rec ?? 'absent'))), passTd: count(L.map((l) => String(l.scoring_settings.pass_td ?? 'absent'))), tePremium: count(L.map((l) => String(l.scoring_settings.bonus_rec_te ?? 'absent'))),
    leaguesWithAnyRuleTheAppDoesNotRead: { firstDowns: L.filter((l) => ['rush_fd', 'rec_fd', 'pass_fd', 'bonus_fd_rb', 'bonus_fd_wr', 'bonus_fd_te', 'bonus_fd_qb'].some((k) => nonzero(l, k))).length, pointPerCarry: L.filter((l) => nonzero(l, 'rush_att')).length, receptionBonusForRbOrWr: L.filter((l) => ['bonus_rec_rb', 'bonus_rec_wr'].some((k) => nonzero(l, k))).length, yardageBonuses: L.filter((l) => Object.keys(l.scoring_settings).some((k) => /^bonus_(rush|rec|pass)_yd_/.test(k) && nonzero(l, k))).length, passingTdNot4: L.filter((l) => l.scoring_settings.pass_td != null && Number(l.scoring_settings.pass_td) !== 4).length } },
  rosters: { objects: rosters.length, withCoOwners: rosters.filter((r) => (r.co_owners || []).length).length, withAnEmptyStarterSlot: rosters.filter((r) => r.starters.some((x) => String(x) === '0')).length },
  nflState: { objects: states.length, seasonType: count(states.map((s) => s.season_type)), seasonsShownTogether: count(states.map((s) => `${s.season_type}: season ${s.season}, league_season ${s.league_season}, league_create_season ${s.league_create_season}, week ${s.week}, display_week ${s.display_week}`)), appWouldLookForNewSeason: states.filter((s) => newerSeason(s, s.season)).length },
};
void READ;
console.log(JSON.stringify(facts, null, 1));
writeFileSync(new URL('./results/sleeper_payload_facts.json', import.meta.url), JSON.stringify(facts, null, 1));
