// Playoff race at the edges: late league start, odd number of teams, and how sure the early odds are. SYNTHETIC leagues.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defect } from '../defect.mjs';
import { app, setWorld, renderView, person, personName } from './harness.mjs';
import { rng, normal } from '../../shared/js/prng.mjs';
const { buildSeasonModel, currentStandings, analyzeRace } = await app('lib/playoffs.js');
const { simulatePlayoffs } = await app('lib/playoffsim.js');

// Plays a league: n teams, games every week from `first` to `last`, the first `done` calendar weeks finished.
function play({ n, first = 1, last, done, spots, seed, spread = 9.8, lost = 0 }) {
  const r = rng(seed), mean = Array.from({ length: n }, () => 110 + spread * normal(r)), size = n + (n % 2), rec = mean.map(() => ({ wins: 0, losses: 0, ties: 0, pf: 0 })), by = {};
  for (let w = 1; w <= last; w++) {
    by[w] = []; if (w < first) continue;
    const k = w % (size - 1), ring = Array.from({ length: size - 1 }, (_, i) => 1 + ((i + k) % (size - 1))), order = [0, ...ring];
    for (let m = 0; m < size / 2; m++) {
      const pair = [order[m], order[size - 1 - m]], pts = pair.map((t) => (t < n ? Math.max(0, mean[t] + 23.6 * normal(r)) : 0)), idle = pair.some((t) => t >= n);
      pair.forEach((t, s) => { if (t >= n) return; by[w].push({ roster_id: t + 1, matchup_id: idle ? null : m + 1, points: w <= done ? pts[s] : 0 }); if (w <= done && !idle) { rec[t].pf += pts[s]; rec[t][pts[s] > pts[1 - s] ? 'wins' : 'losses']++; } });
    }
  }
  if (lost) by[lost] = []; // a request that failed
  const rosters = rec.map((x, i) => ({ roster_id: i + 1, owner_id: `u${i}`, settings: { wins: x.wins, losses: x.losses, ties: 0, fpts: Math.floor(x.pf), fpts_decimal: Math.round((x.pf % 1) * 100) } }));
  return buildSeasonModel({ league: { settings: { playoff_teams: spots, playoff_week_start: last + 1, start_week: first } }, rosters, matchupsByWeek: by, nameFor: (x) => `T${x.roster_id}` });
}

defect('A1-14', 'a league that starts in week 3 is thought to be two weeks behind: games already played count again in the scenarios and odds', {
  run: () => play({ n: 8, first: 3, last: 14, done: 8, spots: 4, seed: 1 }),
  now: (m) => { assert.equal(m.completedWeeks, 6); assert.deepEqual(m.remainingWeeks.slice(0, 2), [7, 8]); },
  want: (m) => { assert.equal(m.completedWeeks, 8); assert.equal(m.remainingWeeks[0], 9); },
});

defect('A1-14', 'an odd number of teams: after the last game the season is still "2 weeks to go"', {
  run: () => play({ n: 5, last: 10, done: 10, spots: 2, seed: 2 }),
  now: (m) => { assert.equal(m.complete, false); assert.deepEqual(m.remainingWeeks, [9, 10]); },
  want: (m) => assert.equal(m.complete, true),
});

