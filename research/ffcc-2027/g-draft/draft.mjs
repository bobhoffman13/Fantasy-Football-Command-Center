/** Live draft engine. Plain ES module: no imports, no network, no clock, no randomness. Everything is a function of the draft state and the picks,
 *  so a replay, a reconnect, a burst of picks or an undone pick simply means: call it again with the new list.
 *
 *    const state  = readDraft({ draft, picks, tradedPicks, league, rosters, me: { userId | rosterId | slot }, players, manual });
 *    const board  = makeBoard(players, { league, curves });          // once per day, not once per pick
 *    const advice = advise(state, board, { room });
 *
 *  Values are points per week that a player adds to YOUR starting line-up over a whole season: injuries, byes, players who beat or miss their
 *  rank, and the free-agent level are inside. room = params/room.json (how loosely real rooms follow the list).
 *  Options of advise(): learn (set false with a real ADP), top (names to return; 20 when the last update is old), consensus (weight on the overall list). */

export const POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
export const PI = { QB: 0, RB: 1, FB: 1, HB: 1, WR: 2, TE: 3, K: 4, PK: 4, DEF: 5, DST: 5 };
export const OPEN = { QB: ['QB'], RB: ['RB'], WR: ['WR'], TE: ['TE'], K: ['K'], DEF: ['DEF'], FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], REC_FLEX: ['WR', 'TE'], WRRB_FLEX: ['RB', 'WR'] };
const BENCH = new Set(['BN', 'IR', 'TAXI']), NS = 47;                       // 47 scenarios: a prime, so any stride visits all of them
export const masksOf = (slots) => slots.filter((s) => OPEN[s]).map((s) => OPEN[s].reduce((m, p) => m | (1 << PI[p]), 0));

// ---------------------------------------------------------------------------------------------------------------- state
function fromSettings(s) {
  const n = { QB: s.slots_qb, RB: s.slots_rb, WR: s.slots_wr, TE: s.slots_te, FLEX: s.slots_flex, SUPER_FLEX: s.slots_super_flex, REC_FLEX: s.slots_rec_flex, WRRB_FLEX: s.slots_wrrb_flex, K: s.slots_k, DEF: s.slots_def, BN: s.slots_bn };
  const r = Object.entries(n).flatMap(([k, v]) => Array(v || 0).fill(k)); return r.length ? r : ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF', 'BN', 'BN', 'BN', 'BN', 'BN', 'BN'];
}

