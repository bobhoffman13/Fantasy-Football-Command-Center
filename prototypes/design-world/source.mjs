// SOURCE of design world v2: every authored base fact (rosters, ages, projections, list values, records, picks, injuries, the draft class).
// Everything here is INVENTED. No real NFL team, player, league, manager or price list. Nothing in this file is derived from an engine:
// derived numbers (lineup totals, odds, trade nets, pick values ...) are computed in build.mjs and listed in world.v2.calcs.json.
//
// Two kinds of authored input:
//  1. the CAST: hand-written players (names, ages, list values, weekly projections) and teams (names, records, traded picks), kept from world v1.
//  2. DEPTH: the rest of every roster, generated here from a fixed seed by explicit rules (rank on the league's position list -> list value ->
//     weekly projection through the repository's public points curve). It is generated once, here, and then it is data: build.mjs only reads it.
import { readFileSync } from 'node:fs';
import { rng } from '../../test/shared/js/prng.mjs';

export const SEED = 20261227;
const PPG = JSON.parse(readFileSync(new URL('../trade/shared/params/ppg.json', import.meta.url)));
const r2 = (x) => Math.round(x * 100) / 100;

// ---- the invented pro teams (from v1, unchanged)
export const proTeams = {
  BAY: { name: 'Bay City Breakers', colors: ['#0E5A6B', '#F2B134'] },
  CAP: { name: 'Capital Sentinels', colors: ['#5B1F2E', '#C9A66B'] },
  DUN: { name: 'Dune Coyotes', colors: ['#B5562A', '#2B2B2B'] },
  FRS: { name: 'Frost Valley Elk', colors: ['#3C6E9E', '#E8EEF2'] },
  IRN: { name: 'Iron Range Miners', colors: ['#444B52', '#E07A1F'] },
  LAK: { name: 'Lakeshore Gulls', colors: ['#1F7A5C', '#F4F1E8'] },
  MET: { name: 'Metro Comets', colors: ['#2A2F8F', '#E94B6A'] },
  PRA: { name: 'Prairie Thunder', colors: ['#6B4E1F', '#F5D547'] },
};
const PRO = Object.keys(proTeams);

// ---- clocks
export const clocks = {
  'sunday-urgent': { label: 'Sunday, week 11, 8:12 AM', season: 2026, status: 'in_season', week: 11, gamesPlayed: 10, gamesTotal: 14, firstKickoff: '1:00 PM', lateKickoff: '4:25 PM', night: '8:20 PM', inactivesAt: '11:30 AM', now: [8, 12], inactives: [11, 30], first: [13, 0], tradeDeadlineWeek: 12 },
  'offseason-quiet': { label: 'Tuesday in January 2027, nothing is playing', season: 2026, status: 'complete', week: 0, gamesPlayed: 14, gamesTotal: 14 },
  'draft-night': { label: 'Rookie draft night, May 2027, live', season: 2027, status: 'pre_draft', week: 0, gamesPlayed: 14, gamesTotal: 14 },
};

