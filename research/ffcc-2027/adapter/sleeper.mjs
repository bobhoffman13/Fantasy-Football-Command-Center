// An invented league in the shapes the app holds after loading a real one. For the tests and run.mjs only.
//
//   const { app, truth } = sleeperApp('dynastySfTep', { seed: 1, week: 9 });
//
// Rosters, picks, drafts, games and players are written the way Sleeper sends them: season as text, "0" for an
// empty slot, null where a list is empty, only traded picks, used picks kept, two results a week with median
// games, the kind of league as a number. The owner's lists are text files that go through the app's OWN readers:
// if the app changes them, the tests here break. All names, clubs and leagues are invented.
import { makeLeague, PRO_TEAMS } from '../shared/js/fixtures.mjs';
import { PRESETS, startingSlots, isSuperflex } from '../shared/js/league.mjs';
import { optimalLineup } from '../shared/js/lineup.mjs';
import { rng, hashSeed, normal } from '../shared/js/prng.mjs';
import { readFileSync } from 'node:fs';

const BASE = JSON.parse(readFileSync(new URL('../shared/params/base.json', import.meta.url)));

// FFCC_APP points at another copy of the app's js folder, for example the repaired one.
const JS = process.env.FFCC_APP ? new URL(`file://${process.env.FFCC_APP}/`) : new URL('../../../js/', import.meta.url);
const [csv, match, weekly] = await Promise.all(
  ['csv', 'match', 'weekly'].map((f) => import(new URL(`lib/${f}.js`, JS))),
);

const SCORING = {
  // Sleeper sends every rule, also those that never matter here
  pass_yd: 0.04,
  pass_td: 4,
  pass_int: -1,
  pass_2pt: 2,
  rush_yd: 0.1,
  rush_td: 6,
  rush_2pt: 2,
  rec: 0.5,
  rec_yd: 0.1,
  rec_td: 6,
  rec_2pt: 2,
  fum: 0,
  fum_lost: -2,
  fum_rec_td: 6,
  st_td: 6,
  st_ff: 1,
  st_fum_rec: 1,
  def_st_td: 6,
  def_st_ff: 1,
  def_td: 6,
  fgm_0_19: 3,
  fgm_20_29: 3,
  fgm_30_39: 3,
  fgm_40_49: 4,
  fgm_50p: 5,
  fgmiss: -1,
  xpm: 1,
  xpmiss: -1,
  sack: 1,
  int: 2,
  ff: 1,
  fum_rec: 2,
  safe: 2,
  blk_kick: 2,
  pts_allow_0: 10,
  pts_allow_1_6: 7,
  pts_allow_7_13: 4,
  pts_allow_35p: -4,
};
const YEAR = 2027,
  DAY = 864e5,
  json = (x) => JSON.parse(JSON.stringify(x));

/** Sleeper's ids: digits as text for players, the club for a team defence. */
export const sleeperId = (id) =>
  id[0] === 'd' ? PRO_TEAMS[id.slice(1) - 1] : String((id[0] === 'k' ? 9000 : 4000) + Number(id.slice(1)));

/**
 * week: null = preseason. past: send the weeks that are over, with what everybody really scored.
 * draft: is this year's rookie draft 'open' or 'done'? drawn: is there a schedule?
 */
