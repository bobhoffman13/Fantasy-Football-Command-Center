// Builds the synthetic data the browser smoke test serves instead of the live APIs.
//
//   node test/smoke/make-fixtures.mjs <players.json from https://api.sleeper.app/v1/players/nfl>
//
// Real NFL players (public data, trimmed to the fields the app reads); everything about
// leagues, teams and people is made up, so nothing private is ever committed.
// Deterministic: same players file in, same fixtures out. Re-run only when the app starts
// reading a field the fixtures lack.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const src = process.argv[2];
if (!src) { console.error('usage: node test/smoke/make-fixtures.mjs <players.json>'); process.exit(2); }
const all = JSON.parse(readFileSync(src, 'utf8'));

// --- deterministic randomness ---
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- players: the fantasy-relevant top of each position ---
const QUOTA = { QB: 40, RB: 80, WR: 110, TE: 40, K: 32 };
const KEEP = ['player_id', 'first_name', 'last_name', 'full_name', 'position', 'fantasy_positions', 'team',
  'injury_status', 'status', 'active', 'age', 'years_exp', 'search_rank', 'search_full_name',
  'search_first_name', 'search_last_name', 'depth_chart_order', 'depth_chart_position', 'number', 'metadata'];
const trim = (p) => Object.fromEntries(KEEP.filter((k) => k in p).map((k) => [k, k === 'metadata' ? { rookie_year: p.metadata?.rookie_year } : p[k]]));

const byPos = {};
for (const p of Object.values(all)) {
  if (!p || !p.active || !p.team || !(p.position in QUOTA)) continue;
  (byPos[p.position] ||= []).push(p);
}
const players = {};
const pool = [];
for (const [pos, n] of Object.entries(QUOTA)) {
  const list = (byPos[pos] || []).sort((a, b) => (a.search_rank ?? 1e9) - (b.search_rank ?? 1e9)).slice(0, n);
  for (const p of list) { players[p.player_id] = trim(p); pool.push(players[p.player_id]); }
}
// Team defenses: Sleeper keys them by team abbreviation.
const defs = Object.values(all).filter((p) => p && p.position === 'DEF' && p.active).sort((a, b) => a.player_id.localeCompare(b.player_id));
defs.forEach((p, i) => { players[p.player_id] = { ...trim(p), search_rank: 400 + i }; pool.push(players[p.player_id]); });

// Overall order used for rankings, values and drafting.
const overall = [...pool].sort((a, b) => (a.search_rank ?? 1e9) - (b.search_rank ?? 1e9));
const overallIndex = new Map(overall.map((p, i) => [p.player_id, i]));

// --- leagues ---
const ME = '900000000000000001';
const SEASON = '2026';
const WEEK = 15;
const LEAGUES = [
  {
    league_id: '1100000000000000001', name: 'Smoke Dynasty SF', total_rosters: 12, dynasty: true,
    roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'K', 'DEF', 'BN', 'BN', 'BN', 'BN', 'BN', 'BN', 'BN'],
    quotas: { QB: 3, RB: 5, WR: 6, TE: 2, K: 1, DEF: 1 },
    scoring: { rec: 0.5, bonus_rec_te: 0.5 }, playoff_week_start: 15, playoff_teams: 6, divisions: 0, seed: 11,
  },
  {
    league_id: '1100000000000000002', name: 'Smoke Redraft', total_rosters: 10, dynasty: false,
    roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF', 'BN', 'BN', 'BN', 'BN', 'BN', 'BN', 'BN'],
    quotas: { QB: 2, RB: 5, WR: 5, TE: 2, K: 1, DEF: 1 },
    scoring: { rec: 1 }, playoff_week_start: 16, playoff_teams: 4, divisions: 2, seed: 22,
  },
];

const files = {};
const put = (name, data) => { files[name] = data; };

put('state.json', { week: WEEK, season_type: 'regular', season: SEASON, leg: WEEK, league_season: SEASON,
  previous_season: '2025', season_start_date: '2026-09-09', display_week: WEEK, league_create_season: '2027', season_has_scores: true });