// ---- cast players. value: invented price-list value (0-10000); proj: base half-PPR projection for this week's slate (0 = out). ages in years.
// trend: the last four monthly list values. status/injury are base facts as of the Sunday clock.
export const castPlayers = {
  p1: { name: 'Marcus Vale', pos: 'QB', pro: 'BAY', age: 27, value: 8200, proj: 22.4, trend: [7600, 7800, 8100, 8200], role: 'franchise passer, every snap' },
  p2: { name: 'Dorian Price', pos: 'QB', pro: 'MET', age: 31, value: 4300, proj: 19.1, trend: [5200, 4900, 4500, 4300], role: 'veteran starter, price falling each month' },
  p3: { name: 'Eli Navarro', pos: 'QB', pro: 'FRS', age: 24, value: 6100, proj: 18.0, trend: [5400, 5700, 5900, 6100], role: 'young starter, third QB on his current team' },
  p4: { name: 'Jalen Okafor', pos: 'QB', pro: 'LAK', age: 26, value: 5600, proj: 17.6, trend: [5500, 5600, 5500, 5600], role: 'steady starter' },
  p5: { name: 'Trey Holloway', pos: 'QB', pro: 'IRN', age: 33, value: 1200, proj: 12.9, trend: [1600, 1400, 1300, 1200], role: 'backup who starts only because the roster has no second starter' },
  p6: { name: 'Caleb Strand', pos: 'RB', pro: 'CAP', age: 23, value: 7400, proj: 16.8, trend: [6800, 7100, 7300, 7400], role: 'workhorse back, lead role' },
  p7: { name: 'Rashad Mills', pos: 'RB', pro: 'DUN', age: 29, value: 3300, proj: 13.2, trend: [4400, 4000, 3600, 3300], role: 'veteran back, ankle', injury: { status: 'questionable', note: 'ankle', practice: ['DNP', 'Limited', 'Limited'], decisionBy: '11:30 AM inactives', kickoff: '1:00 PM' } },
  p8: { name: 'Tobias Wren', pos: 'RB', pro: 'PRA', age: 25, value: 5100, proj: 0, trend: [5600, 5500, 5200, 5100], role: 'lead back, hamstring', injury: { status: 'out', note: 'hamstring', ruledOut: 'Friday', expectedBackWeek: 13 } },
  p9: { name: 'Andre Kessler', pos: 'RB', pro: 'IRN', age: 22, value: 4200, proj: 9.4, trend: [3200, 3600, 3900, 4200], role: 'rising second-year back, share of the carries growing' },
  p10: { name: 'Javon Pike', pos: 'WR', pro: 'LAK', age: 25, value: 8800, proj: 18.7, trend: [8500, 8700, 8900, 8800], role: 'alpha receiver' },
  p11: { name: 'Silas Monroe', pos: 'WR', pro: 'MET', age: 30, value: 3900, proj: 15.6, trend: [4600, 4300, 4100, 3900], role: 'veteran receiver, value falling every month' },
  p12: { name: 'Kenji Ortega', pos: 'WR', pro: 'BAY', age: 21, value: 5800, proj: 11.2, trend: [4100, 4800, 5300, 5800], role: 'rookie with a growing role' },
  p13: { name: 'Desmond Hart', pos: 'WR', pro: 'CAP', age: 27, value: 6600, proj: 16.1, trend: [6500, 6600, 6700, 6600], role: 'reliable starter' },
  p14: { name: 'Owen Baptiste', pos: 'WR', pro: 'FRS', age: 24, value: 2100, proj: 9.8, trend: [800, 1200, 1700, 2100], role: 'emerging depth receiver' },
  p15: { name: 'Grady Lux', pos: 'TE', pro: 'PRA', age: 26, value: 6900, proj: 15.9, trend: [6400, 6600, 6800, 6900], role: 'best tight end in the game' },
  p16: { name: 'Noah Fenwick', pos: 'TE', pro: 'DUN', age: 28, value: 3400, proj: 10.4, trend: [3500, 3500, 3400, 3400], role: 'steady starter' },
  p17: { name: 'Mateo Quill', pos: 'TE', pro: 'BAY', age: 23, value: 2700, proj: 8.1, trend: [1900, 2200, 2500, 2700], role: 'young starter, still developing' },
  p18: { name: 'Ivan Reyes', pos: 'RB', pro: 'LAK', age: 24, value: 1500, proj: 11.9, trend: [400, 600, 1100, 1500], role: 'starts this week while the lead back is out' },
  p19: { name: 'Rico Danvers', pos: 'WR', pro: 'MET', age: 26, value: 4700, proj: 13.9, trend: [4600, 4700, 4700, 4700], role: 'second receiver, night game' },
  p20: { name: 'Lamar Teague', pos: 'WR', pro: 'DUN', age: 25, value: 3600, proj: 12.4, trend: [3300, 3400, 3500, 3600], role: 'flex starter' },
  p21: { name: 'Cole Banner', pos: 'QB', pro: 'FRS', age: 28, value: 5400, proj: 18.2, trend: [5500, 5400, 5400, 5400], role: 'second starting quarterback (superflex)' },
  p22: { name: 'Dwayne Cole', pos: 'RB', pro: 'CAP', age: 24, value: 1900, proj: 8.9, trend: [1500, 1700, 1800, 1900], role: 'backup back' },
  p23: { name: 'Pete Ashby', pos: 'WR', pro: 'PRA', age: 26, value: 1100, proj: 7.7, trend: [1200, 1200, 1100, 1100], role: 'bench receiver' },
  p24: { name: 'Hugo Brandt', pos: 'K', pro: 'DUN', age: 30, value: 0, proj: 8.1, trend: [0, 0, 0, 0], role: 'kicker' },
  p25: { name: 'Victor Lindqvist', pos: 'K', pro: 'BAY', age: 28, value: 0, proj: 7.0, trend: [0, 0, 0, 0], role: 'second kicker, never starts' },
  p26: { name: 'Frost Valley Elk', pos: 'DEF', pro: 'FRS', age: 0, value: 0, proj: 8.4, trend: [0, 0, 0, 0], role: 'team defense' },
};
// this-week projections for the L4 / L5 opponents are not needed: those opponents are given as a single weekly average (see redraft leagues below).

// ---- depth generator -----------------------------------------------------------------------------------------------------------------------
const FIRST = ['Kael', 'Brix', 'Tavian', 'Jorin', 'Marek', 'Osric', 'Lenno', 'Davin', 'Corwin', 'Hale', 'Ivor', 'Nolan', 'Pavel', 'Rurik', 'Soren', 'Ulric', 'Vance', 'Yorick', 'Zane', 'Anders', 'Bastian', 'Caden', 'Dax', 'Emeric', 'Fenn', 'Gideon', 'Halvor', 'Ignatz', 'Jasper', 'Kelvin'];
const LAST_A = ['Vel', 'Mor', 'Kes', 'Tal', 'Bram', 'Quen', 'Dra', 'Sol', 'Ren', 'Fal', 'Gar', 'Hox', 'Lin', 'Pru', 'Wex'];
const LAST_B = ['wick', 'dane', 'ford', 'lund', 'vik', 'moor', 'stead', 'holt', 'ridge', 'wyn', 'burn', 'cott'];
const TOP = { sf: { QB: 10000, RB: 8600, WR: 9300, TE: 6400 }, oneQb: { QB: 6000, RB: 8600, WR: 9300, TE: 5800 } };
const DECAY = { QB: 0.075, RB: 0.055, WR: 0.042, TE: 0.085 };
const OLD = { QB: 33, RB: 27, WR: 29, TE: 29 }, YOUNG = { QB: 25, RB: 24, WR: 24, TE: 24 };
const ppgAtRank = (pos, rank) => { const c = PPG.pos[pos].ppgByPreseasonRank; return r2(rank <= c.length ? c[rank - 1] : Math.max(0.8, c[c.length - 1] * Math.exp(-0.03 * (rank - c.length)))); };

const players = { ...castPlayers };
const used = new Set(Object.values(castPlayers).map((p) => p.name));
let nameCounter = 0;
function nextName(r) {
  for (;;) {
    nameCounter++;
    const f = FIRST[Math.floor(r() * FIRST.length)], l = LAST_A[Math.floor(r() * LAST_A.length)] + LAST_B[Math.floor(r() * LAST_B.length)], name = `${f} ${l}`;
    if (!used.has(name)) { used.add(name); return name; }
  }
}
// one generated player at a requested list rank of his position (rank 1 = best). band: o old, y young, p prime.
function genPlayer(r, id, fmt, pos, rank, band) {
  const value = Math.round(TOP[fmt][pos] * Math.exp(-DECAY[pos] * (rank - 1)) * (0.97 + 0.06 * r()));
  const age = band === 'o' ? OLD[pos] + Math.floor(r() * 5) : band === 'y' ? YOUNG[pos] - 3 + Math.floor(r() * 4) : YOUNG[pos] + 1 + Math.floor(r() * (OLD[pos] - YOUNG[pos] - 1));
  return { name: nextName(r), pos, pro: PRO[Math.floor(r() * PRO.length)], age, value, proj: ppgAtRank(pos, rank) };
}
const TOKEN = /^(QB|RB|WR|TE)(\d+)([oyp]?)$/;