export function sleeperApp(
  preset,
  {
    seed = 1,
    week = null,
    teams = null,
    bench = null,
    draft = week ? 'done' : 'open',
    drawn = true,
    order = false,
    begun = [],
    past = true,
  } = {},
) {
  const plan = structuredClone(typeof preset === 'string' ? PRESETS[preset] : preset);
  if (teams) plan.total_rosters = plan.settings.num_teams = teams;
  if (bench != null) plan.roster_positions = [...startingSlots(plan), ...Array(bench).fill('BN')];
  const L = makeLeague(plan, { seed }),
    r = rng(hashSeed('sleeper', seed)),
    dynasty = plan.type === 'dynasty',
    slots = startingSlots(plan);
  const n = L.teams.length,
    last = plan.settings.playoff_week_start - 1,
    median = plan.settings.league_average_match === 1;
  const now = week ? Date.UTC(YEAR, 8, 8) + (week - 1) * 7 * DAY : Date.UTC(YEAR, 7, 20),
    uploadedAt = now - 2 * DAY;

  // ---- players, as in Sleeper's big player file
  const players = {},
    truth = { L, byId: new Map(), two: [], picks: new Map(), games: {} };
  for (const p of L.universe.players) {
    const id = sleeperId(p.id),
      [first, ...rest] = p.name.split(' '),
      club = p.pos === 'DEF' ? id : p.team;
    truth.byId.set(id, p);
    players[id] = {
      player_id: id,
      first_name: first,
      last_name: rest.join(' '),
      ...(p.pos === 'DEF' ? {} : { full_name: p.name }),
      position: p.pos,
      fantasy_positions: [p.pos],
      team: club,
      sport: 'nfl',
      active: true,
      status: 'Active',
      injury_status: null,
      age: p.age && Math.floor(p.age),
      years_exp: p.exp,
      number: 1 + Math.floor(r() * 99),
      birth_date: p.age ? new Date(Date.UTC(YEAR, 8, 1) - p.age * 365.25 * DAY).toISOString().slice(0, 10) : null,
    };
  }
  // Two positions, in both orders, and a second position nobody can start here.
  const nth = (pos, rank) => sleeperId(L.universe.players.find((p) => p.pos === pos && p.posRank === rank).id);
  for (const [id, both] of [
    [nth('RB', 14), ['RB', 'WR']],
    [nth('RB', 27), ['WR', 'RB']],
    [nth('WR', 18), ['DB', 'WR']],
  ]) {
    players[id].fantasy_positions = both;
    truth.two.push(id);
  }
  players['8001'] = {
    player_id: '8001',
    first_name: 'Bron',
    last_name: 'Tackleworth',
    full_name: 'Bron Tackleworth',
    position: 'LB',
    fantasy_positions: ['LB'],
    team: PRO_TEAMS[0],
    active: true,
    status: 'Active',
    injury_status: null,
    age: 27,
    birth_date: null,
    years_exp: 5,
  };

  // ---- the owner's lists, as files through the app's own readers
  const skill = L.universe.players.filter((p) => ['QB', 'RB', 'WR', 'TE'].includes(p.pos)),
    who = (p) => `${p.name},${p.pos}`;
  const file = (head, rows) => [head, ...rows].join('\n'),
    start = isSuperflex(plan) ? { QB: 12, RB: 9, WR: 9.6, TE: 7 } : { QB: 17, RB: 9, WR: 9.6, TE: 7 };
  const above = (p) => p.ppg - start[p.pos],
    list = (name, type, text) => {
      const { rows } = csv.parseRankingsCsv(text),
        { byPlayerId, diagnostic } = match.buildRankingLookup(rows, players);
      return { ranking: { id: `list-${type}`, name, type, rows, uploadedAt }, byPlayerId, diagnostic };
    };
  const season = list(
    'My season list',
    'redraft',
    file(
      'Overall Rank,Player,Position,Team',
      [...skill]
        .sort((a, b) => above(b) - above(a) || a.posRank - b.posRank)
        .slice(0, 330)
        .map((p, i) => `${i + 1},${who(p)}${p.posRank},${p.team}`),
    ),
  );
  const fmt = isSuperflex(plan) ? 'superflex' : 'oneQb',
    noisy = new Map(skill.map((p) => [p, p.market[fmt] * Math.exp(0.1 * normal(r))]));
  const careers = list(
    'My dynasty list',
    'dynasty',
    file(
      'Rank;Player;Position;Team;Lifetime Value',
      [...skill]
        .sort((a, b) => noisy.get(b) - noisy.get(a))
        .slice(0, 330)
        .map((p, i) => `${i + 1};${who(p).replace(',', ';')};${p.team};${330 - i}`),
    ),
  );

  // ---- this week's files: a flex file and a quarterback file, kickers and defences where the league starts them
  const now9 = week || 1,
    bye = (p) => L.universe.byeOf[p.team] === now9,
    proj = new Map();
  for (const p of L.universe.players)
    if (!bye(p)) proj.set(sleeperId(p.id), Math.round(10 * Math.max(0.5, p.ppg * Math.exp(0.18 * normal(r)))) / 10);
  const lines = (...pos) =>
    file(
      'Player,Position,Team,Week,Projected Points',
      L.universe.players
        .filter((p) => pos.includes(p.pos) && proj.has(sleeperId(p.id)) && (p.posRank <= 90 || p.pos === 'WR'))
        .map((p) => `${who(p)},${p.pos === 'DEF' ? sleeperId(p.id) : p.team},${now9},${proj.get(sleeperId(p.id))}`),
    );
  const files = [lines('RB', 'WR', 'TE'), lines('QB'), ...(slots.includes('K') ? [lines('K'), lines('DEF')] : [])].map(
    (text, id) => ({ id, label: `file ${id}`, uploadedAt, ...csv.parseWeeklyRankingsCsv(text) }),
  );
  const merged = weekly.applyTePremium(weekly.mergeWeeklySet({ files }), plan.scoring_settings.bonus_rec_te || 0);
  const found = match.buildRankingLookup(merged.rows, players);

  // ---- games: a round robin; weeks that are over are in the records only
  const ids = L.teams.map((t) => t.rosterId),
    pairs = (w) => {
      const k = w % (n - 1),
        t = [ids[0], ...ids.slice(1).slice(k), ...ids.slice(1, k + 1)];
      return Array.from({ length: n / 2 }, (_, i) => [t[i], t[n - 1 - i]]);
    };
  const rec = new Map(ids.map((id) => [id, { wins: 0, losses: 0, ties: 0, points: 0 }])),
    strength = new Map(L.teams.map((t) => [t.rosterId, t.strength]));
  for (let w = 1; w < (week || 1); w++) {
    const pts = new Map(ids.map((id) => [id, strength.get(id) + 22 * normal(r)])),
      order_ = [...ids].sort((a, b) => pts.get(b) - pts.get(a));
    for (const [a, b] of pairs(w)) {
      const [x, y] = pts.get(a) >= pts.get(b) ? [a, b] : [b, a];
      rec.get(x).wins++;
      rec.get(y).losses++;
    }
    if (median)
      order_.forEach((id, i) => {
        rec.get(id)[i < n / 2 ? 'wins' : 'losses']++;
      });
    for (const id of ids) rec.get(id).points += pts.get(id);
  }

  // ---- rosters: injured reserve and taxi are null when empty, the starters follow this week's files
  const taxiOf = new Map(L.teams.map((t) => [t.rosterId, t.taxi.map(sleeperId)]));
  const rosters = L.teams.map((t, i) => {
    const all = t.players.map(sleeperId),
      taxi = taxiOf.get(t.rosterId),
      active = all.filter((id) => !taxi.includes(id));
    if (i === 4) {
      players['8001'].team = PRO_TEAMS[0];
      all[all.indexOf(active[active.length - 1])] = '8001';
      active[active.length - 1] = '8001';
    }
    const hurt =
      week && i % 3 !== 1 ? active.filter((id) => ['RB', 'WR'].includes(players[id].position)).slice(-1) : [];
    for (const id of hurt) players[id].injury_status = i % 2 ? 'PUP' : 'IR';
    if (week && i % 4 === 2) players[active[1]].injury_status = 'Out';
    const can = active
      .filter((id) => !hurt.includes(id) && proj.has(id) && players[id].injury_status !== 'Out')
      .map((id) => ({ id, pos: players[id].position, positions: players[id].fantasy_positions, v: proj.get(id) }));
    const starters = optimalLineup(can, slots, (p) => p.v).starters.map((s) => s.player?.id || '0'),
      s = rec.get(t.rosterId);
    return {
      roster_id: t.rosterId,
      league_id: plan.league_id,
      owner_id: `u${t.rosterId}`,
      co_owners: null,
      players: all,
      starters,
      keepers: null,
      metadata: null,
      reserve: hurt.length ? hurt : null,
      taxi: taxi.length ? taxi : null,
      settings: {
        wins: s.wins,
        losses: s.losses,
        ties: 0,
        fpts: Math.floor(s.points),
        fpts_decimal: Math.floor(100 * (s.points % 1)),
        waiver_budget_used: 0,
        waiver_position: i + 1,
        total_moves: 0,
      },
    };
  });
  // My line-up has two mistakes: an empty flex slot and a worse player in place of a better one.
  const mine = rosters[0],
    flex = slots.lastIndexOf('FLEX'),
    worse = mine.players
      .filter(
        (id) =>
          !mine.starters.includes(id) &&
          players[id].position === 'WR' &&
          !players[id].injury_status &&
          proj.has(id) &&
          !(mine.taxi || []).includes(id) &&
          !(mine.reserve || []).includes(id),
      )
      .sort((a, b) => proj.get(a) - proj.get(b))[0],
    seat = slots.indexOf('WR');
  truth.mistakes = {
    benched: [mine.starters[flex], worse ? mine.starters[seat] : null].filter((x) => x && x !== '0'),
    slot: flex,
  };
  mine.starters[flex] = '0';
  if (worse) mine.starters[seat] = worse;

  // ---- picks: Sleeper lists the traded ones only, and keeps those that are used
  const next = YEAR + (draft === 'open' ? 0 : 1),
    rounds = 4,
    tradedPicks = [];
  if (dynasty) {
    for (let y = next; y < next + 3; y++)
      for (let q = 1; q <= rounds; q++)
        for (const id of ids) {
          const to = r() < 0.12 ? ids[Math.floor(r() * n)] : id;
          truth.picks.set(`${y}.${q}.${id}`, to);
          if (to !== id)
            tradedPicks.push({ season: String(y), round: q, roster_id: id, previous_owner_id: id, owner_id: to });
        }
    tradedPicks.push({
      season: String(next - 1),
      round: 1,
      roster_id: ids[2],
      previous_owner_id: ids[2],
      owner_id: ids[0],
    });
  }
  const drafts = [
    {
      draft_id: '700000000000000001',
      league_id: plan.league_id,
      season: String(YEAR),
      type: dynasty ? 'linear' : 'snake',
      status: draft === 'open' ? 'pre_draft' : 'complete',
      settings: { rounds, teams: n, reversal_round: 0, player_type: dynasty ? 1 : 0 },
      draft_order: order ? Object.fromEntries(ids.map((id, i) => [`u${id}`, i + 1])) : null,
    },
  ];
  const matchups = {};
  for (let w = week || 1; w <= last; w++) {
    const g = drawn ? pairs(w) : [];
    truth.games[w] = g;
    matchups[w] = rosters.map((t) => ({
      roster_id: t.roster_id,
      matchup_id: g.findIndex((p) => p.includes(t.roster_id)) + 1 || null,
      starters: t.starters,
      players: t.players,
      points: 0,
      custom_points: null,
      players_points: Object.fromEntries(
        t.players.map((id) => [id, w === week && begun.includes(players[id]?.team) ? 6.4 : 0]),
      ),
    }));
  }

  // Weeks that are over: everybody scores his hidden true level, in the scoring of this league. No game in the bye week.
  const catches = plan.scoring_settings,
    own = (id) => {
      const p = truth.byId.get(id),
        c = p && BASE.pos[p.pos];
      return !p
        ? 0
        : c
          ? p.truth.ppg *
            (1 + ((catches.rec ?? 0.5) - 0.5 + (p.pos === 'TE' ? catches.bonus_rec_te || 0 : 0)) * c.recPerPoint)
          : p.ppg;
    };
  for (let w = 1; past && w < (week || 1); w++)
    matchups[w] = rosters.map((t) => ({
      roster_id: t.roster_id,
      matchup_id: pairs(w).findIndex((p) => p.includes(t.roster_id)) + 1,
      points: 0,
      players_points: Object.fromEntries(
        t.players.map((id) => [
          id,
          truth.byId.has(id) && L.universe.byeOf[truth.byId.get(id).team] === w ? 0 : own(id),
        ]),
      ),
    }));

  // ---- FantasyCalc: its own scale; this looks like it, the numbers are invented
  const calc = (value) =>
    new Map(
      [...skill]
        .sort((a, b) => value(b) - value(a))
        .slice(0, 340)
        .map((p, i) => [
          sleeperId(p.id),
          { value: Math.round(10300 * ((i + 13) / 13) ** -0.8), overallRank: i + 1, positionRank: 0, trend: 0 },
        ]),
    );
  const pickRows = [0, 1, 2].flatMap((y) =>
    [2900, 1300, 650, 350].map((v, q) => ({
      name: `${next + y} ${['1st', '2nd', '3rd', '4th'][q]}`,
      value: Math.round(v * 0.85 ** y),
    })),
  );
  const { type, ...rest } = plan,
    list_ = dynasty ? careers : season;
  const league = {
    ...rest,
    league_id: `10000000000000${seed}`,
    season: String(YEAR),
    season_type: 'regular',
    sport: 'nfl',
    status: draft === 'open' ? 'pre_draft' : 'in_season',
    draft_id: drafts[0].draft_id,
    previous_league_id: null,
    metadata: null,
    avatar: null,
    scoring_settings: { ...SCORING, ...plan.scoring_settings },
    settings: {
      ...plan.settings,
      type: { redraft: 0, keeper: 1, dynasty: 2 }[type],
      leg: week || 1,
      start_week: 1,
      best_ball: 0,
      trade_deadline: 12,
      draft_rounds: rounds,
      playoff_round_type: 0,
    },
  };
  const users = L.teams.map((t) => ({
    user_id: `u${t.rosterId}`,
    display_name: `manager_${t.rosterId}`,
    metadata: t.rosterId % 2 ? { team_name: t.name } : {},
  }));
  const app = {
    ...json({
      league,
      rosters,
      users,
      usersById: Object.fromEntries(users.map((u) => [u.user_id, u])),
      tradedPicks,
      drafts,
      matchups,
      pickRows: dynasty ? pickRows : [],
      draft: order
        ? { ...drafts[0], slot_to_roster_id: Object.fromEntries(ids.map((id, i) => [i + 1, id])) }
        : drafts[0],
      nflState: {
        season: String(YEAR),
        league_season: String(YEAR),
        previous_season: String(YEAR - 1),
        season_type: week ? 'regular' : 'pre',
        week: week || 1,
        display_week: week || 1,
        leg: week || 1,
      },
    }),
    players,
    now,
    riskMode: 'balanced',
    ranking: list_.ranking,
    rankingLookup: list_.byPlayerId,
    diagnostic: list_.diagnostic,
    season: dynasty ? { ...season.ranking, byPlayerId: season.byPlayerId, diagnostic: season.diagnostic } : null,
    weekly: {
      set: { id: 'w' },
      name: 'My week',
      source: 'default',
      uploadedAt,
      ...merged,
      byPlayerId: found.byPlayerId,
      diagnostic: found.diagnostic,
    },
    consensus: calc((p) => p.market[fmt]),
    crowd: calc(above),
  };
  app.myRoster = app.rosters[0];
  return { app, truth };
}
