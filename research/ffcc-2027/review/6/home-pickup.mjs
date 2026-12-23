// Review 6. Does the repaired Home name the free player who would start this week?   node review/6/home-pickup.mjs <folder of the repaired app>
// SYNTHETIC redraft leagues of the lab, one week each. The owner has already set the best line-up from this week's file; only pickups are left.
// Compares the line Home prints with the rule the Lineup page already uses (findPickupUpgrades with this week's projections).
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeLeague, marketValue } from '../../shared/js/fixtures.mjs';
import { PRESETS } from '../../shared/js/league.mjs';
import { rng } from '../../shared/js/prng.mjs';
const app = (f) => import(pathToFileURL(join(process.argv[2], 'js/lib', f)));
const { recommendActions } = await app('actionplan.js'), { findPickupUpgrades, weeklyOrder, optimizeLineup } = await app('lineup.js');
const redraft = Object.keys(PRESETS).filter((k) => /redraft/i.test(k) || PRESETS[k].type === 'redraft'), WEEK = 8;
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
function run(noise, seeds) {
  const c = { teams: 0, chance: 0, named: 0, some: 0, silent: 0, best: 0, home: 0, rule: 0, hole: 0 };
  for (const preset of redraft) for (let seed = 1; seed <= seeds; seed++) {
    const made = makeLeague(preset, { seed }), { league } = made, who = made.universe.byId, full = (x) => (typeof x === 'object' ? x : who.get(x)), r = rng(seed * 7919 + WEEK), value = (p) => (p.market ? marketValue(p, league) : 0); // kickers and defences have no price
    const teams = made.teams.map((t) => ({ ...t, players: t.players.map(full) })), freeAgents = made.freeAgents.map(full);
    const all = [...teams.flatMap((t) => t.players), ...freeAgents].sort((a, b) => value(b) - value(a)), byPlayerId = new Map();
    const row = new Map(all.map((p, i) => { // season rank by value; a bye is a missing line in the weekly file; 6% are out
      const skill = ['QB', 'RB', 'WR', 'TE'].includes(p.pos), bye = skill && p.bye === WEEK, out = skill && !bye && r() < 0.06, // kickers and defences always play: they would make it too easy
        proj = bye || out ? null : Math.max(0.5, p.ppg * (1 + (skill ? noise : 0) * gauss(r)));
      const weekly = proj == null ? null : { proj }; if (weekly) byPlayerId.set(p.id, weekly);
      return [p.id, { playerId: p.id, name: p.name, positions: p.positions, rank: i + 1, startable: !out, questionable: false, injuryStatus: out ? 'Out' : null, age: p.age, consensus: null, consensusValueAdj: null, lifetimeValue: null, lifetimeValueChange: null, weekly }];
    }));
    const ranks = [...byPlayerId.entries()].sort((a, b) => b[1].proj - a[1].proj); ranks.forEach(([, w], i) => { w.rank = i + 1; });
    const weekly = { week: WEEK, byPlayerId, positions: ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'] }, free = freeAgents.map((p) => row.get(p.id)).sort((a, b) => a.rank - b.rank), slots = league.roster_positions;
    for (const t of teams) {
      const mine = t.players.map((p) => row.get(p.id)), order = weeklyOrder(weekly, [...mine, ...free], []), total = (l) => l.starters.reduce((a, s) => a + (s.player?.weekly?.proj ?? 0), 0);
      const base = optimizeLineup(mine, slots, { rankOf: order }), now = total(base), starters = base.starters.map((s) => s.player?.playerId ?? '0');
      const gain = (p) => total(optimizeLineup([...mine, p], slots, { rankOf: order })) - now;
      const ups = findPickupUpgrades(mine, free, slots, { rankOf: order, gainOf: (a, b) => (b ? (a.weekly?.proj ?? 0) - (b.weekly?.proj ?? 0) : Infinity) }); c.teams++;
      const best = Math.max(0, ...ups.map((u) => gain(u.player))); if (best < 2) continue; // two points a week are worth a claim
      const plan = recommendActions({ league: { ...league, settings: { playoff_teams: 6, playoff_week_start: 15, ...league.settings } }, isDynasty: false, standings: [], myOwnerId: 'me', myRoster: { starters, players: mine.map((p) => p.playerId) }, myPlayers: mine,
        opponentPlayers: teams.filter((o) => o !== t).flatMap((o) => o.players.map((p) => ({ ...row.get(p.id), rosterId: o.rosterId }))), freeAgents: free.slice(0, 150), nflState: { season_type: 'regular', display_week: WEEK, week: WEEK }, weekly });
      const names = plan.actions.filter((a) => a.category === 'freeagent').map((a) => free.find((p) => `fa:${p.playerId}` === a.key)), top = Math.max(0, ...names.map(gain));
      c.chance++; c.best += best; c.home += top; c.hole += starters.includes('0') || base.starters.some((s) => s.player && s.player.weekly == null); if (gain(ups[0].player) >= 0.8 * best) c.rule++; if (top >= 0.8 * best) c.named++; else if (top > 0) c.some++; else if (!plan.actions.some((a) => /^Fill your empty/.test(a.title))) c.silent++;
    }
  }
  const p = (x) => `${Math.round(100 * x / c.chance)}%`;
  console.log(`weekly projections differ from the season average by ${noise * 100}%: ${c.teams} team-weeks, in ${c.chance} a free player adds 2 points or more. Home names him or one as good: ${p(c.named)}, a clearly worse one: ${p(c.some)}, only "fill your empty slot": ${p(c.chance - c.named - c.some - c.silent)}, nothing: ${p(c.silent)}. The rule of the Lineup page names him: ${p(c.rule)}. Points on offer ${(c.best / c.chance).toFixed(1)}, through Home's names ${(c.home / c.chance).toFixed(1)}`);
}
console.log('presets:', redraft.join(', ')); for (const noise of [0.1, 0.15, 0.2]) run(noise, 40);
