// Worlds for the decision audit, built on the audit harness. Synthetic people, teams and leagues only.
//   table()       a small 12-team league written by hand: every manager has the same shape of roster, ranks are known
//   fromLeague()  one of the lab's shared synthetic leagues, described the way Sleeper, a rankings file and FantasyCalc would
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as H from '../core/harness.mjs';
import { marketValue } from '../../shared/js/fixtures.mjs';
import { leaguePpg, startingSlots } from '../../shared/js/league.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { rng, hashSeed, normal } from '../../shared/js/prng.mjs';

export const { app, setWorld, renderView, settle, advance, calls, extraRoutes, intervals, ME, person, personName } = H;

export const HARD_OUT = new Set(['Out', 'IR', 'PUP', 'Doubtful', 'NA', 'Sus', 'COV']); // js/data/constants.js

// --- a league by hand ---------------------------------------------------------------------------------
// Everyone rosters SHAPE, best players first. Ids are numbers as text, like Sleeper's. Rank 1 is the best player;
// team 1 (me) picks first in round one, last in round two, and so on.
export const SHAPE = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'WR', 'RB', 'WR', 'TE'];
export function table({ teams = 12, shape = SHAPE, extra = [] } = {}) {
  const players = {}, squads = Array.from({ length: teams }, () => []), rows = [];
  let n = 0;
  shape.forEach((pos, round) => {
    for (let k = 0; k < teams; k++) {
      const t = round % 2 ? teams - 1 - k : k, id = String(1001 + n);
      players[id] = person(id, personName(n), pos);
      squads[t].push(id);
      rows.push({ id, rank: n + 1, name: personName(n), pos, team: 'KC' });
      n++;
    }
  });
  const free = extra.map((e) => { // free agents: { pos, rank?, ...sleeper fields }
    const { pos, rank = null, ...rest } = e, id = String(1001 + n), name = rest.full_name || personName(n);
    players[id] = person(id, name, pos, rest);
    if (rank != null) rows.push({ id, rank, name, pos, team: rest.team || 'KC' });
    n++;
    return id;
  });
  return { players, squads, rows, free, nameOf: (id) => players[id].full_name };
}
export const starts = (squad, k = 7) => squad.slice(0, k);
// Lifetime Value for a rank, any falling curve will do.
export const lvOf = (rank) => Math.round(9000 * 0.985 ** (rank - 1));
export const withLv = (rows, change = {}) => rows.map((r) => ({ ...r, lifetimeValue: lvOf(r.rank), lifetimeValueChange: change[r.id] ?? 0 }));

// Home with the caution lines and the footer, which the shared helper leaves out.
export async function homeCard() {
  const p = await H.homePlan();
  const nodes = p.host.querySelectorAll('.plan-action');
  p.rows.forEach((r, i) => { r.guardrail = nodes[i].querySelector('.plan-guardrail')?.textContent || ''; r.cta = nodes[i].querySelector('.btn')?.textContent || ''; });
  p.planText = p.host.querySelector('.lc-plan')?.textContent || '';
  return p;
}
// Leave Home with the league card closed, so the next test starts from a clean screen.
export async function closeHome(p) { const t = p.host.querySelector('.lc-toggle'); if (t?.getAttribute('aria-expanded') === 'true') await t.click(); }

