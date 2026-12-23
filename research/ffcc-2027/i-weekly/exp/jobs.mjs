// Which weekly jobs are worth the owner's minutes? Reads results/*.json and writes results/jobs.json.   node exp/jobs.mjs
// Wins are per season of 14 games over FIVE leagues (three superflex dynasty, two 1QB redraft). MINUTES ARE ASSUMED: with an app that already lists what to do.
import { readFileSync } from 'node:fs';
import { save } from './lib.mjs';
const R = (n) => JSON.parse(readFileSync(new URL(`../results/${n}.json`, import.meta.url), 'utf8'));
const late = { sf: R('lateswap_deal_sf'), one: R('lateswap_deal_1qb') }, season = R('season_claims'), hard = R('season_claims_strict'), real = R('real_rosters_2020'), st = R('streaming'), sw = R('winprob_deal_sf'), s1 = R('winprob_deal_1qb'), pk = { sf: R('pickup_deal_sf'), one: R('pickup_deal_1qb') };
// wins per 14 games for one point a week, measured in the replays (wins counted against the other eleven teams)
const slope = { one: season.rules['this roster and this week, wins half'].winsPer14Games.mean / season.rules['this roster and this week, wins half'].pointsPerWeek.mean, sf: real.rules['one claim a week, this roster, first at every player'].winsPer14Games.mean / real.rules['one claim a week, this roster, first at every player'].pointsPerWeek.mean };
const k = (c, f) => ({ mean: c.mean * f, lo: c.lo * f, hi: c.hi * f }), pts = (v, l) => k(v, slope[l]);
// five leagues: the same weeks and players, so errors are added up fully, not averaged out
const five = (sf, one) => ({ mean: 3 * sf.mean + 2 * one.mean, lo: 3 * sf.lo + 2 * one.lo, hi: 3 * sf.hi + 2 * one.hi });
const find = (o, name) => { const hit = (x) => { if (x && typeof x === 'object') { if (name in x) return x[name]; for (const v of Object.values(x)) { const r = hit(v); if (r) return r; } } return null; }; const r = hit(o); if (!r) throw new Error(`no ${name}`); return r; };
const minus = (a, b) => ({ mean: a.mean - b.mean, lo: a.lo - b.lo, hi: a.hi - b.hi }), zero = { mean: 0, lo: 0, hi: 0 };
const early = { sf: find(late.sf, 'lookBeforeEarlyGames'), one: find(late.one, 'lookBeforeEarlyGames') }, every = { sf: find(late.sf, 'lookBeforeEveryWindow'), one: find(late.one, 'lookBeforeEveryWindow') };
const slot = { sf: find(late.sf, 'slotsBestMinusPlain'), one: find(late.one, 'slotsBestMinusPlain') }, never = { sf: find(late.sf, 'neverStartThem'), one: find(late.one, 'neverStartThem') };
const W = (r, n) => r.rules[n].winsPer14Games, D = (n, m) => season.differences.find((d) => d.a === n && d.minus === m).winsPer14Games;
const dst = st.defence['2010 to 2026, no experts: owned and drafted by past points'].againstKeepingATopThreeUnit, kick = st.kicker['2010 to 2026, no experts: owned and drafted by past points'].againstKeeping4to8;
const e1 = JSON.parse(readFileSync(new URL('../../e-models/weekly/results/e1_decisions.json', import.meta.url), 'utf8')).lineups_when_locked, thu = (k) => { const c = e1[k].gain_per_lineup_week.thursday; return { mean: -c.mean, lo: -c.hi, hi: -c.lo }; };
const JOBS = [
  ["Set every line-up from Sunday morning's expert list instead of leaving Thursday's", pts(thu('superflex_12_teams'), 'sf'), pts(thu('one_qb_12_teams'), 'one'), 14 * 5 * 1, 'REAL players, SYNTHETIC rosters (e-models/weekly)', 'against a line-up set on Thursday evening and never touched'],
  ['Sunday pickup: a free player who would start this week goes in, the least useful bench player goes out', real.sundayRentalOnTopOfRealMoves.winsPer14Games, W(season, 'like the app now, list of the week, wins no fight'), 14 * 5 * 1.5, 'REAL rosters 2020 (dynasty); REAL players, SYNTHETIC leagues 2021 to 2026 (redraft)', 'dynasty: on top of all moves the real managers made; redraft: against a roster that is never touched'],
  ['Look at the inactives before the first Sunday games and replace starters who sit', pts(early.sf, 'sf'), pts(early.one, 'one'), 14 * 2, 'REAL players, SYNTHETIC rosters; R2 on REAL line-ups: +0.10 per league', 'against a line-up set on Sunday morning'],
  ['Look again before the late games, Sunday night and Monday', pts(minus(every.sf, early.sf), 'sf'), pts(minus(every.one, early.one), 'one'), 14 * 3, 'the same', 'on top of the first look'],
  ['Only fill holes: a free player when a slot would stay empty', W(real, 'only holes'), W(season, 'only holes: a free player if a slot would stay empty'), 14 * 1, 'as in line one', 'against a roster that is never touched'],
  ['Waiver claims before the week, wins half of the fights, on top of the Sunday pickup', null, D('both: claim by season worth (wins half), then Sunday pickup by the list of the week (no fight)', 'like the app now, list of the week, wins no fight'), 14 * 2 * 4, 'REAL players, SYNTHETIC leagues 2021 to 2026', 'the two redraft leagues only'],
  ['Winning every fight for a claim instead of none (the most that bidding can be worth)', real.alwaysFirstMinusNobodyElse.winsPer14Games, D('this roster and this week, wins all', 'this roster and this week, wins no fight'), 14 * 5 * 1, 'as in line one', 'an upper limit, nobody wins every bid'],
  ['Defence: every week the best free one by betting line (per league with a defence)', null, pts(dst['stream: betting line'], 'one'), 14 * 1, 'REAL, 17 seasons', 'one league; against keeping a top-three defence; only if you are first'],
  ['Defence: the third best free one', null, pts(dst['stream third best: betting line'], 'one'), 14 * 1, 'REAL, 17 seasons', 'one league; if two others are faster'],
  ['Kicker: every week by betting line', null, pts(kick['stream: betting line'], 'one'), 14 * 1, 'REAL, 17 seasons', 'one league; against keeping an average kicker'],
  ['Seat the latest kickoff in the flex', pts(slot.sf, 'sf'), pts(slot.one, 'one'), 14 * 2.5, 'REAL players, SYNTHETIC rosters', 'the app can do it alone'],
  ['Line-up for the best chance to win instead of the most points', k(sw.all.realWinPctPoints, .14), k(s1.all.realWinPctPoints, .14), 14 * 5 * 1, 'REAL players, SYNTHETIC rosters', ''],
  ['"Ceiling" when behind, "floor" when ahead', pk.sf.folklore.winsPerSeason, pk.one.folklore.winsPerSeason, 14 * 5 * 2, 'REAL players, SYNTHETIC rosters', ''],
  ['Never start a questionable player', pts(never.sf, 'sf'), pts(never.one, 'one'), 0, 'REAL players, SYNTHETIC rosters', 'the "Cautious" setting of the app'],
];
const HARD = { 'Sunday pickup': 'like the app now, list of the week, wins no fight', 'Only fill holes': 'only holes: a free player if a slot would stay empty' };
const rows = JOBS.map(([job, sf, one, minutes, label, note]) => { const h = Object.keys(HARD).find((x) => job.startsWith(x)); const single = note.startsWith('one league'), w = single ? one : five(sf || zero, one); return { job, perDynastyLeague: sf, perRedraftLeague: one, ...(h ? { perRedraftLeagueIfNobodyGoodIsEverLeft: W(hard, HARD[h]) } : {}), winsPerSeason: w, over: single ? 'one league' : sf ? 'five leagues' : 'two leagues', minutesPerSeasonASSUMED: minutes, winsPerHour: minutes ? w.mean / (minutes / 60) : null, label, note }; }).sort((a, b) => (b.winsPerHour ?? -9) - (a.winsPerHour ?? -9));
save('jobs', { _meta: { label: 'wins REAL or SYNTHETIC as marked per row; MINUTES ASSUMED', slope: { what: 'wins per 14 games for one point a week, measured', ...slope }, note: 'rows overlap, do not add them up' }, rows });
const f = (c) => (c ? `${c.mean.toFixed(2)} [${c.lo.toFixed(2)}, ${c.hi.toFixed(2)}]` : '-'); console.log('slope', slope);
for (const r of rows) console.log(r.job.slice(0, 88).padEnd(88), f(r.perDynastyLeague).padEnd(21), f(r.perRedraftLeague).padEnd(21), 'total', f(r.winsPerSeason).padEnd(21), r.over.padEnd(12), r.minutesPerSeasonASSUMED, 'min', r.winsPerHour?.toFixed(2));
