/** Whole-draft simulator: manager types, drafting strategies, one draft at a time. Runs in the browser and in Node; no files, no network.
 *  The room follows the choice model fitted on REAL drafts (params/room.json); the mix of manager types comes from py/builds.py where the
 *  data show such types, the rest (homer, autopick, careless) is ASSUMED. */
import { advise, allowed, appetite, forecast, masksOf, pull, PI, POS } from './draft.mjs';
import { recommendDraftPicks, starterTargets } from '../../../js/lib/draftstrategy.js';
import { hashSeed, normal, rng } from '../shared/js/prng.mjs';

/** weight, s = how strictly he follows his list, own = how much of the experts' disagreement is in his own list, need = how much his roster matters. */
export const MANAGERS = {
  adp: { weight: 0.28, s: 1.6, own: 0, need: 1 }, bpa: { weight: 0.14, s: 1.3, own: 0.35, need: 0.4 }, need: { weight: 0.16, s: 1, own: 0.2, need: 1.8 }, runs: { weight: 0.07, s: 1, own: 0.2, need: 1, run: 0.5 },
  homer: { weight: 0.05, s: 1, own: 0.2, need: 1, home: 1.2 }, qbEarly: { weight: 0.08, s: 1, own: 0.2, need: 1, qb: 1 }, zeroRb: { weight: 0.08, s: 1, own: 0.2, need: 1, noRb: 5 }, reach: { weight: 0.07, s: 0.55, own: 0.5, need: 1 },
  auto: { weight: 0.04, s: 12, own: 0, need: 0 }, careless: { weight: 0.03, s: 0.6, own: 0.4, need: 0.2 },
};
/** The mix the REAL drafts support (py/builds.py): managers differ from each other only in how strictly they follow the list. Position habits such as
 *  'zero running back' were no more common than among identical managers. */
export const DERIVED = { strict: { weight: 0.3, s: 1.9, own: 0, need: 1 }, normal: { weight: 0.4, s: 1, own: 0, need: 1 }, loose: { weight: 0.3, s: 0.55, own: 0, need: 1 } };
const CAPS = [[3, 7, 8, 3, 1, 1], [4, 7, 8, 3, 1, 1]];

export function makeRoom({ teams, seed, room, looseness = 1, mix = MANAGERS, board, nfl = [] }) {
  const g = rng(hashSeed('room', seed)), names = Object.keys(mix), tot = names.reduce((s, k) => s + mix[k].weight, 0);
  return { seed, room, looseness, managers: Array.from({ length: teams }, () => {
    let u = g() * tot, k = 0; while (k < names.length - 1 && u > mix[names[k]].weight) u -= mix[names[k++]].weight; const m = { type: names[k], ...mix[names[k]] };
    m.list = Float64Array.from(board.rank, (r, i) => { const z = normal(g); return m.own ? Math.max(1, r + m.own * looseness * (board.spread?.[i] ?? 0.2 * r) * z) : r; });
    if (m.qb) for (const i of board.byPos[0]) m.list[i] *= 0.55; if (m.home) { const c = nfl.length ? nfl[Math.floor(g() * nfl.length)] : null; m.fans = board.team?.map((t) => (t === c ? m.home : 0)); }
    return m; }) };
}
/** One pick of a simulated manager. u: his random number for this pick (the same in every parallel world, so strategies meet the same room). */
function opponent(c, m, u, script = null) {
  const { board, gone, have, tot, teams, no, size, seat, masks, left, sf, recent, room, looseness } = c, mine = have[seat], ok = allowed(c.held[seat], masks, left), cap = CAPS[sf], round = Math.ceil(no / teams), mean = tot.map((x) => x / teams), need = appetite(room.theta, mine, mean, sf ? 2 : 1, no / size, c.buf);
  const unit = no ** room.gamma, run = m.run && recent.length > 2 && recent.at(-1) === recent.at(-2) && recent.at(-1) === recent.at(-3) ? recent.at(-1) : -1, late = left > 3; let w = 0, k = 0, ref = null; const W = c.w, I = c.i;
  for (let i = c.lo; i < board.n && k < 80; i++) {
    if (gone[i]) continue; const p = board.pos[i]; if (!ok[p] || mine[p] >= cap[p] || (p > 3 && late)) continue; const d = pull(room.theta, (m.list[i] - no) / unit) * m.s / looseness; ref ??= d;
    let a = d - ref + m.need * need[p]; if (p === run) a += m.run; if (m.fans) a += m.fans[i]; if (m.noRb && p === 1 && round <= m.noRb) a -= 2.5; W[k] = Math.exp(a); I[k] = i; w += W[k++];
  }
  if (!k) { for (let i = 0; i < board.n; i++) if (!gone[i] && ok[board.pos[i]]) return i; for (let i = 0; i < board.n; i++) if (!gone[i]) return i; }
  if (script && script.pick[no] >= 0 && !gone[script.pick[no]]) {           // a REAL room (realroom.mjs): he makes his real pick unless he now prefers somebody who was gone in reality
    let t = u * w; for (let q = 0; q < k; q++) if (script.at[I[q]] < no) { if (t < W[q]) return I[q]; t -= W[q]; } return script.pick[no];
  }
  let t = u * w, j = 0; while (j < k - 1 && t > W[j]) t -= W[j++]; return I[j];
}

