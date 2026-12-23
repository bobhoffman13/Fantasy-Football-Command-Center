// Season replay, REAL players 2021 to 2026, SYNTHETIC 12-team leagues (1QB) drafted by the experts' preseason order:   node exp/season.mjs [leagues] [rules] [players held per league] [strict]
// What do weekly claims add to a roster that already starts its best line-up on Sunday morning? A player is free in a league if the share of
// public leagues that held him the week before is below that league's own fixed dice; somebody else claims him if the share passes the dice this week.
import { rng } from '../../shared/js/prng.mjs';
import { slotMasks, matcher } from '../winprob.mjs';
import { bestMoves } from './roster.mjs';
import { read, ratioCi, save, lift } from './lib.mjs';
const LEAGUES = Number(process.argv[2] || 4), SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'], QUOTA = { QB: 2, RB: 5, WR: 5, TE: 2 }, SPOTS = Number(process.argv[4] || 168), STRICT = process.argv[5] === 'strict';
const D = read('season').filter((s) => s.season >= 2021);
const POL = { 'simple rule, wins half': { f: 'simple', win: .5 }, 'like the app now, season list, wins half': { f: 'app', win: .5 }, 'like the app now, list of the week, wins half': { f: 'app', win: .5, soon: 1 }, 'like the app now, list of the week, wins no fight': { f: 'app', win: 0, soon: 1 },
  'both: claim by season worth (wins half), then Sunday pickup by the list of the week (no fight)': { f: 'both', win: .5, claims: 2 },
  'this roster, wins half': { f: 'engine', win: .5 }, 'this roster and this week, wins no fight': { f: 'engine', win: 0, soon: 1 }, 'this roster and this week, wins half': { f: 'engine', win: .5, soon: 1 },
  'this roster and this week, wins all': { f: 'engine', win: 1, soon: 1 }, 'the same, three claims a week, wins half': { f: 'engine', win: .5, soon: 1, claims: 3 }, 'only holes: a free player if a slot would stay empty': { f: 'holes', win: 0 },
  'engine picks the player, simple rule the drop, wins half': { f: 'mixed', win: .5, soon: 1 }, 'same position only: better free player for the worst one, wins half': { f: 'swap', win: .5 },
  'placebo: a random free player with an expert rank, wins half': { f: 'random', win: .5 },
  // the line on Home (a-audit/combined/pickups.patch): one player a week, only from so many points on
  'list of the week, wins no fight, from 1 point': { f: 'app', win: 0, soon: 1, min: 1 }, 'list of the week, wins no fight, from 2 points': { f: 'app', win: 0, soon: 1, min: 2 }, 'list of the week, wins no fight, from 3 points': { f: 'app', win: 0, soon: 1, min: 3 },
  'list of the week, wins no fight, from 2 points, two a week': { f: 'app', win: 0, soon: 1, min: 2, claims: 2 } };
