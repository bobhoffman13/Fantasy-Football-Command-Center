// Research only: what is a player worth to THIS roster for the rest of the season? It does not beat the plain weekly rule (pickups in weekly.mjs),
// so it does not belong in the app. Used by exp/season.mjs, exp/real_rosters.mjs and exp/bids.mjs, tested in bids.test.mjs.
// One future week is drawn many times: every player turns out better or worse than his rest-of-season rank says, is absent now and then,
// and the best line-up is started. The same dice are used with and without a player, so a difference is never luck of the draw.
import { slotMasks, matcher, normCdf } from '../winprob.mjs';

/** Spread of a player's later level around the points a game his rank implies: intercept, slope (REAL, results/future_levels.json). */
export const LEVEL_SD = { QB: [2.8, -0.058], RB: [2.08, 0], WR: [1.87, -0.028], TE: [1.11, 0.026] };
/** Share of the later weeks a healthy starter misses (REAL, same file). */
export const MISS = 0.11;
const levelSd = (p) => { const [a, b] = LEVEL_SD[p.pos] || [1, 0]; return p.sd ?? Math.max(0.8, a + b * p.ros); };

const seedOf = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const dice = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const cache = new Map();
function strata(n) {                                        // n equally likely values of a standard normal
  if (!cache.has(n)) cache.set(n, Array.from({ length: n }, (_, k) => { let lo = -6, hi = 6; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (normCdf(m) < (k + 0.5) / n) lo = m; else hi = m; } return lo; }));
  return cache.get(n);
}
const shuffled = (xs, u) => { const a = xs.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(u() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** points(on): expected points for the rest of the season with the players whose flag is set. floor = level of a free replacement by position. */
export function evaluator(players, slots, { weeks, floor = {}, draws = 64 }) {
  const all = players.slice();
  for (const pos in floor) if (floor[pos] > 0) for (let k = 0; k < 2; k++) all.push({ id: `free ${pos} ${k}`, pos, ros: floor[pos], fixed: true });
  const level = all.map((p) => {
    if (p.fixed) return new Array(draws).fill(p.ros);
    const u = dice(seedOf(p.id)), z = shuffled(strata(draws), u), a = shuffled(Array.from({ length: draws }, (_, k) => (k + 0.5) / draws), u), sd = levelSd(p);
    const away = 1 - (1 - (p.miss ?? MISS)) * (p.byeLeft ? 1 - 1 / Math.max(weeks, 1) : 1);
    return z.map((x, k) => (a[k] < away || p.ros == null ? 0 : Math.max(0, p.ros + sd * x)));
  });
  const m = matcher(slotMasks(all, slots), slots.length), n = players.length, S = slots.length;
  const order = Array.from({ length: draws }, (_, k) => all.map((_, i) => i).filter((i) => level[i][k] > 0).sort((a, b) => level[b][k] - level[a][k]));
  return (on) => {
    let sum = 0;
    for (let k = 0; k < draws; k++) { m.clear(); let c = 0; for (const i of order[k]) if ((i >= n || on[i]) && m.add(i)) { sum += level[i][k]; if (++c === S) break; } }
    return (sum / draws) * weeks;
  };
}

const third = (free, pos) => { const x = free.filter((p) => p.pos === pos).map((p) => p.ros ?? 0).sort((a, b) => b - a); return x.length ? x[Math.min(2, x.length - 1)] : 0; };
export const floorOf = (free) => Object.fromEntries([...new Set(free.map((p) => p.pos))].map((pos) => [pos, third(free, pos)]));

/** Cheapest drops first: points lost over the rest of the season if he goes. */
export function dropCosts({ roster, free = [], slots, weeks, floor = floorOf(free), draws = 64, keep = [] }) {
  const pts = evaluator(roster, slots, { weeks, floor, draws }), on = roster.map(() => 1), base = pts(on);
  return roster.map((p, i) => { on[i] = 0; const cost = base - pts(on); on[i] = 1; return { player: p, cost }; }).filter((x) => !keep.includes(x.player.id)).sort((a, b) => a.cost - b.cost);
}

/** Best add and drop pairs for this roster, points over the rest of the season. open = free roster spots. soon = {id: this week's projection}. */
export function bestMoves({ roster, free, slots, weeks, keep = [], floor = floorOf(free), draws = 64, perPosition = 3, open = 0, soon = null, prune = true }) {
  const top = new Set(), by = (f) => { for (const pos of new Set(free.map((p) => p.pos))) free.filter((p) => p.pos === pos && f(p) != null).sort((a, b) => f(b) - f(a)).slice(0, perPosition).forEach((p) => top.add(p)); };
  by((p) => p.ros); if (soon) by((p) => soon[p.id]);
  const adds = [...top], all = [...roster, ...adds], r = roster.length, later = soon ? weeks - 1 : weeks;
  const pts = evaluator(all, slots, { weeks: later, floor, draws }), on = all.map((_, i) => (i < r ? 1 : 0));
  let week = () => 0;
  if (soon) {
    const m = matcher(slotMasks(all, slots), slots.length), o = all.map((_, i) => i).filter((i) => soon[all[i].id] > 0).sort((a, b) => soon[all[b].id] - soon[all[a].id]);
    week = () => { m.clear(); let s = 0; for (const i of o) if (on[i] && m.add(i)) s += soon[all[i].id]; return s; };
  }
  const worth = () => pts(on) + week(), base = worth(), out = [];
  let drops = all.slice(0, r).map((_, d) => d).filter((d) => !keep.includes(all[d].id));
  if (prune && !open) {                                     // only the cheapest players can be the right drop: five overall and two at each position
    const cost = new Map(drops.map((d) => { on[d] = 0; const x = base - worth(); on[d] = 1; return [d, x]; })), seen = {};
    drops = drops.sort((a, b) => cost.get(a) - cost.get(b)).filter((d, i) => i < 5 | (seen[all[d].pos] = (seen[all[d].pos] || 0) + 1) <= 2);
  }
  for (let a = r; a < all.length; a++) {
    on[a] = 1;
    const most = worth() - base;
    if (most > 1e-9) {
      if (open > 0) out.push({ add: all[a], drop: null, gain: most });
      else { let best = null; for (const d of drops) { on[d] = 0; const g = worth() - base; on[d] = 1; if (!best || g > best.gain) best = { add: all[a], drop: all[d], gain: g }; } if (best && best.gain > 1e-9) out.push(best); }
    }
    on[a] = 0;
  }
  return out.sort((x, y) => y.gain - x.gain);
}