// -------------------------------------------------------------------------------------------------- strategies for one seat
const first = (c, test) => { for (let i = 0; i < c.board.n; i++) if (!c.gone[i] && c.ok[c.board.pos[i]] && test(c.board.pos[i], i)) return i; return -1; };
const orElse = (c, ...tests) => { for (const t of tests) { const i = first(c, t); if (i >= 0) return i; } return first(c, () => true); };
const kd = (c, p) => p < 4 || c.left <= 2;                                  // kicker and defence in the last two rounds, for every strategy
const full = (c, p) => (p === 0 ? c.mine[0] >= (c.sf ? 3 : 1) : p === 3 ? c.mine[3] >= 1 : p > 3 ? c.mine[p] >= 1 : false);
const simple = (c) => (p) => kd(c, p) && !full(c, p);
/** Points a week above the best player who does not start anywhere in the league, for a list order without a room. */
export function overReplacement(board, slots, teams) {
  const need = masksOf(slots).sort((a, b) => a - b), used = new Uint8Array(board.n), ptr = [0, 0, 0, 0, 0, 0], bits = (x) => { let k = 0; while (x) { k += x & 1; x >>= 1; } return k; }; need.sort((a, b) => bits(a) - bits(b));
  for (const m of need) for (let t = 0; t < teams; t++) { let b = -1; for (let p = 0; p < 6; p++) if ((m >> p) & 1) { const j = board.byPos[p][ptr[p]]; if (j != null && (b < 0 || board.mu[j] > board.mu[b])) b = j; } if (b >= 0) { used[b] = 1; ptr[board.pos[b]]++; } }
  const base = board.byPos.map((o, p) => (o[ptr[p]] != null ? board.mu[o[ptr[p]]] : 0)); return Float64Array.from(board.mu, (m, i) => m - base[board.pos[i]]);
}
const bestBy = (c, v, test) => { let b = -1; for (let i = 0; i < c.board.n; i++) if (!c.gone[i] && c.ok[c.board.pos[i]] && test(c.board.pos[i], i) && (b < 0 || v[i] > v[b])) b = i; return b >= 0 ? b : first(c, () => true); };
const fills = (c, p) => (c.openNow ??= allowed(c.heldMine, c.masks, 0))[p];                                                    // does this position fill an empty starting slot?
export const STRATEGIES = {
  bpa: { label: 'Consensus, best player available', pick: (c) => orElse(c, (p) => kd(c, p)) },
  rule: { label: 'Consensus plus one simple rule', pick: (c) => orElse(c, simple(c)) },
  need: { label: 'Fill the starters first, then best available', pick: (c) => orElse(c, (p) => kd(c, p) && fills(c, p), simple(c)) },
  vor: { label: 'Value over replacement', pick: (c) => bestBy(c, c.vor, simple(c)) },
  vona: { label: 'Value over next available', pick: (c) => {
    const ch = c.chance(); let b = -1, bv = -1e9; for (let p = 0; p < 6; p++) { if (!simple(c)(p) || !c.ok[p]) continue; const now = c.board.byPos[p].find((j) => !c.gone[j]); if (now == null) continue; let q = 1, e = 0; for (const j of c.board.byPos[p]) { if (c.gone[j]) continue; const s = ch ? ch[j] : 0; e += q * s * Math.max(0, c.vor[j]); q *= 1 - s; if (q < 0.02) break; } const v = Math.max(0, c.vor[now]) - e + 1e-3 * c.vor[now]; if (v > bv) { bv = v; b = now; } } return b >= 0 ? b : first(c, () => true); } },
  earlyRb: { label: 'Running backs first (rounds 1 to 3)', pick: (c) => (c.round <= 3 ? orElse(c, (p) => p === 1) : orElse(c, simple(c))) },
  zeroRb: { label: 'No running back before round 6', pick: (c) => (c.round <= 5 ? orElse(c, (p) => p !== 1 && simple(c)(p)) : c.round <= 8 && c.mine[1] < c.round - 5 ? orElse(c, (p) => p === 1) : orElse(c, simple(c))) },
  heroRb: { label: 'One early running back, the next in round 7', pick: (c) => (c.round <= 2 && !c.mine[1] ? (c.round === 2 ? orElse(c, (p) => p === 1) : orElse(c, (p) => p === 1 || p === 2)) : c.round <= 6 && c.mine[1] ? orElse(c, (p) => p !== 1 && simple(c)(p)) : orElse(c, simple(c))) },
  lateQbTe: { label: 'Quarterback and tight end late', pick: (c) => orElse(c, (p) => simple(c)(p) && !(p === 0 && c.round < (c.sf ? 5 : 10)) && !(p === 3 && c.round < 9)) },
  earlyQb: { label: 'Quarterback early', pick: (c) => ((c.sf ? c.mine[0] < 2 && c.round <= 3 : !c.mine[0] && c.round === 3) ? orElse(c, (p) => p === 0) : orElse(c, simple(c))) },
  app: { label: "The app's assistant today", pick: (c) => appPick(c, c.board.rank) },
};
function appPick(c, rank, own = false) {                                    // picksUntilNext 0: what the app itself passes when you are on the clock
    const avail = []; for (let i = 0; i < c.board.n && avail.length < (own ? 120 : 60); i++) if (!c.gone[i] && c.ok[c.board.pos[i]] && kd(c, c.board.pos[i])) avail.push({ playerId: i, name: c.board.names[i], rank: rank[i], lifetimeValue: null, positions: [POS[c.board.pos[i]]], pos: POS[c.board.pos[i]], team: null });
    if (own) { avail.sort((a, b) => a.rank - b.rank); avail.length = Math.min(60, avail.length); } if (!avail.length) return first(c, () => true); const targets = starterTargets(c.rosterPositions), demand = {}, counts = {}; POS.forEach((P, p) => { counts[P] = c.mine[p]; demand[P] = c.have.filter((h, t) => t !== c.seat && h[p] < Math.round(targets[P] || 0)).length; });
    return recommendDraftPicks({ available: avail, myCounts: counts, targets, leagueDemand: demand, recentPositions: c.recent.slice(-10).map((p) => POS[p]), picksUntilNext: 0, teamsCount: c.teams })[0].player.playerId;
}
/** The engine with any options, as a strategy. */
export const engine = (opt = {}) => ({ label: `Engine (${JSON.stringify(opt)})`, pick: (c) => { const a = advise(c.state(), c.board, { room: c.engineRoom, detail: false, ...opt }); return a.candidates.length ? c.board.index.get(a.candidates[0].id) : first(c, () => true); } });
STRATEGIES.engine = { ...engine(), label: 'This engine' };
/** The same strategies with the owner's own list instead of the consensus (the other teams still follow the consensus). */
export const ownApp = { label: "The app's assistant with your own list", pick: (c) => appPick(c, c.board.list, true) };
export const ownNeed = { label: 'Starters first with your own list', pick: (c) => { const f = (p) => kd(c, p) && fills(c, p); return bestBy(c, c.board.list.map((x) => -x), first(c, f) >= 0 ? f : simple(c)); } };
export const ownList = { label: 'Your own list plus the simple rule', pick: (c) => bestBy(c, c.board.list.map((x) => -x), simple(c)) };