/** Turns what Sleeper sends into one consistent picture. Never throws on odd data: it says what is wrong in `problems`. */
export function readDraft({ draft = {}, picks = [], tradedPicks = [], league = {}, rosters = [], me = {}, players = {}, manual = [], includeRosters = league?.settings?.type === 2 }) {
  const problems = [], st = draft.settings || {}, get = (id) => (players instanceof Map ? players.get(id) : players[id]) || null;
  const all = league.roster_positions?.length ? league.roster_positions : fromSettings(st), starting = all.filter((s) => !BENCH.has(s)), slots = starting.filter((s) => OPEN[s]);
  if (slots.length < starting.length) problems.push(`I ignore line-up slots I do not know: ${[...new Set(starting.filter((s) => !OPEN[s]))].join(', ')}.`);
  const map = draft.slot_to_roster_id || {}, teams = st.teams || Object.keys(map).length || rosters.length || league.total_rosters || 12, rounds = st.rounds || all.filter((s) => s !== 'IR' && s !== 'TAXI').length;
  if (draft.type === 'auction') return { ok: false, problems: ['Auction drafts have no pick order; this engine does not advise on them.'], mine: [], picks: [] };
  const size = teams * rounds, turn = st.reversal_round > 1 ? st.reversal_round : Infinity;
  const forward = (r) => draft.type === 'linear' || (r % 2 === 1) !== (r >= turn), origin = (slot) => map[slot] ?? -slot, moved = new Map();
  for (const t of tradedPicks) if (!t.season || !draft.season || String(t.season) === String(draft.season)) moved.set(`${t.round}:${t.roster_id}`, t.owner_id);
  const order = [null];
  for (let no = 1; no <= size; no++) { const round = Math.ceil(no / teams), i = (no - 1) % teams, slot = forward(round) ? i + 1 : teams - i, from = origin(slot); order.push({ no, round, slot, from, owner: moved.get(`${round}:${from}`) ?? from }); }
  const slotOfMe = me.slot ?? draft.draft_order?.[me.userId], own = rosters.find((r) => r.owner_id === me.userId || r.co_owners?.includes(me.userId));
  const mineId = me.rosterId ?? (slotOfMe ? origin(slotOfMe) : own?.roster_id) ?? null;
  if (mineId == null) problems.push('I cannot tell which team is yours; choose it once.');
  const numberOf = (p) => p.pick_no ?? (p.round && p.draft_slot ? (p.round - 1) * teams + (forward(p.round) ? p.draft_slot : teams + 1 - p.draft_slot) : null), at = new Map(), where = new Map();
  const add = (p, no, byHand) => {
    const id = String(p.player_id ?? ''); if (!id) return;
    if (!(no >= 1 && no <= size)) { problems.push(`A pick without a usable number was ignored (${id}).`); return; }
    if (where.has(id) && where.get(id) !== no) { if (!at.get(where.get(id)).manual) { problems.push(`${id} was picked twice; I keep the first pick.`); return; } at.delete(where.get(id)); }
    if (at.has(no)) where.delete(at.get(no).id);
    const q = get(id), m = p.metadata || {}, pos = PI[q?.pos ?? q?.position ?? m.position] ?? -1;
    at.set(no, { no, id, pos, name: q?.name ?? q?.full_name ?? [m.first_name, m.last_name].filter(Boolean).join(' ') ?? id, owner: p.roster_id ?? order[no].owner, keeper: !!p.is_keeper, manual: byHand, known: !!q }); where.set(id, no);
  };
  for (const p of picks) add(p, numberOf(p), false);
  const after = () => { let c = 0; for (const p of at.values()) if (!p.keeper && p.no > c) c = p.no; c++; while (at.has(c)) c++; return c; };
  for (const p of manual) { const id = String(p.player_id), no = numberOf(p) ?? after(); if (!where.has(id) && !at.has(no)) add(p, no, true); }   // typed in while offline; the real pick wins later
  const clock = after(), missing = []; for (let no = 1; no < clock; no++) if (!at.has(no)) missing.push(no);
  if (missing.length) problems.push(`Pick${missing.length > 1 ? 's' : ''} ${missing.slice(0, 5).join(', ')} not received yet; the player taken there may still be on my list.`);
  const list = [...at.values()].sort((a, b) => a.no - b.no), hold = new Map(), give = (o, x) => (hold.get(o) || hold.set(o, []).get(o)).push(x);
  if (includeRosters) for (const r of rosters) for (const id of r.players || []) give(r.roster_id, { id: String(id), pos: PI[get(id)?.pos ?? get(id)?.position] ?? -1 });
  for (const p of list) give(p.owner, { id: p.id, pos: p.pos });
  if (list.some((p) => p.pos < 0)) problems.push('A drafted player is unknown to me, without position; he counts as gone only.');
  const mine = []; for (let no = clock; no <= size; no++) if (!at.has(no) && order[no].owner === mineId) mine.push(no);
  const status = draft.status === 'complete' || clock > size ? 'complete' : draft.status || 'drafting';
  if (status === 'paused') problems.push('The draft is paused; this advice holds until the next pick.');
  return { ok: true, status, teams, rounds, size, slots, order, picks: list, taken: where, clock, missing, me: mineId, mine, rosters: hold, problems };
}

// ---------------------------------------------------------------------------------------------------------------- board
const at1 = (a, r) => { if (r <= 1) return a[0]; if (r >= a.length) return Math.max(0.5, a[a.length - 1] * 0.97 ** (r - a.length)); const i = Math.floor(r); return a[i - 1] + (r - i) * ((a[i] ?? a[i - 1]) - a[i - 1]); };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; return Math.imul(h, 0x2c1b3c6d) >>> 0; };
const bucket = (r) => (r <= 12.5 ? 0 : r <= 36.5 ? 1 : 2);

/** list: [{ id, name, pos, rank, posRank?, myRank?, ppg?, bye?, team? }]. rank = the list the room looks at (site ADP or consensus). myRank = your own overall
 *  rank: it moves the value of a player inside his position, never the forecast of what others do. ppg overrides the curve (points per game in this league). */
