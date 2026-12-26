// Monte Carlo playoff odds: seeded determinism, sane probabilities, math helpers.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mulberry32, buildScoreModel, sampleScore, normalCdf, winProbability, simulatePlayoffs, formatPct } from '../js/lib/playoffsim.js';
import { buildSeasonModel } from '../js/lib/playoffs.js';

// n teams, `past` completed weeks (team i averages ~base - 5*i), `future` weeks still to play.
function makeModel({ n = 8, past = 8, future = 2, spots = 4, base = 120 } = {}) {
  const rosters = Array.from({ length: n }, (_, i) => ({ roster_id: i + 1, owner_id: `u${i + 1}`, settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 } }));
  const mbw = {};
  for (let wk = 1; wk <= past; wk++) {
    mbw[wk] = rosters.map((r, i) => ({ roster_id: r.roster_id, matchup_id: Math.floor(i / 2) + 1, points: base - 5 * i + ((wk * 7 + i * 13) % 11) - 5 }));
  }
  for (let f = 1; f <= future; f++) {
    const ids = rosters.map((r) => r.roster_id);
    const rot = ids.map((_, i) => ids[(i + f - 1) % n]);
    mbw[past + f] = rot.map((id, i) => ({ roster_id: id, matchup_id: Math.floor(i / 2) + 1, points: 0 }));
  }
  // Real records: team i wins (n - 1 - i) / (n - 1) of its games, and its points-for is the history total.
  for (const [i, r] of rosters.entries()) {
    const pf = Object.values(mbw).slice(0, past).reduce((s, wk) => s + wk[i].points, 0);
    const wins = Math.round((past * (n - 1 - i)) / (n - 1));
    r.settings = { wins, losses: past - wins, ties: 0, fpts: Math.floor(pf), fpts_decimal: 0 };
  }
  return buildSeasonModel({ league: { settings: { playoff_teams: spots, playoff_week_start: past + future + 1 } }, rosters, matchupsByWeek: mbw, nameFor: (r) => `T${r.roster_id}` });
}

test('mulberry32 is deterministic per seed, in [0,1), and differs across seeds', () => {
  const sa = Array.from({ length: 50 }, mulberry32(42));
  const sb = Array.from({ length: 50 }, mulberry32(42));
  const sc = Array.from({ length: 50 }, mulberry32(43));
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  assert.ok(sa.every((x) => x >= 0 && x < 1));
});

test('normalCdf: known values and symmetry', () => {
  assert.ok(Math.abs(normalCdf(0) - 0.5) < 1e-6);
  assert.ok(Math.abs(normalCdf(1.96) - 0.975) < 1e-3);
  assert.ok(Math.abs(normalCdf(-1.96) - 0.025) < 1e-3);
  assert.ok(Math.abs(normalCdf(1) + normalCdf(-1) - 1) < 1e-6);
  assert.ok(normalCdf(8) > 0.9999 && normalCdf(8) <= 1);
  assert.ok(normalCdf(-8) < 0.0001 && normalCdf(-8) >= 0);
});

test('winProbability: equal teams 50%, better team favoured, complementary, more noise pulls toward 50%', () => {
  const a = { mean: 120, sd: 20 }; const b = { mean: 100, sd: 20 };
  assert.ok(Math.abs(winProbability(a, a) - 0.5) < 1e-6);
  const p = winProbability(a, b);
  assert.ok(Math.abs(p + winProbability(b, a) - 1) < 1e-6);
  assert.ok(Math.abs(p - 0.76) < 0.01, `20-pt edge over combined sd 28.3 is ~76%, got ${p}`);
  const noisy = winProbability({ mean: 120, sd: 60 }, { mean: 100, sd: 60 });
  assert.ok(noisy < p && noisy > 0.5);
});

test('sampleScore: never negative, deterministic with a seeded rng, centred on the mean', () => {
  const p = { mean: 100, sd: 20 };
  assert.equal(sampleScore(p, mulberry32(7)), sampleScore(p, mulberry32(7)));
  const rng = mulberry32(1);
  let sum = 0; const N = 4000;
  for (let i = 0; i < N; i++) { const s = sampleScore(p, rng); assert.ok(s >= 0); sum += s; }
  assert.ok(Math.abs(sum / N - 100) < 2);
  assert.ok(sampleScore({ mean: -50, sd: 1 }, mulberry32(3)) >= 0, 'clamped at zero');
  const seq = [0, 0.5, 0.25]; let k = 0;
  assert.ok(Number.isFinite(sampleScore(p, () => seq[Math.min(k++, 2)])), 'an rng returning 0 does not hang or give NaN');
});

test('buildScoreModel: shrinks to the league mean, pools the SD, ignores non-positive scores', () => {
  const model = { teams: [{ rosterId: 1 }, { rosterId: 2 }, { rosterId: 3 }], history: { 1: [150, 150, 150], 2: [90, 90, 90], 3: [] } };
  const { params, leagueMean, sd } = buildScoreModel(model);
  assert.equal(leagueMean, 120);
  assert.equal(params[1].mean, 130); // 3 weeks of data, 6 weeks of prior
  assert.equal(params[2].mean, 110);
  assert.equal(params[3].mean, 120, 'no history -> league mean');
  assert.equal(sd, 10, 'identical scores: pooled sd floors at MIN_SD');
});

