// Engine glue: opens one league of the design world in one clock state with the repository's REAL trade engine (prototypes/trade, prototypes/dynasty/analysis.mjs).
// It builds the same Sleeper-shaped input the app builds (adapter.mjs), sets the weekly projections to the authored ones, and creates the trade desk exactly as
// prototypes/dynasty/analysis.mjs openLeague does. Nothing here is a number of its own: it only wires authored inputs (source.mjs) into the engine.
import { readFileSync } from 'node:fs';
import { buildTradeLab, comparePicks, marketPickValue, weeksPlayedOf } from '../../js/lib/tradelab.js';
import * as desk from '../trade/d-trades/desk.mjs';
import * as picksMod from '../trade/c-picks/picks.mjs';
import * as valuation from '../trade/c-picks/valuation.mjs';
import * as leagueMod from '../../test/shared/js/league.mjs';
import { teamDirection, effectsOf } from '../trade/d-trades/direction.mjs';
import { leaguesDynasty, players as ALL, clocks, pickRows } from './source.mjs';

const readJson = (n) => JSON.parse(readFileSync(new URL(`../trade/shared/params/${n}.json`, import.meta.url)));
export const params = { ppg: readJson('ppg'), aging: readJson('aging'), picks: readJson('picks') };
export const SIMS = 300;
export const SEEDS = [1, 2, 3, 4, 5]; // odds are run with five seeds; the spread is the stated range
export { desk, picksMod, valuation, leagueMod };

const [FIRST_NAME, LAST_NAME] = [(n) => n.split(' ')[0], (n) => n.split(' ').slice(1).join(' ')];
const cache = new Map();
export const clearEngine = () => cache.clear();

// teams' record in a clock: sunday = after 10 games; offseason and draft night = final (14 games)
export const recordIn = (t, clock) => { const w = clock === 'sunday-urgent' ? t.w[0] : t.w[1], g = clock === 'sunday-urgent' ? 10 : 14; return { wins: w, losses: g - w, ties: 0 }; };

export function sleeperInput(leagueId, clock, me = 1) {
  const lg = leaguesDynasty[leagueId], c = clocks[clock], players = {}, consensus = new Map(), rosters = [], usersById = {};
  const ids = [...lg.teams.flatMap((t) => t.roster), ...lg.freeAgents];
  for (const id of ids) { const p = ALL[id]; players[id] = { player_id: id, first_name: FIRST_NAME(p.name), last_name: LAST_NAME(p.name), full_name: p.name, position: p.pos, fantasy_positions: [p.pos], team: p.pro, age: p.age, years_exp: Math.max(0, p.age - 22), injury_status: null, status: 'Active', active: true }; consensus.set(id, { value: p.value }); }
  lg.teams.forEach((t) => {
    const owner = `u${leagueId}${t.id}`; rosters.push({ roster_id: t.id, owner_id: owner, players: [...t.roster], taxi: [], reserve: [], settings: { wins: recordIn(t, clock).wins, losses: recordIn(t, clock).losses, ties: 0 }, co_owners: [] });
    usersById[owner] = { user_id: owner, display_name: t.owner, metadata: { team_name: t.name } };
  });
  const roster_positions = [...lg.starters, ...Array(lg.bench).fill('BN')];
  const league = { league_id: leagueId, name: lg.name, season: String(c.season), status: c.status, total_rosters: lg.n, roster_positions, scoring_settings: { rec: lg.ppr, bonus_rec_te: lg.tep ? 0.5 : 0 },
    settings: { type: 2, taxi_slots: 0, reserve_slots: 0, draft_rounds: 3, playoff_week_start: 15, playoff_teams: lg.playoffTeams, trade_deadline: 12 } };
  const tradedPicks = lg.tradedPicks.map(([season, round, orig, holder]) => ({ season: String(season), round, roster_id: orig, owner_id: holder, previous_owner_id: orig }));
  const nflState = clock === 'sunday-urgent' ? { season_type: 'regular', week: 11 } : { season_type: 'off', week: 0 };
  return { league, leagueType: 'dynasty', rosters, usersById, players, consensus, rankingLookup: null, tradedPicks, nflState, myUserId: rosters[me - 1].owner_id, curves: params.ppg };
}

// weekly projections: the authored ones replace the engine's rank-curve guess, with the engine's own formulas for the dependent figures
function overrideProjections(built) {
  const curves = params.ppg;
  built.L.universe.players = built.L.universe.players.map((p) => {
    const a = ALL[p.id]; if (!a) return p;
    const c = curves.pos[p.pos], ppg = a.proj;
    return { ...p, ppg, recPerGame: Math.round(ppg * c.recPerPoint * 100) / 100, sdWeek: Math.round((c.weeklySd.intercept + c.weeklySd.slope * ppg) * 100) / 100 };
  });
  built.L.universe.byId = new Map(built.L.universe.players.map((p) => [p.id, p]));
}

// pick slots confirmed or configured by the league (team id -> slot in round 1)
export function openLeague(leagueId, clock, { me = 1, sims = SIMS, seed = 1, slots = null, mode = null } = {}) {
  const key = `${leagueId}|${clock}|${me}|${sims}|${seed}|${mode}|${JSON.stringify(slots)}`; if (cache.has(key)) return cache.get(key);
  const lg = leaguesDynasty[leagueId], bkey = `built|${leagueId}|${clock}|${me}`;
  let built = cache.get(bkey);
  if (!built) { built = buildTradeLab(sleeperInput(leagueId, clock, me)); if (!built.ok) throw new Error(built.reason); overrideProjections(built); cache.set(bkey, built); }
  if (slots) built.draftSlots = new Map(Object.entries(slots).map(([t, s]) => [Number(t), s]));
  const rows = lg.sf ? pickRows.sf : pickRows.oneQb, market = marketPickValue(built, rows, params.picks, { desk, picksMod, leagueMod });
  const make = (modes) => desk.createTradeDesk(built.L, { me: built.me, week: built.week, inSeason: built.inSeason, aging: params.aging, picks: params.picks, sims, seed, list: built.list, views: built.views, modes, ...(market ? { pickValue: market.pickValue } : {}) });
  let D = make({}); const read = teamDirection(D, built.me, { override: null }), m = mode ?? read.mode;
  if (m !== D.profile(built.me).mode) D = make({ [built.me]: m });
  if (market) for (const t of built.L.teams) for (const p of D.team.get(t.rosterId)?.picks ?? []) D.worth(p);
  const names = new Map(built.L.teams.map((t) => [t.rosterId, t.name])), ctx = { leagueId, clock, me: built.me, built, D, dir: { ...read, mode: m, effects: effectsOf(D, m) }, mode: m, market, rows, params, names, mods: { picksMod, leagueMod, valuation }, sims, seed };
  cache.set(key, ctx); return ctx;
}
export const teamIdByName = (leagueId, name) => leaguesDynasty[leagueId].teams.find((t) => t.name === name).id;
export { comparePicks, weeksPlayedOf, ALL };
