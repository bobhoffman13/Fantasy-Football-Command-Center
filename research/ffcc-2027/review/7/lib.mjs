// Shared parts of the season replay of review 7: line-ups by the list of the day, late inactives, claims, Sunday pickups, 14 games, play-offs of six, title.
// REAL: players, dated expert ranks (weekly.py), injury marks, kickoffs, points. SYNTHETIC: rosters and schedules. ASSUMED: how busy rivals are.
import { readFileSync } from 'node:fs';
import { rng, hashSeed } from '../../shared/js/prng.mjs';
export const [T, S, TT, ST, ROS, KICK, PLAYED, KNOWN, PTS, PTST] = Array.from({ length: 10 }, (_, i) => i); // columns of weekly.py
export const weekly = (y) => { const j = JSON.parse(readFileSync(`/tmp/rev7/weekly_${y}.json`)); return { ...j, row: (id, w) => j.players[j.fp[id] ?? id]?.w[w] ?? null }; };
export const FORMAT = { sf: { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 2, SF: 1, tep: true }, one: { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, SF: 0, tep: false } };
const FLEX = new Set(['RB', 'WR', 'TE']), can = (slot, pos) => slot === pos || (slot === 'FLEX' && FLEX.has(pos)) || slot === 'SF';
// Slots nest (position, FLEX, SUPERFLEX): filling them in that order is the best line-up for the given values.
export function fill(men, F) { const l = [...men].sort((a, b) => b.v - a.v), out = [], used = new Set(); for (const slot of ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SF']) for (let k = 0; k < F[slot]; k++) { const m = l.find((x) => !used.has(x) && can(slot, x.pos)); if (m) { used.add(m); out.push({ slot, m }); } } return out; }

// How a manager sets his line-up. list: T(hursday) or S(unday). known: chance that he replaces a starter whom Sunday's report rules out. late: chance that he
// notices a late inactive by himself. look: inactives of all games that kick off up to this many minutes after 1 pm Eastern are seen (-1: nobody looks).
export const HABITS = {
  untouched: { list: T, known: 0, late: 0, look: -9999 },          // Thursday's list, never opened again
  typical: { list: T, known: 0.63, late: 0.7, look: -9999 },      // set so that about 1.8 absent men are started in 14 weeks, half of them known: REAL managers of 2020 (R2)
  typicalNoAbsent: { list: T, known: 1, late: 0.7, look: 215 },   // lever a alone
  typicalSunday: { list: S, known: 0.63, late: 0.7, look: -9999 },// lever b alone
  serious: { list: S, known: 1, late: 0.7, look: -9999 },         // Sunday's list by hand, reads the report, misses late news as often as others
  product: { list: S, known: 1, late: 0.7, look: 215 },           // the Sunday list with two looks (8:35 and 12:00 Pacific)
  perfect: { list: S, known: 1, late: 1, look: 9999 },
};
export function lineupPoints(ids, pos, wk, w, F, H, dice, count) {
  const c = H.list === T ? (F.tep ? TT : T) : (F.tep ? ST : S), p = F.tep ? PTST : PTS, men = [];
  for (const id of ids) { const r = wk.row(id, w); if (!r) continue; if (r[KNOWN] && dice(id, w, 1) < H.known) continue; let v = r[c]; if (v === null) { if (r[KNOWN] || H.list === S) continue; v = 0.5; } men.push({ id, pos: pos(id), v, r }); }
  if (H.list === S) for (const id of ids) { const r = wk.row(id, w); if (r && r[c] === null && !r[KNOWN] && r[c === ST ? TT : T] !== null) men.push({ id, pos: pos(id), v: 0.4, r }); }        // off Sunday's list, still not ruled out
  if (H.list === S && H.known < 1) for (const m of men) if (m.r[KNOWN] && m.r[c] === null) m.v = 0;
  const L = fill(men, F), on = new Set(L.map((x) => x.m.id)); let sum = 0;
  for (const x of L) { const r = x.m.r; if (r[PLAYED]) { sum += r[p]; continue; } if (count) count[r[KNOWN] ? 'known' : 'late']++;
    if (!r[KNOWN] && (r[KICK] <= H.look || dice(x.m.id, w, 2) < H.late)) { const sub = men.filter((m) => !on.has(m.id) && can(x.slot, m.pos) && m.r[KICK] >= r[KICK] && (m.r[PLAYED] || m.r[KICK] > r[KICK] + 60)).sort((a, b) => b.v - a.v)[0]; if (count) count.late--; if (sub) { on.add(sub.id); sum += sub.r[PLAYED] ? sub.r[p] : 0; } } }
  return sum;
}
export const expected = (ids, pos, wk, w, F) => fill(ids.map((id) => ({ id, pos: pos(id), r: wk.row(id, w) })).filter((m) => m.r && !m.r[KNOWN] && m.r[F.tep ? ST : S] !== null).map((m) => ({ ...m, v: m.r[F.tep ? ST : S] })), F);

// One season for twelve teams. rosters: arrays of ids. Every rival sets line-ups like a typical manager and makes a claim in `busy` of the weeks; the owner claims with
// his own chance. keep(id, w): what a manager loses by dropping a man; the claim goes to the free man worth most by the same yardstick. pickup: lever c, Sunday morning,
// only men whom nobody claimed. change: { week: (rosters) => rosters } for trades in season.
const SKIP = process.env.SKIP ?? ''; // SKIP=QB: nobody finds a free quarterback on Sunday, as in most real superflex leagues
export function season({ rosters, pos, wk, weeks = 17, F, me, habit, seed, busy = 0.5, mine = 1, pickup = false, holes = false, keep, pool, size, better = (a, b) => a > b * 1.15 + 1e-6, change = {}, count, moves }) {
  let R = rosters.map((l) => [...l]); const pts = R.map(() => []), u = new Map(), dice = (id, w, k) => { const q = `${id}.${w}.${k}`; let v = u.get(q); if (v === undefined) u.set(q, v = rng(hashSeed('r7', seed, q))()); return v; }, wins = R.map(() => 0), H = HABITS[habit], snap = {};
  for (let w = 1; w <= weeks; w++) {
    if (change[w]) R = change[w](R, pts); const held = new Set(R.flat());
    if (w > 1) for (const t of R.map((_, k) => k).sort((a, b) => wins[a] - wins[b] || a - b)) { if (dice(`t${t}`, w, 3) >= (t === me ? mine : busy)) continue; // claims in midweek, worst record first
      let b = null, bv = 0; for (const id of pool) { if (held.has(id)) continue; const v = keep(id, w); if (v > bv) { bv = v; b = id; } } if (!b) continue; const full = R[t].length >= size, d = full ? R[t].reduce((x, y) => (keep(y, w) < keep(x, w) ? y : x)) : null; if (full && !better(bv, keep(d, w))) continue; if (d) { R[t].splice(R[t].indexOf(d), 1); held.delete(d); } R[t].push(b); held.add(b); if (moves && t === me) moves.claims++; }
    if (pickup || holes) { const now = expected(R[me], pos, wk, w, F), base = now.reduce((s, x) => s + x.m.v, 0), full = Object.values({ ...F, tep: 0 }).reduce((a, b) => a + b, 0), c = F.tep ? ST : S; let b = null, bg = 0.5; // a free man who would start today
      if (pickup || now.length < full) for (const id of pool) { if (held.has(id) || (SKIP && pos(id) === SKIP)) continue; const r = wk.row(id, w); if (!r || r[KNOWN] || r[c] === null || r[KICK] < 0 || r[c] <= bg) continue; const l = expected([...R[me], id], pos, wk, w, F); if (!pickup && l.length <= now.length) continue; const g = l.reduce((s, x) => s + x.m.v, 0) - base; if (g > bg) { bg = g; b = id; } }
      if (b) { const l = new Set(expected([...R[me], b], pos, wk, w, F).map((x) => x.m.id)), d = R[me].length >= size ? R[me].filter((x) => !l.has(x)).reduce((x, y) => (x === null || keep(y, w) < keep(x, w) ? y : x), null) : null; if (d) { R[me].splice(R[me].indexOf(d), 1); held.delete(d); } R[me].push(b); held.add(b); if (moves) { moves.sunday++; moves[pos(b)] = (moves[pos(b)] ?? 0) + 1; } } }
    for (let t = 0; t < R.length; t++) pts[t][w] = lineupPoints(R[t], pos, wk, w, F, t === me ? H : HABITS.typical, dice, t === me ? count : null);
    for (let a = 0; a < R.length; a++) wins[a] += pts.filter((x, b) => b !== a && pts[a][w] > x[w]).length / 11; snap[w] = R.map((l) => [...l]);
  }
  return { pts, R, snap, allplay: wins };
}
// Many schedules for the same points: 14 games, the best six by wins then points, two byes, weeks 15 to 17.
const circle = (order, k) => { const n = order.length, q = [order[0], ...order.slice(1 + k), ...order.slice(1, 1 + k)]; return Array.from({ length: n / 2 }, (_, i) => [q[i], q[n - 1 - i]]); };
export function table(pts, me, { tries = 200, seed = 1, weeks = 14 } = {}) {
  const n = pts.length, r = rng(hashSeed('schedule', seed)), total = pts.map((p) => p.slice(1, weeks + 1).reduce((a, b) => a + b, 0)), last = pts[0].length - 1, out = { wins: 0, playoffs: 0, title: last >= 17 ? 0 : NaN, title8: 0, points: total[me] / weeks, avg: Array(n).fill(0) };
  for (let q = 0; q < tries; q++) { const order = Array.from({ length: n }, (_, i) => i).sort(() => r() - 0.5), rounds = [...Array(n - 1).keys()].sort(() => r() - 0.5), win = Array(n).fill(0);
    for (let w = 1; w <= weeks; w++) for (const [a, b] of circle(order, rounds[(w - 1) % (n - 1)])) { if (pts[a][w] === pts[b][w]) { win[a] += 0.5; win[b] += 0.5; } else win[pts[a][w] > pts[b][w] ? a : b]++; }
    const rank = [...order].sort((a, b) => win[b] - win[a] || total[b] - total[a]), six = rank.slice(0, 6); out.wins += win[me] / tries; win.forEach((x, i) => { out.avg[i] += x / tries; }); if (six.includes(me)) out.playoffs += 1 / tries;
    // title: weeks 15 to 17 as they were, in any order (six orders instead of one: less noise, no new points). title8: three weeks drawn from week 10 on, a check with less noise that also covers 2026
    const cup = ([w1, w2, w3]) => { const g = (a, b, w) => (pts[a][w] >= pts[b][w] ? a : b), s = (a) => six.indexOf(a), x = [g(six[2], six[5], w1), g(six[3], six[4], w1)].sort((a, b) => s(b) - s(a)); return g(g(six[0], x[0], w2), g(six[1], x[1], w2), w3) === me; };
    if (six.includes(me)) { if (last >= 17 && cup([15, 16, 17].sort(() => r() - 0.5))) out.title += 1 / tries; if (cup(Array.from({ length: last - 9 }, (_, i) => i + 10).sort(() => r() - 0.5))) out.title8 += 1 / tries; } else { r(); } }
  return out;
}
// The season is the unit: mean of the season means with a 95% t interval.
const Tq = { 1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571, 6: 2.447 };
export function overSeasons(rows, f) { const by = new Map(); for (const r of rows) { const v = f(r); if (!Number.isFinite(v)) continue; if (!by.has(r.y)) by.set(r.y, []); by.get(r.y).push(v); } const m = [...by].sort((a, b) => a[0] - b[0]).map(([y, l]) => [y, l.reduce((a, b) => a + b, 0) / l.length]), k = m.length; if (!k) return null; const mean = m.reduce((s, x) => s + x[1], 0) / k, sd = Math.sqrt(m.reduce((s, x) => s + (x[1] - mean) ** 2, 0) / Math.max(1, k - 1)), h = k > 1 ? Tq[k - 1] * sd / Math.sqrt(k) : NaN; return { mean, lo: mean - h, hi: mean + h, seasons: k, better: m.filter((x) => x[1] > 0).length, by: Object.fromEntries(m.map(([y, v]) => [y, +v.toFixed(3)])), n: rows.length }; }
