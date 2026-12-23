// Five synthetic leagues in Sleeper's response shapes, plus a player database of realistic
// size. Every player, team and manager is invented (shared/js/fixtures.mjs). Used by the
// browser probes and by the unit reproductions; nothing here talks to a network.

import { makeUniverse, makeLeague } from '../../../shared/js/fixtures.mjs';
import { PRESETS, startingSlots } from '../../../shared/js/league.mjs';
import { optimalLineup } from '../../../shared/js/lineup.mjs';
import { rng, hashSeed } from '../../../shared/js/prng.mjs';

export const ME = 'u1';
export const PRESET_KEYS = ['dynastySfTep', 'dynastySfDeep', 'dynasty1QbTep', 'redraftHalf', 'redraftSf'];
export const leagueId = (i) => `11000000000000000${i + 1}`; // 18 digits, the prefix marks it as synthetic
export const DATA_REPO = 'example-owner/example-rankings-data';
export const TOKEN = 'synthetic-token';

const SYL = 'ka lo mi ren tas vor dun bel sha rok nim pel gra ost yul fen cor had jil wex'.split(' ');
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// One player in the shape and size of Sleeper's /players/nfl entries. The field list is the
// documented one plus the extra ids and metadata newer payloads carry; values are invented.
// `pad` tunes the size per object so a payload of a chosen size can be built.
function sleeperPlayer({ id, first, last, pos, team, age, exp, active = true, injury = null, depth = null, depthPos = null, rank = 9999999, pad = 0 }) {
  return {
    player_id: id, first_name: first, last_name: last, full_name: `${first} ${last}`,
    search_first_name: first.toLowerCase(), search_last_name: last.toLowerCase().replace(/[^a-z]/g, ''),
    search_full_name: `${first}${last}`.toLowerCase().replace(/[^a-z]/g, ''), search_rank: rank,
    hashtag: `#${first}${last.replace(/[^A-Za-z]/g, '')}-NFL-${team || 'FA'}-${(Number(id) || 1) % 99}`,
    sport: 'nfl', position: pos, fantasy_positions: [pos], team: team || null, team_abbr: null, number: (Number(id) || 1) % 99,
    status: active ? 'Active' : 'Inactive', active, age, years_exp: exp, injury_status: injury, injury_body_part: injury ? 'Knee' : null,
    injury_start_date: null, injury_notes: null, practice_participation: null, practice_description: null,
    depth_chart_order: depth, depth_chart_position: depthPos, height: '73', weight: '214', college: 'Example State', high_school: 'Example High (EX)',
    birth_date: '2000-01-01', birth_city: null, birth_state: null, birth_country: null, news_updated: 1765000000000,
    espn_id: 4000000 + (Number(id) || 0), yahoo_id: 33000, rotowire_id: 14000, rotoworld_id: null, fantasy_data_id: 21000, stats_id: null,
    gsis_id: `00-00${String(10000 + (Number(id) || 0)).slice(-5)}`, swish_id: 990000, opta_id: null, oddsjam_id: null, pandascore_id: null,
    sportradar_id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`, team_changed_at: null, competitions: [],
    metadata: { channel_id: `11000000000000${String(id).padStart(4, '0')}`, rookie_year: '2022', ...(pad ? { filler: 'x'.repeat(pad) } : {}) },
  };
}

// The whole world. week: the NFL week Sleeper reports. fillers/pad size the player payload.
export function buildWorld({ seed = 7, week = 15, season = '2026', seasonType = 'regular', leagues: keys = PRESET_KEYS, fillers = 0, pad = 0 } = {}) {
  const universe = makeUniverse({ seed });
  const r = rng(hashSeed('app-audit', seed));
  const idOf = new Map(); // fixture id -> Sleeper-like id
  universe.players.forEach((p, i) => idOf.set(p.id, p.pos === 'DEF' ? p.team : String(4000 + i)));

  // Season order used for the ranking file and the public values.
  const ordered = [...universe.players].sort((a, b) => b.market.superflex - a.market.superflex || b.ppg - a.ppg);
  const players = {};
  ordered.forEach((p, i) => {
    const [first, ...rest] = p.pos === 'DEF' ? [p.team, 'Defense'] : p.name.split(' ');
    const roll = r();
    const injury = p.pos === 'DEF' || p.pos === 'K' ? null : roll < 0.06 ? 'Questionable' : roll < 0.09 ? 'Out' : roll < 0.12 ? 'IR' : null;
    players[idOf.get(p.id)] = sleeperPlayer({ id: idOf.get(p.id), first, last: rest.join(' '), pos: p.pos, team: p.team, age: p.age && Math.round(p.age), exp: p.exp, injury, depth: 1 + (p.posRank > 40 ? 1 : 0), depthPos: p.pos, rank: i + 1, pad });
  });
  const POS = ['LB', 'CB', 'OL', 'DE', 'DT', 'S', 'WR', 'RB', 'TE', 'QB'];
  for (let i = 0; i < fillers; i++) {
    const id = String(10000 + i);
    const w = (n) => cap(Array.from({ length: n }, () => SYL[Math.floor(r() * SYL.length)]).join(''));
    players[id] = sleeperPlayer({ id, first: w(2), last: w(3), pos: POS[i % POS.length], team: i % 3 ? null : 'ASH', age: 27, exp: 4, active: i % 3 === 0, pad });
  }

  const leagues = [], data = {};
  keys.forEach((key, li) => {
    const lid = leagueId(li);
    const L = makeLeague(key, { seed: seed + li, universe });
    const users = L.teams.map((t, i) => ({ user_id: i === 0 ? ME : `u${li + 1}_${i + 1}`, display_name: i === 0 ? 'Me' : `Manager ${i + 1}`, avatar: null, metadata: { team_name: i === 0 ? 'My Team' : t.name } }));
    const slots = startingSlots(L.league);
    const rosters = L.teams.map((t, i) => {
      const active = t.players.filter((x) => !t.taxi.includes(x)).map((x) => universe.byId.get(x));
      // The lineup "currently set in Sleeper": best by season points, so weekly numbers can disagree.
      const lineup = optimalLineup(active, slots, (p) => p.ppg);
      const starters = lineup.starters ? lineup.starters.map((s) => (s.player ? idOf.get(s.player.id) : '0')) : slots.map(() => '0');
      return {
        roster_id: i + 1, owner_id: users[i].user_id, league_id: lid, co_owners: null,
        players: t.players.map((x) => idOf.get(x)), starters, taxi: t.taxi.length ? t.taxi.map((x) => idOf.get(x)) : null, reserve: null, metadata: {},
        settings: { wins: t.record.wins, losses: t.record.losses, ties: 0, fpts: 1500 + Math.floor(t.strength * 2), fpts_decimal: 12, fpts_against: 1600, fpts_against_decimal: 5, waiver_position: i + 1, waiver_budget_used: 10 * i, total_moves: 3 },
      };
    });
    const n = rosters.length;
    const matchups = {};
    for (let w = 1; w <= 17; w++) {
      const rest = Array.from({ length: n - 1 }, (_, i) => i + 1), rot = (w - 1) % (n - 1);
      const order = [0, ...rest.slice(rot), ...rest.slice(0, rot)];
      const out = [];
      const playoff = w >= L.league.settings.playoff_week_start;
      for (let m = 0; m < n / 2; m++) for (const ri of [order[m], order[n - 1 - m]]) {
        // Playoff weeks: only the first games have an id; byes and eliminated teams carry null, as the app's own playoffs.js expects.
        out.push({ roster_id: ri + 1, matchup_id: playoff && m >= 2 ? null : m + 1, points: w < week ? Math.round((90 + r() * 60) * 100) / 100 : 0, starters: rosters[ri].starters, players: rosters[ri].players, starters_points: rosters[ri].starters.map(() => 0), players_points: {} });
      }
      matchups[w] = out;
    }
    const draft = { draft_id: `D${li + 1}`, league_id: lid, season, status: 'complete', type: L.league.type === 'dynasty' ? 'linear' : 'snake', sport: 'nfl', settings: { teams: n, rounds: L.league.type === 'dynasty' ? 4 : slots.length + 6, reversal_round: 0 }, draft_order: Object.fromEntries(users.map((u, i) => [u.user_id, i + 1])), slot_to_roster_id: Object.fromEntries(rosters.map((x, i) => [i + 1, x.roster_id])), start_time: 1788000000000, metadata: { name: L.league.name } };
    const { type, ...rest } = L.league;
    leagues.push({ ...rest, league_id: lid, season, season_type: 'regular', sport: 'nfl', status: 'in_season', previous_league_id: null, draft_id: draft.draft_id, avatar: null, settings: { ...rest.settings, type: type === 'dynasty' ? 2 : 0 }, _kind: type });
    const fa = L.freeAgents.map((x) => idOf.get(x));
    data[lid] = {
      kind: type, rosters, users, matchups, drafts: [draft], traded_picks: [], picks: [], draft_traded_picks: [], freeAgents: fa,
      transactions: [
        { transaction_id: `T${li}1`, type: 'waiver', status: 'complete', created: Date.UTC(2026, 11, 20, 15), roster_ids: [3], adds: { [fa[0]]: 3 }, drops: null, leg: week },
        { transaction_id: `T${li}2`, type: 'waiver', status: 'failed', created: Date.UTC(2026, 11, 20, 15, 2), roster_ids: [2], adds: { [fa[1]]: 2 }, drops: null, leg: week, metadata: { notes: 'This player was claimed by another owner.' } },
      ],
    };
  });

  const consensus = ordered.filter((p) => p.market.superflex > 0).map((p, i) => ({
    player: { id: i + 1, name: p.name, sleeperId: idOf.get(p.id), position: p.pos }, value: p.market.superflex, overallRank: i + 1, positionRank: p.posRank, trend30Day: ((i * 37) % 400) - 200,
  }));

  return {
    universe, idOf, ordered, players, leagues, data, consensus,
    state: { season, season_type: seasonType, week, display_week: week, leg: week, league_season: season, previous_season: String(Number(season) - 1), league_create_season: season },
    csv: { season: seasonCsv(ordered), flex: weeklyCsv(universe.players, ['RB', 'WR', 'TE'], week, seed), qb: weeklyCsv(universe.players, ['QB'], week, seed), k: weeklyCsv(universe.players, ['K'], null, seed), dst: weeklyCsv(universe.players, ['DEF'], week, seed) },
  };
}

const q = (s) => `"${s}"`;
export function seasonCsv(ordered) {
  return ['Rank,Player,Position,Team,Value,Lifetime Value,Lifetime Value Change']
    .concat(ordered.filter((p) => p.pos !== 'K' && p.pos !== 'DEF').map((p, i) => [i + 1, q(p.name), p.pos, p.team, (300 - i * 0.6).toFixed(1), Math.max(1, Math.round(9000 * Math.exp(-i / 90))), ((i * 13) % 60) - 30].join(','))).join('\n') + '\n';
}
// Weekly projection file for one position group. week null = the column stays empty (like the kicker file).
export function weeklyCsv(players, positions, week, seed = 1, bump = 0) {
  const r = rng(hashSeed('weekly', positions.join(), week ?? 'none', seed, bump));
  const rows = players.filter((p) => positions.includes(p.pos)).map((p) => [p, Math.max(0.5, p.ppg + (r() - 0.5) * 7)]).sort((a, b) => b[1] - a[1]);
  return ['Rank,"Full Name","Team Abbrev",Position,Week,Opponent,"Projected Points"']
    .concat(rows.map(([p, v], i) => [i + 1, q(p.name), p.team, p.pos, week ?? '', 'OPP', v.toFixed(1)].join(','))).join('\n') + '\n';
}
export { PRESETS };
