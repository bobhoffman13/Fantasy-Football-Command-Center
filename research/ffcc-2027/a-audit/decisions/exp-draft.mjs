// SYNTHETIC. Does following the draft assistant's first suggestion build a better team than simply taking the best player left?
// Same drafts, same opponents, same own list for every strategy. K and DEF are left out.
//   node research/ffcc-2027/a-audit/decisions/exp-draft.mjs        (about 1 minute)
import { readFileSync, writeFileSync } from 'node:fs';
import { makeUniverse, marketValue } from '../../shared/js/fixtures.mjs';
import { PRESETS, leaguePpg, startingSlots, isSuperflex, SLOT_ELIGIBILITY } from '../../shared/js/league.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { rng, hashSeed, normal } from '../../shared/js/prng.mjs';
import { app } from './world.mjs';
const { recommendDraftPicks, starterTargets } = await app('lib/draftstrategy.js'), RUN = Number(readFileSync(new URL('../../../../js/views/draft.js', import.meta.url), 'utf8').match(/RUN_WINDOW = (\d+)/)[1]);
const POS = ['QB', 'RB', 'WR', 'TE'], SEEDS = Number(process.env.SEEDS || 12), rows = [], shown = [];
const slotOf = (pick, n) => { const r = Math.floor((pick - 1) / n), k = (pick - 1) % n; return r % 2 ? n - 1 - k : k; };

