// REAL injury reports, byes, weekly consensus ranks and points 2020-2026; SYNTHETIC rosters.
// Sleeper keeps last week's lineup until you change it. This asks: how often does that lineup now contain
// somebody who can't play (Out/Doubtful/reserve list, or on bye), and does the Home plan say so?
// Home is the app's own recommendActions(); the weekly file carries this week's consensus.
//   run exp_lineup_source.py first, then: node research/ffcc-2027/a-audit/core/exp-out-starters.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { optimizeLineup, weeklyRankOf } from '../../../../js/lib/lineup.js';
import { recommendActions } from '../../../../js/lib/actionplan.js';
import { rng, normal, hashSeed } from '../../shared/js/prng.mjs';

const LEAGUES = 10, N = 12, SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX'], CAP = { QB: 4, RB: 10, WR: 12, TE: 4 };
const T = { teamWeeks: 0, withOut: 0, withBye: 0, outStarters: 0, outNamed: 0, byeStarters: 0, byeNamed: 0, emptyPlanDespiteOut: 0, gain: 0 }, bySeason = {};
for (let season = 2020; season <= 2026; season++) {
  const S = JSON.parse(readFileSync(`/tmp/a-core/lineups/${season}.json`)); const a = (bySeason[season] = { ...T, teamWeeks: 0, withOut: 0, withBye: 0, outStarters: 0, outNamed: 0, byeStarters: 0, byeNamed: 0, emptyPlanDespiteOut: 0, gain: 0 });
  for (let L = 0; L < LEAGUES; L++) {
    const r = rng(hashSeed('out', season, L));
    const board = S.pos.map((pos, i) => ({ i, pos, rank: S.pre['dynasty-op'][i] })).filter((p) => p.rank != null).map((p) => ({ ...p, key: Math.log(p.rank) + 0.12 * normal(r) })).sort((x, y) => x.key - y.key);
    const teams = Array.from({ length: N }, () => []);
    for (let rd = 0; rd < 26; rd++) for (let k = 0; k < N; k++) { const t = teams[rd % 2 ? N - 1 - k : k]; const j = board.findIndex((p) => t.filter((q) => q.pos === p.pos).length < CAP[p.pos]); if (j >= 0) t.push(...board.splice(j, 1)); }
    for (let wi = 1; wi < S.weeks.length; wi++) {
      const W = S.weeks[wi], V = S.weeks[wi - 1]; if (V.week !== W.week - 1) continue;
      for (const t of teams) {
        const mk = (X) => t.map((p) => { const x = X.rows[p.i]; return { playerId: `p${p.i}`, name: `P${p.i}`, positions: [p.pos], rank: x[1], weekly: x[4] != null ? { rank: x[4], proj: Math.max(0.5, 26 - 0.09 * x[4]) } : null, pts: x[5], startable: !x[6], injuryStatus: x[6] ? 'Out' : null, onBye: false, bye: !!x[7], out: !!x[6] && !x[7], lifetimeValue: null }; });
        const last = optimizeLineup(mk(V), SLOTS, { rankOf: weeklyRankOf }).starters.filter((s) => s.player).map((s) => s.player.playerId);
        const now = mk(W), by = new Map(now.map((p) => [p.playerId, p]));
        const out = last.filter((id) => by.get(id).out), bye = last.filter((id) => by.get(id).bye);
        a.teamWeeks++; a.withOut += out.length > 0; a.withBye += bye.length > 0; a.outStarters += out.length; a.byeStarters += bye.length;
        if (!out.length && !bye.length) continue;
        const plan = recommendActions({ league: { roster_positions: SLOTS, settings: {} }, isDynasty: false, myRoster: { starters: last }, myPlayers: now, nflState: { season_type: 'regular', display_week: W.week }, weekly: { week: W.week } });
        const named = (id) => plan.actions.some((x) => x.category === 'lineup' && x.title.endsWith(`over P${id.slice(1)}`));
        a.outNamed += out.filter(named).length; a.byeNamed += bye.filter(named).length;
        if (out.length && !plan.actions.some((x) => x.category === 'lineup')) a.emptyPlanDespiteOut++;
        if (out.length) { const pts = (ids) => ids.reduce((s, id) => s + by.get(id).pts, 0); const fixed = optimizeLineup(now.filter((p) => last.includes(p.playerId) ? p.startable : p.startable && !p.bye), SLOTS, { rankOf: (p) => (last.includes(p.playerId) ? -1e6 : 0) + weeklyRankOf(p) }).starters.filter((s) => s.player).map((s) => s.player.playerId); a.gain += pts(fixed) - pts(last); }
      }
    }
  }
}
const sum = (k) => Object.values(bySeason).reduce((s, x) => s + x[k], 0), pct = (a, b) => +(100 * a / b).toFixed(1);
const res = { _meta: { label: 'REAL injury reports, byes, ranks and points; SYNTHETIC rosters', seasons: Object.keys(bySeason), leaguesPerSeason: LEAGUES, format: '12-team Superflex, 10 starters, 26-man rosters' },
  teamWeeks: sum('teamWeeks'), pctTeamWeeksWithAnOutStarter: pct(sum('withOut'), sum('teamWeeks')), pctTeamWeeksWithAStarterOnBye: pct(sum('withBye'), sum('teamWeeks')),
  outStarters: sum('outStarters'), pctOutStartersHomeTellsYouToReplace: pct(sum('outNamed'), sum('outStarters')), byeStarters: sum('byeStarters'), pctByeStartersHomeTellsYouToReplace: pct(sum('byeNamed'), sum('byeStarters')),
  pctOfOutWeeksWithNoLineupActionAtAll: pct(sum('emptyPlanDespiteOut'), sum('withOut')), pointsGainedPerWeekByJustReplacingTheOutStarters: +(sum('gain') / sum('withOut')).toFixed(1),
  perSeasonPctWithAnOutStarter: Object.fromEntries(Object.entries(bySeason).map(([s, x]) => [s, pct(x.withOut, x.teamWeeks)])) };
console.log(JSON.stringify(res, null, 1));
writeFileSync(new URL('./results/out_starters.json', import.meta.url), JSON.stringify(res, null, 1));
