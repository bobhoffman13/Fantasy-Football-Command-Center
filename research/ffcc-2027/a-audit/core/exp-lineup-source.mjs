// REAL points and point-in-time consensus ranks 2020-2026, SYNTHETIC rosters (random drafts from the real
// September ranks). Lineups are set by the app's own optimizeLineup with three different inputs:
//   today    = dynasty (or season) rank, no bye knowledge      -> the app when no weekly file applies
//   byeFixed = the same rank, but players on bye are benched   -> what the app claims to do
//   weekly   = this week's consensus rank                      -> the app with a weekly file
//   stale    = LAST week's consensus rank                      -> the app before the new file arrives
// Run exp_lineup_source.py first.   node research/ffcc-2027/a-audit/core/exp-lineup-source.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { optimizeLineup, weeklyRankOf, pairLineupChanges } from '../../../../js/lib/lineup.js';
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

const KEYS = ['today', 'byeFixed', 'weekly', 'flexFileOnly', 'stale', 'best'];
// Slot-by-slot versus the exact solver on these drafted rosters, valued by the points really scored that week.
const MIXES = { 'FLEX only': ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'], 'FLEX, SUPER_FLEX': ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], 'two QB slots, FLEX': ['QB', 'QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'], 'FLEX, WRRB_FLEX': ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'WRRB_FLEX'], 'FLEX, REC_FLEX': ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'REC_FLEX'] };
const exactness = Object.fromEntries(Object.keys(MIXES).map((k) => [k, { teamWeeks: 0, worse: 0, lost: 0, max: 0, shownEmptyThoughFillable: 0 }]));
// "Changes to make": last week's best lineup is still set in Sleeper, this week's file is new. A pair is backwards when a
// healthy player is benched for someone the same file ranks lower.
const pairing = { teamWeeks: 0, withChanges: 0, withTwoOrMore: 0, backwardsApp: 0, backwardsBySlot: 0, pairs: 0, backwardsPairsApp: 0 };
function pairCheck(before, after, P) {
  const by = new Map(P.map((p) => [p.playerId, p])), cur = before.map((s) => s.player?.playerId ?? null), at = new Map(after.map((s, i) => [s.player?.playerId, i]));
  const key = (p) => p.weekly?.rank ?? Infinity, desc = (a, b) => (key(a) === key(b) ? 0 : key(a) - key(b));
  const inn = after.map((s) => s.player).filter((p) => p && !cur.includes(p.playerId)).sort(desc), out = cur.filter((id) => id != null && !at.has(id)).map((id) => by.get(id)).filter(Boolean).sort((a, b) => desc(b, a));
  const bad = (a, b) => !!b && b.startable && key(b) < key(a);
  const app = pairLineupChanges(inn, out), slot = inn.map((p) => { let j = at.get(p.playerId), id = cur[j]; while (id != null && at.has(id)) { j = at.get(id); id = cur[j]; } return { inP: p, outP: id != null ? by.get(id) : null }; });
  pairing.teamWeeks++; if (inn.length) pairing.withChanges++; if (inn.length > 1) pairing.withTwoOrMore++;
  const n = app.filter((x) => bad(x.inP, x.outP)).length; pairing.pairs += app.length; pairing.backwardsPairsApp += n; if (n) pairing.backwardsApp++; if (slot.some((x) => bad(x.inP, x.outP))) pairing.backwardsBySlot++;
}
const out = [];
for (const [name, F] of Object.entries(FORMATS)) {
  const bySeason = [];
  for (let season = 2020; season <= 2026; season++) {
    const file = `/tmp/a-core/lineups/${season}.json`;
    if (!existsSync(file)) continue;
    const S = JSON.parse(readFileSync(file));
    const a = { season, n: 0, ns: 0, weeklyS: 0, today: 0, byeFixed: 0, weekly: 0, stale: 0, best: 0, flexFileOnly: 0, byeTeamWeeks: 0, byeWeeks: 0, byeWeeksInByeWeeks: 0, weeklyByeWeeks: 0, staleByeWeeks: 0, weeklyWins: 0, ties: 0 };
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
        const res = { today: score(today), flexFileOnly: score(optimizeLineup(P.map((q) => (q.positions[0] === 'QB' ? { ...q, weekly: null } : q)), F.slots, { rankOf: weeklyRankOf })), byeFixed: score(optimizeLineup(P.map((q) => ({ ...q, startable: q.startable && !q.bye })), F.slots)), weekly: score(weekly), best: optimalLineup(P, F.slots, (q) => q.pts).total };
        a.n++; a.byeWeeks += starts(today); a.weeklyByeWeeks += starts(weekly);
        if (W.byeTeams) { a.byeTeamWeeks++; a.byeWeeksInByeWeeks += starts(today); }
        if (stale) { a.ns++; a.stale += score(stale); a.weeklyS += res.weekly; a.staleByeWeeks += starts(stale); }
        for (const k of ['today', 'byeFixed', 'weekly', 'flexFileOnly', 'best']) a[k] += res[k];
        if (name === Object.keys(FORMATS)[0]) {
          if (prev) { const was = P.map((q) => ({ ...q, weekly: q.last != null ? { rank: q.last } : null })); pairCheck(optimizeLineup(was, F.slots, { rankOf: weeklyRankOf }).starters, weekly.starters, P); }
          for (const [k, slots] of Object.entries(MIXES)) { const e = exactness[k], g = optimizeLineup(P, slots, { rankOf: (q) => -q.pts }), x = optimalLineup(P, slots, (q) => (q.startable ? q.pts : null)), d = x.total - score(g); e.teamWeeks++; if (d > 1e-9) { e.worse++; e.lost += d; e.max = Math.max(e.max, d); } if (g.unfilled.length > x.unfilled.length) e.shownEmptyThoughFillable++; }
        }
        if (Math.abs(res.weekly - res.today) < 1e-9) a.ties++; else if (res.weekly > res.today) a.weeklyWins++;
      }
    }
    for (const k of ['today', 'byeFixed', 'weekly', 'flexFileOnly', 'best']) a[k] /= a.n;
    a.stale /= a.ns; a.weeklyS /= a.ns;
    bySeason.push(a);
  }
  const mean = (k, rows = bySeason) => rows.reduce((s, x) => s + x[k], 0) / rows.length;
  const r = rng(5); const boot = (fn) => { const v = []; for (let b = 0; b < 4000; b++) v.push(fn(Array.from(bySeason, () => bySeason[Math.floor(r() * bySeason.length)]))); v.sort((x, y) => x - y); return [v[100], v[3899]].map((x) => +x.toFixed(2)); };
  const pct = (k, d) => +(100 * bySeason.reduce((s, x) => s + x[k], 0) / bySeason.reduce((s, x) => s + x[d], 0)).toFixed(1);
  const diff = (p, q) => ({ mean: +(mean(p) - mean(q)).toFixed(2), ci95: boot((rows) => mean(p, rows) - mean(q, rows)) });
  out.push({ format: name, seasons: bySeason.length, teamWeeks: bySeason.reduce((s, x) => s + x.n, 0), pointsPerWeek: Object.fromEntries(KEYS.map((k) => [k, +mean(k).toFixed(1)])),
    weeklyMinusToday: diff('weekly', 'today'), byeFixedMinusToday: diff('byeFixed', 'today'), weeklyMinusByeFixed: diff('weekly', 'byeFixed'), weeklyMinusFlexFileOnly: diff('weekly', 'flexFileOnly'),
    weeklyMinusStale: { mean: +(mean('weeklyS') - mean('stale')).toFixed(2), ci95: boot((rows) => mean('weeklyS', rows) - mean('stale', rows)) },
    pctTeamWeeksStartingAByePlayer: { allWeeks: pct('byeWeeks', 'n'), weeksWithByes: pct('byeWeeksInByeWeeks', 'byeTeamWeeks'), freshWeeklyFile: pct('weeklyByeWeeks', 'n'), staleWeeklyFile: pct('staleByeWeeks', 'ns') },
    weeklyBetterPct: +(100 * bySeason.reduce((s, x) => s + x.weeklyWins, 0) / bySeason.reduce((s, x) => s + x.n - x.ties, 0)).toFixed(1),
    perSeasonWeeklyMinusToday: Object.fromEntries(bySeason.map((x) => [x.season, +(x.weekly - x.today).toFixed(2)])) });
  console.log(JSON.stringify(out.at(-1), null, 1));
}
const exact = Object.fromEntries(Object.entries(exactness).map(([k, e]) => [k, { teamWeeks: e.teamWeeks, worsePct: +(100 * e.worse / e.teamWeeks).toFixed(2), pointsLostPerWeek: +(e.lost / e.teamWeeks).toFixed(3), maxLoss: +e.max.toFixed(1), shownEmptyThoughFillable: e.shownEmptyThoughFillable }]));
const pairs = { ...pairing, pctOfWeeksWithTwoOrMoreChanges: +(100 * pairing.backwardsApp / pairing.withTwoOrMore).toFixed(1), pctOfWeeksWithAnyChange: +(100 * pairing.backwardsApp / pairing.withChanges).toFixed(1) };
console.log(JSON.stringify({ exact, pairs }, null, 1));
writeFileSync(new URL('./results/lineup_source.json', import.meta.url), JSON.stringify({ _meta: { label: 'REAL points and dated consensus ranks (FantasyPros via DynastyProcess, nflverse); SYNTHETIC rosters', scoring: 'half-PPR', leaguesPerSeason: LEAGUES, weeks: '2020 wk 6 to 2026 wk 15, weeks 1 to 17', caveats: 'Players whose game was over before the ranks were scraped are left out for every rule. Injury knowledge = Out/Doubtful reports and reserve lists. Consensus ranks stand in for the owner\'s own files. 7 seasons only.' }, rows: out, slotBySlotVersusExact: { values: 'points really scored; rosters of the first format', byMix: exact }, startSitPairs: pairs }, null, 1));