export function makeBoard(list, { league = {}, curves, waiver = null } = {}) {
  const sc = league.scoring_settings || {}, extra = (p) => (sc.rec ?? 0.5) - 0.5 + (p === 3 ? sc.bonus_rec_te || 0 : 0), teams = league.total_rosters || 12;
  const num = (v) => (Number.isFinite(v) && v > 0 ? v : Infinity), cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const rows = list.filter((p) => p && PI[p.pos] != null).map((p) => ({ ...p, id: String(p.id), p: PI[p.pos], r: num(p.rank) })).sort((a, b) => cmp(a.r, b.r) || cmp(num(a.posRank), num(b.posRank)) || cmp(a.id, b.id));
  const n = rows.length, B = { n, ids: rows.map((r) => r.id), names: rows.map((r) => r.name || r.id), pos: new Int8Array(n), rank: new Float64Array(n), list: new Float64Array(n), mu: new Float64Array(n), sd: new Float64Array(n), plays: new Float64Array(n), tier: new Int16Array(n), bye: rows.map((r) => r.bye || 0), index: new Map(), byPos: [], floor: new Float64Array(6), noRank: 0 };
  let last = 0; const seen = [0, 0, 0, 0, 0, 0], cv = POS.map((p) => curves?.[p]), sf = (league.roster_positions || []).includes('SUPER_FLEX'), key = `${teams <= 11 ? 10 : 12}${sf ? 'sf' : ''}`;
  rows.forEach((r, i) => { if (r.r < Infinity) last = Math.max(last, r.r); else B.noRank++; B.rank[i] = r.r; B.index.set(r.id, i); B.pos[i] = r.p; seen[r.p]++; r.q = num(r.posRank) < Infinity ? r.posRank : seen[r.p]; });
  let tail = last + 8; rows.forEach((r, i) => { if (r.r === Infinity) B.rank[i] = tail++; B.list[i] = num(r.myRank) < Infinity ? r.myRank : B.rank[i]; });
  for (let p = 0; p < 6; p++) {
    const mineFirst = rows.filter((r) => r.p === p), k = cv[p], f = k ? 1 + k.recPerPoint * extra(p) : 1;
    if (mineFirst.some((r) => num(r.myRank) < Infinity)) { const curve = mineFirst.map((r) => r.q).sort((a, b) => a - b); [...mineFirst].sort((a, b) => cmp(num(a.myRank), num(b.myRank)) || a.q - b.q).forEach((r, i) => { r.q = curve[i]; }); }
    B.floor[p] = (waiver?.[POS[p]] ?? k?.waiver?.[key] ?? 0) * f;
    for (const r of mineFirst) { const i = B.index.get(r.id), b = bucket(r.q); B.mu[i] = r.ppg ?? (k ? at1(k.ppg, r.q) * f : 0); B.sd[i] = k ? k.sd[b] * f : 2; B.plays[i] = (k ? k.plays[b] : 0.8) * 16 / 17; }
    const o = mineFirst.map((r) => B.index.get(r.id)).sort((a, b) => B.mu[b] - B.mu[a] || a - b); B.byPos.push(o);
    const gaps = o.slice(1, 40).map((j, i) => B.mu[o[i]] - B.mu[j]).sort((a, b) => a - b), typical = gaps[Math.floor(gaps.length / 2)] || 0.1; let t = 1;
    o.forEach((j, i) => { if (i && B.mu[o[i - 1]] - B.mu[j] > Math.max(0.3, 2.2 * typical)) t++; B.tier[j] = t; });
  }
  return B;
}

// ---------------------------------------------------------------------------------------------------------------- the room
export const NEUTRAL = { gamma: 0.6, theta: [-1.2, 0.2, 0.9, 0.1, 0, -0.1, -0.1, -0.9, -0.9, -1, -1, 0.5, 0.5, 0, 0, 0, -2] };
const SCALES = [0.4, 0.63, 1, 1.6, 2.5], WINDOW = 100;

/** Extra appetite of a team for each position, from what it already has against the rest of the room (order of theta: params/room.json). */
export function appetite(th, have, mean, qbSlots, late, out) {
  const f = Math.min(1, Math.max(0, have[0] - qbSlots + 1)), t = Math.min(1, Math.max(0, have[3])), z = Math.max(0, late - 0.4);
  out[0] = th[7] * f + th[8] * Math.min(1, Math.max(0, have[0] - qbSlots)) + th[11] * (1 - f) * z; out[1] = th[5] * (have[1] - mean[1]); out[2] = th[6] * (have[2] - mean[2]);
  out[3] = th[9] * t + th[10] * Math.min(1, Math.max(0, have[3] - 1)) + th[12] * (1 - t) * z; out[4] = th[16] * Math.min(1, have[4]); out[5] = th[16] * Math.min(1, have[5]); return out;
}
export const pull = (th, d) => (d > 0 ? th[0] * d + th[1] * Math.log1p(d) : -th[2] * d + th[3] * Math.log1p(-d));

