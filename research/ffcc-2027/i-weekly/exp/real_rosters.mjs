// REAL rosters of 2020 (deep dynasty leagues): what did in-season moves add, and what would one claim a week have added?   node exp/real_rosters.mjs [every k-th league]
// All line-ups are set by Sunday's expert ranks and scored at half a point per catch, so only the rosters differ. One season: weeks and leagues are resampled.
import { rng } from '../../shared/js/prng.mjs';
import { slotMasks, matcher } from '../winprob.mjs';
import { bestMoves } from './roster.mjs';
import { read, save } from './lib.mjs';
const S = read('season').find((s) => s.season === 2020), R = read('rosters_2020'), STEP = Number(process.argv[2] || 4), N = S.pos.length;
const slotsOf = ([q, r, w]) => { const s = ['QB', ...Array(r).fill('RB'), ...Array(w).fill('WR'), 'TE']; if (q > 1) s.push('SUPER_FLEX'); while (s.length < 10) s.push('FLEX'); return s; };
const RULES = ['real moves of the manager', 'one claim a week, this roster, no other team got him', 'one claim a week, this roster, first at every player', 'one claim a week, same position only, no other team got him', 'only holes', 'like the app now, season list, no other team got him', 'like the app now, list of the week, no other team got him', 'like the app now, list of the week, only players on none of the twelve rosters'], acc = [];
R.forEach((L, li) => {
  const slots = slotsOf(L.layout), play = (ids, w) => { const v = (i) => S.proj[i][w - 1] ?? 0, o = ids.filter((i) => v(i) > 0).sort((a, b) => v(b) - v(a)), m = matcher(slotMasks(o.map((i) => ({ pos: S.pos[i] })), slots), slots.length), l = o.filter((_, k) => m.add(k)); return { pts: l.reduce((a, i) => a + (S.pts[i][w - 1] ?? 0), 0), n: l.length }; };
  const deep = li % STEP === 0;
  const ALL = L.weeks.map((x, k) => x.map((ids) => play(ids, k + 1).pts)), wins = (t, w, x) => { let s = 0; for (let k = 0; k < 12; k++) if (k !== t) s += x > ALL[w - 1][k] ? 1 : x < ALL[w - 1][k] ? 0 : .5; return s / 11; };
  for (let t = 0; t < 12; t++) {
    if (L.weeks.some((x) => x[t].length < 10)) continue;
    const start = L.weeks[0][t], P = { a: start.slice(), b: start.slice(), c: start.slice(), d: start.slice(), e: start.slice(), f: start.slice(), g: start.slice() };
    for (let w = 2; w <= 13; w++) {
      const base = play(start, w), row = { L: li, w, deep, base: base.pts, holes: slots.length - base.n, d: [ALL[w - 1][t] - base.pts], W: [wins(t, w, ALL[w - 1][t]) - wins(t, w, base.pts)] };
      if (deep) {
        // one bench spot for a Sunday rental on top of whatever the manager really did: this week only, players on no roster in either week
        const mine = L.weeks[w - 1][t], pj = (i) => S.proj[i][w - 1] ?? 0, all = new Set([...L.weeks[w - 2].flat(), ...L.weeks[w - 1].flat()]);
        let bestI = null, bestP = 0; const val = (ids) => { const o = ids.filter((i) => pj(i) > 0).sort((a, b) => pj(b) - pj(a)), m = matcher(slotMasks(o.map((i) => ({ pos: S.pos[i] })), slots), slots.length); return o.filter((_, j) => m.add(j)).reduce((a, i) => a + pj(i), 0); }, v = val(mine);
        for (const pos of ['QB', 'RB', 'WR', 'TE']) { let top = null; for (let i = 0; i < N; i++) if (S.pos[i] === pos && !all.has(i) && pj(i) > (top == null ? 0 : pj(top))) top = i; if (top != null) { const g = val([...mine, top]) - v; if (g > bestP + 1e-9) { bestP = g; bestI = top; } } }
        const x = bestI == null ? ALL[w - 1][t] : play([...mine, bestI], w).pts; row.rent = [x - ALL[w - 1][t], wins(t, w, x) - wins(t, w, ALL[w - 1][t]), bestI == null ? 0 : 1, bestP];
      }
      if (deep) {
        // claimable = on none of the twelve rosters the week before. Leaving the manager's own roster out of that check would hand us his trades and claims for free.
        const before = new Set(L.weeks[w - 2].flat()), after = new Set(L.weeks[w - 1].flatMap((x, k) => (k === t ? [] : x)));
        for (const [k, all] of [['a', false], ['b', true], ['c', false], ['d', false], ['e', false], ['f', false], ['g', false]]) {
          const has = new Set(P[k]), taken = all ? before : new Set([...before, ...after]), free = []; for (let i = 0; i < N; i++) if (!has.has(i) && !taken.has(i) && S.ros[i][w - 1] != null && !(k === 'g' && L.weeks[w - 1][t].includes(i))) free.push(i);
          const ros = (i) => S.ros[i][w - 1] ?? 0; let mv = null;
          if (k === 'c') mv = free.map((i) => { const d = P[k].filter((j) => S.pos[j] === S.pos[i]).sort((a, b) => ros(a) - ros(b))[0]; return d == null ? null : [i, d, ros(i) - ros(d)]; }).filter((x) => x && x[2] > 0).sort((a, b) => b[2] - a[2])[0];
          else if (k === 'e' || k === 'f' || k === 'g') {                                // add whoever lifts the season line-up most, drop the bench player with the worst value above the last starter
            const lv = k === 'e' ? ros : (i) => S.proj[i][w - 1] ?? 0, line = (ids) => { const o = ids.filter((i) => lv(i) > 0).sort((a, b) => lv(b) - lv(a)), m = matcher(slotMasks(o.map((i) => ({ pos: S.pos[i] })), slots), slots.length); return o.filter((_, j) => m.add(j)); }, sum = (l) => l.reduce((a, i) => a + lv(i), 0), now = sum(line(P[k]));
            if (!S._last?.[w]) (S._last ??= {})[w] = Object.fromEntries(Object.entries({ QB: 20, RB: 30, WR: 42, TE: 14 }).map(([p, n]) => [p, S.ros.map((x, i) => (S.pos[i] === p ? x[w - 1] ?? 0 : 0)).sort((a, b) => b - a)[n - 1]]));
            const v0 = (i) => ros(i) - S._last[w][S.pos[i]];
            mv = free.map((i) => { const l = line([...P[k], i]); return [i, P[k].filter((j) => !l.includes(j)).sort((a, b) => v0(a) - v0(b))[0], sum(l) - now]; }).filter((x) => x[2] > 1e-9 && x[1] != null).sort((a, b) => b[2] - a[2])[0];
          }
          else if (k === 'd') { const now = play(P[k], w).n; if (now < slots.length) { const i = free.filter((j) => S.proj[j][w - 1] != null && play([...P[k], j], w).n > now).sort((a, b) => S.proj[b][w - 1] - S.proj[a][w - 1])[0]; if (i != null) mv = [i, P[k].slice().sort((a, b) => ros(a) - ros(b))[0]]; } }
          else { const o = (i) => ({ id: i, pos: S.pos[i], ros: ros(i), byeLeft: S.bye[i] >= w }), m = bestMoves({ roster: P[k].map(o), free: free.map(o), slots, weeks: 17 - w, draws: 24, perPosition: 2, soon: Object.fromEntries([...P[k], ...free].map((i) => [i, S.proj[i][w - 1] ?? 0])) })[0]; if (m && m.gain > .5) mv = [m.add.id, m.drop.id]; }
          if (mv) { P[k] = P[k].filter((i) => i !== mv[1]); P[k].push(mv[0]); (row.moves ??= {})[k] = 1; }
          { const x = play(P[k], w).pts; row.d.push(x - base.pts); row.W.push(wins(t, w, x) - wins(t, w, base.pts)); }
        }
      }
      acc.push(row);
    }
  }
});
function ci(rows, f, B = 400) {                              // weeks and leagues resampled together
  const cell = new Map(), Ls = [...new Set(rows.map((r) => r.L))], Ws = [...new Set(rows.map((r) => r.w))];
  for (const r of rows) { const k = r.L * 100 + r.w, c = cell.get(k) || [0, 0]; c[0] += f(r); c[1]++; cell.set(k, c); }
  const u = rng(9), run = (ls, ws) => { let s = 0, n = 0; for (const l of ls) for (const w of ws) { const c = cell.get(l * 100 + w); if (c) { s += c[0]; n += c[1]; } } return s / n; }, draw = (a) => a.map(() => a[Math.floor(u() * a.length)]);
  const b = Array.from({ length: B }, () => run(draw(Ls), draw(Ws))).sort((x, y) => x - y); return { mean: run(Ls, Ws), lo: b[Math.floor(.025 * B)], hi: b[Math.floor(.975 * B)], leagues: Ls.length, weeks: Ws.length, teamWeeks: rows.length };
}
const sub = acc.filter((r) => r.deep), out = { startingPoints: ci(acc, (r) => r.base), emptySlots: ci(acc, (r) => r.holes), rules: {} };
RULES.forEach((k, i) => { const rows = i ? sub : acc; out.rules[k] = { pointsPerWeek: ci(rows, (r) => r.d[i]), winsPer14Games: ci(rows, (r) => r.W[i] * 14), weeks8to13: ci(rows.filter((r) => r.w >= 8), (r) => r.d[i]), movesPerSeason: i ? sub.filter((r) => r.moves?.['abcdefg'[i - 1]]).length / (sub.length / 12) : null }; });
const real = sub.map((r) => ({ ...r })); out.sundayRentalOnTopOfRealMoves = { pointsPerWeek: ci(real, (r) => r.rent[0]), promised: ci(real, (r) => r.rent[3]), winsPer14Games: ci(real, (r) => 14 * r.rent[1]), shareOfWeeksUsed: ci(real, (r) => r.rent[2]), weeks8to13: ci(real.filter((r) => r.w >= 8), (r) => r.rent[0]) };
for (const [k, a, b] of [['sundayPickupMinusRealManager', 6, 0], ['engineMinusRealManager', 1, 0], ['alwaysFirstMinusNobodyElse', 2, 1], ['thisRosterMinusSamePosition', 1, 3], ['thisRosterMinusLikeTheApp', 1, 5], ['thisRosterMinusLikeTheAppThisWeek', 1, 6]]) out[k] = { pointsPerWeek: ci(real, (r) => r.d[a] - r.d[b]), winsPer14Games: ci(real, (r) => 14 * (r.W[a] - r.W[b])) };
save('real_rosters_2020', { _meta: { label: 'REAL rosters, players and points, 2020 weeks 2 to 13', units: 'points per week above the roster of week 1, never changed', wins: 'counted against the other eleven real rosters every week, times 14', note: 'one season' }, ...out });
const f = (c) => `${c.mean.toFixed(2)} [${c.lo.toFixed(2)}, ${c.hi.toFixed(2)}]`; console.log('base', f(out.startingPoints), 'holes', f(out.emptySlots), 'leagues', out.startingPoints.leagues, sub.length / 12);
for (const k in out.rules) console.log(k.padEnd(64), f(out.rules[k].pointsPerWeek), 'wins', f(out.rules[k].winsPer14Games), 'late', f(out.rules[k].weeks8to13), out.rules[k].movesPerSeason);
{ const r = out.sundayRentalOnTopOfRealMoves; console.log('RENTAL on top of real moves', f(r.pointsPerWeek), 'promised', f(r.promised), 'wins', f(r.winsPer14Games), 'used', f(r.shareOfWeeksUsed), 'late', f(r.weeks8to13)); }
for (const k in out) if (k.includes('Minus')) console.log(k, f(out[k].pointsPerWeek), 'wins', f(out[k].winsPer14Games));