put('user.json', { user_id: ME, username: 'smoketest', display_name: 'Smoke Test', avatar: null });

const leagueObjs = [];
for (const L of LEAGUES) {
  const r = rng(L.seed);
  const n = L.total_rosters;
  const userIds = Array.from({ length: n }, (_, i) => (i === 0 ? ME : String(900000000000000001n + BigInt(i))));

  // Snake draft by overall order with positional quotas.
  const rosters = userIds.map(() => ({ players: [], need: { ...L.quotas } }));
  let pickOrder = 0;
  for (const p of overall) {
    if (rosters.every((t) => Object.values(t.need).every((v) => v === 0))) break;
    // find the next team (snake) that still needs this position
    for (let tries = 0; tries < n; tries++) {
      const round = Math.floor(pickOrder / n);
      const slot = pickOrder % n;
      const team = rosters[round % 2 === 0 ? slot : n - 1 - slot];
      pickOrder++;
      if (team.need[p.position] > 0) { team.need[p.position]--; team.players.push(p.player_id); break; }
    }
  }

  // Starters: best-ranked eligible player per slot.
  const FLEX = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'] };
  for (const t of rosters) {
    const avail = [...t.players].sort((a, b) => overallIndex.get(a) - overallIndex.get(b));
    t.starters = [];
    for (const slot of L.roster_positions.filter((s) => s !== 'BN')) {
      const ok = FLEX[slot] || [slot];
      const idx = avail.findIndex((id) => ok.includes(players[id].position));
      t.starters.push(idx >= 0 ? avail.splice(idx, 1)[0] : '0');
    }
  }

  // Schedule: round robin, weekly matchups through week 17.
  const weeks = {};
  const record = userIds.map(() => ({ w: 0, l: 0, t: 0, pf: 0, pa: 0 }));
  for (let wk = 1; wk <= 17; wk++) {
    const ids = Array.from({ length: n }, (_, i) => i);
    const fixed = ids.shift();
    const rot = (wk - 1) % (n - 1);
    const rest = [...ids.slice(rot), ...ids.slice(0, rot)];
    const order = [fixed, ...rest];
    const played = wk < WEEK; // weeks before the current one are final
    const partial = wk === WEEK;
    const out = [];
    for (let m = 0; m < n / 2; m++) {
      const a = order[m], b = order[n - 1 - m];
      const isPlayoff = wk >= L.playoff_week_start;
      for (const [ri, side] of [[a, 0], [b, 1]]) {
        const t = rosters[ri];
        const pts = played ? Math.round((85 + r() * 70) * 100) / 100 : partial ? Math.round(r() * 60 * 100) / 100 : 0;
        const per = t.starters.map(() => 0);
        let left = pts;
        per.forEach((_, i) => { const v = i === per.length - 1 ? left : Math.round(left * (0.08 + r() * 0.1) * 100) / 100; per[i] = v; left = Math.round((left - v) * 100) / 100; });
        out.push({
          roster_id: ri + 1,
          matchup_id: isPlayoff ? null : m + 1,
          points: pts,
          custom_points: null,
          starters: t.starters,
          starters_points: per,
          players: t.players,
          players_points: Object.fromEntries(t.players.map((id) => [id, t.starters.includes(id) ? per[t.starters.indexOf(id)] : 0])),
        });
        void side;
      }
      if (played) {
        const pa = out[out.length - 2].points, pb = out[out.length - 1].points;
        record[a].pf += pa; record[a].pa += pb; record[b].pf += pb; record[b].pa += pa;
        if (pa > pb) { record[a].w++; record[b].l++; } else if (pb > pa) { record[b].w++; record[a].l++; } else { record[a].t++; record[b].t++; }
      }
    }
    // Sleeper returns playoff weeks only for teams still alive; keep it simple: everyone listed.
    weeks[wk] = out;
  }

  const rosterObjs = rosters.map((t, i) => ({
    roster_id: i + 1,
    owner_id: userIds[i],
    co_owners: null,
    league_id: L.league_id,
    players: t.players,
    starters: t.starters,
    reserve: [],
    taxi: [],
    metadata: {},
    settings: {
      wins: record[i].w, losses: record[i].l, ties: record[i].t,
      fpts: Math.floor(record[i].pf), fpts_decimal: Math.round((record[i].pf % 1) * 100),
      fpts_against: Math.floor(record[i].pa), fpts_against_decimal: Math.round((record[i].pa % 1) * 100),
      waiver_position: i + 1, waiver_budget_used: 0, total_moves: 0,
      ...(L.divisions ? { division: (i % L.divisions) + 1 } : {}),
    },
  }));
  const users = userIds.map((id, i) => ({
    user_id: id,
    display_name: i === 0 ? 'Smoke Test' : `Manager ${i + 1}`,
    avatar: null,
    is_owner: i === 0 ? true : null,
    metadata: { team_name: i === 0 ? 'Smoke Signals' : `Team ${i + 1}` },
  }));

  const draftId = String(BigInt(L.league_id) + 500n);
  const league = {
    league_id: L.league_id,
    name: L.name,
    season: SEASON,
    season_type: 'regular',
    sport: 'nfl',
    status: 'in_season',
    total_rosters: n,
    roster_positions: L.roster_positions,
    scoring_settings: { pass_td: 4, pass_yd: 0.04, rush_yd: 0.1, rush_td: 6, rec_yd: 0.1, rec_td: 6, ...L.scoring },
    settings: {
      num_teams: n, playoff_week_start: L.playoff_week_start, playoff_teams: L.playoff_teams,
      type: L.dynasty ? 2 : 0, leg: WEEK, last_scored_leg: WEEK - 1, start_week: 1,
      waiver_type: 2, waiver_budget: 100, trade_deadline: 13, taxi_slots: L.dynasty ? 3 : 0,
      reserve_slots: 2, playoff_round_type: 0, playoff_seed_type: 0,
      divisions: L.divisions || undefined, league_average_match: 0,
    },
    metadata: L.divisions ? { division_1: 'East', division_2: 'West' } : {},
    previous_league_id: null,
    draft_id: draftId,
    avatar: null,
  };
  leagueObjs.push(league);

  const dir = `league-${L.league_id}`;
  put(`${dir}/rosters.json`, rosterObjs);
  put(`${dir}/users.json`, users);
  for (const [wk, m] of Object.entries(weeks)) put(`${dir}/matchups-${wk}.json`, m);
  put(`${dir}/transactions.json`, [{
    transaction_id: String(BigInt(L.league_id) + 900n), type: 'free_agent', status: 'complete', leg: WEEK,
    created: Date.UTC(2026, 11, 15), status_updated: Date.UTC(2026, 11, 15), roster_ids: [2], creator: userIds[1],
    adds: { [overall.find((p) => !rosters.some((t) => t.players.includes(p.player_id)) && p.position === 'WR').player_id]: 2 },
    drops: { [rosters[1].players[rosters[1].players.length - 1]]: 2 }, draft_picks: [], waiver_budget: [], settings: null,
  }]);
  put(`${dir}/drafts.json`, [{
    draft_id: draftId, league_id: L.league_id, season: SEASON, status: 'complete', type: 'snake', sport: 'nfl',
    settings: { teams: n, rounds: L.roster_positions.length }, draft_order: Object.fromEntries(userIds.map((id, i) => [id, i + 1])),
    start_time: Date.UTC(2026, 7, 25), metadata: { name: L.name },
  }]);
  put(`${dir}/traded_picks.json`, []);
}
put('leagues-2026.json', leagueObjs);
put('leagues-2027.json', []);
put('players.json', players);