/** Chance that every player is still there just before the picks `at` (ascending), and how closely this room follows its list so far. */
export function forecast(state, board, { room = NEUTRAL, at, learn = true, prior = 0.5, factor = 1, viewer = state.me } = {}) {
  const { gamma, theta: th } = room, { order, size, teams, slots } = state, n = board.n, have = new Map(), tot = new Float64Array(6), mean = new Float64Array(6), need = new Float64Array(6);
  const qbSlots = slots.filter((s) => s === 'QB' || s === 'SUPER_FLEX').length || 1, of = (o) => have.get(o) || have.set(o, new Float64Array(6)).get(o), gone = new Uint8Array(n), who = new Map(state.picks.map((p) => [p.no, p]));
  const lg = SCALES.map((s) => -0.5 * (Math.log(s) / prior) ** 2); let used = 0, scale = 1, sure = prior;
  for (const p of state.picks) if (p.keeper) { const j = board.index.get(p.id); if (j != null) gone[j] = 1; }
  let lo = 0;
  for (const p of state.picks) {
    const j = board.index.get(p.id), mineToo = p.owner === viewer;
    if (learn && !p.keeper && !p.manual && !mineToo && j != null) {
      const q = p.no, unit = q ** gamma, w = SCALES.map(() => 0); let hit = -1, m = 0; for (let i = 0; i < 6; i++) mean[i] = tot[i] / teams; appetite(th, of(p.owner), mean, qbSlots, q / size, need);
      while (lo < n && gone[lo]) lo++;
      let ref = null; const mineU = pull(th, (board.rank[j] - q) / unit);
      for (let i = lo; i < n && m < 80; i++) { if (gone[i]) continue; m++; const u = pull(th, (board.rank[i] - q) / unit), a = need[board.pos[i]]; if (i === j) hit = u; ref ??= u; for (let k = 0; k < 5; k++) w[k] += Math.exp(SCALES[k] * (u - ref) + a); }
      if (hit !== -1) { for (let k = 0; k < 5; k++) lg[k] += SCALES[k] * (mineU - ref) + need[board.pos[j]] - Math.log(w[k]); used++; }
    }
    if (j != null) gone[j] = 1; if (p.pos >= 0) { of(p.owner)[p.pos]++; tot[p.pos]++; }
  }
  if (used) { const mx = Math.max(...lg); let s = 0, v = 0, v2 = 0; lg.forEach((l, k) => { const w = Math.exp(l - mx), z = Math.log(SCALES[k]); s += w; v += w * z; v2 += w * z * z; }); scale = Math.exp(v / s); sure = Math.sqrt(Math.max(0.01, v2 / s - (v / s) ** 2)); }
  const f = scale * factor, S = new Float64Array(n), out = [], W = new Float64Array(n); for (let i = 0; i < n; i++) S[i] = gone[i] ? 0 : 1;
  let k = 0; lo = 0; const end = at.length ? at[at.length - 1] : 0;
  for (let q = state.clock; q <= end; q++) {
    if (at[k] === q) { out.push(Float64Array.from(S)); k++; }
    const o = order[q].owner; if (q === end || o === viewer || who.has(q)) continue;
    const mineN = of(o), unit = q ** gamma; for (let i = 0; i < 6; i++) mean[i] = tot[i] / teams; appetite(th, mineN, mean, qbSlots, q / size, need);
    while (lo < n && S[lo] < 0.004) lo++;
    let s = 0, m = 0, i = lo, ref = null;
    for (; i < n && m < WINDOW; i++) { if (S[i] < 0.002) { W[i] = 0; continue; } m++; const u = pull(th, (board.rank[i] - q) / unit); ref ??= u; s += W[i] = S[i] * Math.exp(f * (u - ref) + need[board.pos[i]]); }
    for (let j = lo; j < i; j++) { const w = W[j] / s; if (w > 0) { S[j] = Math.max(0, S[j] - w); mineN[board.pos[j]] += w; tot[board.pos[j]] += w; } }
  }
  while (k < at.length) { out.push(Float64Array.from(S)); k++; }
  return { at, chance: out, sharpness: scale, unsure: sure, used };
}

// ---------------------------------------------------------------------------------------------------------------- what a player adds
function probit(p) {                                                        // Acklam's inverse normal, error below 1e-8
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const tail = (q) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p))); if (p > 0.97575) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
const Z = Float64Array.from({ length: NS }, (_, s) => probit((s + 0.5) / NS));
const cdf = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), y = 1 - 0.3989422804014327 * Math.exp(-x * x / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x >= 0 ? y : 1 - y; };
const OVER = Float64Array.from({ length: 802 }, (_, i) => { const a = (i + 0.5) / 100 - 4; return 0.3989422804014327 * Math.exp(-a * a / 2) + a * cdf(a); });   // E[max(0, a + normal)]

/** One player in 47 fixed scenarios (same player, same scenarios, every time: advice does not flicker). 0 = out that week. */
export function scenarios(id, mu, sd, plays) {
  const h = hash(id), a = 1 + (h % 46), b = (h >>> 6) % 47, c = 1 + ((a + (h >>> 12) % 45) % 46), d = (h >>> 18) % 47, x = new Float64Array(NS);
  for (let s = 0; s < NS; s++) x[s] = ((c * s + d) % NS + 0.5) / NS < plays ? mu + sd * Z[(a * s + b) % NS] : 0; return x;
}

