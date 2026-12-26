// Synthetic dynasty leagues in Sleeper's own shape (rosters, users, players list, traded picks, NFL state) plus an INVENTED FantasyCalc-like price table.
// Every name, team, number and price here is made up. Nothing is read from Sleeper, FantasyCalc or any other source; there is no network access.
// The leagues are built so that each team TYPE the owner asked for is reachable, but the types are only INTENTIONS: the real engine (prototypes/trade) labels
// every team afterwards, and TEAM_TYPES[].expect says what the engine's own signals should show. If it does not, test/dynasty-proto.test.mjs documents it.
import { rng } from '../../test/shared/js/prng.mjs';

export const INVENTED = 'INVENTED: every player, team, price and record on this page is made up. No real league, manager or player, no real FantasyCalc data.';

// ---- the nine team types (plus plain filler teams). expect(sig) gets the engine's signals (analysis.mjs, typeSignals) and says whether the intention shows.
export const TEAM_TYPES = {
  'strong-contender': { label: 'Strong contender', intent: 'a deep roster with several top players and a winning record' },
  'aging-contender': { label: 'Aging contender', intent: 'wins now with stars who are 29 or older and little young value behind them' },
  fringe: { label: 'Fringe playoff team', intent: 'middle of the league: neither a favourite nor out of it' },
  'young-ascending': { label: 'Young ascending team', intent: 'young starters and prospects: weak now, valuable next year' },
  rebuilding: { label: 'Rebuilding team', intent: 'little chance this season and little to trade for the future either' },
  'pick-rich': { label: 'Team with substantial draft capital', intent: 'holds many extra future first- and second-round picks of other teams' },
  'pick-poor': { label: 'Team lacking future picks', intent: 'traded most of its own future picks away' },
  'weak-qb': { label: 'Superflex team with weak QB depth', intent: 'one startable quarterback and nobody behind him' },
  'te-edge': { label: 'TE-premium team with a positional advantage', intent: 'owns the two best tight ends in a league that pays extra for the position' },
  filler: { label: 'Middle of the league', intent: 'an ordinary team that makes the league complete' },
};

const FIRST = ['Kael', 'Dorian', 'Brix', 'Tavian', 'Jorin', 'Marek', 'Osric', 'Lenno', 'Davin', 'Corwin', 'Hale', 'Ivor', 'Nolan', 'Pavel', 'Quill', 'Rurik', 'Soren', 'Teague', 'Ulric', 'Vance', 'Wren', 'Yorick', 'Zane', 'Anders'];
const PRE = ['Vel', 'Mor', 'Kes', 'Tal', 'Bram', 'Quen', 'Dra', 'Sol', 'Ren', 'Fal', 'Gar', 'Hox'];
const SUF = ['wick', 'dane', 'ford', 'lund', 'vik', 'moor', 'stead', 'holt', 'ridge', 'wyn'];
const TEAM_NAMES = ['Ironvale Herons', 'Copperfield Badgers', 'Lantern Hollow Owls', 'Saltmarsh Kestrels', 'Pinewick Moose', 'Driftwood Lynx', 'Harrow Peak Bison', 'Tidewater Stoats', 'Ashgrove Rooks', 'Mistral Vale Elk', 'Quarry Lane Hares', 'Northgate Voles'];

const TOP = { sf: { QB: 10000, RB: 8600, WR: 9300, TE: 6400 }, oneQb: { QB: 6000, RB: 8600, WR: 9300, TE: 5800 } };
const DECAY = { QB: 0.075, RB: 0.055, WR: 0.042, TE: 0.085 };
const OLD = { QB: 33, RB: 27, WR: 29, TE: 29 }, YOUNG = { QB: 25, RB: 24, WR: 24, TE: 24 };