const ONLY = (process.argv[3] || '').split(',').filter(Boolean).map(Number); if (ONLY.length) Object.keys(POL).forEach((k, i) => { if (!ONLY.includes(i)) delete POL[k]; });
const rows = {}, moves = {}; for (const k in POL) { rows[k] = []; moves[k] = 0; }
let n0 = 0; const plain = [], holes = [];
const lineup = (ids, v) => { const o = ids.filter((i) => v(i) > 0).sort((a, b) => v(b) - v(a)); const m = matcher(slotMasks(o.map((i) => ({ pos: cur.pos[i] })), SLOTS), SLOTS.length); return o.filter((_, k) => m.add(k)); };
let cur;
for (const S of D) {
  cur = S; const N = S.pos.length, line = S.line.shallow, W = S.weeks, acc = {};
  const own = lift(S, SPOTS, STRICT), held = (i, w) => own[w - 1]?.[i] ?? 1.01;
  // simple rule: points above the last starter of a 12-team league at his position that week (QB 12, RB 30, WR 36, TE 12), as overall rankings do
  const last = Array.from({ length: W }, (_, w) => Object.fromEntries(Object.entries({ QB: 12, RB: 30, WR: 36, TE: 12 }).map(([p, k]) => [p, S.ros.map((r, i) => (S.pos[i] === p ? r[w] ?? 0 : 0)).sort((a, b) => b - a)[k - 1]])));
  const w0 = 1, v0 = (i, w) => (S.ros[i][w - 1] ?? 0) - last[w - 1][S.pos[i]];
  for (let L = 0; L < LEAGUES; L++) {
    const u = rng(1000 * S.season + L), dice = Float64Array.from({ length: N }, () => u()), fight = rng(77 * S.season + L), coin = Float64Array.from({ length: N * 18 }, () => fight());
    const order = [...Array(N).keys()].filter((i) => S.ros[i][w0 - 1] != null).map((i) => [i, v0(i, w0) + 2 * (u() - .5)]).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    const T = Array.from({ length: 12 }, () => []), need = T.map(() => ({ ...QUOTA })), used = new Set();
    for (let r = 0; r < 14; r++) for (let k = 0; k < 12; k++) { const t = r % 2 ? 11 - k : k, i = order.find((x) => !used.has(x) && need[t][S.pos[x]] > 0); if (i == null) continue; used.add(i); need[t][S.pos[i]]--; T[t].push(i); }
    const ALL = T.map((r) => Array.from({ length: W }, (_, k) => lineup(r, (i) => S.proj[i][k] ?? 0).reduce((a, i) => a + (S.pts[i][k] ?? 0), 0)));
    const wins = (t, w, x) => { let s = 0; for (let k = 0; k < 12; k++) if (k !== t) s += x > ALL[k][w - 1] ? 1 : x < ALL[k][w - 1] ? 0 : .5; return s / 11; };
    for (let t = 0; t < 12; t++) {
      const base = [];
      for (let w = 1; w <= W; w++) { const l = lineup(T[t], (i) => S.proj[i][w - 1] ?? 0); base[w] = l.reduce((a, i) => a + (S.pts[i][w - 1] ?? 0), 0); (acc[w] ??= { n: 0, base: 0, holes: 0 }).n++; acc[w].base += base[w]; acc[w].holes += 7 - l.length; }
      for (const [name, P] of Object.entries(POL)) {
        let R = T[t].slice();
        for (let w = 1; w <= W; w++) {
          if (w >= 2) for (let c = 0; c < (P.claims || 1); c++) {
            const has = new Set(R), free = [], got = (i) => held(i, w) <= dice[i] || coin[i * 18 + w] < (P.f === 'both' && c === 1 ? 0 : P.win);
            for (let i = 0; i < N; i++) if (!has.has(i) && S.ros[i][w - 1] != null && held(i, w - 1) <= dice[i]) free.push(i);
            const drop1 = R.slice().sort((a, b) => v0(a, w) - v0(b, w))[0];
            let list = [];
            if (P.f === 'simple') list = free.sort((a, b) => v0(b, w) - v0(a, w)).slice(0, 5).filter((i) => v0(i, w) > v0(drop1, w)).map((i) => [i, drop1]);
            else if (P.f === 'app' || (P.f === 'both' && c === 1)) {                          // add whoever lifts the season line-up most, drop the bench player with the worst overall value
              const lv = (j) => (P.soon || c === 1 ? S.proj : S.ros)[j][w - 1] ?? 0, sum = (l) => l.reduce((a, j) => a + lv(j), 0), now = sum(lineup(R, lv));
              list = free.map((i) => { const l = lineup([...R, i], lv); return [i, R.filter((j) => !l.includes(j)).sort((a, b) => v0(a, w) - v0(b, w))[0], sum(l) - now]; }).filter((x) => x[2] > 1e-9 && x[2] >= (P.min || 0) && x[1] != null).sort((a, b) => b[2] - a[2]).slice(0, 5);
            }
            else if (P.f === 'swap') list = free.map((i) => { const d = R.filter((j) => S.pos[j] === S.pos[i]).sort((a, b) => v0(a, w) - v0(b, w))[0]; return [i, d, v0(i, w) - v0(d, w)]; }).filter((x) => x[2] > 0).sort((a, b) => b[2] - a[2]).slice(0, 5);
            else if (P.f === 'random') list = free.filter((i) => S.ros[i][w - 1] > 5).sort((a, b) => coin[a * 18 + (w % 5)] - coin[b * 18 + (w % 5)]).slice(0, 5).map((i) => [i, drop1]);
            else if (P.f === 'holes') { const l = lineup(R, (i) => S.proj[i][w - 1] ?? 0); if (l.length < 7) list = free.filter((i) => S.proj[i][w - 1] != null && lineup([...R, i], (j) => S.proj[j][w - 1] ?? 0).length > l.length).sort((a, b) => S.proj[b][w - 1] - S.proj[a][w - 1]).slice(0, 5).map((i) => [i, drop1]); }
            else {
              const o = (i) => ({ id: i, pos: S.pos[i], ros: S.ros[i][w - 1] ?? 0, byeLeft: S.bye[i] >= w });
              list = bestMoves({ roster: R.map(o), free: free.map(o), slots: SLOTS, weeks: W - w + 1, draws: 32, soon: P.soon ? Object.fromEntries([...R, ...free].map((i) => [i, S.proj[i][w - 1] ?? 0])) : null }).filter((m) => m.gain > .5).slice(0, 5).map((m) => [m.add.id, P.f === 'mixed' ? drop1 : m.drop.id]);
            }
            const hit = list.find(([i]) => got(i));
            if (!hit) { if (P.f === 'both') continue; break; }
            R = R.filter((i) => i !== hit[1]); R.push(hit[0]); moves[name]++;
          }
          const l = lineup(R, (i) => S.proj[i][w - 1] ?? 0);
          const x = l.reduce((a, i) => a + (S.pts[i][w - 1] ?? 0), 0);
          acc[w][name] = (acc[w][name] || 0) + x - base[w]; acc[w]['W' + name] = (acc[w]['W' + name] || 0) + wins(t, w, x) - wins(t, w, base[w]);
        }
      }
      n0++;
    }
  }
  for (const w in acc) { plain.push({ season: S.season, week: +w, n: acc[w].n, s: acc[w].base }); holes.push({ season: S.season, week: +w, n: acc[w].n, s: acc[w].holes }); for (const k in POL) rows[k].push({ season: S.season, week: +w, n: acc[w].n, s: acc[w][k], W: acc[w]['W' + k] }); }
}
const out = { teamSeasons: n0, startingPoints: ratioCi(plain, 1), emptySlotsPerWeek: ratioCi(holes, 1), rules: {} };
for (const k in POL) out.rules[k] = { pointsPerWeek: ratioCi(rows[k], 1), winsPer14Games: ratioCi(rows[k].map((r) => ({ ...r, s: r.W })), 14), movesPerSeason: moves[k] / n0, lateSeason: ratioCi(rows[k].filter((r) => r.week >= 9), 1) };
const META = { label: 'REAL players, ranks, points and public roster shares; SYNTHETIC leagues', units: 'points per week above the drafted roster with the same Sunday line-up rule', wins: 'counted against the other eleven rosters of the league every week, times 14', playersHeldPerLeague: SPOTS, seasons: '2021 to 2026 (2026 to week 15)' };
const DIFF = [['both: claim by season worth (wins half), then Sunday pickup by the list of the week (no fight)', 'this roster, wins half'], ['this roster and this week, wins no fight', 'like the app now, list of the week, wins no fight'], ['both: claim by season worth (wins half), then Sunday pickup by the list of the week (no fight)', 'like the app now, list of the week, wins no fight'], ['this roster and this week, wins half', 'like the app now, season list, wins half'], ['this roster and this week, wins half', 'like the app now, list of the week, wins half'], ['this roster and this week, wins half', 'same position only: better free player for the worst one, wins half'], ['this roster and this week, wins half', 'simple rule, wins half'], ['this roster and this week, wins all', 'this roster and this week, wins no fight'],
  ['the same, three claims a week, wins half', 'this roster and this week, wins half'], ['this roster and this week, wins half', 'this roster, wins half'], ['this roster and this week, wins half', 'engine picks the player, simple rule the drop, wins half']];