/** Exact line-up in every scenario. Returns the bar a new player of each position has to clear (bar[s * 6 + p]) and the average total. */
export function bars(rows, masks, floor) {
  const L = masks.length, T = new Float64Array(NS * 6).fill(Infinity), order = [0, 1, 2, 3, 4, 5].sort((a, b) => floor[b] - floor[a]), V = new Float64Array(rows.length), P = new Int8Array(rows.length), ov = new Float64Array(L), op = new Int8Array(L); let sum = 0, seen = 0, filled = 0;
  const place = (p, v) => { for (let i = 0; i < L; i++) { if ((seen >> i) & 1 || !((masks[i] >> p) & 1)) continue; seen |= 1 << i; if (op[i] < 0 || place(op[i], ov[i])) { op[i] = p; ov[i] = v; return true; } } return false; };
  for (let s = 0; s < NS; s++) {
    let m = 0; for (const r of rows) { const v = r.x[s]; if (!(v > floor[r.pos])) continue; let i = m++; while (i > 0 && V[i - 1] < v) { V[i] = V[i - 1]; P[i] = P[i - 1]; i--; } V[i] = v; P[i] = r.pos; }
    op.fill(-1); filled = 0; let w = 0;
    const free = (limit) => { while (w < 6 && floor[order[w]] > limit && filled < L) { seen = 0; if (place(order[w], floor[order[w]])) filled++; else w++; } };       // free agents: as many as you need, at the waiver level
    for (let i = 0; i < m && filled < L; i++) { free(V[i]); if (filled === L) break; seen = 0; if (place(P[i], V[i])) filled++; }
    free(-1); for (let i = 0; i < L; i++) if (op[i] >= 0) sum += ov[i]; else ov[i] = 0;
    for (let p = 0; p < 6; p++) {                                           // a new p pushes somebody out along a chain of legal moves: the weakest one reachable
      let reach = 1 << p, done = 0, low = Infinity;
      while (reach !== done) { const q = 31 - Math.clz32(reach & ~done); done |= 1 << q; for (let i = 0; i < L; i++) if ((masks[i] >> q) & 1) { if (ov[i] < low) low = ov[i]; if (op[i] >= 0) reach |= 1 << op[i]; } }
      T[s * 6 + p] = low;
    }
  }
  return { bar: T, total: sum / NS };
}
export function gain(bar, p, mu, sd, plays) { let g = 0; for (let s = p; s < NS * 6; s += 6) { const a = (mu - bar[s]) / sd; g += a >= 4 ? a : a <= -4 ? 0 : OVER[((a + 4) * 100) | 0]; } return g * sd * plays / NS; }
const unfilled = (have, masks) => { const op = new Int8Array(masks.length).fill(-1); let seen = 0, k = 0; const place = (p) => { for (let i = 0; i < masks.length; i++) { if ((seen >> i) & 1 || !((masks[i] >> p) & 1)) continue; seen |= 1 << i; if (op[i] < 0 || place(op[i])) { op[i] = p; return true; } } return false; }; for (const p of have) if (p >= 0) { seen = 0; if (place(p)) k++; } return masks.length - k; };
/** Positions you may still take without ending up with an empty starting slot. */
export function allowed(have, masks, left) { const u = unfilled(have, masks); return POS.map((_, p) => masks.some((m) => (m >> p) & 1) && (left > u || unfilled([...have, p], masks) < u)); }

// ---------------------------------------------------------------------------------------------------------------- looking ahead
function planner(board, masks) {
  const { byPos, mu, sd, plays, pos, floor } = board;
  const expect = (p, S, rem, node) => {                                     // the best one of this position likely to be left: expected gain and what he looks like
    let q = 1, E = 0, m = 0, v = 0, a = 0, c = 0; const w = [];
    for (const j of byPos[p]) { const s = S[j] * (rem ? rem[j] : 1); if (s < 0.01) continue; const y = q * s, g = node.g[j] >= 0 ? node.g[j] : (node.g[j] = gain(node.bar, p, mu[j], sd[j], plays[j])); E += y * g; m += y * mu[j]; v += y * sd[j]; a += y * plays[j]; w.push([j, y]); q -= y; if (++c >= 14 || q < 0.03) break; }
    const t = Math.max(1e-9, 1 - q); return { p, E, mu: m / t, sd: v / t, plays: a / t, w };
  };
  const node = (rows) => { const r = bars(rows, masks, floor); r.g = new Float64Array(board.n).fill(-1); r.rows = rows; return r; };
  const add = (nd, e, k) => node([...nd.rows, { pos: e.p, x: scenarios(`next${k}${e.p}`, e.mu, e.sd, e.plays) }]);
  const strike = (rem, e) => { const r = rem ? Float64Array.from(rem) : new Float64Array(board.n).fill(1); for (const [j, y] of e.w) r[j] *= 1 - y; return r; };
  /** Value of my next `depth` picks if I play them well. */
  const ahead = (nd, chance, k, depth, rem, branch) => {
    if (depth <= 0 || k >= chance.length) return { v: 0, path: [] };
    const E = POS.map((_, p) => expect(p, chance[k], rem, nd)).sort((a, b) => b.E - a.E);
    if (depth === 1 || k === chance.length - 1) return { v: E[0].E, path: [E[0]] };
    let best = null; for (const e of E.slice(0, branch)) { if (best && e.E < 0.2 * E[0].E) break; const r = ahead(add(nd, e, k), chance, k + 1, depth - 1, strike(rem, e), branch), v = e.E + r.v; if (!best || v > best.v) best = { v, path: [e, ...r.path] }; }
    return best;
  };
  /** The whole rest of the draft with a cheap rule at every pick: among the positions worth taking, the one that loses most by waiting.
   *  seq: follow this list of positions instead (so that the same plan can be priced with other picks). */
  const rest = (nd, chance, k0, rem, seq = null) => {
    let v = 0; const path = []; for (let k = k0; k < chance.length; k++) {
      const E = POS.map((_, p) => expect(p, chance[k], rem, nd)), nx = chance[k + 1]; let e = seq ? E[seq[k - k0]] : null;
      if (!e) { const top = Math.max(...E.map((x) => x.E)); let b = -1; e = E[0]; for (const c of E) { if (c.E < 0.6 * top) continue; const d = c.E - (nx ? expect(c.p, nx, rem, nd).E : 0) + 0.15 * c.E; if (d > b) { b = d; e = c; } } }
      v += e.E; path.push(e.p); if (k + 1 < chance.length) { nd = add(nd, e, k); rem = strike(rem, e); }
    } return { v, path };
  };
  return { expect, node, add, ahead, rest };
}
const rowsOf = (board, held) => held.filter((h) => h.pos >= 0).map((h) => { const j = board.index.get(h.id); return j == null ? { pos: h.pos, x: new Float64Array(NS).fill(board.floor[h.pos]) } : { pos: h.pos, x: scenarios(h.id, board.mu[j], board.sd[j], board.plays[j]) }; });