// ---- the leagues. core: tokens like "QB1" (best free QB at rank 1 or lower), "RB2o" (old), "WR5y" (young), "TE3p" (prime age).
export const LEAGUE_SPECS = {
  'sf-tep': {
    key: 'sf-tep', name: 'Invented Superflex TE-Premium League', short: 'Superflex, TE premium, 12 teams, week 9', n: 12, sf: true, tep: true, season: '2027', status: 'in_season', nfl: { season_type: 'regular', week: 9 },
    bench: 12, taxi: 3, ir: 2, rounds: 4, pool: { QB: 64, RB: 120, WR: 150, TE: 56 }, want: { QB: 4, RB: 9, WR: 10, TE: 4 }, seed: 20271,
    teams: [
      { type: 'strong-contender', record: [7, 1], core: ['QB2', 'QB11', 'RB3', 'RB10', 'WR2', 'WR8', 'WR13', 'TE4', 'RB19'], fill: 0.4 },
      { type: 'aging-contender', record: [6, 2], core: ['QB4o', 'QB15', 'RB1o', 'RB7o', 'WR3o', 'WR6o', 'WR12o', 'TE5o'], fill: 0.3, aging: true },
      { type: 'fringe', record: [4, 4], core: ['QB7', 'QB14', 'RB6', 'RB12', 'WR5', 'WR11', 'WR15', 'TE7'], fill: 0.35, irTop: 'RB' },
      { type: 'young-ascending', record: [3, 5], core: ['QB3y', 'QB17y', 'RB3y', 'RB9y', 'WR1y', 'WR5y', 'WR9y', 'WR14y', 'TE3y'], fill: 0.45, young: true },
      { type: 'rebuilding', record: [1, 7], core: ['QB22o', 'QB29', 'RB13o', 'RB19o', 'WR15o', 'WR20o', 'TE12o'], fill: 0.7 },
      { type: 'pick-rich', record: [2, 6], core: ['QB18', 'QB22', 'RB16', 'RB21', 'WR14', 'WR19', 'WR22', 'TE10'], fill: 0.5 },
      { type: 'pick-poor', record: [5, 3], core: ['QB25', 'QB30', 'RB4', 'RB11', 'WR7', 'WR10', 'WR16', 'TE9'], fill: 0.3 },
      { type: 'weak-qb', record: [4, 4], core: ['QB10', 'RB2', 'RB9', 'RB17', 'WR18', 'WR20', 'WR23', 'TE12'], fill: 0.35, noQb: true },
      { type: 'te-edge', record: [5, 3], core: ['QB6', 'QB16', 'TE1', 'TE2', 'RB8', 'RB15', 'WR21'], fill: 0.35 },
      { type: 'filler', record: [4, 4], core: ['QB1', 'QB8', 'QB19', 'RB14', 'RB22', 'WR24', 'TE8'], fill: 0.35 }, // QB-rich: owns the best passer and two more starters
      { type: 'filler', record: [3, 5], core: ['QB21', 'QB23', 'RB18', 'RB20', 'WR25', 'WR27', 'TE11'], fill: 0.4 },
      { type: 'filler', record: [5, 3], core: ['QB24', 'QB26', 'RB23', 'RB24', 'WR28', 'WR29', 'TE13'], fill: 0.45 },
    ],
    // [season, round, original team, holder now]: pick-rich holds a lot, pick-poor has sold its own.
    picks: [
      [2028, 1, 2, 6], [2029, 1, 2, 6], [2028, 1, 4, 6], [2029, 1, 5, 6], [2028, 2, 3, 6], [2029, 2, 4, 9], [2030, 1, 11, 6], [2028, 1, 12, 9], [2028, 2, 5, 9], [2029, 2, 5, 9],
      [2028, 1, 7, 1], [2029, 1, 7, 2], [2030, 1, 7, 2], [2028, 2, 7, 5], [2029, 2, 7, 12], [2030, 2, 7, 9], [2028, 3, 7, 10], [2029, 3, 7, 11], [2030, 3, 7, 2], [2028, 4, 7, 12],
      [2029, 4, 7, 6], [2030, 4, 7, 4], [2030, 1, 3, 8], [2029, 2, 8, 5],
    ],
  },
  'oneqb': {
    key: 'oneqb', name: 'Invented 1QB League (off-season)', short: '1QB, 10 teams, after the season', n: 10, sf: false, tep: false, season: '2027', status: 'complete', nfl: { season_type: 'off', week: 0 },
    bench: 12, taxi: 3, ir: 2, rounds: 4, pool: { QB: 44, RB: 90, WR: 110, TE: 44 }, want: { QB: 3, RB: 9, WR: 10, TE: 3 }, seed: 20272,
    teams: [
      { type: 'strong-contender', record: [11, 3], core: ['QB1', 'RB2', 'RB4', 'WR1', 'WR4', 'WR6', 'TE2', 'RB9'], fill: 0 },
      { type: 'aging-contender', record: [10, 4], core: ['QB4o', 'RB1o', 'RB5o', 'WR2o', 'WR5o', 'WR8o', 'TE1o'], fill: 0.4, aging: true },
      { type: 'fringe', record: [7, 7], core: ['QB6', 'RB8', 'RB12', 'WR9', 'WR11', 'WR14', 'TE6'], fill: 0.25 },
      { type: 'young-ascending', record: [6, 8], core: ['QB4y', 'RB3y', 'RB8y', 'WR1y', 'WR4y', 'WR8y', 'WR12y', 'TE3y'], fill: 0.45, young: true },
      { type: 'rebuilding', record: [2, 12], core: ['QB18', 'RB24', 'WR22', 'WR28', 'TE14'], fill: 0.7 },
      { type: 'pick-rich', record: [4, 10], core: ['QB14', 'RB16', 'RB19', 'WR13', 'WR17', 'WR19', 'TE9'], fill: 0.5 },
      { type: 'pick-poor', record: [9, 5], core: ['QB3', 'RB7', 'RB11', 'WR5', 'WR10', 'WR12', 'TE8'], fill: 0.2 },
      { type: 'filler', record: [8, 6], core: ['QB5', 'QB9', 'RB3', 'RB14', 'WR15', 'WR16', 'TE4'], fill: 0.3 },
      { type: 'filler', record: [5, 9], core: ['QB10', 'RB13', 'RB15', 'WR18', 'WR20', 'TE7'], fill: 0.4 },
      { type: 'filler', record: [7, 7], core: ['QB7', 'RB17', 'WR21', 'WR23', 'TE10'], fill: 0.45 },
    ],
    picks: [
      [2028, 1, 1, 6], [2029, 1, 3, 6], [2028, 1, 4, 6], [2029, 1, 5, 6], [2028, 2, 2, 6], [2029, 2, 4, 6], [2030, 1, 9, 6],
      [2028, 1, 7, 1], [2029, 1, 7, 2], [2030, 1, 7, 2], [2028, 2, 7, 5], [2029, 2, 7, 8], [2030, 2, 7, 9], [2028, 3, 7, 10], [2029, 3, 7, 4], [2030, 3, 7, 2], [2028, 4, 7, 8], [2029, 4, 7, 6], [2030, 4, 7, 4],
    ],
  },
};
export const LEAGUE_KEYS = Object.keys(LEAGUE_SPECS);