/** Runs one draft. strategies: { seat: strategy }; every other seat is a simulated manager. engineRoom: what the engine believes about rooms. */
export function runDraft({ board, slots, teams, rounds, bench = 6, room, strategies = {}, engineRoom, vor, order = null, watch = null }) {
  const size = teams * rounds, sf = slots.includes('SUPER_FLEX') ? 1 : 0, masks = masksOf(slots), g = rng(hashSeed('picks', room.seed)), have = Array.from({ length: teams }, () => new Float64Array(6)), held = Array.from({ length: teams }, () => []), rosters = Array.from({ length: teams }, () => []), picks = [];
  const c = { board, teams, size, sf, masks, gone: new Uint8Array(board.n), have, held, tot: [0, 0, 0, 0, 0, 0], recent: [], room: room.room, looseness: room.looseness, buf: new Float64Array(6), w: new Float64Array(80), i: new Int32Array(80), lo: 0, vor, engineRoom: engineRoom || room.room, rosterPositions: [...slots, ...Array(bench).fill('BN')] };
  const ord = order || [null, ...Array.from({ length: size }, (_, k) => { const r = Math.floor(k / teams), i = k % teams, slot = r % 2 ? teams - i : i + 1; return { no: k + 1, round: r + 1, slot, from: slot - 1, owner: slot - 1 }; })], U = Array.from({ length: size + 1 }, () => g());
  for (let no = 1; no <= size; no++) {
    const seat = ord[no].owner, s = strategies[seat]; Object.assign(c, { no, seat, round: Math.ceil(no / teams), left: rounds - rosters[seat].length }); while (c.gone[c.lo]) c.lo++; let j;
    if (s) {
      c.mine = have[seat]; c.heldMine = held[seat]; c.openNow = null; c.ok = allowed(held[seat], masks, c.left); let nx = no + 1; while (nx <= size && ord[nx].owner !== seat) nx++;
      c.state = () => ({ ok: true, status: 'drafting', teams, rounds, size, slots, order: ord, picks, clock: no, me: seat, mine: ord.slice(no).filter((o) => o.owner === seat).map((o) => o.no), rosters: new Map(rosters.map((r, t) => [t, r.map((i) => ({ id: board.ids[i], pos: board.pos[i] }))])), problems: [] });
      c.chance = () => (nx > size ? null : forecast(c.state(), board, { room: c.engineRoom, at: [nx], learn: false }).chance[0]); j = s.pick(c);
    } else j = opponent(c, room.managers[seat], U[no], room.script);
    const p = board.pos[j]; c.gone[j] = 1; have[seat][p]++; c.tot[p]++; held[seat].push(p); rosters[seat].push(j); c.recent.push(p); picks.push({ no, id: board.ids[j], pos: p, owner: seat, keeper: false }); watch?.(no, seat, j, c);
  }
  return { rosters, picks };
}