// ---- league builder: teams give a "core" list of tokens like QB4o (the 4th-best free QB, old) or @p6 (a cast player), then depth is filled by seeded leftovers.
function buildLeague(spec) {
  const r = rng(spec.seed), fmt = spec.sf ? 'sf' : 'oneQb', teams = [], taken = new Set(), pool = {}, rosterOf = spec.teams.map(() => []), idMk = (k) => `${spec.id}.${String(k).padStart(3, '0')}`;
  let counter = 0;
  // the pool of generated players, best first, per position
  for (const [pos, n] of Object.entries(spec.pool)) { pool[pos] = []; for (let rank = 1; rank <= n; rank++) pool[pos].push({ rank, taken: false, pos }); }
  const mint = (pos, from, band) => {
    const e = pool[pos].find((x) => !x.taken && x.rank >= from) ?? pool[pos].find((x) => !x.taken);
    if (!e) throw new Error(`${spec.id}: nobody left for ${pos}${from}`);
    e.taken = true; const id = idMk(++counter); const band2 = band || (r() < 0.3 ? 'y' : r() < 0.45 ? 'o' : 'p');
    players[id] = genPlayer(r, id, fmt, pos, e.rank, band2); return id;
  };
  spec.teams.forEach((t, ti) => { for (const tok of t.core) { if (tok[0] === '@') { rosterOf[ti].push(tok.slice(1)); continue; } const m = TOKEN.exec(tok); if (!m) throw new Error(`bad token ${tok}`); rosterOf[ti].push(mint(m[1], +m[2], m[3] || null)); } });
  // depth: every team fills to the roster size with the best leftover players below a per-team skip (weaker teams get weaker leftovers); at most 2 more QBs, wanting bench RB/WR first
  const size = spec.starters.length + spec.bench;
  const want = ['RB', 'WR', 'WR', 'RB', 'TE', 'WR', 'QB'];
  let guard = 0;
  while (rosterOf.some((ro) => ro.length < size) && guard++ < 400) {
    spec.teams.forEach((t, ti) => {
      if (rosterOf[ti].length >= size) return;
      const have = (pos) => rosterOf[ti].filter((id) => players[id].pos === pos).length;
      const pos = want.find((p) => have(p) < (spec.keep[p] ?? 99)) ?? 'WR';
      const skip = spec.pool[pos] * (0.25 + t.skip * 0.3);
      rosterOf[ti].push(mint(pos, Math.floor(skip), null));
    });
  }
  // unrostered free agents: the WORST players of the pool, by position (replacement level; a real league has no good free agents)
  const freeAgents = [];
  for (const pos of ['QB', 'RB', 'WR', 'TE']) for (let k = 0; k < spec.faEach; k++) { const e = [...pool[pos]].reverse().find((x) => !x.taken); if (!e) break; e.taken = true; const id = idMk(++counter); players[id] = genPlayer(r, id, fmt, pos, e.rank, 'p'); freeAgents.push(id); }
  spec.teams.forEach((t, ti) => {
    const pf = (g) => Math.round(g * (88 + 3.2 * t.w[0] / (spec.games[0] / 10) * 1 + 2.6 * r()) + (t.pfAdj ?? 0) * g / spec.games[0]);
    teams.push({ id: ti + 1, name: t.name, owner: t.owner, archetype: t.archetype, w: t.w, pf: [pf(spec.games[0]), pf(spec.games[1])], maxPf: Math.round(pf(spec.games[1]) * (1.1 + 0.05 * r())), roster: rosterOf[ti], me: !!t.me });
  });
  return { id: spec.id, name: spec.name, type: 'dynasty', format: spec.format, color: spec.color, sf: spec.sf, tep: spec.tep, ppr: spec.ppr, n: spec.teams.length, season: spec.season, starters: spec.starters, bench: spec.bench, games: spec.games, teams, freeAgents, tradedPicks: spec.picks, draft: spec.draft, extraPicks: spec.extraPicks ?? [], playoffTeams: spec.playoffTeams, leagueRules: spec.rules };
}