const ageBand = (pos, age) => (age >= OLD[pos] ? 'o' : age <= YOUNG[pos] ? 'y' : 'p');

// ---- the player pool of one league: positions ranked best first, value from a smooth curve (the invented "FantasyCalc-like" list)
function makePool(spec) {
  const r = rng(spec.seed), top = TOP[spec.sf ? 'sf' : 'oneQb'], used = new Set(), byPos = {}, players = {}, order = [];
  let n = 0;
  const nameFor = (k) => { for (let j = 0; ; j++) { const f = FIRST[(k * 11 + Math.floor(k / 120) + j) % FIRST.length], l = PRE[(k * 5 + j) % PRE.length] + SUF[(k * 7 + Math.floor(k / 12) + j) % SUF.length], name = `${f} ${l}`; if (!used.has(name)) { used.add(name); return [f, l]; } } };
  for (const [pos, count] of Object.entries(spec.pool)) {
    byPos[pos] = [];
    for (let rank = 1; rank <= count; rank++) {
      const id = String(9100000 + n++), [first, last] = nameFor(n), x = r(), young = x < 0.3, old = x > 0.62; // about 30% young, 32% old at every rank
      const age = young ? (pos === 'QB' ? 22 : 21) + Math.floor(r() * (pos === 'QB' ? 4 : 4)) : old ? OLD[pos] + Math.floor(r() * 5) : YOUNG[pos] + 1 + Math.floor(r() * (OLD[pos] - YOUNG[pos] - 1));
      const raw = Math.max(40, Math.round(top[pos] * Math.exp(-DECAY[pos] * (rank - 1)))), exp = Math.max(0, Math.floor(age) - 22);
      players[id] = { player_id: id, first_name: first, last_name: last, position: pos, fantasy_positions: [pos], team: 'XXX', age, years_exp: exp, injury_status: null, status: 'Active', active: true };
      const e = { id, pos, rank, value: raw, age }; byPos[pos].push(e); order.push(e);
    }
  }
  return { players, byPos, order };
}

