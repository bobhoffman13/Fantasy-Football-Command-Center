// Playoff race: an independent brute force that shares no code with js/lib/playoffs.js.
// It plays out every remaining result (and every legal median outcome) and asks, for each
// team, the plain questions the app answers. SYNTHETIC random leagues.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeasonModel, analyzeRace, currentStandings } from '../../../../js/lib/playoffs.js';
import { simulatePlayoffs, buildScoreModel } from '../../../../js/lib/playoffsim.js';
import { rng, normal } from '../../shared/js/prng.mjs';

// teams: [{ w, l, pf, pa?, div? }]; weeks: [[[a, b], ...], ...] with 0-based team numbers
function makeModel({ teams, weeks, played, spots, median = 0, divisions = 0, history = null, startWeek = 1 }) {
  const rosters = teams.map((t, i) => ({ roster_id: i + 1, owner_id: `u${i + 1}`, settings: { wins: t.w, losses: t.l, ties: 0, fpts: Math.floor(t.pf), fpts_decimal: 0, fpts_against: t.pa ?? 0, ...(t.div ? { division: t.div } : {}) } }));
  const by = {};
  for (let w = 1; w <= played; w++) by[w] = history ? teams.map((_, i) => ({ roster_id: i + 1, matchup_id: 1 + (i >> 1), points: history[w - 1][i] })) : [];
  weeks.forEach((g, k) => { by[played + 1 + k] = g.flatMap(([a, b], m) => [{ roster_id: a + 1, matchup_id: m + 1, points: 0 }, { roster_id: b + 1, matchup_id: m + 1, points: 0 }]); });
  return buildSeasonModel({ league: { settings: { playoff_teams: spots, playoff_week_start: played + weeks.length + 1, league_average_match: median, divisions, start_week: startWeek } }, rosters, matchupsByWeek: by, nameFor: (r) => `T${r.roster_id}` });
}

const popcount = (v) => { let c = 0; for (; v; v &= v - 1) c++; return c; };

// Every way the rest of the season can go: [{ wins: [per team], own: [per team: string of W/L by week] }]
function outcomes(n, weeks, median) {
  let acc = [{ wins: Array(n).fill(0), log: Array.from({ length: n }, () => []) }];
  for (const games of weeks) {
    const wk = [];
    for (let h = 0; h < 1 << games.length; h++) {
      const res = Array(n).fill(null), wins = Array(n).fill(0);
      games.forEach(([a, b], k) => { const [w, l] = (h >> k) & 1 ? [a, b] : [b, a]; res[w] = 'W'; res[l] = 'L'; wins[w]++; });
      if (!median) { wk.push({ res, wins, med: null }); continue; }
      for (let top = 0; top < 1 << n; top++) { // the top half by score; a loser can't be in it without the winner
        if (popcount(top) !== n >> 1) continue;
        if (games.some(([a, b]) => { const w = res[a] === 'W' ? a : b, l = w === a ? b : a; return (top >> l) & 1 && !((top >> w) & 1); })) continue;
        wk.push({ res, wins: wins.map((x, i) => x + ((top >> i) & 1)), med: top });
      }
    }
    const next = [];
    for (const o of acc) for (const x of wk) next.push({ wins: o.wins.map((v, i) => v + x.wins[i]), log: o.log.map((l, i) => [...l, { r: x.res[i], m: x.med == null ? null : (x.med >> i) & 1 }]) });
    acc = next;
  }
  return acc;
}

// Plain facts about team x over a set of outcomes. ties 'against' = a level team counts as ahead of x.
function facts(all, base, x, k) {
  const above = (o, ties) => o.wins.reduce((c, v, i) => c + (i !== x && (ties === 'against' ? base[i] + v >= base[x] + o.wins[x] : base[i] + v > base[x] + o.wins[x]) ? 1 : 0), 0);
  return { sure: (set) => set.every((o) => above(o, 'against') < k), sureTB: (set) => set.every((o) => above(o, 'for') < k), possible: (set) => set.some((o) => above(o, 'for') < k), possibleNoTB: (set) => set.some((o) => above(o, 'against') < k), all };
}

const winsAll = (x, from, to) => (o) => o.log[x].slice(from, to).every((g) => (g.r == null || g.r === 'W') && (g.m == null || g.m === 1));
const winsH2H = (x) => (o) => o.log[x][0].r !== 'L';
const losesAll = (x) => (o) => o.log[x][0].r !== 'W' && (o.log[x][0].m == null || o.log[x][0].m === 0);

function randomLeague(r, { n, W, median = 0 }) {
  const played = 8 + Math.floor(r() * 4), per = median ? 2 : 1;
  const teams = Array.from({ length: n }, () => { const w = Math.round((played * per) * Math.min(1, Math.max(0, 0.5 + 0.22 * normal(r)))); return { w, l: played * per - w, pf: 900 + Math.floor(400 * r()) }; });
  const weeks = Array.from({ length: W }, () => { const o = Array.from({ length: n }, (_, i) => i).sort(() => r() - 0.5); return Array.from({ length: n >> 1 }, (_, m) => [o[2 * m], o[2 * m + 1]]); });
  return { teams, weeks, played, spots: 1 + Math.floor(r() * (n - 1)), median };
}