// ---- L1 Granite Dynasty: Superflex, 12 teams, half PPR. 8 starters (QB RB RB WR WR TE FLEX SUPERFLEX) + 6 bench = 14 per team.
// w: wins after 10 games and after 14 games. Every column sums to half of (games x teams): 60 and 84.
const SF_SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], ONEQB_SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'];
const L1 = buildLeague({
  id: 'L1', name: 'Granite Dynasty', format: 'Superflex, 12 teams, half PPR', color: '#3B82F6', sf: true, tep: false, ppr: 0.5, season: 2026, seed: SEED + 1, starters: SF_SLOTS, bench: 6, games: [10, 14], playoffTeams: 6,
  pool: { QB: 44, RB: 76, WR: 96, TE: 38 }, keep: { QB: 3, RB: 5, WR: 6, TE: 2 }, faEach: 8,
  teams: [
    { name: 'Northside Anvils', owner: 'you', me: true, archetype: 'strong contender', w: [8, 11], skip: 0.1, core: ['@p1', '@p21', '@p6', '@p7', '@p22', '@p10', '@p19', '@p20', '@p23', '@p17'] },
    { name: 'Old Guard', owner: 'mgr_oldguard', archetype: 'aging contender', w: [7, 9], skip: 0.55, core: ['QB6o', 'QB16o', 'RB1o', 'RB5o', 'RB11o', 'WR5o', 'WR9o', 'WR15o', '@p16', 'TE17o'] },
    { name: 'Copper Kettles', owner: 'mgr_kettles', archetype: 'contender', w: [7, 10], skip: 0.2, core: ['QB2', 'QB14', 'RB3', 'RB9', 'WR1', 'WR8', 'WR13', 'TE2'] },
    { name: 'Harbor Lights', owner: 'mgr_lights', archetype: 'fringe', w: [6, 8], skip: 0.25, core: ['QB8', 'QB19', 'RB6', 'RB12', 'WR4', 'WR11', 'WR17', 'TE5'] },
    { name: 'Ridgeback Rovers', owner: 'mgr_rovers', archetype: 'young ascending', w: [5, 7], skip: 0.3, core: ['QB4y', 'QB20y', 'RB4y', 'RB15y', 'WR3y', 'WR10y', 'WR16y', 'TE4y'] },
    { name: 'Salt Flat Sailors', owner: 'mgr_sailors', archetype: 'pick-rich rebuild', w: [4, 5], skip: 0.6, core: ['QB22', 'QB27', 'RB17', 'RB22', 'WR19', 'WR24', 'TE12'] },
    { name: 'Moonrise Mutts', owner: 'mgr_mutts', archetype: 'weak quarterback', w: [5, 7], skip: 0.35, core: ['QB28', 'RB2', 'RB8', 'RB14', 'WR7', 'WR14', 'WR20', 'TE6'] },
    { name: 'Blue Hollow Bats', owner: 'mgr_bats', archetype: 'fringe', w: [6, 8], skip: 0.3, core: ['QB9', 'QB18', 'RB7', 'RB16', 'WR6', 'WR12', 'WR21', 'TE7'] },
    { name: 'Tin Roof Tinkers', owner: 'mgr_tinkers', archetype: 'middle', w: [5, 7], skip: 0.4, core: ['QB11', 'QB24', 'RB10', 'RB18', 'WR2', 'WR18', 'WR25', 'TE9'] },
    { name: 'Gravel Pit Gophers', owner: 'mgr_gophers', archetype: 'rebuilding', w: [3, 4], skip: 0.7, core: ['QB26', 'QB31', 'RB21', 'RB27', 'WR22', 'WR29', 'TE14'] },
    { name: 'Lantern Row', owner: 'mgr_row', archetype: 'middle', w: [2, 4], skip: 0.5, core: ['QB13', 'QB25', 'RB13', 'RB20', 'WR23', 'WR27', 'TE10'] },
    { name: 'Marsh Mallows', owner: 'mgr_mallows', archetype: 'rebuilding', w: [2, 4], skip: 0.65, core: ['QB15', 'QB30', 'RB19', 'RB25', 'WR26', 'WR30', 'TE15'] },
  ],
  // traded picks: [season, round, original team id, holder team id]. Old Guard has sold its 2027 picks; Salt Flat Sailors collected them.
  picks: [[2027, 1, 2, 6], [2027, 2, 2, 6], [2027, 3, 2, 7], [2027, 1, 10, 6], [2027, 3, 1, 3], [2028, 1, 11, 6], [2028, 2, 12, 6], [2028, 1, 7, 2], [2029, 1, 3, 2]],
  extraPicks: [],
  draft: { rule: 'reverse standings: the six teams outside the playoffs pick first, worst record first (ties: fewer points scored); then the playoff teams by how far they went', created: true, slots: null /* filled below */ },
  rules: { maxPf: false },
});

// ---- L2 Night Shift: Superflex, TE premium (+0.5 per TE catch), 12 teams. 8 starters + 6 bench.
const L2 = buildLeague({
  id: 'L2', name: 'Night Shift', format: 'Superflex, 12 teams, TE premium (+0.5 per TE catch)', color: '#A855F7', sf: true, tep: true, ppr: 0.5, season: 2026, seed: SEED + 2, starters: SF_SLOTS, bench: 6, games: [10, 14], playoffTeams: 6,
  pool: { QB: 44, RB: 76, WR: 96, TE: 38 }, keep: { QB: 3, RB: 5, WR: 6, TE: 3 }, faEach: 8,
  teams: [
    { name: 'Graveyard Crew', owner: 'you', me: true, archetype: 'fringe playoff, thin QB2, TE edge', w: [6, 8], skip: 0.3, pfAdj: -60, core: ['@p15', '@p4', '@p5', '@p13', 'RB7', 'RB13', 'WR6o', 'WR15', 'TE3'] },
    { name: 'Sun Kings', owner: 'mgr_sunkings', archetype: 'team lacking future picks', w: [7, 10], skip: 0.2, core: ['@p2', '@p3', 'QB5', 'RB23o', 'WR2', 'WR9', 'WR12', '@p14', 'TE6o'] },
    { name: 'Waiver Wired', owner: 'mgr_wired', archetype: 'substantial draft capital', w: [3, 4], skip: 0.75, core: ['QB24y', 'QB30y', 'RB19y', 'RB26y', 'WR22y', 'WR28y', 'TE12y'] },
    { name: 'Punt God', owner: 'mgr_punt', archetype: 'uncertain / middle', w: [5, 7], skip: 0.4, core: ['QB12', 'QB21', 'RB10', 'RB17', 'WR8', 'WR16', 'WR24', 'TE8'] },
    { name: 'Old Glory', owner: 'mgr_glory', archetype: 'aging fringe', w: [5, 7], skip: 0.35, core: ['QB7o', 'QB17o', 'RB4o', 'RB12o', 'WR5o', 'WR13o', 'TE5o'] },
    { name: 'Candle Works', owner: 'mgr_candle', archetype: 'contender', w: [7, 10], skip: 0.15, core: ['QB1', 'QB15', 'RB2', 'RB9', 'WR1', 'WR7', 'WR14', 'TE1'] },
    { name: 'Dune Dwellers', owner: 'mgr_dwellers', archetype: 'contender', w: [6, 9], skip: 0.25, core: ['QB6', 'QB19', 'RB5', 'RB11', 'WR3', 'WR10', 'WR18', 'TE4'] },
    { name: 'Quartz Quarry', owner: 'mgr_quartz', archetype: 'fringe', w: [6, 8], skip: 0.3, core: ['QB9', 'QB22', 'RB6', 'RB14', 'WR4', 'WR11', 'WR19', 'TE7'] },
    { name: 'Rust Belt Rams', owner: 'mgr_rust', archetype: 'middle', w: [4, 6], skip: 0.55, core: ['QB14', 'QB27', 'RB16', 'RB20', 'WR17', 'WR21', 'TE9'] },
    { name: 'Pine Needle Press', owner: 'mgr_pine', archetype: 'rebuilding', w: [4, 6], skip: 0.6, core: ['QB18', 'QB29', 'RB21', 'RB24', 'WR20', 'WR26', 'TE11'] },
    { name: 'Velvet Foxes', owner: 'mgr_velvet', archetype: 'rebuilding', w: [4, 5], skip: 0.65, core: ['QB20', 'QB31', 'RB22', 'RB27', 'WR23', 'WR27', 'TE13'] },
    { name: 'Wharf Rats', owner: 'mgr_wharf', archetype: 'rebuilding', w: [3, 4], skip: 0.7, core: ['QB25', 'QB33', 'RB25', 'RB28', 'WR25', 'WR30', 'TE14'] },
  ],
  picks: [[2027, 1, 2, 1], [2027, 2, 1, 3], [2027, 3, 2, 4], [2027, 1, 4, 3], [2027, 2, 5, 3], [2028, 1, 4, 3], [2028, 2, 3, 6], [2028, 1, 1, 5]],
  // a pick the commissioner added by hand: its original team was never recorded
  extraPicks: [{ season: 2028, round: 2, holder: 4, origin: null, note: 'added by the commissioner, original team not recorded' }],
  draft: { rule: 'Max PF order: the six teams outside the playoffs pick in order of fewest possible points (Max PF), lowest first; playoff teams by playoff finish', created: false, slots: null },
  rules: { maxPf: true },
});