test('buildScoreModel: defaults with no data; zero-point weeks (byes) are skipped', () => {
  const empty = buildScoreModel({ teams: [{ rosterId: 1 }], history: {} });
  assert.deepEqual([empty.leagueMean, empty.sd, empty.params[1].mean], [110, 22, 110]);
  assert.equal(buildScoreModel({ teams: [{ rosterId: 1 }], history: { 1: [0, 100, 140] } }).leagueMean, 120);
});

test('buildScoreModel: pooled SD reflects real week-to-week spread', () => {
  const { sd } = buildScoreModel({ teams: [{ rosterId: 1 }], history: { 1: [80, 120, 80, 120] } });
  assert.ok(Math.abs(sd - Math.sqrt(1600 / 3)) < 1e-9);
});

test('simulatePlayoffs: same seed gives identical output, different seed differs', () => {
  const model = makeModel();
  const a = simulatePlayoffs(model, { iterations: 500, seed: 11 });
  const b = simulatePlayoffs(model, { iterations: 500, seed: 11 });
  const c = simulatePlayoffs(model, { iterations: 500, seed: 12 });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.byRoster, c.byRoster);
  assert.equal(a.iterations, 500);
});

test('simulatePlayoffs: playoff percentages are in [0,100] and sum to spots x 100', () => {
  const { byRoster } = simulatePlayoffs(makeModel({ n: 8, spots: 4 }), { iterations: 800, seed: 5 });
  const vals = Object.values(byRoster).map((r) => r.playoffPct);
  assert.equal(vals.length, 8);
  assert.ok(vals.every((v) => v >= 0 && v <= 100));
  assert.ok(Math.abs(vals.reduce((s, v) => s + v, 0) - 400) < 1e-6);
});

test('simulatePlayoffs: stronger scorers make the playoffs more often', () => {
  const { byRoster } = simulatePlayoffs(makeModel({ n: 8, spots: 4, past: 10, future: 3 }), { iterations: 2000, seed: 9 });
  assert.ok(byRoster[1].playoffPct > byRoster[8].playoffPct + 20, `${byRoster[1].playoffPct} vs ${byRoster[8].playoffPct}`);
  assert.ok(byRoster[1].playoffPct > byRoster[4].playoffPct);
});

test('simulatePlayoffs: bye odds exist only when the bracket has byes, and sum to byes x 100', () => {
  const noBye = simulatePlayoffs(makeModel({ spots: 4 }), { iterations: 200, seed: 1 });
  assert.ok(Object.values(noBye.byRoster).every((r) => r.byePct === null));
  const model = makeModel({ n: 10, spots: 6 });
  assert.equal(model.byes, 2);
  const { byRoster } = simulatePlayoffs(model, { iterations: 600, seed: 1 });
  assert.ok(Math.abs(Object.values(byRoster).reduce((s, r) => s + r.byePct, 0) - 200) < 1e-6);
  for (const r of Object.values(byRoster)) assert.ok(r.byePct <= r.playoffPct + 1e-9);
});

test('simulatePlayoffs: conditional odds are valid percentages and winning helps', () => {
  const { byRoster } = simulatePlayoffs(makeModel({ n: 8, spots: 4, past: 8, future: 3 }), { iterations: 3000, seed: 3 });
  const r = byRoster[4];
  assert.ok(r.ifWinPct != null && r.ifLosePct != null);
  assert.ok(r.ifWinPct >= r.ifLosePct);
  for (const t of Object.values(byRoster)) for (const k of ['ifWinPct', 'ifLosePct']) if (t[k] != null) assert.ok(t[k] >= 0 && t[k] <= 100);
});

test('simulatePlayoffs: with no weeks left the standings decide, and there are no conditional odds', () => {
  const model = makeModel({ future: 0 });
  const vals = Object.values(simulatePlayoffs(model, { iterations: 50, seed: 1 }).byRoster);
  assert.ok(vals.every((r) => r.playoffPct === 0 || r.playoffPct === 100));
  assert.equal(vals.filter((r) => r.playoffPct === 100).length, model.spots);
  assert.ok(vals.every((r) => r.ifWinPct === null && r.ifLosePct === null));
});

test('formatPct: never claims certainty it does not have', () => {
  assert.equal(formatPct(null), '—');
  assert.equal(formatPct(undefined), '—');
  assert.equal(formatPct(100), '>99%');
  assert.equal(formatPct(99.5), '>99%');
  assert.equal(formatPct(99.4), '99%');
  assert.equal(formatPct(0), '<1%');
  assert.equal(formatPct(0.3), '<1%');
  assert.equal(formatPct(-1), '<1%');
  assert.equal(formatPct(0.5), '1%');
  assert.equal(formatPct(42.4), '42%');
});

test('formatPct: only a mathematically settled outcome prints 100% / 0%', () => {
  assert.equal(formatPct(100, { settled: 'in' }), '100%');
  assert.equal(formatPct(0, { settled: 'out' }), '0%');
  assert.equal(formatPct(55, { settled: 'in' }), '100%');
  assert.equal(formatPct(null, { settled: 'in' }), '—');
});