/** The advice for your next pick. depth = how many of your later picks are thought through (0 to 3, or 'all').
 *  Returns candidates (score = points per week lost against the best choice, 0 = best), chance to last, tiers, cost of waiting, next two picks, a sentence. */
export function advise(state, board, { room = NEUTRAL, depth = 1, learn = true, top = 8, branch = 3, prior = 0.5, detail = true, survival = null, useAppetite = true, lateKickers = true, only = null, consensus = 0.5 } = {}) {
  if (!state.ok || state.me == null || !state.mine.length) return { done: true, text: state.ok ? 'You have no picks left.' : state.problems[0], problems: state.problems, candidates: [] };
  const masks = masksOf(state.slots), P = planner(board, masks), now = state.mine[0] === state.clock, pick = state.mine[0], D = depth === 'all' ? 99 : depth, later = state.mine.slice(1, 1 + Math.max(1, D));
  const rm = useAppetite ? room : { ...room, theta: room.theta.map((v, i) => (i > 4 ? 0 : v)) }, F = survival ?? forecast(state, board, { room: rm, learn, prior, at: [pick, ...later] }), here = F.chance[0], next = F.chance.slice(1);
  const held = state.rosters.get(state.me) || [], nd = P.node(rowsOf(board, held)), ok = allowed(held.map((h) => h.pos), masks, state.mine.length), cand = [];
  if (lateKickers && state.mine.length > state.slots.filter((s) => s === 'K' || s === 'DEF').length) ok[4] = ok[5] = false;                 // a kicker or a defence before the last rounds never paid
  if (only) for (let p = 0; p < 6; p++) if (!only(p, held) && ok.some((x, q) => x && only(q, held))) ok[p] = false;
  for (let p = 0; p < 6; p++) { if (!ok[p]) continue; let c = 0; for (const j of board.byPos[p]) { if (here[j] < (now ? 0.5 : 0.08)) continue; cand.push({ j, p, gain: gain(nd.bar, p, board.mu[j], board.sd[j], board.plays[j]) }); if (++c >= (detail ? 4 : 2)) break; } }
  for (const c of cand) {
    if (!D || !next.length) { c.v = c.gain; c.path = []; continue; }
    const rem = new Float64Array(board.n).fill(1); rem[c.j] = 0; const nd2 = P.node([...nd.rows, { pos: c.p, x: scenarios(board.ids[c.j], board.mu[c.j], board.sd[c.j], board.plays[c.j]) }]);
    if (depth === 'all') { c.v = c.gain + P.rest(nd2, next, 0, rem).v; c.path = []; } else { const r = P.ahead(nd2, next, 0, D, rem, branch); c.v = c.gain + r.v; c.path = r.path; }
  }
  if (consensus) for (const c of cand) c.v = (1 - consensus) * c.v - consensus * 1.6 * Math.log(board.list[c.j]);                        // half the weight stays on the overall list (yours if you have one): 1.6 points a week per factor e in rank
  cand.sort((a, b) => b.v - a.v || b.gain - a.gain || a.j - b.j);
  if (!cand.length) return { done: false, now, pick, candidates: [], problems: state.problems, text: 'Nobody on my list fits an open spot; take the best kicker or defence you know.' };
  if (!detail) return { now, pick, candidates: cand.map((c) => ({ id: board.ids[c.j], pos: POS[c.p], score: c.v - cand[0].v, gain: c.gain })) };
  const range = [0.62, 1.6].map((x) => (next.length && !survival ? forecast(state, board, { room: rm, learn, prior, at: [pick, later[0]], factor: x }).chance[1] : null)), nx = next[0], best = cand[0];
  const waiting = {}; for (let p = 0; p < 6; p++) { const c = cand.filter((x) => x.p === p).sort((a, b) => b.gain - a.gain)[0]; if (!c) continue; const e = nx ? P.expect(p, nx, null, nd) : { E: 0, w: [] }; waiting[POS[p]] = { now: c.gain, next: e.E, cost: c.gain - e.E, likely: e.w.slice().sort((a, b) => b[1] - a[1]).slice(0, 3).map(([j]) => board.names[j]) }; }
  const left = {}; for (const [p, o] of board.byPos.entries()) { const a = o.filter((j) => here[j] > 0.5); if (a.length) left[POS[p]] = { tier: board.tier[a[0]], inTier: a.filter((j) => board.tier[j] === board.tier[a[0]]).length }; }
  const out = cand.slice(0, top).map((c) => ({ id: board.ids[c.j], name: board.names[c.j], pos: POS[c.p], tier: board.tier[c.j], score: c.v - best.v, gain: c.gain, there: here[c.j], lasts: nx ? nx[c.j] / Math.max(1e-9, here[c.j]) : null,
    range: range[0] ? range.map((r) => r[c.j] / Math.max(1e-9, here[c.j])).sort((a, b) => a - b) : null, then: c.path[0] ? POS[c.path[0].p] : null }));
  const seq = best.path.map((e, i) => ({ pick: later[i], pos: POS[e.p], likely: e.w.slice().sort((a, b) => b[1] - a[1]).slice(0, 3).map(([j]) => board.names[j]) }));
  return { done: false, now, pick, nextPick: later[0] ?? null, candidates: out, waiting, tiers: left, sequence: [{ pick, pos: POS[best.p], likely: [board.names[best.j]] }, ...seq], room: { sharpness: F.sharpness, unsure: F.unsure, picksSeen: F.used }, problems: state.problems, text: sentence(out, waiting, left, later[0], now, pick) };
}
const pct = (x) => `${Math.round(100 * x)}%`, WORD = { QB: 'quarterback', RB: 'running back', WR: 'wide receiver', TE: 'tight end', K: 'kicker', DEF: 'defence' };
function sentence(c, wait, tiers, next, now, pick) {
  const b = c[0], w = wait[b.pos], o = Object.entries(wait).filter(([p]) => p !== b.pos && p !== 'K' && p !== 'DEF').sort((x, y) => y[1].now - x[1].now)[0], close = c[1] && c[1].score > -0.05, head = now ? `Take ${b.name}` : `At pick ${pick}, aim for ${b.name}`;
  if (next == null) return `${head}: he adds most to your line-up, and it is your last pick.`;
  if (close) return `${head} or ${c[1].name}: for your line-up they are worth the same, so take the one you like.`;
  if (b.lasts > 0.75) return `${head}, but he will probably still be there at pick ${next} (${pct(b.lasts)}); ask for a trade down first.`;
  const t = tiers[b.pos]; if (t?.inTier === 1) return `${head}: he is the last ${WORD[b.pos]} of his tier, and waiting until pick ${next} costs you ${w.cost.toFixed(1)} points a week at that position.`;
  return `${head}: waiting until pick ${next} costs ${w.cost.toFixed(1)} points a week at ${WORD[b.pos]}${o ? `, but only ${Math.max(0, o[1].cost).toFixed(1)} at ${WORD[o[0]]}` : ''}.`;
}