// --- FantasyCalc consensus values (made up, ordered by overall rank) ---
put('fantasycalc.json', overall.filter((p) => p.position !== 'K' && p.position !== 'DEF').map((p, i) => ({
  player: { id: i + 1, name: p.full_name, sleeperId: p.player_id, position: p.position, maybeTeam: p.team },
  value: Math.max(100, Math.round(10000 * Math.exp(-i / 80))),
  overallRank: i + 1,
  positionRank: null,
  trend30Day: ((i * 37) % 200) - 100,
})).concat([['1st (Early)', 5200], ['1st (Mid)', 3500], ['1st', 3000], ['1st (Late)', 2800], ['2nd', 1700], ['3rd', 1100]].flatMap(([r, v]) => [2027, 2028, 2029] // pick rows: no Sleeper id
  .map((y, k) => ({ player: { id: 9000 + y * 10 + v % 7, name: `${y} ${r}`, sleeperId: null, position: 'PICK', maybeTeam: null }, value: Math.round(v * 0.85 ** k), overallRank: null, positionRank: null, trend30Day: 0 })))));

// --- rankings CSVs the test uploads like the owner would ---
const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
const nameOf = (p) => p.full_name || `${p.first_name} ${p.last_name}`;
const season = ['Rank,Player,Position,Team,Value,Lifetime Value']
  .concat(overall.map((p, i) => [i + 1, q(nameOf(p)), p.position, p.team, (300 - i * 0.7).toFixed(1), Math.max(1, Math.round(9000 * Math.exp(-i / 90)))].join(',')));