const TOKEN = /^(QB|RB|WR|TE)(\d+)([oyp]?)$/;

// ---- everything one league needs, in the shape the app holds it. { input, spec, teamTypes, notes }. `me`: roster id the owner plays.
export function buildLeague(key, { me = 1, curves } = {}) {
  const spec = LEAGUE_SPECS[key]; if (!spec) throw new Error(`Unknown league ${key}`);
  const { players, byPos, order } = makePool(spec), taken = new Set(), rosterOf = spec.teams.map(() => []), limit = (spec.sf ? 10 : 8) + spec.bench, offseason = spec.status === 'complete', irOf = (t) => (offseason ? 0 : Math.min(spec.ir, 1 + (t.irTop ? 1 : 0))), // in the off-season nobody is hurt and the engine counts reserve players as active, so the fixture holds none
     perOf = (ti) => limit + spec.taxi + irOf(spec.teams[ti]); // legal: active (not taxi, not IR) = limit exactly
  const claim = (ti, pos, from, band) => {
    const e = byPos[pos].find((p) => !taken.has(p.id) && p.rank >= from && (!band || ageBand(pos, p.age) === band));
    if (!e) throw new Error(`League ${key}: nobody left for ${pos}${from}${band}`);
    taken.add(e.id); rosterOf[ti].push(e.id);
  };
  // 1. the core players of each team, in the order the teams are listed (stars first)
  spec.teams.forEach((t, ti) => { for (const tok of t.core) { const m = TOKEN.exec(tok); if (!m) throw new Error(`bad token ${tok}`); claim(ti, m[1], +m[2], m[3] || null); } });
  const coreIds = new Set(rosterOf.flat());
  // 2. fill to the roster size: round-robin over the leftovers, best first, each team skipping the top `fill` share of them (weaker teams get the worse leftovers)
  const need = spec.teams.map((t, ti) => { const have = {}; for (const id of rosterOf[ti]) have[players[id].position] = (have[players[id].position] ?? 0) + 1; return Object.fromEntries(Object.entries(spec.want).map(([p, w]) => [p, Math.max(0, w - (have[p] ?? 0))])); });
  const left = () => order.filter((e) => !taken.has(e.id)).sort((a, b) => b.value - a.value);
  let guard = 0;
  while (rosterOf.some((r, i) => r.length < perOf(i)) && guard++ < 400) {
    for (let ti = 0; ti < spec.teams.length; ti++) {
      if (rosterOf[ti].length >= perOf(ti)) continue;
      const l = left(), start = Math.floor(spec.teams[ti].fill * l.length * 0.5);
      const noQb = spec.teams[ti].noQb, haveQb = rosterOf[ti].filter((id) => players[id].position === 'QB').length, okQb = (x) => !noQb || x.pos !== 'QB' || (x.rank >= 40 && haveQb < 2); // a team without quarterback depth holds one scrub at most
      const wantPos = (e) => okQb(e) && need[ti][e.pos] > 0;
      let e = l.slice(start).find(wantPos) ?? l.slice(start).find(okQb) ?? l[l.length - 1];
      taken.add(e.id); rosterOf[ti].push(e.id); if (need[ti][e.pos] > 0) need[ti][e.pos]--;
    }
  }
  // 2b. a real league has no good free agents: while the best free player at a position is worth more than the worst fill player on a roster, they swap
  for (const pos of Object.keys(byPos)) for (let guard2 = 0; guard2 < 200; guard2++) {
    const free = order.filter((e) => e.pos === pos && !taken.has(e.id)).sort((a, b) => b.value - a.value)[0];
    const worst = rosterOf.flatMap((r, ti) => r.filter((id) => !coreIds.has(id) && players[id].position === pos).map((id) => ({ ti, id, v: order.find((e) => e.id === id).value }))).sort((a, b) => a.v - b.v)[0];
    if (!free || !worst || free.value <= worst.v) break;
    rosterOf[worst.ti][rosterOf[worst.ti].indexOf(worst.id)] = free.id; taken.delete(worst.id); taken.add(free.id);
  }
  // 3. taxi (the three lowest-priced players become rookies on the taxi squad) and injured reserve
  const priceOf = Object.fromEntries(order.map((e) => [e.id, e.value]));
  const rosters = spec.teams.map((t, ti) => {
    const ids = [...rosterOf[ti]].sort((a, b) => priceOf[b] - priceOf[a]), bottom = ids.slice(-spec.taxi), rest = ids.slice(0, ids.length - spec.taxi);
    for (const id of bottom) { players[id].age = 21 + (priceOf[id] % 2) * 0.5; players[id].years_exp = 0; }
    const reserve = []; // one injured player from the lower middle of the roster, and for some teams a hurt starter
    if (t.irTop) { const e = rest.find((id) => players[id].position === t.irTop); if (e) reserve.push(e); }
    for (const id of rest.slice(Math.floor(rest.length * 0.55))) { if (reserve.length >= irOf(t)) break; if (!reserve.includes(id)) reserve.push(id); }
    for (const id of reserve) players[id].injury_status = 'IR';
    return { roster_id: ti + 1, owner_id: `9000000000${String(ti + 1).padStart(6, '0')}`, players: ids, taxi: bottom, reserve, settings: { wins: t.record[0], losses: t.record[1], ties: 0 }, co_owners: [] };
  });
  const usersById = Object.fromEntries(rosters.map((r, i) => [r.owner_id, { user_id: r.owner_id, display_name: `Manager ${i + 1}`, metadata: { team_name: TEAM_NAMES[i] } }]));
  const consensus = new Map(order.map((e) => [e.id, { value: e.value }]));
  const roster_positions = [...(spec.sf ? ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX'] : ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'FLEX']), ...Array(spec.bench).fill('BN')];
  const league = { league_id: `900000000000${spec.sf ? 1 : 2}`, name: spec.name, season: spec.season, status: spec.status, total_rosters: spec.n, roster_positions,
    scoring_settings: { rec: 0.5, bonus_rec_te: spec.tep ? 0.5 : 0 },
    settings: { type: 2, taxi_slots: spec.taxi, taxi_years: 1, reserve_slots: spec.ir, reserve_allow_out: 1, draft_rounds: spec.rounds, playoff_week_start: 15, playoff_teams: 6, trade_deadline: 13 } };
  const tradedPicks = spec.picks.map(([season, round, orig, holder]) => ({ season: String(season), round, roster_id: orig, owner_id: holder, previous_owner_id: orig }));
  const teamTypes = Object.fromEntries(spec.teams.map((t, i) => [i + 1, t.type]));
  const input = { league, leagueType: 'dynasty', rosters, usersById, players, consensus, rankingLookup: null, tradedPicks, nflState: spec.nfl, myUserId: rosters[me - 1].owner_id, curves };
  return { input, spec, teamTypes, teamNames: TEAM_NAMES.slice(0, spec.n), limit };
}

// ---- an INVENTED price list for picks, FantasyCalc-like (same row names). Clearly not FantasyCalc's numbers. 2030 has no rows on purpose: the pick method then
// shows how it borrows from the earlier years.
export function pickRows(key) {
  const spec = LEAGUE_SPECS[key], f = spec.sf ? 1 : 0.8, rows = [];
  const base = { 1: { Early: 5200, Mid: 3450, generic: 2900, Late: 2700 }, 2: { Early: 2250, Mid: 1900, generic: 1750, Late: 1600 }, 3: { Early: 1380, Mid: 1190, generic: 1140, Late: 1050 }, 4: { Early: 940, Mid: 850, generic: 830, Late: 790 } };
  const ord = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th' };
  for (const [year, k] of [[2028, 1], [2029, 0.9]]) for (const [round, tiers] of Object.entries(base)) for (const [tier, v] of Object.entries(tiers)) rows.push({ name: tier === 'generic' ? `${year} ${ord[round]}` : `${year} ${ord[round]} (${tier})`, value: Math.round(v * f * k) });
  return rows;
}

export const ownerOfRoster = (built, rosterId) => built.input.rosters[rosterId - 1].owner_id;