// ---------------------------------------------------------------------------------------------------------------- trades of picks inside this draft
/** What a swap of pick numbers is worth to you and to the other team, in points per week, each with its own roster. give and get are pick numbers. */
export function tradePicks(state, board, { give, get, partner = state.order[get[0]]?.owner, room = NEUTRAL, cache = {} }) {
  const masks = masksOf(state.slots), P = planner(board, masks);
  /** Both pick sets are priced with the best plan found for either, so a better set of picks can never look worse. */
  const worth = (o, before, after) => {
    const F = cache[o] ??= forecast(state, board, { room, viewer: o, learn: false, at: Array.from({ length: state.size - state.clock + 1 }, (_, i) => state.clock + i) }), nd = cache[`n${o}`] ??= P.node(rowsOf(board, state.rosters.get(o) || []));
    const value = (nos, seq) => (cache[`${o}:${nos}:${seq || ''}`] ??= P.rest(nd, nos.map((no) => F.chance[no - state.clock]), 0, null, seq)), a = value(before), b = value(after); return Math.max(b.v, value(after, a.path).v) - Math.max(a.v, value(before, b.path).v);
  };
  const picksOf = (o) => state.order.slice(state.clock).filter((x) => x && x.owner === o && !state.picks.some((p) => p.no === x.no)).map((x) => x.no), swap = (a, out, inn) => [...a.filter((x) => !out.includes(x)), ...inn].sort((x, y) => x - y);
  const mine = picksOf(state.me), theirs = picksOf(partner); if (give.some((x) => !mine.includes(x)) || get.some((x) => !theirs.includes(x))) return { ok: false, text: 'One of these picks has been used or belongs to somebody else.' };
  const you = worth(state.me, mine, swap(mine, give, get)), them = worth(partner, theirs, swap(theirs, get, give));
  return { ok: true, partner, give, get, you, them, text: `You give ${give.join(' and ')}, you get ${get.join(' and ')}: ${you >= 0 ? '+' : ''}${you.toFixed(2)} points a week for you, ${them >= 0 ? '+' : ''}${them.toFixed(2)} for them.` };
}
/** Fair offers for moving up to the pick on the clock, or down when it is yours: two picks for two picks, fair = the other side does not lose. Slower than advise(): call it when asked. */
export function suggestTrades(state, board, { room = NEUTRAL, reach = 10, limit = 3 } = {}) {
  if (!state.mine.length) return []; const cache = {}, out = [], onMine = state.mine[0] === state.clock, mine = state.mine, free = (o) => state.order.slice(state.clock).filter((x) => x && x.owner === o && !state.picks.some((p) => p.no === x.no)).map((x) => x.no);
  const targets = onMine ? Array.from({ length: reach }, (_, i) => state.clock + 1 + i).filter((no) => no <= state.size && state.order[no].owner !== state.me && !mine.includes(no)) : [state.clock];
  for (const no of targets) {
    const o = state.order[no].owner, theirs = free(o); if (theirs[0] !== no) continue;
    for (const a of mine.slice(1, 6)) for (const b of theirs.slice(1, 6)) { if (Math.abs(a - b) > 2.2 * state.teams || (onMine ? b > a : a > b)) continue; const t = tradePicks(state, board, { give: [mine[0], a], get: [no, b], partner: o, room, cache }); if (t.ok && t.them >= 0 && t.you > 0) out.push({ ...t, kind: onMine ? 'down' : 'up' }); }
  }
  return out.sort((a, b) => b.you - a.you).slice(0, limit);
}