const proj = (p, i) => Math.max(1, Math.round((26 - i * 0.12 + (p.position === 'QB' ? 4 : 0)) * 10) / 10);
const header = 'Rank,"Full Name","Team Abbrev",Position,Week,Opponent,"Projected Points","Opponent Vs Position","Opponent Vs Position Rank","Implied Vegas Points","Snap Share","Last Week Points"';
const weeklyFor = (filter) => [header].concat(overall.filter(filter).map((p, i) =>
  [i + 1, q(nameOf(p)), p.team, p.position, WEEK, 'OPP', proj(p, i), 0, 16, 22.5, '-', '-'].join(',')));
const csv = {
  'rankings-season.csv': season.join('\n') + '\n',
  'weekly-flex.csv': weeklyFor((p) => ['RB', 'WR', 'TE'].includes(p.position)).join('\n') + '\n',
  'weekly-qb.csv': weeklyFor((p) => p.position === 'QB').join('\n') + '\n',
};

// --- the private data repo as the PC's downloader leaves it (manifest + files) ---
const { createHash } = await import('node:crypto');
const sha = (t) => createHash('sha256').update(t).digest('hex');
const repoFiles = {
  // Like the real kicker file: no Position column and an empty Week.
  'weekly/k.csv': ['Rank,"Full Name","Team Abbrev",Week,Opponent,"Projected Points"'].concat(overall.filter((p) => p.position === 'K')
    .map((p, i) => [i + 1, q(nameOf(p)), p.team, '', 'OPP', proj(p, i)].join(','))).join('\n') + '\n',
  'weekly/qb.csv': csv['weekly-qb.csv'],
  'dynasty/superflex-tep.csv': csv['rankings-season.csv'],
};
const manifest = { version: 1, updatedAt: '2026-12-17T12:00:00.000Z', files: Object.fromEntries(Object.entries(repoFiles).map(([path, text]) =>
  [path, { kind: path.split('/')[0], sha256: sha(text), rows: text.trim().split('\n').length - 1, savedAt: '2026-12-17T12:00:00.000Z' }])) };
for (const [path, text] of Object.entries(repoFiles)) csv[`datarepo/${path}`] = text;
csv['datarepo/manifest.json'] = JSON.stringify(manifest, null, 2) + '\n';

mkdirSync(OUT, { recursive: true });
for (const [name, data] of Object.entries(files)) {
  const path = join(OUT, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data) + '\n');
}
for (const [name, text] of Object.entries(csv)) { mkdirSync(dirname(join(OUT, name)), { recursive: true }); writeFileSync(join(OUT, name), text); }
console.log(`wrote ${Object.keys(files).length + Object.keys(csv).length} fixture files, ${Object.keys(players).length} players`);