// ---- L3 Practice Squad: 1QB, 10 teams, full PPR. 7 starters (QB RB RB WR WR TE FLEX) + 6 bench = 13.
const L3 = buildLeague({
  id: 'L3', name: 'Practice Squad', format: '1QB, 10 teams, full PPR', color: '#10B981', sf: false, tep: false, ppr: 1, season: 2026, seed: SEED + 3, starters: ONEQB_SLOTS, bench: 6, games: [10, 14], playoffTeams: 4,
  pool: { QB: 30, RB: 56, WR: 72, TE: 28 }, keep: { QB: 2, RB: 5, WR: 6, TE: 2 }, faEach: 8,
  teams: [
    { name: 'Rookie Contract FC', owner: 'you', me: true, archetype: 'rebuilding, lots of draft capital', w: [3, 4], skip: 0.1, pfAdj: 40, core: ['@p9', '@p11', '@p12', 'QB19', 'RB19', 'WR14', 'TE12'] },
    { name: 'Rising Tide', owner: 'mgr_tide', archetype: 'young ascending', w: [5, 7], skip: 0.25, core: ['QB16o', 'RB3y', 'RB9y', 'WR2y', 'WR7y', 'WR13y', 'TE5y'] },
    { name: 'Dead Money', owner: 'mgr_deadmoney', archetype: 'aging contender, sold its 1st', w: [8, 11], skip: 0.2, core: ['QB2o', 'RB1o', 'RB4o', 'WR9o', 'WR16o', 'TE2o'] },
    { name: 'Hail Mary U', owner: 'mgr_hailmary', archetype: 'middle', w: [4, 6], skip: 0.4, core: ['QB8', 'RB8', 'RB15', 'WR5', 'WR10', 'WR20', 'TE7'] },
    { name: 'Boxcar Bandits', owner: 'mgr_boxcar', archetype: 'contender', w: [7, 10], skip: 0.15, core: ['QB1', 'RB2', 'RB7', 'WR1', 'WR4', 'WR11', 'TE1'] },
    { name: 'Cinder Block Kings', owner: 'mgr_cinder', archetype: 'contender', w: [6, 9], skip: 0.2, core: ['QB3', 'RB5', 'RB11', 'WR3', 'WR8', 'WR15', 'TE3'] },
    { name: 'Tumbleweed Pilots', owner: 'mgr_tumble', archetype: 'middle', w: [5, 7], skip: 0.35, core: ['QB6', 'RB6', 'RB13', 'WR6', 'WR12', 'WR19', 'TE6'] },
    { name: 'Fjord Flyers', owner: 'mgr_fjord', archetype: 'fringe', w: [5, 7], skip: 0.35, core: ['QB10', 'RB10', 'RB17', 'WR17', 'WR21', 'WR27', 'TE8'] },
    { name: 'Ember Hollow', owner: 'mgr_ember', archetype: 'rebuilding', w: [4, 5], skip: 0.55, core: ['QB12', 'RB14', 'RB20', 'WR18', 'WR24', 'TE10'] },
    { name: 'Loom Street Lads', owner: 'mgr_loom', archetype: 'rebuilding', w: [3, 4], skip: 0.6, pfAdj: -60, core: ['QB14', 'RB16', 'RB22', 'WR22', 'WR28', 'TE11'] },
  ],
  // Rookie Contract FC holds Dead Money's 1st and Hail Mary U's 2nd (v1 wrongly named a team of another league here)
  picks: [[2027, 1, 3, 1], [2027, 2, 4, 1], [2027, 3, 1, 5], [2027, 2, 6, 3], [2028, 1, 2, 4], [2028, 2, 7, 1]],
  extraPicks: [],
  draft: { rule: 'commissioner override: the order of the draft is set by hand once the season ends', created: false, slots: null },
  rules: { maxPf: false },
});

// the draft slots that exist as base facts (a draft object created in Sleeper): L1 after the season, L3 on draft night. teamId -> slot in round 1.
L1.draft.slots = { 'offseason-quiet': { 12: 1, 11: 2, 10: 3, 6: 4, 9: 5, 7: 6, 5: 7, 8: 8, 4: 9, 2: 10, 1: 11, 3: 12 } };
L3.draft.slots = { 'draft-night': { 10: 1, 4: 2, 1: 3, 9: 4, 8: 5, 2: 6, 7: 7, 6: 8, 3: 9, 5: 10 } };
// L3 final playoff finish is not used: the commissioner sets the order.
// L1 playoff finish (final): champion last. Used by the reverse-standings rule for the playoff teams.
L1.playoffFinish = [5, 8, 4, 2, 1, 3]; // team ids of the six playoff teams from the earliest exit to the champion (Copper Kettles)
L2.playoffFinish = [5, 1, 8, 7, 2, 6]; // champion Candle Works