// --- a shared synthetic league as Sleeper would describe it ----------------------------------------------
// me: roster id that becomes "mine". Rankings: the owner's own values = market value times lognormal noise (opinion).
// weekly: one week's projections in the default half-PPR file (with receptions), noise = week-to-week matchup effect.
export function describe(w, { me = 1, seed = 1, week = 10, opinion = 0.2, weekNoise = 2.0, lv = w.league.type === 'dynasty', rankKDef = w.league.type !== 'dynasty', status = {}, byes = true, startersFor = null } = {}) {
  const { league, universe, teams } = w, r = rng(hashSeed('describe', seed, league.league_id)), dyn = league.type === 'dynasty';
  const sid = (id) => (/^d\d+$/.test(id) ? universe.byId.get(id).team : String(5000 + universe.players.findIndex((p) => p.id === id)));
  const back = new Map(universe.players.map((p) => [sid(p.id), p]));
  const players = {};
  for (const p of universe.players) {
    const id = sid(p.id);
    players[id] = person(id, p.name, p.pos, { team: p.team, age: p.age == null ? null : Math.floor(p.age), years_exp: p.exp, injury_status: status[p.id] || null });
  }
  const own = new Map(universe.players.map((p) => [p.id, (dyn ? marketValue(p, league) : Math.max(0.1, leaguePpg(p, league) - { QB: 14, RB: 7, WR: 7.5, TE: 5.5, K: 8.6, DEF: 8.2 }[p.pos] + 8) * 100) * Math.exp(opinion * normal(r))]));
  const listed = universe.players.filter((p) => rankKDef || (p.pos !== 'K' && p.pos !== 'DEF')).sort((a, b) => own.get(b.id) - own.get(a.id));
  const rankings = listed.map((p, i) => ({ rank: i + 1, name: p.name, pos: p.pos === 'DEF' ? 'DST' : p.pos, team: p.team, ...(lv ? { lifetimeValue: Math.round(own.get(p.id)), lifetimeValueChange: Math.round(own.get(p.id) * 0.05 * normal(r)) } : {}) }));
  const playing = (p) => !(byes && p.bye === week) && !HARD_OUT.has(status[p.id]);
  const weekly = universe.players.filter(playing).map((p) => ({ name: p.name, pos: p.pos === 'DEF' ? 'DST' : p.pos, team: p.team, proj: Math.round(Math.max(0.5, p.ppg + weekNoise * normal(r)) * 10) / 10, rec: p.recPerGame, opponent: 'BUF' }));
  const market = Object.fromEntries(universe.players.filter((p) => marketValue(p, league) > 0).sort((a, b) => marketValue(b, league) - marketValue(a, league)).map((p) => [sid(p.id), marketValue(p, league)]));
  const slots = startingSlots(league), order = [teams.find((t) => t.rosterId === me), ...teams.filter((t) => t.rosterId !== me)];
  const best = (t) => { const off = new Set([...t.taxi, ...t.reserve]); return optimalLineup(t.players.filter((x) => !off.has(x)).map((x) => universe.byId.get(x)), slots, (p) => leaguePpg(p, league)).starters.map((s) => (s.player ? sid(s.player.id) : '0')); };
  const rosters = order.map((t) => ({ rosterIdInLab: t.rosterId, players: t.players.map(sid), starters: startersFor ? startersFor(t, sid) : best(t), taxi: t.taxi.map(sid), reserve: t.reserve.map(sid), wins: t.record.wins, losses: t.record.losses, fpts: Math.round(t.strength * 14) }));
  return { league: { ...league, league_id: undefined, name: league.name }, isDynasty: dyn, players, rankings, profileType: dyn ? 'dynasty' : 'redraft', weekly, weeklyWeek: week, market, rosters, nfl: { display_week: week, week }, sid, back, own };
}
export async function fromLeague(w, opts = {}) {
  const d = describe(w, opts), { sid, back, own, league, ...rest } = d;
  const lg = structuredClone(league); delete lg.league_id;
  const world = await setWorld({ ...rest, ...(opts.patch || {}), league: { ...lg, settings: { ...lg.settings, type: d.isDynasty ? 2 : 0 } } });
  return { ...world, d, sid, back, own };
}
// The source text of an app file, from the same copy of the app the tests run against (FFCC_APP).
export const appSource = (path) => readFileSync(process.env.FFCC_APP ? join(process.env.FFCC_APP, path) : new URL(`../../../../js/${path}`, import.meta.url), 'utf8');