// One strong team after 4 weeks, everybody 2-2. The right answer comes from an independent simulation that only knows what
// the real data showed: team strength differs by 9.8 points (SD), a single week by 23.6 (results/playoff_calibration.json).
defect('A1-15', 'after 4 weeks the odds treat a team\'s scoring average as its true strength and overstate a hot start', {
  run: () => {
    const n = 12, last = 13, WEEK = 23.6, TRUE = 9.8, lead = (i) => (i === 0 ? 20 : 0), swing = WEEK * Math.sqrt(3) / 2, by = {}, weeks = [];
    for (let w = 1; w <= last; w++) { const k = w % (n - 1), order = [0, ...Array.from({ length: n - 1 }, (_, i) => 1 + ((i + k) % (n - 1)))], g = Array.from({ length: n / 2 }, (_, m) => [order[m], order[n - 1 - m]]); if (w > 4) weeks.push(g); by[w] = g.flatMap((p, m) => p.map((t) => ({ roster_id: t + 1, matchup_id: m + 1, points: w <= 4 ? 110 + lead(t) + (w % 2 ? swing : -swing) : 0 }))); }
    const rosters = Array.from({ length: n }, (_, i) => ({ roster_id: i + 1, owner_id: `u${i}`, settings: { wins: 2, losses: 2, ties: 0, fpts: 4 * (110 + lead(i)) } }));
    const model = buildSeasonModel({ league: { settings: { playoff_teams: 6, playoff_week_start: last + 1 } }, rosters, matchupsByWeek: by, nameFor: (x) => `T${x.roster_id}` });
    const r = rng(9), k = WEEK ** 2 / TRUE ** 2, avg = 20 / n, est = Array.from({ length: n }, (_, i) => avg + (lead(i) - avg) * 4 / (4 + k)), se = WEEK / Math.sqrt(4 + k); let made = 0; const N = 20000;
    for (let it = 0; it < N; it++) { const mu = est.map((m) => m + se * normal(r)), win = Array(n).fill(0), pf = Array.from({ length: n }, (_, i) => 4 * lead(i)); for (const g of weeks) { const s = mu.map((m) => m + WEEK * normal(r)); s.forEach((x, i) => { pf[i] += x; }); for (const [a, b] of g) win[s[a] >= s[b] ? a : b]++; } let ahead = 0; for (let i = 1; i < n; i++) if (win[i] > win[0] || (win[i] === win[0] && pf[i] > pf[0])) ahead++; if (ahead < 6) made++; }
    return { app: simulatePlayoffs(model, { iterations: 20000, seed: 5 }).byRoster[1].playoffPct, right: 100 * made / N };
  },
  now: (r) => assert.ok(r.app - r.right > 5, JSON.stringify(r)),
  want: (r) => assert.ok(Math.abs(r.app - r.right) < 3, JSON.stringify(r)),
});

defect('A1-16', 'Home ignores divisions: a division leader who holds a playoff seed is shown as "Outside"', {
  run: async () => {
    const team = (wins, division, i) => ({ players: [], wins, losses: 10 - wins, fpts: 1000 - i, settings: { division } }), W = [[5, 2], [8, 1], [7, 1], [7, 1], [6, 1], [4, 2], [3, 2], [2, 2]];
    const w = await setWorld({ players: { 1: person('1', personName(1), 'QB') }, rosters: W.map(([a, b], i) => team(a, b, i)), league: { settings: { divisions: 2, playoff_teams: 4 } } });
    const home = (await renderView('home')).host.querySelector('.lc-stats').textContent, by = Object.fromEntries(Array.from({ length: 14 }, (_, k) => [k + 1, W.map((_, i) => ({ roster_id: i + 1, matchup_id: 1 + ((i + k) % 8 >> 1), points: 0 }))]));
    return { home, seed: 1 + currentStandings(buildSeasonModel({ league: w.league, rosters: w.rosters, matchupsByWeek: by, nameFor: () => '' })).findIndex((t) => t.rosterId === 1) };
  },
  now: (r) => { assert.ok(r.seed <= 4, `seed ${r.seed}`); assert.match(r.home, /Outside/); },
  want: (r) => assert.match(r.home, /In playoff spot/),
});

test('[right] the week in progress never counts as played, a normal league is read week by week, and a past week that failed to load does not move the count', () => {
  for (const done of [0, 1, 5, 13]) { const m = play({ n: 10, last: 13, done, spots: 6, seed: 4 }); assert.equal(m.completedWeeks, done); assert.equal(m.complete, done === 13); assert.equal(m.scheduleIncomplete, false); }
  for (const lost of [1, 3, 5]) assert.equal(play({ n: 10, last: 13, done: 5, spots: 6, seed: 4, lost }).completedWeeks, 5, `week ${lost} did not load`);
});