export const leaguesDynasty = { L1, L2, L3 };
export { players };

// ---- pick prices (invented provider rows, FantasyCalc-like names). 2029 rows are missing on purpose (the pick method must borrow).
// Superflex rows and 1QB rows are separate authored tables: v1 priced the 1QB league with superflex numbers.
const ROUNDS = { 1: { generic: 2966, early: 5347, mid: 3520, late: 2772 }, 2: { generic: 1310, early: 1650, mid: 1290, late: 1080 }, 3: { generic: 760, early: 910, mid: 740, late: 650 } };
const ORD = { 1: '1st', 2: '2nd', 3: '3rd' };
function rows(factor2027, factor2028) {
  const out = [];
  for (const [year, f] of [[2027, factor2027], [2028, factor2028]]) for (const [rd, t] of Object.entries(ROUNDS)) for (const [tier, v] of Object.entries(t)) out.push({ name: tier === 'generic' ? `${year} ${ORD[rd]}` : `${year} ${ORD[rd]} (${tier[0].toUpperCase()}${tier.slice(1)})`, value: Math.round(v * f * (year === 2028 ? (rd === '1' ? 0.83 : rd === '2' ? 0.89 : 0.93) : 1)) });
  return out;
}
export const pickRows = { sf: rows(1, 1), oneQb: rows(0.8, 0.8) };
export const pickRowNotes = '2027 superflex rows are the v1 provider rows (generic 1st 2966, Early 5347, Mid 3520, Late 2772). 2028 is the 2027 row times the observed one-year ratio of the round (0.83, 0.89, 0.93). 1QB rows are 0.8 of the superflex rows. There are no 2029 rows on purpose.';

// ---- redraft leagues: only the owner's own team is detailed. Opponents are given as standings (record, points scored) and, for this week, one opponent.
function standings(names, wins, games, base, step) { return names.map((name, i) => ({ id: i + 1, name, w: wins[i], l: games - wins[i], pf: Math.round(games * (base + step * (wins[i] - 5)) + (i * 7) % 19) })); }
const L4names = ["Larry's Leftovers", 'Mud Season', 'Graph Paper Gang', 'Late Night Lynx Club', 'Sandbar Saints', 'Kettle Corn Kings', 'Wild Card Wizards', 'Pebble Beach Boys', 'Soup Kitchen', 'Twine & Thread', 'Orchard Row', 'Brass Band'];
const L5names = ['Fourth Quarter Heroes', 'Cold Open', 'Paper Planes', 'Moss Hill', 'Night Owls FC', 'Rope Swing', 'Gear Heads', 'Sunday Silver', 'Tide Pool', 'Last Place Larry'];
export const redraft = {
  L4: { id: 'L4', name: 'Hail Larry', type: 'redraft', format: '1QB, 12 teams, half PPR', n: 12, color: '#F59E0B', ppr: 0.5, starters: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'], games: [10, 14], playoffTeams: 6, myTeam: 1,
    teams: standings(L4names, [7, 8, 6, 6, 5, 5, 5, 5, 4, 4, 3, 2], 10, 108, 3),
    opponent: { team: 5, week: 11 },
    roster: ['L4.003', 'L4.007', 'p7', 'p8', 'p22', 'L4.006', 'L4.001', 'L4.002', 'p23', 'L4.005', 'L4.004', 'L4.008', 'p24', 'p25', 'p26'],
    setLineup: { QB: ['L4.003'], RB: ['p7', 'p8'], WR: ['L4.001', 'L4.002'], TE: ['L4.004'], FLEX: ['p22'], K: ['p24'], DEF: ['p26'] },
    freeAgents: ['p18', 'p14'],
    extra: {
      'L4.001': { name: 'Cal Westbrook', pos: 'WR', pro: 'MET', age: 27, value: 3000, proj: 13.1, role: 'starting receiver' },
      'L4.002': { name: 'Tomas Brecken', pos: 'WR', pro: 'DUN', age: 29, value: 2000, proj: 11.3, role: 'starting receiver' },
      'L4.003': { name: 'Jonah Pell', pos: 'QB', pro: 'CAP', age: 31, value: 4600, proj: 19.8, role: 'starting quarterback' },
      'L4.004': { name: 'Gideon Harlow', pos: 'TE', pro: 'LAK', age: 27, value: 2400, proj: 9.1, role: 'starting tight end' },
      'L4.005': { name: 'Wes Corliss', pos: 'WR', pro: 'FRS', age: 24, value: 1300, proj: 8.2, role: 'bench receiver' },
      'L4.006': { name: 'Dray Mckell', pos: 'RB', pro: 'PRA', age: 25, value: 900, proj: 6.1, role: 'bench back' },
      'L4.007': { name: 'Silas Orme', pos: 'QB', pro: 'IRN', age: 34, value: 800, proj: 13.5, role: 'backup quarterback' },
      'L4.008': { name: 'Perry Voss', pos: 'TE', pro: 'BAY', age: 29, value: 600, proj: 5.4, role: 'backup tight end' },
    } },
  L5: { id: 'L5', name: 'Garbage Time', type: 'redraft', format: '1QB, 10 teams, full PPR', n: 10, color: '#EF4444', ppr: 1, starters: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'], games: [10, 14], playoffTeams: 4, myTeam: 1,
    teams: standings(L5names, [5, 7, 6, 6, 5, 5, 5, 4, 4, 3], 10, 118, 2.5),
    opponent: { team: 2, week: 11 },
    roster: ['L5.001', 'p8', 'L5.002', 'L5.003', 'p13', 'L5.004', 'L5.005', 'L5.006', 'p23', 'L5.007', 'p24', 'p26'],
    setLineup: { QB: ['L5.001'], RB: ['L5.002', 'p8'], WR: ['L5.004', 'L5.005'], TE: ['L5.006'], FLEX: ['L5.003'], K: ['p24'], DEF: ['p26'] },
    freeAgents: ['p18'],
    extra: {
      'L5.001': { name: 'Ari Whitlock', pos: 'QB', pro: 'LAK', age: 29, value: 4100, proj: 19.0, role: 'starting quarterback' },
      'L5.002': { name: 'Perrin Dax', pos: 'RB', pro: 'BAY', age: 26, value: 4500, proj: 15.5, role: 'lead back' },
      'L5.003': { name: 'Mace Orrin', pos: 'RB', pro: 'IRN', age: 27, value: 3000, proj: 9.9, role: 'second back' },
      'L5.004': { name: 'Emil Strand-Voss', pos: 'WR', pro: 'FRS', age: 28, value: 3300, proj: 14.4, role: 'starting receiver' },
      'L5.005': { name: 'Joss Calder', pos: 'WR', pro: 'CAP', age: 25, value: 2600, proj: 11.8, role: 'starting receiver' },
      'L5.006': { name: 'Nils Havering', pos: 'TE', pro: 'MET', age: 26, value: 2900, proj: 10.2, role: 'starting tight end' },
      'L5.007': { name: 'Rafe Quimby', pos: 'QB', pro: 'DUN', age: 33, value: 700, proj: 12.0, role: 'backup quarterback' },
    } },
};
for (const lg of Object.values(redraft)) Object.assign(players, lg.extra);