out.differences = DIFF.filter(([a, b]) => rows[a] && rows[b]).map(([a, b]) => { const d = rows[a].map((r, i) => ({ ...r, s: r.s - rows[b][i].s, W: r.W - rows[b][i].W })); return { a, minus: b, pointsPerWeek: ratioCi(d, 1), winsPer14Games: ratioCi(d.map((r) => ({ ...r, s: r.W })), 14) }; });
const AS = process.env.SAVE_AS; if (AS || !ONLY.length || STRICT) save(AS || (STRICT ? 'season_claims_strict' : SPOTS === 168 ? 'season_claims' : `season_claims_${SPOTS}`), { _meta: META, ...out });
const f = (c, d = 2) => `${c.mean.toFixed(d)} [${c.lo.toFixed(d)}, ${c.hi.toFixed(d)}] ${c.positiveSeasons}/${c.seasons}`;
console.log('team-seasons', n0, 'base', f(out.startingPoints, 1), 'holes', f(out.emptySlotsPerWeek));
for (const k in POL) console.log(k.padEnd(60), f(out.rules[k].pointsPerWeek), 'wins', f(out.rules[k].winsPer14Games), 'late', f(out.rules[k].lateSeason), 'moves', out.rules[k].movesPerSeason.toFixed(1));
for (const d of out.differences) console.log('  ', d.a, 'MINUS', d.minus, f(d.pointsPerWeek), 'wins', f(d.winsPer14Games));
