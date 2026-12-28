// Invented data for the pick-positions demonstration. No real league, team, manager, player or market row: every name and number is made up.
export const ME = 4;
export const TEAM_NAMES = { 1: 'Ash', 2: 'Birch', 3: 'Cedar', 4: 'Dune (my team)', 5: 'Elm', 6: 'Fern', 7: 'Gorse', 8: 'Heath', 9: 'Iris', 10: 'Juniper', 11: 'Kelp', 12: 'Larch' };
export const SHORT = { ...TEAM_NAMES, 4: 'Dune' };

const league = (status) => ({ league_id: 'demo', season: '2026', status, total_rosters: 12, roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'BN'], settings: { playoff_teams: 6, playoff_week_start: 15 } });
const ros = (rows) => rows.map(([w, l, pf, pp], i) => ({ roster_id: i + 1, owner_id: `demo-user-${i + 1}`, settings: { wins: w, losses: l, ties: 0, fpts: pf, fpts_decimal: 40, ppts: pp, ppts_decimal: 0 } }));

// [wins, losses, points for, Max PF] per roster 1..12
const WEEK6 = [[1, 5, 610, 760], [2, 4, 700, 790], [3, 3, 690, 740], [2, 4, 640, 805], [3, 3, 720, 770], [4, 2, 735, 780], [3, 3, 705, 755], [4, 2, 760, 800], [5, 1, 790, 820], [4, 2, 745, 795], [5, 1, 810, 830], [2, 4, 655, 735]];
const FINAL = [[3, 11, 1290, 1650], [5, 9, 1420, 1700], [6, 8, 1450, 1620], [4, 10, 1370, 1740], [7, 7, 1500, 1690], [8, 6, 1530, 1710], [6, 8, 1405, 1660], [9, 5, 1580, 1730], [10, 4, 1630, 1760], [11, 3, 1660, 1770], [12, 2, 1700, 1790], [5, 9, 1380, 1600]];

// Traded picks, Sleeper's shape. roster_id = original owner, owner_id = holder now.
const TRADED = [
  { season: 2027, round: 1, roster_id: 9, previous_owner_id: 9, owner_id: 4 },   // I hold Iris's 2027 first: its slot follows IRIS
  { season: 2028, round: 2, roster_id: 4, previous_owner_id: 4, owner_id: 2 },   // I owe my 2028 second to Birch
  { season: 2028, round: 3, roster_id: 7, previous_owner_id: 7, owner_id: 4 },
  { season: 2027, round: 2, roster_id: 4, previous_owner_id: 4, owner_id: 12 },  // sold and bought back below
  { season: 2027, round: 2, roster_id: 4, previous_owner_id: 12, owner_id: 4 },  // traded back to me
];
const DRAFT_NOT_SET = { draft_id: 'demo-draft-2027', season: '2027', status: 'pre_draft', type: 'linear', settings: { rounds: 4, player_type: 1 }, draft_order: null, slot_to_roster_id: null };
const COMMISSIONER = { 1: 1, 2: 2, 3: 4, 4: 12, 5: 3, 6: 7, 7: 5, 8: 6, 9: 8, 10: 9, 11: 10, 12: 11 }; // slot -> roster

export const MOMENTS = {
  week6: {
    label: 'Week 6, season going', blurb: 'Six games played. Nothing is set by Sleeper yet, so every near pick is a forecast.',
    input: { league: league('in_season'), rosters: ros(WEEK6), drafts: [], tradedPicks: TRADED, bracket: null, config: { overrides: [] } },
  },
  over: {
    label: 'Season over, order not set', blurb: 'The season is finished and Sleeper has a draft for 2027, but the commissioner has not set its order. You noted one pick yourself.',
    input: { league: league('complete'), rosters: ros(FINAL), drafts: [DRAFT_NOT_SET], tradedPicks: TRADED, bracket: null,
      config: { overrides: [{ season: 2027, round: 1, origRosterId: 4, slot: 1 }] } },
  },
  set: {
    label: 'Draft order set', blurb: 'The commissioner has set the 2027 order in Sleeper. An older note of yours still says something else.',
    input: { league: league('complete'), rosters: ros(FINAL), drafts: [{ ...DRAFT_NOT_SET, slot_to_roster_id: Object.fromEntries(Object.entries(COMMISSIONER)) }], tradedPicks: TRADED, bracket: null,
      config: { overrides: [{ season: 2027, round: 1, origRosterId: 4, slot: 1 }] } },
  },
};

// Invented price rows (names as a price list writes them). Not copied from any provider.
export const MARKET_ROWS = [
  ['2027 1st (Early)', 4800], ['2027 1st (Mid)', 3300], ['2027 1st', 2800], ['2027 1st (Late)', 2600],
  ['2027 2nd (Early)', 2100], ['2027 2nd (Mid)', 1800], ['2027 2nd', 1650], ['2027 2nd (Late)', 1500],
  ['2027 3rd', 1000], ['2027 4th', 700],
  ['2028 1st', 2300], ['2028 2nd', 1450], ['2028 3rd', 950], ['2028 4th', 680],
  ['2029 1st', 2000], ['2029 2nd', 1300], ['2029 3rd', 900], ['2029 4th', 650],
].map(([name, value]) => ({ name, value }));