for (const key of ['dynastySfTep', 'dynasty1QbTep', 'redraftHalf', 'redraftSf']) {
  const preset = PRESETS[key], league = preset.league ?? preset, n = league.total_rosters, slots = startingSlots(league).filter((s) => !['K', 'DEF'].includes(s)), sf = isSuperflex(league), dynasty = key.startsWith('dynasty');
  const rounds = Math.min(24, league.roster_positions.length - (startingSlots(league).length - slots.length)), targets = starterTargets(league.roster_positions), cap = { QB: sf ? 4 : 2, RB: 99, WR: 99, TE: 3 };
  for (let seed = 1; seed <= SEEDS; seed++) {
    const U = makeUniverse({ seed: seed * 31, withKDef: false }).players, ppg = new Map(U.map((p) => [p.id, leaguePpg(p, league)])), repl = {};
    for (const pos of POS) { const list = U.filter((p) => p.pos === pos).map((p) => ppg.get(p.id)).sort((a, b) => b - a); repl[pos] = list[Math.round(n * (targets[pos] + (pos === 'QB' ? 0.3 : 0.6)))] ?? 0; }
    const worth = (p) => (dynasty ? marketValue(p, league) : Math.max(0.01, 500 * Math.exp((ppg.get(p.id) - repl[p.pos]) / 4))), r = rng(hashSeed('draft', key, seed)), mine = U.map((p) => ({ p, v: worth(p) * Math.exp(0.15 * normal(r)) })).sort((a, b) => b.v - a.v).slice(0, 420);
    const list = mine.map(({ p, v }, i) => ({ playerId: p.id, name: p.name, pos: p.pos, positions: [p.pos], rank: i + 1, lifetimeValue: dynasty ? v : null })), opp = Array.from({ length: n }, () => new Map(U.map((p) => [p.id, worth(p) * Math.exp(0.25 * normal(r))])));
    for (let slot = 0; slot < n; slot += 1) for (const how of ['app', 'appWithDistance', 'bestAvailable']) {
      const taken = new Set(), teams = Array.from({ length: n }, () => ({ QB: 0, RB: 0, WR: 0, TE: 0 })), my = [], recent = []; let watch = null;
      for (let pick = 1; pick <= n * rounds; pick++) {
        const t = slotOf(pick, n), left = rounds - Math.floor((pick - 1) / n), c = teams[t]; let next = null; for (let k = pick + 1; k <= n * rounds; k++) if (slotOf(k, n) === slot) { next = k - pick - 1; break; }
        let id;
        if (t === slot) {
          const available = list.filter((q) => !taken.has(q.playerId));
          if (watch) { shown.push(watch.filter((x) => taken.has(x)).length); watch = null; }
          if (how === 'bestAvailable') { const open = POS.filter((x) => c[x] < Math.floor(targets[x])), must = open.reduce((s, x) => s + Math.floor(targets[x]) - c[x], 0) >= left; id = (available.find((q) => (must ? open.includes(q.pos) : c[q.pos] < cap[q.pos])) || available[0]).playerId; }
          else { const demand = Object.fromEntries(POS.map((x) => [x, teams.filter((o, i) => i !== slot && o[x] < Math.round(targets[x])).length])); id = recommendDraftPicks({ available, myCounts: c, targets, leagueDemand: demand, recentPositions: recent.slice(-RUN), picksUntilNext: how === 'app' ? 0 : next ?? 0, teamsCount: n })[0].player.playerId; }
          my.push(id);
        } else {
          const open = POS.filter((x) => c[x] < Math.floor(targets[x])), must = open.reduce((s, x) => s + Math.floor(targets[x]) - c[x], 0) >= left; let best = -1;
          for (const p of U) { if (taken.has(p.id) || (must ? !open.includes(p.pos) : c[p.pos] >= cap[p.pos])) continue; const v = opp[t].get(p.id) * (c[p.pos] < targets[p.pos] ? 1.3 : 1); if (v > best) { best = v; id = p.id; } }
        }
        taken.add(id); const pos = U.find((p) => p.id === id).pos; c[pos]++; recent.push(pos);
        if (t === slot && how === 'app' && next) { const available = list.filter((q) => !taken.has(q.playerId)); if (available.length) watch = recommendDraftPicks({ available, myCounts: c, targets, leagueDemand: Object.fromEntries(POS.map((x) => [x, teams.filter((o, i) => i !== slot && o[x] < Math.round(targets[x])).length])), recentPositions: recent.slice(-RUN), picksUntilNext: next, teamsCount: n }).map((s) => s.player.playerId); }
      }
      const team = my.map((id) => U.find((p) => p.id === id)), L = optimalLineup(team, slots, (p) => ppg.get(p.id)); rows.push({ key, seed, slot, how, points: L.total, value: team.reduce((s, p) => s + marketValue(p, league), 0), empty: L.unfilled.length, qb: c0(team, 'QB'), first8: my.slice(0, 8).map((id) => U.find((p) => p.id === id).pos).join('') });
    }
  }
}
function c0(team, pos) { return team.filter((p) => p.pos === pos).length; } void SLOT_ELIGIBILITY;
const rnd = (x, d = 2) => Number(x.toFixed(d)), mean = (a) => a.reduce((s, x) => s + x, 0) / a.length, get = (key, how, f) => rows.filter((q) => q.key === key && q.how === how).map(f);
const diff = (key, how, f) => { const by = {}; for (const q of rows) if (q.key === key) (by[`${q.seed}|${q.slot}`] ||= {})[q.how] = f(q); const g = {}; for (const [k, o] of Object.entries(by)) (g[k.split('|')[0]] ||= []).push(o[how] - o.bestAvailable); const L = Object.values(g), r = rng(5), v = Array.from({ length: 2000 }, () => mean(Array.from({ length: L.length }, () => L[Math.floor(r() * L.length)]).flat())).sort((a, b) => a - b); return { mean: rnd(mean(L.flat())), ci: [rnd(v[50]), rnd(v[1949])] }; };
const out = { _meta: { label: 'SYNTHETIC', script: 'exp-draft.mjs', draftsPerFormat: SEEDS, seatsPerDraft: 'all', note: 'Own list = true market (dynasty) or value above replacement (redraft) with 15% noise; opponents draft by the same market with 25% noise and simple roster limits. Best available = top of my own list with a limit per position (QB 2, or 4 in Superflex; TE 3), filling empty starting positions at the end.', intervals: 'resampling whole drafts' },
  formats: Object.fromEntries(['dynastySfTep', 'dynasty1QbTep', 'redraftHalf', 'redraftSf'].map((key) => [key, { bestAvailablePointsPerWeek: rnd(mean(get(key, 'bestAvailable', (q) => q.points))), assistantMinusBestAvailable: { pointsPerWeek: diff(key, 'app', (q) => q.points), marketValue: diff(key, 'app', (q) => q.value) }, assistantWithTheRightDistanceMinusBestAvailable: { pointsPerWeek: diff(key, 'appWithDistance', (q) => q.points), marketValue: diff(key, 'appWithDistance', (q) => q.value) }, draftsWithAnEmptyStartingSlot: { assistant: rnd(mean(get(key, 'app', (q) => +(q.empty > 0))), 3), bestAvailable: rnd(mean(get(key, 'bestAvailable', (q) => +(q.empty > 0))), 3) }, quarterbacksDrafted: { assistant: rnd(mean(get(key, 'app', (q) => q.qb)), 1), bestAvailable: rnd(mean(get(key, 'bestAvailable', (q) => q.qb)), 1) } }])),
  topThreeShownWhileWaiting: { turns: shown.length, meanGoneByMyTurn: rnd(mean(shown)), shareOfTurnsAllThreeGone: rnd(mean(shown.map((x) => +(x === 3))), 3) } };
console.log(JSON.stringify(out, null, 1)); writeFileSync(new URL('./results/draft.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
