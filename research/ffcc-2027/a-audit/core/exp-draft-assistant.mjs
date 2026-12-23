// SYNTHETIC redraft drafts. My team always takes the draft assistant's first recommendation, with the inputs
// exactly as js/views/draft.js builds them. Compared with "best player available that still leaves a legal
// roster possible" from the same rankings. Opponents draft the same board with noise.
//   node research/ffcc-2027/a-audit/core/exp-draft-assistant.mjs
import { writeFileSync } from 'node:fs';
import { recommendDraftPicks, starterTargets } from '../../../../js/lib/draftstrategy.js';
import { makeUniverse } from '../../shared/js/fixtures.mjs';
import { PRESETS, startingSlots } from '../../shared/js/league.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { rng, normal, hashSeed } from '../../shared/js/prng.mjs';

const DRAFTS = Number(process.env.DRAFTS || 300), POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
const CAPS = { QB: 2, RB: 6, WR: 6, TE: 2, K: 1, DEF: 1 };

// Overall ranks by value over replacement; kickers and defenses where drafters really put them (late).
function board(u, league, withKDef) {
  const n = league.total_rosters, sf = league.roster_positions.includes('SUPER_FLEX');
  const repl = { QB: n * (sf ? 2 : 1) + 2, RB: Math.round(n * 2.6), WR: Math.round(n * 2.8), TE: n + 1 };
  const rows = [];
  for (const pos of ['QB', 'RB', 'WR', 'TE']) { const l = u.players.filter((p) => p.pos === pos).sort((a, b) => b.ppg - a.ppg); const base = l[repl[pos] - 1].ppg; l.forEach((p) => rows.push({ p, key: p.ppg - base })); }
  rows.sort((a, b) => b.key - a.key);
  const out = rows.map((r) => r.p);
  if (withKDef) for (let i = 0; i < 20; i++) { out.splice(125 + 7 * i, 0, u.players.find((p) => p.id === `d${i + 1}`)); out.splice(140 + 7 * i, 0, u.players.find((p) => p.id === `k${i + 1}`)); }
  return out.map((p, i) => ({ playerId: p.id, name: p.name, rank: i + 1, lifetimeValue: null, positions: [p.pos], pos: p.pos, team: p.team, ppg: p.ppg }));
}
const slotAt = (P, n) => { const r = Math.ceil(P / n), k = (P - 1) % n; return r % 2 ? k : n - 1 - k; };
const count = (t) => t.reduce((c, p) => { c[p.pos] = (c[p.pos] || 0) + 1; return c; }, {});

function legal(team, p, slots, left) { // could the roster still fill every starting slot after taking p?
  const c = count([...team, p]); const need = { ...Object.fromEntries(POS.map((x) => [x, slots.filter((s) => s === x).length])) };
  const missing = POS.reduce((s, x) => s + Math.max(0, need[x] - (c[x] || 0)), 0);
  return missing <= left - 1;
}

function run(preset, withKDef, seed, slot, policy) {
  const league = PRESETS[preset], n = league.total_rosters, slots = startingSlots(league), rounds = league.roster_positions.length;
  const r = rng(hashSeed('draft', preset, seed));
  const all = board(makeUniverse({ seed }), league, withKDef);
  const opp = Array.from({ length: n }, () => new Map(all.map((p) => [p.playerId, Math.log(p.rank) + 0.15 * normal(r)])));
  const teams = Array.from({ length: n }, () => []); const recent = []; let avail = all;
  const targets = starterTargets(league.roster_positions);
  for (let P = 1; P <= n * rounds; P++) {
    const t = slotAt(P, n), team = teams[t], left = rounds - team.length; let take;
    if (t !== slot) {
      const c = count(team);
      take = avail.filter((p) => (c[p.pos] || 0) < CAPS[p.pos] && legal(team, p, withKDef ? slots : slots.filter((s) => s !== 'K' && s !== 'DEF'), left) && !((p.pos === 'K' || p.pos === 'DEF') && left > 3)).reduce((b, p) => (opp[t].get(p.playerId) < opp[t].get(b?.playerId) || !b ? p : b), null);
    } else if (policy === 'bpa') {
      take = avail.find((p) => (count(team)[p.pos] || 0) < CAPS[p.pos] && legal(team, p, withKDef ? slots : slots.filter((s) => s !== 'K' && s !== 'DEF'), left));
    } else { // as in js/views/draft.js recompute(): picksUntilNext is 0 when on the clock
      const myCounts = Object.fromEntries(POS.map((x) => [x, count(team)[x] || 0])), leagueDemand = {};
      for (const pos of POS) leagueDemand[pos] = teams.filter((x, i) => i !== slot && (count(x)[pos] || 0) < Math.round(targets[pos] || 0)).length;
      take = recommendDraftPicks({ available: avail, myCounts, targets, leagueDemand, recentPositions: recent.slice(-10), picksUntilNext: 0, teamsCount: n })[0].player;
    }
    team.push(take); recent.push(take.pos); avail = avail.filter((p) => p !== take);
  }
  const mine = teams[slot], l = optimalLineup(mine, slots, (p) => p.ppg), c = count(mine);
  return { ppg: l.total, unfilled: l.unfilled, c };
}

const rows = [];
for (const [preset, withKDef, label] of [['redraftHalf', true, '12-team 1QB, K and DEF in the rankings'], ['redraftHalf', false, '12-team 1QB, skill players only in the rankings'], ['redraftSf', true, '10-team Superflex, K and DEF in the rankings']]) {
  const res = { app: [], bpa: [] };
  for (let s = 1; s <= DRAFTS; s++) for (const policy of ['app', 'bpa']) res[policy].push(run(preset, withKDef, s, s % PRESETS[preset].total_rosters, policy));
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const d = res.app.map((x, i) => x.ppg - res.bpa[i].ppg), m = mean(d), se = Math.sqrt(mean(d.map((x) => (x - m) ** 2)) / d.length);
  const un = (p) => res[p].filter((x) => x.unfilled.length).length, avg = (p) => Object.fromEntries(POS.map((x) => [x, +mean(res[p].map((q) => q.c[x] || 0)).toFixed(1)]));
  const slotsMissed = {}; for (const x of res.app) for (const s of x.unfilled) slotsMissed[s] = (slotsMissed[s] || 0) + 1;
  rows.push({ league: label, drafts: DRAFTS, assistantPpg: +mean(res.app.map((x) => x.ppg)).toFixed(1), bestAvailablePpg: +mean(res.bpa.map((x) => x.ppg)).toFixed(1), difference: +m.toFixed(1), ci95: [+(m - 1.96 * se).toFixed(1), +(m + 1.96 * se).toFixed(1)], assistantDraftsWithAnEmptyStartingSlot: un('app'), bestAvailableDraftsWithAnEmptySlot: un('bpa'), slotsLeftEmpty: slotsMissed, assistantRoster: avg('app'), bestAvailableRoster: avg('bpa') });
  console.log(JSON.stringify(rows.at(-1), null, 1));
}
writeFileSync(new URL('./results/draft_assistant.json', import.meta.url), JSON.stringify({ _meta: { label: 'SYNTHETIC', note: 'Points are projected starting-lineup points per game. A synthetic result shows the logic flaw, not a real-league effect size.' }, rows }, null, 1));