function compare(cfg, tag, exact) {
  const m = makeModel(cfg);
  const an = analyzeRace(m);
  const n = cfg.teams.length, W = cfg.weeks.length, base = cfg.teams.map((t) => t.w);
  const all = outcomes(n, cfg.weeks, cfg.median);
  const byes = m.byes;
  let checks = 0;
  for (let x = 0; x < n; x++) {
    const a = an.get(x + 1), f = facts(all, base, x, cfg.spots), fb = byes ? facts(all, base, x, byes) : null;
    const t = `${tag} T${x + 1} ${JSON.stringify(cfg)}`;
    const eq = (got, want, what) => { checks++; if (exact) assert.equal(Boolean(got), Boolean(want), `${what} ${t}`); else if (got) assert.ok(want, `${what}: claimed but false. ${t}`); };
    eq(a.inClinched, f.sure(all), 'clinched');
    eq(a.status === 'eliminated', !f.possible(all), 'eliminated');
    if (a.status === 'clinched_bye' || exact) {
      eq(a.status === 'clinched_bye' && !a.hedged, fb && fb.sure(all), 'bye clinched');
      eq(a.status === 'clinched_bye', fb && fb.sureTB(all), 'bye clinched (tiebreak)');
    }
    if (a.status === 'clinched' && a.hedged) eq(true, f.sureTB(all), 'hedged clinch');
    if (['control', 'bubble', 'hunt'].includes(a.status)) {
      const out = all.filter(winsAll(x, 0, W));
      eq(a.status === 'control' && !a.hedged, f.sure(out), 'win out = in');
      eq(a.status === 'control', f.sureTB(out), 'win out = in (tiebreak)');
      if (a.status === 'control' && exact) {
        let j = 1; while (j < W && !(a.hedged ? f.sureTB(all.filter(winsAll(x, 0, j))) : f.sure(all.filter(winsAll(x, 0, j))))) j++;
        checks++; assert.equal(a.winNext, j, `winNext ${t}`);
      }
      const w1 = all.filter(cfg.median ? winsAll(x, 0, 1) : winsH2H(x)), l1 = all.filter(losesAll(x));
      const plays = cfg.weeks[0].some((g) => g.includes(x));
      if (plays) {
        eq(a.pivotal.winIn, f.sure(w1), 'win this week = in');
        eq(a.pivotal.winInTB, f.sureTB(w1), 'win this week = in (tiebreak)');
        eq(a.pivotal.loseOut, !f.possible(l1), 'loss this week = out');
      }
      if (exact) eq(a.aliveOnlyViaTB, !f.possibleNoTB(all), 'alive only on a tiebreak');
    }
  }
  return checks;
}

test('VERIFIED CORRECT: clinch, bye, elimination, win-out, win-next and this-week flags equal brute force (no median game)', () => {
  const r = rng(2027);
  let checks = 0, leagues = 0;
  for (const [n, W, reps] of [[4, 1, 60], [4, 3, 60], [5, 2, 50], [6, 1, 60], [6, 2, 60], [6, 3, 40], [7, 2, 40], [8, 1, 40], [8, 2, 40]]) {
    for (let k = 0; k < reps; k++) { checks += compare(randomLeague(r, { n, W }), `n${n} W${W} #${k}`, true); leagues++; }
  }
  assert.ok(leagues === 450 && checks > 15000, `${leagues} leagues, ${checks} checks`);
});

test('VERIFIED CORRECT: with a weekly median game no clinch or elimination is ever invented', () => {
  const r = rng(99);
  let checks = 0;
  for (const [n, W, reps] of [[4, 1, 80], [4, 2, 60], [6, 1, 60]]) for (let k = 0; k < reps; k++) checks += compare(randomLeague(r, { n, W, median: 1 }), `median n${n} W${W} #${k}`, false);
  assert.ok(checks > 2000, `${checks}`);
});

// Divisions, from the rules in words: the best team of each division is in; with mode 'top' those winners take
// the top seeds, with 'in' everyone is seeded by record; the rest are wildcards by record.
function seedOf(x, wins, div, spots, mode, tiesFor, shuffle) {
  const order = wins.map((_, i) => i).sort((a, b) => wins[b] - wins[a] || (a === x ? (tiesFor ? -1 : 1) : b === x ? (tiesFor ? 1 : -1) : shuffle[a] - shuffle[b]));
  const winners = order.filter((t, k) => order.findIndex((u) => div[u] === div[t]) === k);
  const wild = order.filter((t) => !winners.includes(t)).slice(0, Math.max(0, spots - winners.length));
  const inn = mode === 'top' ? [...winners, ...wild] : order.filter((t) => winners.includes(t) || wild.includes(t));
  return { seed: inn.indexOf(x) + 1, winner: winners.includes(x) };
}