// ---------------------------------------------------------------------------------------------------------------- rookie drafts (dynasty value, small pool)
/** rookies: [{ id, name, pos, rank, value, nflPick? }]; value = your value or the market's. picks = createPicks(...) from c-picks/picks.mjs: its chance to last, its price
 *  for moving up and its check against the NFL draft are used as they are. Best sequence for this pick and the next one. */
export function adviseRookies(state, rookies, picks, { reference = 'experts', top = 6, edge = 0.05 } = {}) {
  if (!state.ok || !state.mine.length) return { done: true, candidates: [], problems: state.problems, text: 'You have no picks left.' };
  const now = state.mine[0] === state.clock, pick = state.mine[0], next = state.mine[1] ?? null, left = rookies.filter((r) => !state.taken.has(String(r.id))).sort((a, b) => b.value - a.value || a.rank - b.rank), sig = Object.fromEntries(picks.capitalCheck(rookies).map((r) => [r.id, r.signal]));
  const last = (r, no) => { const a = picks.stillThere(r.rank, Math.max(1, state.clock), { reference }), b = picks.stillThere(r.rank, no, { reference }); return no <= state.clock ? 1 : Math.min(1, b / Math.max(a, 1e-6)); };
  const later = (skip) => { if (next == null) return { v: 0, who: [] }; let q = 1, v = 0; const who = []; for (const r of left) { if (r === skip) continue; const s = last(r, next); v += q * s * r.value; who.push([q * s, r.name || r.id]); q *= 1 - s; if (q < 0.01) break; } return { v, who: who.sort((a, b) => b[0] - a[0]).slice(0, 3).map((x) => x[1]) }; };
  const c = left.slice(0, 14).map((r) => { const l = later(r); return { id: r.id, name: r.name || r.id, pos: r.pos, value: r.value, rank: r.rank, there: last(r, pick), lasts: next == null ? null : last(r, next) / Math.max(last(r, pick), 1e-6), signal: sig[r.id] ?? null, v: r.value + l.v, then: l.who }; }).filter((r) => now || r.there > 0.1).sort((a, b) => b.v - a.v);
  const near = c.filter((x) => c[0].v - x.v <= edge * c[0].value), liked = near.find((x) => x.signal === 'NFL likes him more'), pickIt = liked && c[0].signal !== 'NFL likes him more' ? liked : c[0], list = [pickIt, ...c.filter((x) => x !== pickIt)].slice(0, top).map((x) => ({ ...x, score: x.v - c[0].v }));
  const target = !now && left[0] && last(left[0], pick) < 0.5 ? picks.moveUp({ from: pick, to: state.clock, targetRank: left[0].rank, targetValue: left[0].value, reference }) : null, b = list[0];
  const why = b === undefined ? 'Nobody is left on your list.' : pickIt === liked && liked !== c[0] ? `${b.name}: worth about the same as ${c[0].name}, and NFL teams rated him higher than his rookie rank says.` : b.lasts != null && b.lasts > 0.6 ? `${b.name}, but there is a ${pct(b.lasts)} chance he lasts to pick ${next}; look for a trade down.` : `${b.name}: the most value now${b.then.length ? `, and at pick ${next} you can expect ${b.then[0]}` : ''}.`;
  return { done: false, now, pick, nextPick: next, candidates: list, moveUp: target, problems: state.problems, text: why };
}
