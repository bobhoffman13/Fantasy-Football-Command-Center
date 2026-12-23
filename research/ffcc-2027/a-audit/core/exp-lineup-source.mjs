// REAL points and point-in-time consensus ranks 2020-2026, SYNTHETIC rosters (random drafts from the real
// September ranks). Lineups are set by the app's own optimizeLineup with three different inputs:
//   today    = dynasty (or season) rank, no bye knowledge      -> the app when no weekly file applies
//   byeFixed = the same rank, but players on bye are benched   -> what the app claims to do
//   weekly   = this week's consensus rank                      -> the app with a weekly file
//   stale    = LAST week's consensus rank                      -> the app before the new file arrives
// Run exp_lineup_source.py first.   node research/ffcc-2027/a-audit/core/exp-lineup-source.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { optimizeLineup, weeklyRankOf } from '../../../../js/lib/lineup.js';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { rng, normal, hashSeed } from '../../shared/js/prng.mjs';

const LEAGUES = Number(process.env.LEAGUES || 20);
const FORMATS = {
  'dynasty Superflex, dynasty rank': { pre: 'dynasty-op', live: 1, rounds: 26, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX'], cap: { QB: 4, RB: 10, WR: 12, TE: 4 } },
  'dynasty 1QB, dynasty rank': { pre: 'dynasty-overall', live: 2, rounds: 24, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'FLEX'], cap: { QB: 3, RB: 10, WR: 12, TE: 4 } },
  'redraft 1QB, preseason rank': { pre: 'redraft-overall', live: 'pre', rounds: 14, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'], cap: { QB: 2, RB: 6, WR: 6, TE: 2 } },
};

function draft(S, F, r) {
  const rank = S.pre[F.pre];
  const board = S.pos.map((pos, i) => ({ i, pos, rank: rank[i] })).filter((p) => p.rank != null)
    .map((p) => ({ ...p, key: Math.log(p.rank) + 0.12 * normal(r) })).sort((a, b) => a.key - b.key);
  const teams = Array.from({ length: 12 }, () => []);
  const need = { QB: 1, RB: 2, WR: 2, TE: 1 };
  for (let rd = 0; rd < F.rounds; rd++) for (let k = 0; k < 12; k++) {
    const t = teams[rd % 2 ? 11 - k : k];
    const count = (pos) => t.filter((p) => p.pos === pos).length;
    const missing = Object.keys(need).reduce((s, p) => s + Math.max(0, need[p] - count(p)), 0);
    const j = board.findIndex((p) => count(p.pos) < F.cap[p.pos] && (missing < F.rounds - rd || count(p.pos) < need[p.pos]));
    if (j >= 0) t.push(...board.splice(j, 1));
  }
  return teams;
}

const KEYS = ['today', 'byeFixed', 'weekly', 'stale', 'best'];
const out = [];
for (const [name, F] of Object.entries(FORMATS)) {
  const bySeason = [];
  for (let season = 2020; season <= 2026; season++) {
    const file = `/tmp/a-core/lineups/${season}.json`;
    if (!existsSync(file)) continue;
    const S = JSON.parse(readFileSync(file));
    const a = { season, n: 0, ns: 0, weeklyS: 0, today: 0, byeFixed: 0, weekly: 0, stale: 0, best: 0, byeTeamWeeks: 0, byeWeeks: 0, byeWeeksInByeWeeks: 0, weeklyByeWeeks: 0, staleByeWeeks: 0, weeklyWins: 0, ties: 0 };
    for (let L = 0; L < LEAGUES; L++) {
      const teams = draft(S, F, rng(hashSeed(name, season, L)));
      for (const [wi, W] of S.weeks.entries()) for (const t of teams) {
        const prev = S.weeks[wi - 1]?.week === W.week - 1 ? S.weeks[wi - 1] : null;
        const P = t.map((p) => { const x = W.rows[p.i]; return { x, p }; }).filter(({ x }) => !x[8]) // drop players who already played on Thursday
          .map(({ x, p }) => ({ playerId: p.i, positions: [p.pos], rank: F.live === 'pre' ? p.rank : x[F.live], weekly: x[4] != null ? { rank: x[4] } : null, last: prev?.rows[p.i][4] ?? null, pts: x[5], bye: !!x[7], startable: !x[6] }));
        const score = (l) => l.starters.reduce((s, q) => s + (q.player?.pts || 0), 0);
        const starts = (l) => l.starters.some((q) => q.player?.bye);
        const today = optimizeLineup(P, F.slots), weekly = optimizeLineup(P, F.slots, { rankOf: weeklyRankOf });
        const stale = prev ? optimizeLineup(P.map((q) => ({ ...q, weekly: q.last != null ? { rank: q.last } : null })), F.slots, { rankOf: weeklyRankOf }) : null;
        const res = { today: score(today), byeFixed: score(optimizeLineup(P.map((q) => ({ ...q, startable: q.startable && !q.bye })), F.slots)), weekly: score(weekly), best: optimalLineup(P, F.slots, (q) => q.pts).total };
        a.n++; a.byeWeeks += starts(today); a.weeklyByeWeeks += starts(weekly);
        if (W.byeTeams) { a.byeTeamWeeks++; a.byeWeeksInByeWeeks += starts(today); }
        if (stale) { a.ns++; a.stale += score(stale); a.weeklyS += res.weekly; a.staleByeWeeks += starts(stale); }
        for (const k of ['today', 'byeFixed', 'weekly', 'best']) a[k] += res[k];
        if (Math.abs(res.weekly - res.today) < 1e-9) a.ties++; else if (res.weekly > res.today) a.weeklyWins++;
      }
    }
    for (const k of ['today', 'byeFixed', 'weekly', 'best']) a[k] /= a.n;
    a.stale /= a.ns; a.weeklyS /= a.ns;
    bySeason.push(a);
  }
  const mean = (k, rows = bySeason) => rows.reduce((s, x) => s + x[k], 0) / rows.length;
  const r = rng(5); const boot = (fn) => { const v = []; for (let b = 0; b < 4000; b++) v.push(fn(Array.from(bySeason, () => bySeason[Math.floor(r() * bySeason.length)]))); v.sort((x, y) => x - y); return [v[100], v[3899]].map((x) => +x.toFixed(2)); };
  const pct = (k, d) => +(100 * bySeason.reduce((s, x) => s + x[k], 0) / bySeason.reduce((s, x) => s + x[d], 0)).toFixed(1);
  const diff = (p, q) => ({ mean: +(mean(p) - mean(q)).toFixed(2), ci95: boot((rows) => mean(p, rows) - mean(q, rows)) });
  out.push({ format: name, seasons: bySeason.length, teamWeeks: bySeason.reduce((s, x) => s + x.n, 0), pointsPerWeek: Object.fromEntries(KEYS.map((k) => [k, +mean(k).toFixed(1)])),
    weeklyMinusToday: diff('weekly', 'today'), byeFixedMinusToday: diff('byeFixed', 'today'), weeklyMinusByeFixed: diff('weekly', 'byeFixed'),
    weeklyMinusStale: { mean: +(mean('weeklyS') - mean('stale')).toFixed(2), ci95: boot((rows) => mean('weeklyS', rows) - mean('stale', rows)) },
    pctTeamWeeksStartingAByePlayer: { allWeeks: pct('byeWeeks', 'n'), weeksWithByes: pct('byeWeeksInByeWeeks', 'byeTeamWeeks'), freshWeeklyFile: pct('weeklyByeWeeks', 'n'), staleWeeklyFile: pct('staleByeWeeks', 'ns') },
    weeklyBetterPct: +(100 * bySeason.reduce((s, x) => s + x.weeklyWins, 0) / bySeason.reduce((s, x) => s + x.n - x.ties, 0)).toFixed(1),
    perSeasonWeeklyMinusToday: Object.fromEntries(bySeason.map((x) => [x.season, +(x.weekly - x.today).toFixed(2)])) });
  console.log(JSON.stringify(out.at(-1), null, 1));
}
writeFileSync(new URL('./results/lineup_source.json', import.meta.url), JSON.stringify({ _meta: { label: 'REAL points and dated consensus ranks (FantasyPros via DynastyProcess, nflverse); SYNTHETIC rosters', scoring: 'half-PPR', leaguesPerSeason: LEAGUES, weeks: '2020 wk 6 to 2026 wk 15, weeks 1 to 17', caveats: 'Players whose game was over before the ranks were scraped are left out for every rule. Injury knowledge = Out/Doubtful reports and reserve lists. Consensus ranks stand in for the owner\'s own files. 7 seasons only.' }, rows: out }, null, 1));
