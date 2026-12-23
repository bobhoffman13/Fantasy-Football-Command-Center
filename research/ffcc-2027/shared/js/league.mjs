// League rules in Sleeper's own shape, so research engines can be pointed at real league
// objects later without an adapter. All presets are synthetic.

export const SLOT_ELIGIBILITY = {
  QB: ['QB'], RB: ['RB'], WR: ['WR'], TE: ['TE'], K: ['K'], DEF: ['DEF'],
  FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], REC_FLEX: ['WR', 'TE'], WRRB_FLEX: ['RB', 'WR'],
};
export const NON_STARTING = new Set(['BN', 'IR', 'TAXI']);

export const startingSlots = (league) => league.roster_positions.filter((s) => !NON_STARTING.has(s));
export const activeRosterLimit = (league) => league.roster_positions.length; // Sleeper keeps IR/taxi in settings
export const teamsIn = (league) => league.total_rosters;
export const pprOf = (league) => Number(league.scoring_settings?.rec ?? 0);
export const tePremiumOf = (league) => Number(league.scoring_settings?.bonus_rec_te ?? 0);
export const isSuperflex = (league) => league.roster_positions.includes('SUPER_FLEX')
  || league.roster_positions.filter((s) => s === 'QB').length > 1;

const slots = (o) => Object.entries(o).flatMap(([s, n]) => Array(n).fill(s));
const make = (id, name, type, teams, rp, scoring, settings) => ({
  league_id: id, name, type, season: '2027', total_rosters: teams, roster_positions: slots(rp),
  scoring_settings: { pass_yd: 0.04, pass_td: 4, pass_int: -1, rush_yd: 0.1, rush_td: 6, rec_yd: 0.1, rec_td: 6, rec: 0.5, bonus_rec_te: 0, fum_lost: -2, ...scoring },
  settings: { num_teams: teams, playoff_teams: 6, playoff_week_start: 15, reserve_slots: 2, taxi_slots: 0, waiver_type: 2, waiver_budget: 100, league_average_match: 0, ...settings },
});

// Five synthetic leagues mirroring the brief's mix: three dynasty, two redraft.
export const PRESETS = {
  dynastySfTep: make('syn-d1', 'Granite Dynasty', 'dynasty', 12, { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 2, SUPER_FLEX: 1, BN: 15 }, { bonus_rec_te: 0.5 }, { taxi_slots: 4, reserve_slots: 3 }),
  dynastySfDeep: make('syn-d2', 'Harbor Dynasty', 'dynasty', 12, { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 3, SUPER_FLEX: 1, BN: 20 }, {}, { taxi_slots: 5, reserve_slots: 4, league_average_match: 1 }),
  dynasty1QbTep: make('syn-d3', 'Summit Dynasty', 'dynasty', 10, { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 2, BN: 12 }, { bonus_rec_te: 0.5 }, { taxi_slots: 3, playoff_teams: 4 }),
  redraftHalf: make('syn-r1', 'Lantern Redraft', 'redraft', 12, { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, K: 1, DEF: 1, BN: 6 }, {}, {}),
  redraftSf: make('syn-r2', 'Copper Redraft', 'redraft', 10, { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, SUPER_FLEX: 1, K: 1, DEF: 1, BN: 6 }, {}, { playoff_teams: 4 }),
};

// Points per game in THIS league from a half-PPR baseline. The TE bonus is added here, once.
export function leaguePpg(player, league) {
  const extraPpr = (pprOf(league) - 0.5) * (player.recPerGame || 0);
  const tep = player.pos === 'TE' ? tePremiumOf(league) * (player.recPerGame || 0) : 0;
  return player.ppg + extraPpr + tep;
}
