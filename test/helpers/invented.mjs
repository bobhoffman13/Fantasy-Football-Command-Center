// Invented players, leagues and games in Sleeper's shape: for the tests with the real views (leagues.mjs) and in a browser (smoke/week.mjs).
import { game } from './games.mjs';

export const HOUR = 3600e3;
// id: [name, position, NFL team, season rank, points this week, extra Sleeper fields]
export const PEOPLE = {
  q1: ['Alden Pryce', 'QB', 'BUF', 20, 21], q2: ['Corin Vale', 'QB', 'SEA', 60, 17],
  star: ['Dario Quill', 'RB', 'PHI', 3, 19, { depth_chart_order: 1 }], next: ['Evan Stroud', 'RB', 'PHI', 140, 9.8, { depth_chart_order: 2 }],
  r2: ['Felix Harrow', 'RB', 'BUF', 30, 13], r3: ['Gideon Marsh', 'RB', 'SEA', 90, 8], r4: ['Hollis Crane', 'RB', 'DEN', 170, 5],
  w1: ['Ivor Lang', 'WR', 'BUF', 12, 16], w2: ['Jonah Reed', 'WR', 'SEA', 45, 12], w3: ['Kellan Frost', 'WR', 'DEN', 110, 7], w4: ['Lorne Abbey', 'WR', 'DAL', 190, 4],
  t1: ['Milo Sayer', 'TE', 'SEA', 70, 9], t2: ['Nolan Birch', 'TE', 'DEN', 160, 6],
  x1: ['Oren Tull', 'WR', 'KC', 100, 8], x2: ['Piers Wynn', 'WR', 'KC', 120, 7],
};
export const name = (id) => PEOPLE[id][0];
export const starIs = (status) => ({ star: [...PEOPLE.star.slice(0, 5), { depth_chart_order: 1, injury_status: status }] });

// One star in four leagues, each with its own situation: his backup is free, on the bench, somebody else's; and he is somebody else's himself.
const START = ['q1', 'star', 'r2', 'w1', 'w2', 't1', 'w3'];
export const LEAGUES = [
  { name: 'Alpha', mine: [...START, 'r4', 'w4', 't2'], starters: START, theirs: ['x1', 'x2', 'r3', 'q2'] },
  { name: 'Bravo', mine: [...START, 'next', 'w4'], starters: START, theirs: ['x1', 'x2', 'r3', 'q2', 'r4', 't2'] },
  { name: 'Carol', dynasty: true, mine: ['q1', 'r2', 'r3', 'w1', 'w2', 't1', 'x1', 'star'], starters: ['q1', 'r2', 'r3', 'w1', 'w2', 't1', 'x1'], theirs: ['next', 'w3', 'x2', 'q2'] },
  { name: 'Delta', mine: ['q2', 'r2', 'r3', 'w1', 'w2', 't1', 'x1'], starters: ['q2', 'r2', 'r3', 'w1', 'w2', 't1', 'x1'], theirs: ['star', 'next', 'w3', 'x2', 'q1', 'r4', 'w4', 't2'] },
];
const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'BN', 'BN', 'BN'];

// Sunday: BUF, DAL and PHI at `early`, SEA at `mid`, DEN at `late`, in hours from t0. -> () => the scores list at that moment
export const sunday = ({ early = 2, mid = 5, late = 9, week = 10 } = {}) => (t0, clock = Date.now) => {
  const g = (h, a, at) => { const gone = clock() >= t0 + at * HOUR; return game(h, a, { at: t0 + at * HOUR, wk: week, season: '2027', started: gone, live: gone, status: gone ? 'in_game' : 'pre_game' }); };
  return () => [g('PHI', 'DAL', early), g('BUF', 'NE', early), g('GB', 'CHI', early), g('SEA', 'SF', mid), g('LAR', 'ARI', mid), g('DEN', 'KC', late)];
};

// leagues: [{ name, mine: [ids], starters: [ids], theirs: [ids], dynasty, slots, scoring, taxi, reserve }]; me: the user id
export function inSleeper({ leagues, people = {}, me, base }) {
  const who = { ...PEOPLE, ...people }, rows = Object.values(who).map(([n, pos, team, rank, proj]) => ({ name: n, pos, team, rank, proj, rec: pos === 'TE' ? 5 : 2, lifetimeValue: 9000 - 20 * rank }));
  return {
    players: Object.fromEntries(Object.entries(who).map(([id, [n, pos, team, , , extra]]) => [id, { player_id: id, full_name: n, first_name: n.split(' ')[0], last_name: n.split(' ').slice(1).join(' '),
      position: pos, fantasy_positions: [pos], team, active: true, status: 'Active', injury_status: null, age: 26, years_exp: 4, depth_chart_order: null, depth_chart_position: pos, ...extra }])),
    season: rows.filter((r) => r.rank != null), week: rows.filter((r) => r.proj != null),
    leagues: leagues.map((l, i) => ({ league_id: `${base}00000000000${i}`, name: l.name, season: '2027', total_rosters: 2, roster_positions: l.slots || SLOTS, status: 'in_season', previous_league_id: null, draft_id: null,
      scoring_settings: { rec: 0.5, pass_td: 4, ...l.scoring }, settings: { type: l.dynasty ? 2 : 0, playoff_teams: 6, playoff_week_start: 15, start_week: 1, reserve_slots: 1, taxi_slots: 1 } })),
    rosters: leagues.map((l) => [{ roster_id: 1, owner_id: me, players: l.mine, starters: l.starters, taxi: l.taxi || null, reserve: l.reserve || null, settings: { wins: 5, losses: 4, ties: 0, fpts: 900 } },
      { roster_id: 2, owner_id: 'u2', players: l.theirs || [], starters: (l.theirs || []).slice(0, 1), settings: { wins: 4, losses: 5, ties: 0, fpts: 880 } }]),
    users: [{ user_id: me, display_name: 'Manager 1', metadata: {} }, { user_id: 'u2', display_name: 'Manager 2', metadata: {} }],
  };
}
