// Invented weekly games in the shape of Sleeper's scores list. Real NFL abbreviations, made-up times and results. Teams not listed (e.g. JAX, WAS, CLE) are on bye.
export const T0 = Date.parse('2026-12-27T18:00:00Z'); // an invented Sunday 1:00 PM Eastern kick-off
export const HOUR = 3600 * 1000;

export function game(home, away, { at = T0, status = 'pre_game', canceled = false, started = false, over = false, live = false, msOnly = false, scheduled = 'scheduled', wk = 16, season = '2026', type = 'regular' } = {}) {
  const metadata = { home_team: home, away_team: away, date_time: new Date(at).toISOString().replace('Z', '+00:00'),
    has_started: started, is_in_progress: live, is_over: over, canceled, status: scheduled };
  if (msOnly) delete metadata.date_time;
  return { status, start_time: at, game_id: `${home}${away}`, week: wk, season, season_type: type, metadata };
}

// A realistic bye-week list: week 10, fourteen games, so CLE, JAX, WAS and TEN are on bye (28 teams play). An override naming
// JAX and WAS makes it fifteen games with two byes. Every game is stamped week 10, the only kind of week a bye can be proven in.
export function week(overrides = []) {
  const base = [
    game('ATL', 'TB'), game('BUF', 'NE'), game('DAL', 'PHI'), game('DEN', 'KC'),
    game('GB', 'CHI'), game('MIA', 'NYJ'), game('SEA', 'SF'), game('LAR', 'ARI'),
    game('CAR', 'NO'), game('CIN', 'PIT'), game('DET', 'MIN'), game('HOU', 'IND'),
    game('LV', 'LAC'), game('BAL', 'NYG'),
  ];
  const teams = new Set(overrides.flatMap((g) => [g.metadata.home_team, g.metadata.away_team]));
  return [...base.filter((g) => !teams.has(g.metadata.home_team) && !teams.has(g.metadata.away_team)), ...overrides]
    .map((g) => ({ ...g, week: 10 }));
}