// Independent brute force for division leagues. A team is in when it wins its division or is one of the best remaining teams.
// "sure" = in for every way the games can end with every tie going against it; "possible" = in for at least one with ties for it.
test('[right] two divisions: clinched, eliminated, "win and in" and "loss = out" equal a brute-force count', () => {
  const r = rng(41); let leagues = 0, checks = 0; const seen = { clinched: 0, eliminated: 0, winIn: 0, loseOut: 0 };
  for (const mode of ['top', 'in']) for (const [n, W, reps] of [[4, 1, 40], [4, 2, 40], [4, 3, 40], [6, 1, 60], [6, 2, 50], [6, 3, 25], [8, 1, 40], [8, 2, 25]]) for (let q = 0; q < reps; q++) {
    const played = 10, wins = Array.from({ length: n }, () => Math.min(played, Math.max(0, Math.round(5 + 2.2 * normal(r))))), div = wins.map((_, i) => (i < n / 2 ? 1 : 2)), spots = 2 + Math.floor(r() * (n - 2)), by = {};
    const weeks = Array.from({ length: W }, () => { const o = Array.from({ length: n }, (_, i) => i).sort(() => r() - 0.5); return Array.from({ length: n / 2 }, (_, m) => [o[2 * m], o[2 * m + 1]]); });
    for (let w = 1; w <= played; w++) by[w] = [];
    weeks.forEach((g, k) => { by[played + 1 + k] = g.flatMap((x, m) => x.map((t) => ({ roster_id: t + 1, matchup_id: m + 1, points: 0 }))); });
    const model = buildSeasonModel({ league: { settings: { playoff_teams: spots, playoff_week_start: played + W + 1, divisions: 2 } }, rosters: wins.map((w, i) => ({ roster_id: i + 1, owner_id: `u${i}`, settings: { wins: w, losses: played - w, ties: 0, fpts: 1000 + Math.floor(300 * r()), division: div[i] } })), matchupsByWeek: by, nameFor: (x) => `T${x.roster_id}` });
    const race = analyzeRace(model, 'pf', mode), games = weeks.flat(), ends = [];
    for (let bits = 0; bits < 1 << games.length; bits++) { const w = [...wins]; games.forEach(([a, b], g) => { w[bits >> g & 1 ? a : b]++; }); ends.push({ bits, w }); }
    const isIn = (w, x, tiesFor) => { const ahead = (t) => (tiesFor ? w[t] > w[x] : w[t] >= w[x]); let own = 0, wild = 0; for (const d of [1, 2]) { let c = 0; for (let t = 0; t < n; t++) if (t !== x && div[t] === d && ahead(t)) c++; if (d === div[x]) own = c; wild += Math.max(0, c - 1); } return own === 0 || wild < spots - 2; };
    for (let x = 0; x < n; x++) {
      const a = race.get(x + 1), g = weeks[0].findIndex((y) => y.includes(x)), won = (e) => (e.bits >> g & 1) === (weeks[0][g][0] === x ? 1 : 0), sure = (s) => s.every((e) => isIn(e.w, x, false)), possible = (s) => s.some((e) => isIn(e.w, x, true));
      const eq = (key, got, want) => { checks++; if (want) seen[key]++; assert.equal(Boolean(got), want, `${key}, team ${x + 1}: ${JSON.stringify({ mode, spots, wins, weeks, status: a.status, approx: a.approx })}`); };
      eq('clinched', a.inClinched, sure(ends)); eq('eliminated', a.status === 'eliminated', !possible(ends));
      if (['control', 'bubble', 'hunt'].includes(a.status)) { eq('winIn', a.pivotal.winIn, sure(ends.filter(won))); eq('loseOut', a.pivotal.loseOut, !possible(ends.filter((e) => !won(e)))); }
    }
    leagues++;
  }
  assert.ok(leagues === 640 && checks > 7000 && Object.values(seen).every((k) => k > 100), JSON.stringify({ leagues, checks, seen }));
});