// ---- the injury practice-report table (an authored assumption, ASSUMED): chance that a player on his LAST report plays
export const playOdds = { Full: 0.95, Limited: 0.6, DNP: 0.1, ruledOut: 0 };

// ---- the rookie class of the live-draft clock (1QB league L3). value: invented list value; rank: the owner's own ranking; pos; the college is invented.
export const prospects = [
  { id: 'r1', name: 'Tyrell Banks', pos: 'WR', college: 'invented State', age: 21, value: 5400, rank: 1 },
  { id: 'r2', name: 'Micah Doyle', pos: 'RB', college: 'Harlow Tech', age: 21, value: 5600, rank: 2 },
  { id: 'r3', name: 'Quentin Adair', pos: 'QB', college: 'North Marsh', age: 22, value: 4900, rank: 3 },
  { id: 'r4', name: 'Luis Ferro', pos: 'RB', college: 'Coastline', age: 21, value: 4100, rank: 4 },
  { id: 'r5', name: 'Darnell Shaw', pos: 'WR', college: 'Pinecrest', age: 22, value: 3900, rank: 5 },
  { id: 'r6', name: 'Rene Ocampo', pos: 'WR', college: 'Sabine A&M', age: 21, value: 3300, rank: 6 },
  { id: 'r7', name: 'Colby Thrush', pos: 'RB', college: 'Granite Valley', age: 22, value: 2900, rank: 7 },
  { id: 'r8', name: 'Isaiah Penn-Marek', pos: 'WR', college: 'Lake Ridge', age: 22, value: 2600, rank: 8 },
  { id: 'r9', name: 'Ben Ashworth', pos: 'TE', college: 'Westfield', age: 22, value: 2200, rank: 9 },
  { id: 'r10', name: 'Gabe Torrance', pos: 'QB', college: 'Prairie Poly', age: 23, value: 1900, rank: 10 },
];
// v2.1: the same class; r1's college was the placeholder "invented State" in v2 (kept above so that v2 regenerates byte-identically)
export const prospects21 = prospects.map((p) => (p.id === 'r1' ? { ...p, college: 'Ironwood State' } : { ...p }));
// picks already made on draft night: slot -> prospect id
export const draftMade = { 1: 'r2' };
// a trade-down offer on the table on draft night: Rising Tide (team 2, holds 1.06) offers 1.06 plus its 2028 2nd for your 1.03.
export const draftOffer = { from: 2, theirSlots: [6], theirPicks: [{ season: 2028, round: 2, orig: 2 }], mySlots: [3] };

