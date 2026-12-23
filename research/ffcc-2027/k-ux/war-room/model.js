// War Room, the thinking part. Everything here is computed from window.FFCC (synthetic sample data).
// No DOM. Loaded by the page as a plain script and by model.test.mjs in Node.
(function (root) {
  const F = root.FFCC, P = F.players;
  const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
  const cdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const p = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
  const r1 = (x) => Math.round(x * 10) / 10;

  // ---------- names ----------
  const isDef = (id) => P[id] && P[id].pos === 'DEF';
  const first = (id) => (isDef(id) ? 'Defense' : P[id].name.split(' ')[0]);
  const last = (id) => (isDef(id) ? P[id].name.split(' ')[0] : P[id].name.slice(P[id].name.indexOf(' ') + 1));
  const short = (l) => l.name.split(' ')[0];
  const POS_ONE = { QB: 'quarterback', RB: 'running back', WR: 'receiver', TE: 'tight end', K: 'kicker', DEF: 'defense' };
  const POS_MANY = { QB: 'quarterbacks', RB: 'running backs', WR: 'receivers', TE: 'tight ends', K: 'kickers', DEF: 'defenses' };

  // ---------- time ----------
  const DAY = { Thu: 4, Fri: 5, Sat: 6, Sun: 7, Mon: 8, Tue: 9, Wed: 10 };
  const seenClock = new Map();
  const clock = (s) => { if (seenClock.has(s)) return seenClock.get(s); const m = /^(\w{3}).*?(\d+):(\d+) (AM|PM)$/.exec(s || ''), v = m ? DAY[m[1]] * 1440 + (m[2] % 12 + (m[4] === 'PM' ? 12 : 0)) * 60 + +m[3] : null; seenClock.set(s, v); return v; };
  const NOW = clock(F.now.gameday);
  const hhmm = (min) => { const h = Math.floor((min % 1440) / 60), m = min % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`; };
  const windows = [...new Map(F.leagues.flatMap((l) => l.roster).filter((r) => r.kick).map((r) => [r.order, r.kick])).entries()].sort((a, b) => a[0] - b[0]).map(([order, kick]) => ({ order, kick, at: clock(kick) }));
  const firstKick = windows.find((w) => w.at > NOW);

  // ---------- leagues ----------
  const L = F.leagues, byId = Object.fromEntries(L.map((l) => [l.id, l]));
  const rows = Object.fromEntries(L.map((l) => [l.id, Object.fromEntries(l.roster.map((r) => [r.id, r]))]));
  const row = (l, id) => rows[l.id][id];
  const locked = (r) => !!r && !!r.kick && clock(r.kick) <= NOW;
  const SLOT_OK = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'] };
  const eligible = (slot, id) => (SLOT_OK[slot] || [slot]).includes(P[id].pos);
  const width = (slot) => (SLOT_OK[slot] || [slot]).length;
  const SLOT_NAME = { QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', FLEX: 'Flex', SUPER_FLEX: 'Superflex', K: 'K', DEF: 'DEF' };

  const startLineup = (l) => l.matchup.current.starters.map((s) => ({ slot: s.slot, id: s.id }));
  const total = (l, S) => r1(sum(S, (s) => (s.id ? row(l, s.id).proj : 0)));
  const variance = (l, S) => sum(S, (s) => (s.id ? row(l, s.id).sd ** 2 : 0));
  const win = (l, S) => 100 * cdf((sum(S, (s) => (s.id ? row(l, s.id).proj : 0)) - l.matchup.oppProj) / Math.sqrt(variance(l, S) + l.matchup.oppSd ** 2));

  // Fill the slots with the best legal players. Slots are nested (RB inside Flex inside Superflex), so filling the
  // narrowest slot first with the best player left is exact. `keep` pins slots that can no longer change.
  function fill(l, slots, keep, pool) {
    const out = slots.map((s, i) => ({ slot: s.slot, id: keep(s, i) ? s.id : null, pinned: keep(s, i) }));
    const left = new Set(pool.filter((id) => !out.some((o) => o.id === id)));
    [...out.keys()].filter((i) => !out[i].pinned).sort((a, b) => width(out[a].slot) - width(out[b].slot) || a - b).forEach((i) => {
      let pick = null;
      for (const id of left) if (eligible(out[i].slot, id) && row(l, id).proj > 0 && (!pick || row(l, id).proj > row(l, pick).proj)) pick = id;
      out[i].id = pick; if (pick) left.delete(pick);
    });
    return out;
  }
  // Same players, later kickoffs moved to the widest slots, so a late scratch can still be replaced.
  function lateFlex(l, S, canMove) {
    const out = S.map((s) => ({ ...s })); let again = true;
    while (again) {
      again = false;
      for (const a of out) for (const b of out) {
        if (!a.id || !b.id || a === b || !canMove(a.id) || !canMove(b.id) || width(a.slot) >= width(b.slot)) continue;
        if (row(l, a.id).order > row(l, b.id).order && eligible(a.slot, b.id) && eligible(b.slot, a.id)) { [a.id, b.id] = [b.id, a.id]; again = true; }
      }
    }
    return out;
  }
  const isOpen = (l) => (id) => !locked(row(l, id));
  // Keep whoever is already in a slot where he is; a swap should move as few magnets as possible.
  function settle(l, cur, target) {
    const want = new Set(target.map((s) => s.id).filter(Boolean)), out = cur.map((s) => ({ slot: s.slot, id: want.has(s.id) ? s.id : null }));
    const left = target.map((s) => s.id).filter((id) => id && !out.some((o) => o.id === id));
    for (const id of left.sort((a, b) => row(l, b).proj - row(l, a).proj)) {
      const via = new Map(), queue = []; // shortest chain of pushes that ends in an empty slot
      const reach = (pid, from) => { for (const j of out.keys()) if (!via.has(j) && eligible(out[j].slot, pid) && !(out[j].id && locked(row(l, out[j].id)))) { via.set(j, from); queue.push(j); } };
      reach(id, -1); let end = -1;
      for (let k = 0; k < queue.length; k++) { const j = queue[k]; if (!out[j].id) { end = j; break; } reach(out[j].id, j); }
      while (end >= 0) { const from = via.get(end); out[end].id = from < 0 ? id : out[from].id; end = from; }
    }
    return out;
  }
  const bestOf = new WeakMap();
  const bestOpen = (l, cur) => { if (!bestOf.has(cur)) bestOf.set(cur, findBest(l, cur)); return bestOf.get(cur); };
  function findBest(l, cur) {
    const pool = l.roster.filter((r) => !r.taxi && !locked(r)).map((r) => r.id);
    const top = fill(l, cur, (s) => s.id && locked(row(l, s.id)), pool);
    const t = settle(l, cur, top), same = total(l, t) >= total(l, top) - 0.05 ? t : top;
    // Leave equal-value starters alone.
    return total(l, same) <= total(l, cur) + 0.05 && cur.every((s) => s.id) ? lateFlex(l, cur, isOpen(l)) : lateFlex(l, same, isOpen(l));
  }
  // What changes between two lineups: players in and out (paired by slot family), and slides between slots.
  function moves(l, from, to) {
    const a = new Set(from.map((s) => s.id)), b = new Set(to.map((s) => s.id));
    const ins = to.filter((s) => s.id && !a.has(s.id)).map((s) => s.id).sort((x, y) => row(l, y).proj - row(l, x).proj), outs = from.filter((s) => s.id && !b.has(s.id)).map((s) => s.id);
    const swaps = [];
    for (const i of ins) { let j = outs.findIndex((o) => P[o].pos === P[i].pos); if (j < 0) j = 0; const o = outs.splice(j, 1)[0]; swaps.push({ start: i, sit: o || null, points: r1(row(l, i).proj - (o ? row(l, o).proj : 0)) }); }
    const slides = to.filter((s) => s.id && a.has(s.id)).map((s) => ({ id: s.id, to: s.slot, from: from.find((x) => x.id === s.id).slot })).filter((s) => s.to !== s.from);
    return { swaps: swaps.sort((x, y) => y.points - x.points), slides, helpful: slides.filter((s) => width(s.to) > width(s.from)) };
  }
  // Better players who can no longer be moved because their game has started.
  function tooLate(l, cur) {
    const all = fill(l, cur, () => false, l.roster.filter((r) => !r.taxi).map((r) => r.id)), have = new Set(cur.map((s) => s.id));
    return all.filter((s) => s.id && locked(row(l, s.id)) && !have.has(s.id)).map((s) => ({ id: s.id, total: total(l, all) }));
  }
  // If a questionable starter is ruled out 90 minutes before his kickoff, who can still take a slot?
  function ifSits(l, S, id) {
    const r = row(l, id), news = clock(r.kick) - 90, free = (x) => row(l, x).order >= r.order;
    const pool = l.roster.filter((x) => !x.taxi && x.id !== id && x.proj > 0 && x.status !== 'Out' && x.order >= r.order).map((x) => x.id);
    const after = fill(l, S.map((s) => (s.id === id ? { slot: s.slot, id: null } : s)), (s) => s.id && !free(s.id), pool), had = new Set(S.map((s) => s.id));
    const sub = after.find((s) => s.id && !had.has(s.id)), early = l.roster.filter((x) => !x.taxi && !had.has(x.id) && x.proj > 0 && x.order < r.order && !locked(x) && S.some((s) => s.id === id && eligible(s.slot, x.id))).sort((a, b) => b.proj - a.proj)[0];
    return { id, news, out: news <= NOW, sub: sub ? sub.id : null, cost: r1(total(l, S) - total(l, after)), early: early ? early.id : null };
  }
  const questionable = (l, S) => S.filter((s) => s.id && row(l, s.id).status === 'Questionable' && !locked(row(l, s.id))).map((s) => s.id);
  const lockedStarters = (l, S) => S.filter((s) => s.id && locked(row(l, s.id))).map((s) => s.id);
  // How much this week's game matters: a playoff chance near 50% moves the most.
  const stakes = (l) => (l.playoffPct / 100) * (1 - l.playoffPct / 100) * 4;

  // ---------- depth chart ----------
  const POS = ['QB', 'RB', 'WR', 'TE'];
  function depth(l, lens) {
    const g = (id) => P[id].ppg, v = (r) => (lens === 'value' ? r.value : lens === 'age' ? -(P[r.id].age || 0) : g(r.id));
    const act = l.roster.filter((r) => !r.taxi), slots = startLineup(l).map((s) => ({ ...s }));
    const used = new Set(), starters = { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DEF: 0 };
    slots.sort((a, b) => width(a.slot) - width(b.slot)).forEach((s) => { const p = act.filter((r) => !used.has(r.id) && eligible(s.slot, r.id)).sort((a, b) => g(b.id) - g(a.id))[0]; if (p) { used.add(p.id); starters[P[p.id].pos]++; } });
    const col = (pos) => { const all = l.roster.filter((r) => P[r.id].pos === pos); return { pos, start: starters[pos], active: all.filter((r) => !r.taxi).sort((a, b) => v(b) - v(a)), taxi: all.filter((r) => r.taxi).sort((a, b) => v(b) - v(a)), ...(l.depth[pos] || {}) }; };
    return { cols: POS.map(col), extra: ['K', 'DEF'].map(col).filter((c) => c.active.length) };
  }
  // Rules of thumb for when value usually starts to fall, used only for the tape line in the age view.
  const AGE_LINE = { QB: 33, RB: 26, WR: 28, TE: 29 };

  // ---------- trade ----------
  const T = F.trade, PICK = T.give.find((g) => g.pick);
  // The generator prices a pick's two-year value at 90% of today's.
  function deal(withPick) {
    const d = withPick ? 0 : PICK.value, f = withPick ? 0 : PICK.value * 0.9;
    const you = { market: T.you.market.delta + d, points: T.you.points.delta, title: T.you.title.delta, future: T.you.future.delta + Math.round(f) };
    const them = { market: -you.market, points: T.them.points.delta, title: T.them.title.delta, future: -you.future };
    const now = T.blend.now, future = T.blend.future + (withPick ? 0 : f / 900);
    return { you, them, now, future };
  }
  const VERDICTS = [{ min: 2, say: 'Send it', tone: 3 }, { min: 1, say: 'Worth asking', tone: 2 }, { min: 0.5, say: 'Too close to call', tone: 1 }, { min: -9, say: 'Leave it', tone: 0 }];
  function verdict(d, w) { const now = d.now * w, future = d.future * (1 - w), score = now + future; return { score, now, future, ...VERDICTS.find((v) => score >= v.min) }; }
  const cut = (d, score) => (d.future - score) / (d.future - d.now); // slider position where your score crosses a cut-off
  const theirBreakEven = (d) => { const now = d.them.title, future = d.them.future / 900; return -future / (now - future); };

  // ---------- rookie draft ----------
  const D = F.draft, pros = Object.fromEntries(D.prospects.map((p) => [p.id, p])), ME = 'Night Shift';
  const mine = D.order.map((o, i) => (o.team === ME ? i : -1)).filter((i) => i >= 0);
  const LEAN = { Weak: 1.2, Thin: 1.15, Set: 1 };
  const survive = (p, pick) => 1 - cdf((pick - 0.5 - p.adp) / p.sd); // chance he goes at `pick` or later, from average draft position and its spread
  // Chance he is still there at pick `to`, given he is on the board when pick `from` comes up.
  const stays = (p, from, to) => (to <= from ? 1 : Math.max(0, Math.min(1, survive(p, to) / Math.max(survive(p, from), 1e-6))));
  const available = (taken) => D.prospects.filter((p) => !taken.has(p.id));
  const nextMine = (made) => mine.find((i) => i >= made);
  function scripted(i, taken) { const id = D.script[i]; return taken.has(id) ? available(taken).sort((a, b) => a.adp - b.adp)[0].id : id; }
  const need = (pos, got) => { const n = got.filter((id) => pros[id].pos === pos).length, base = LEAN[D.needs[pos]] || 1; return n ? 1 + (base - 1) / (1 + n * 2) : base; };
  function advise(made, taken, got) {
    const list = available(taken), up = D.order[made] && D.order[made].team === ME, at = nextMine(made);
    if (at === undefined || !list.length) return { up: false, done: true, list: [], by: {}, wait: {} };
    const pick = at + 1, then = mine.find((i) => i > at), next = then === undefined ? null : then + 1, now = made + 1;
    const from = up ? now + 1 : pick + 1, odds = new Map(list.map((p) => [p, next ? stays(p, from, next) : 0]));
    const group = Object.fromEntries(POS.map((pos) => [pos, list.filter((p) => p.pos === pos)]));
    const left = (pos, skip) => { let miss = 1, v = 0; for (const p of group[pos]) { if (p === skip) continue; const o = odds.get(p); v += miss * o * p.value; miss *= 1 - o; } return v; }; // expected value of the best one still there
    const base = Object.fromEntries(POS.map((pos) => [pos, next ? left(pos) : 0]));
    const all = list.map((p) => {
      const g2 = [...got, p.id], wait = next ? Math.max(...POS.map((pos) => (pos === p.pos ? left(pos, p) : base[pos]) * need(pos, g2))) : 0;
      return { p, here: up ? 1 : stays(p, now, pick), next: odds.get(p), score: p.value * need(p.pos, got) + wait };
    });
    const ranked = [...all].sort((a, b) => b.score - a.score), wait = {};
    for (const pos of POS) wait[pos] = group[pos].length && next ? { now: group[pos][0].value, later: base[pos] } : null;
    return { up, pick, next, list: ranked, by: Object.fromEntries(all.map((x) => [x.p.id, x])), wait };
  }
  function runs(ids, span = 6) { const recent = ids.slice(-span); return Object.fromEntries(POS.map((pos) => [pos, recent.filter((id) => pros[id].pos === pos).length])); }

  // ---------- one player across leagues ----------
  function exposure(id, lineups) {
    return L.map((l) => {
      const r = row(l, id), faced = l.matchup.oppStarters.some((s) => s.id === id);
      return { l, r, role: !r ? (faced ? 'faces' : null) : r.taxi ? 'taxi' : lineups[l.id].some((s) => s.id === id) ? 'starts' : 'bench' };
    });
  }
  const mean = (a, k) => sum(a, (x) => x[k]) / a.length;
  // The sample's own headlines disagree with its usage numbers, so the headline is read off the chart instead.
  function usage(intel) {
    const last4 = intel.games.slice(-4), pts = mean(last4, 'points'), exp = mean(last4, 'expected'), gap = pts - exp;
    return { pts, exp, gap, season: mean(intel.games, 'points') - mean(intel.games, 'expected'), say: gap < -2 ? 'His usage is worth more than he has scored. Expect more.' : gap > 2 ? 'He has scored more than his usage is worth. Expect less.' : 'His points and his usage agree.' };
  }

  root.M = { F, P, L, byId, row, first, last, short, POS, POS_ONE, POS_MANY, NOW, clock, hhmm, windows, firstKick, locked, eligible, width, SLOT_NAME, startLineup, total, variance, win, fill, bestOpen, moves, tooLate, ifSits, questionable, lockedStarters, stakes, depth, AGE_LINE, T, PICK, deal, verdict, cut, theirBreakEven, D, pros, ME, mine, stays, available, nextMine, scripted, need, advise, runs, exposure, usage, mean, sum, r1, cdf };
})(typeof window === 'undefined' ? globalThis : window);