test('VERIFIED CORRECT: division leagues (clinched, bye, division title, eliminated) equal brute force in both seeding modes', () => {
  const r = rng(515);
  let checks = 0;
  for (const [n, D, W, reps] of [[6, 2, 1, 40], [6, 2, 3, 30], [6, 3, 2, 30], [8, 2, 2, 25], [8, 4, 1, 25]]) for (let k = 0; k < reps; k++) {
    const cfg = { ...randomLeague(r, { n, W }), divisions: D };
    cfg.teams.forEach((t, i) => { t.div = (i % D) + 1; });
    cfg.spots = D + Math.floor(r() * (n - D));
    const all = outcomes(n, cfg.weeks, 0), base = cfg.teams.map((t) => t.w), div = cfg.teams.map((t) => t.div);
    for (const mode of ['top', 'in']) {
      const m = makeModel(cfg), an = analyzeRace(m, 'pf', mode);
      for (let x = 0; x < n; x++) {
        const worst = [], best = [];
        for (const o of all) { const w = base.map((b, i) => b + o.wins[i]), sh = w.map(() => r()); worst.push(seedOf(x, w, div, cfg.spots, mode, false, sh)); best.push(seedOf(x, w, div, cfg.spots, mode, true, sh)); }
        const a = an.get(x + 1), tag = `${mode} n${n} D${D} W${W} #${k} T${x + 1} ${JSON.stringify(cfg)}`, bye = (s) => m.byes > 0 && s.seed >= 1 && s.seed <= m.byes;
        assert.equal(Boolean(a.inClinched), worst.every((s) => s.seed > 0), `clinched ${tag}`);
        assert.equal(a.status === 'eliminated', !best.some((s) => s.seed > 0), `eliminated ${tag}`);
        assert.equal(a.status === 'clinched_bye' && !a.hedged, worst.every(bye), `bye ${tag}`);
        assert.equal(a.divClinched, worst.every((s) => s.winner), `division ${tag}`);
        checks += 4;
      }
    }
  }
  assert.ok(checks > 7000, `${checks}`);
});

test('VERIFIED CORRECT: seeding, points-for tiebreak and byes', () => {
  const m = makeModel({ teams: [{ w: 9, l: 4, pf: 1200 }, { w: 9, l: 4, pf: 1300 }, { w: 10, l: 3, pf: 900 }, { w: 2, l: 11, pf: 1500 }], weeks: [[[0, 1], [2, 3]]], played: 13, spots: 3 });
  assert.deepEqual(currentStandings(m).map((t) => t.rosterId), [3, 2, 1, 4]);
  assert.equal(m.byes, 1);
});

test('VERIFIED CORRECT: simulated odds match an independent simulator with the same score model', () => {
  const r = rng(4);
  const n = 10, played = 9;
  const history = Array.from({ length: played }, () => Array.from({ length: n }, (_, i) => 118 - 3 * i + 22 * normal(r)));
  const wins = Array(n).fill(0), pf = Array(n).fill(0);
  for (const h of history) { for (let i = 0; i < n; i += 2) wins[h[i] > h[i + 1] ? i : i + 1]++; h.forEach((p, i) => { pf[i] += p; }); }
  const weeks = [1, 2, 3, 4].map((k) => Array.from({ length: n / 2 }, (_, m) => [m, (m + k) % (n / 2) + n / 2]));
  for (const median of [0, 1]) {
    const cfg = { teams: wins.map((w, i) => ({ w: median ? w + 4 : w, l: median ? 2 * played - w - 4 : played - w, pf: pf[i] })), weeks, played, spots: 5, median, history };
    const m = makeModel(cfg);
    const { params } = buildScoreModel(m);
    const app = simulatePlayoffs(m, { iterations: 20000, seed: 5 });
    const made = Array(n).fill(0), N = 20000;
    for (let it = 0; it < N; it++) { // written from scratch: own loop, own generator, own sort
      const w = cfg.teams.map((t) => t.w), p = m.teams.map((t) => t.pf);
      for (const g of weeks) {
        const s = m.teams.map((t) => Math.max(0, params[t.rosterId].mean + params[t.rosterId].sd * normal(r)));
        for (const [a, b] of g) w[s[a] >= s[b] ? a : b]++;
        if (median) [...s.keys()].sort((a, b) => s[b] - s[a]).slice(0, n / 2).forEach((i) => { w[i]++; });
        s.forEach((v, i) => { p[i] += v; });
      }
      [...w.keys()].sort((a, b) => w[b] - w[a] || p[b] - p[a]).slice(0, 5).forEach((i) => { made[i]++; });
    }
    for (let i = 0; i < n; i++) assert.ok(Math.abs(app.byRoster[i + 1].playoffPct - 100 * made[i] / N) < 1.8, `median ${median} T${i + 1}: ${app.byRoster[i + 1].playoffPct} vs ${100 * made[i] / N}`);
  }
});