// v2.2: the two price scales of the world, with the fixed words a screen shows for each, and which field holds which (JSON-pointer patterns, * = any one key).
// Both are legitimate; they must never be added together or compared with each other.
export const priceScales = {
  list: { label: 'list price', means: 'The consensus value list of the league format (what a price list publishes for a player or a draft pick). The pick sheet (methods A to D, ceiling, floor), the trade-down valuation, the price-list value of players and prospects and the live-draft scores are on this scale.' },
  trade: { label: 'trade-engine price', means: 'What the trade engine expects a manager to really pay in a trade: the list rank turned into a price on the curve of real accepted trades, scaled to the league. Every offer, counter, scenario, buy and sell list, player value for your team, next-year value and the draft-capital rank are on this scale.' },
};
export const priceFields = [
  ['/players/*/value', 'list'], ['/players/*/trend/*', 'list'], ['/prospects/*/value', 'list'],
  ['/demos/playerIntelligence/kessler/listValue', 'list'], ['/demos/playerIntelligence/kessler/trend/*', 'list'],
  ['/demos/draftCapital/*/*/picks/*/A', 'list'], ['/demos/draftCapital/*/*/picks/*/B', 'list'], ['/demos/draftCapital/*/*/picks/*/C', 'list'], ['/demos/draftCapital/*/*/picks/*/D', 'list'],
  ['/demos/draftCapital/*/*/picks/*/ceiling', 'list'], ['/demos/draftCapital/*/*/picks/*/floor', 'list'],
  ['/demos/draftCapital/*/*/otherPicks/*/A', 'list'], ['/demos/draftCapital/*/*/otherPicks/*/B', 'list'], ['/demos/draftCapital/*/*/otherPicks/*/C', 'list'], ['/demos/draftCapital/*/*/otherPicks/*/D', 'list'],
  ['/demos/draftCapital/*/*/otherPicks/*/ceiling', 'list'], ['/demos/draftCapital/*/*/otherPicks/*/floor', 'list'],
  ['/demos/draftCapital/*/*/listTotals/*', 'list'],
  ['/demos/draftCapital/*/*/picks/*/tradePrice', 'trade'], ['/demos/draftCapital/*/*/otherPicks/*/tradePrice', 'trade'], ['/demos/draftCapital/*/*/tradedAway/*/tradePrice', 'trade'], ['/demos/draftCapital/*/*/tradeTotal', 'trade'],
  ['/demos/liveDraft/board/rows/*/value', 'list'], ['/demos/liveDraft/board/rows/*/score', 'list'], ['/demos/liveDraft/board/takeScore', 'list'], ['/demos/liveDraft/board/margin', 'list'], ['/demos/liveDraft/board/ifGone/*/score', 'list'],
  ['/demos/liveDraft/tradeDown/give/*', 'list'], ['/demos/liveDraft/tradeDown/slot/*', 'list'], ['/demos/liveDraft/tradeDown/future/*', 'list'], ['/demos/liveDraft/tradeDown/net/*', 'list'],
  ['/assessments/*/*/aging/*/now', 'trade'], ['/assessments/*/*/aging/*/later', 'trade'],
  ['/demos/quietDay/*/targets/*/*/A', 'trade'], ['/demos/quietDay/*/targets/*/*/B', 'trade'],
  ['/demos/quietDay/*/firstBuyValues/market', 'trade'], ['/demos/quietDay/*/firstBuyValues/futureValue', 'trade'], ['/demos/quietDay/*/firstBuyValues/valueForYou', 'trade'], ['/demos/quietDay/*/firstBuyValues/acquisitionCeiling', 'trade'], ['/demos/quietDay/*/firstBuyValues/sellingFloor', 'trade'],
  ['/demos/playerIntelligence/kessler/market', 'trade'], ['/demos/playerIntelligence/kessler/futureValue', 'trade'], ['/demos/playerIntelligence/kessler/valueForYou', 'trade'], ['/demos/playerIntelligence/kessler/acquisitionCeiling', 'trade'], ['/demos/playerIntelligence/kessler/sellingFloor', 'trade'],
  ['**/evaluation/hold/nextYear', 'trade'], ['**/evaluation/accept/nextYear', 'trade'], ['**/evaluation/accept/marketGive', 'trade'], ['**/evaluation/accept/marketGet', 'trade'],
  ['**/evaluation/values/market/*', 'trade'], ['**/evaluation/values/nextYearNet', 'trade'], ['**/evaluation/values/nextYearExpected', 'trade'], ['**/evaluation/flip/nextYear', 'trade'],
  ['**/evaluation/items/*/*/tradePrice', 'trade'],
  ['**/counter/works/*/nextYearExpected', 'trade'], ['**/counter/works/*/nextYearCounted', 'trade'], ['**/counter/works/*/tradePrice', 'trade'],
  ['**/counter/cover/nextYearExpected', 'trade'], ['**/counter/cover/nextYearCounted', 'trade'], ['**/counter/cover/tradePrice', 'trade'],
  ['**/counter/near/nextYearExpected', 'trade'], ['**/counter/near/nextYearCounted', 'trade'], ['**/counter/near/tradePrice', 'trade'],
  ['/demos/counteroffer/search/near/nextYearExpected', 'trade'], ['/demos/counteroffer/search/near/nextYearCounted', 'trade'], ['/demos/counteroffer/search/near/tradePrice', 'trade'],
  ['/demos/incomingTrades/t2/packages/*/market/*', 'trade'], ['/demos/incomingTrades/t2/packages/*/nextYear', 'trade'], ['/demos/incomingTrades/t2/packages/*/nextYearCounted', 'trade'], ['/demos/incomingTrades/t2/packages/*/grossIncoming', 'trade'],
  ['/demos/incomingTrades/t2/grossAMinusB', 'trade'], ['/demos/incomingTrades/t2/netMarketA', 'trade'], ['/demos/incomingTrades/t2/netMarketB', 'trade'],
  ['/demos/counteroffer/otherMode/nextYear', 'trade'],
  ['/demos/scenarioComparison/plans/*/evaluation/nextYear', 'trade'], ['/demos/scenarioComparison/plans/*/evaluation/marketGive', 'trade'], ['/demos/scenarioComparison/plans/*/evaluation/marketGet', 'trade'], ['/demos/scenarioComparison/plans/*/marketNet', 'trade'],
  ['/demos/scenarioComparison/plans/*/evaluation/capital/before', 'trade'], ['/demos/scenarioComparison/plans/*/evaluation/capital/after', 'trade'],
  ['/demos/scenarioComparison/plans/*/evaluation/capital/picksBefore/*/tradePrice', 'trade'], ['/demos/scenarioComparison/plans/*/evaluation/capital/picksAfter/*/tradePrice', 'trade'],
];

// v2.3: a counter change also carries the trade-engine price of the piece it takes out (removedTradePrice)
export const priceFields23 = [...priceFields, ['**/counter/works/*/removedTradePrice', 'trade'], ['**/counter/cover/removedTradePrice', 'trade'], ['**/counter/near/removedTradePrice', 'trade'], ['/demos/counteroffer/search/near/removedTradePrice', 'trade']];

// ---- everything above, in one object. world.v2.calcs.json refers to values here by path ("src:players.p1.age").
export const assumptions = { sims: 2000, seeds: [1, 2, 3, 4, 5], weeklySd: 20, needFactors: { strength: 0.9, average: 1, weakness: 1.15 }, note: 'ASSUMED: redraft weekly scores are normal draws with this spread around the points per game so far; the opponents of the redraft leagues are only known by their average' };
export const SOURCE = {
  seed: SEED, assumptions, proTeams, clocks, players, leagues: { ...leaguesDynasty, ...redraft }, pickRows, pickRowNotes, playOdds, prospects, prospects21, draftMade, draftOffer, priceScales, priceFields, priceFields23,
};
