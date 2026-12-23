// The Desk: every derived number, in one place. Pure functions over window.FFCC, no DOM.
// Nothing here is invented: each figure is computed from the synthetic sample.
(function (root) {
  const D = root.FFCC, P = D.players, LG = D.leagues, byId = Object.fromEntries(LG.map((l) => [l.id, l]));

  /* ---------- small maths ---------- */
  const pdf = (z) => Math.exp(-z * z / 2) / 2.5066282746;
  // Same approximation as make-demo.mjs, so win chances reproduce the sample to the decimal.
  const cdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
  const inv = (p) => { // Acklam's inverse normal
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 0.97575) return -inv(1 - p);
    const q = p - 0.5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  };
  // log of the upper tail; asymptotic far out, so ratios of tiny chances stay stable
  const logSf = (z) => (z < 5 ? Math.log(Math.max(1e-300, 1 - cdf(z))) : -z * z / 2 - Math.log(z * 2.5066282746) + Math.log(1 - 1 / (z * z)));
  const Z20 = Array.from({ length: 20 }, (_, i) => inv((i + 0.5) / 20));
  // One player's week: skewed like the sample's floor and ceiling (gamma, Wilson-Hilferty)
  const week = (mean, sd, z) => { if (mean <= 0) return 0; const k = (mean / sd) ** 2, t = 1 - 1 / (9 * k) + z / (3 * Math.sqrt(k)); return Math.max(0, mean * t * t * t); };
  const r1 = (x) => Math.round(x * 10) / 10;

  /* ---------- leagues, players, kickoffs ---------- */
  const short = (l) => (typeof l === 'string' ? byId[l] : l).name.split(' ')[0];
  const last = (id) => (P[id].pos === 'DEF' ? P[id].name : P[id].name.slice(P[id].name.indexOf(' ') + 1));
  const mine = Object.fromEntries(LG.map((l) => [l.id, Object.fromEntries(l.roster.map((r) => [r.id, r]))]));
  const seat = (l, id) => mine[l.id][id] || l.matchup.oppStarters.find((s) => s.id === id);
  const FLEX = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'] };
  const fits = (slot, id) => (FLEX[slot] || [slot]).includes(P[id].pos);
  const locked = (v) => v.order === 0 && !!v.kick;           // Thursday's game is over by Sunday morning
  const plays = (v) => v.status !== 'Out' && v.status !== 'Bye';

  /* ---------- a lineup against its opponent ---------- */
  const current = (l) => l.matchup.current.starters.map((s) => s.id);
  const slots = (l) => l.matchup.current.starters.map((s) => s.slot);
  function odds(l, ids) {
    const v = ids.map((id) => mine[l.id][id]), total = r1(v.reduce((a, s) => a + s.proj, 0)), vr = v.reduce((a, s) => a + s.sd ** 2, 0) + l.matchup.oppSd ** 2;
    const margin = total - l.matchup.oppProj, sd = Math.sqrt(vr); return { total, margin, sd, win: 100 * cdf(margin / sd) };
  }
  const sundays = (o) => Z20.map((z) => o.margin + z * o.sd); // twenty equally likely margins
  const swap = (ids, out, inn) => ids.map((x) => (x === out ? inn : x));
  const beats = (a, b) => cdf((a.proj - b.proj) / Math.sqrt(a.sd ** 2 + b.sd ** 2));

  /* ---------- calls: a change worth making, tested for locks and doubt ---------- */
  // Best bench player who can still be put in when `forId` turns out inactive (kicks off no earlier than he does).
  function cover(l, ids, forId) {
    const slot = slots(l)[ids.indexOf(forId)], at = mine[l.id][forId].order;
    return l.roster.filter((r) => !ids.includes(r.id) && fits(slot, r.id) && plays(r) && r.status !== 'Questionable' && r.order >= at && !r.taxi).sort((a, b) => b.proj - a.proj)[0] || null;
  }
  function calls(l) {
    const raw = l.matchup.changes.map((c) => ({ ...c, league: l.id, a: mine[l.id][c.start], b: mine[l.id][c.sit] }));
    const open = raw.filter((c) => !locked(c.a) && !locked(c.b)), full = open.reduce((ids, c) => swap(ids, c.sit, c.start), current(l));
    for (const c of raw) {
      c.locked = !open.includes(c); c.doubt = c.a.status === 'Questionable' && !c.locked; c.right = beats(c.a, c.b);
      if (!c.doubt) continue;
      c.wait = c.b.order >= c.a.order;                        // the man we sit is still available after the news
      c.cover = c.wait ? c.b : cover(l, full, c.start);
      c.breakEven = c.wait ? 1 : (c.a.proj - c.b.proj) / (c.a.proj - (c.cover ? c.cover.proj : 0));
      c.fragile = c.breakEven < 1 / 3;                        // our rule: he must be right even if one time in three he sits
    }
    return raw;
  }
  const allCalls = LG.flatMap(calls);
  const advised = (l) => allCalls.filter((c) => c.league === l.id && !c.locked && !c.fragile).reduce((ids, c) => (ids.includes(c.sit) ? swap(ids, c.sit, c.start) : ids), current(l));
  // Same starters, later kickoffs moved into the flexible slots. Costs no points, keeps a change possible for longer.
  function flexMoves(l, ids0) {
    let ids = ids0.slice(); const sl = slots(l), out = [];
    for (let guard = 0; guard < 6; guard++) {
      let best = null;
      sl.forEach((f, i) => { if (!FLEX[f] || locked(mine[l.id][ids[i]])) return; sl.forEach((p, j) => { if (FLEX[p] || locked(mine[l.id][ids[j]])) return; const a = mine[l.id][ids[i]], b = mine[l.id][ids[j]]; if (b.order > a.order && fits(p, a.id) && fits(f, b.id) && (!best || b.order - a.order > best.gain)) best = { gain: b.order - a.order, i, j, up: b, down: a, flex: f, slot: p }; }); });
      if (!best) break; ids = ids.map((x, k) => (k === best.i ? best.up.id : k === best.j ? best.down.id : x)); out.push(best);
    }
    return { moves: out, ids };
  }

  /* ---------- exposure: who moves more than one of your games ---------- */
  function exposure(plan) {
    const rows = {};
    for (const l of LG) {
      const ids = plan[l.id], o = odds(l, ids);
      const add = (id, how) => { const v = seat(l, id), sign = how === 'for' ? 1 : -1, sd = Math.sqrt(Math.max(1, o.sd ** 2 - v.sd ** 2)), at = (x) => cdf((o.margin + sign * (x - v.proj)) / sd); const r = (rows[id] ||= { id, marks: {}, swing: 0 }); r.marks[l.id] = how; r.swing += at(v.ceil) - at(v.floor); };
      ids.forEach((id) => add(id, 'for')); l.matchup.oppStarters.forEach((s) => add(s.id, 'against'));
    }
    for (const l of LG) for (const r of l.roster) if (rows[r.id] ? !rows[r.id].marks[l.id] : false) rows[r.id].marks[l.id] = 'bench';
    for (const e of D.exposure) { const r = (rows[e.id] ||= { id: e.id, marks: {}, swing: 0 }); for (const id of e.leagues) r.marks[id] ||= 'bench'; }
    return Object.values(rows).filter((r) => Object.keys(r.marks).length > 1).sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));
  }
  // Every game if this one player scores x (tight-end premium leagues shift with their own projection)
  function stress(plan, id, x) {
    const base = LG.map((l) => seat(l, id)).find(Boolean).proj;
    return LG.map((l) => { const o = odds(l, plan[l.id]), f = plan[l.id].includes(id), g = l.matchup.oppStarters.some((s) => s.id === id); if (!f && !g) return { l, side: '', ...o }; const v = seat(l, id), sd = Math.sqrt(o.sd ** 2 - v.sd ** 2), margin = o.margin + (f ? 1 : -1) * (x - base); return { l, side: f ? 'for' : 'against', margin, sd, win: 100 * cdf(margin / sd) }; });
  }
  const wins = (plan) => LG.reduce((a, l) => a + odds(l, plan[l.id]).win, 0) / 100;

  /* ---------- the book: worth, age, shape ---------- */
  const DYN = LG.filter((l) => l.type === 'dynasty');
  const bookValue = DYN.reduce((a, l) => a + l.rosterValue, 0);
  function holdings() {
    const m = {}; for (const l of DYN) for (const r of l.roster) if (!r.taxi) { const h = (m[r.id] ||= { id: r.id, value: 0, at: {} }); h.value += r.value; h.at[l.id] = r.value / l.rosterValue; }
    return Object.values(m).map((h) => ({ ...h, share: h.value / bookValue })).sort((a, b) => b.value - a.value);
  }
  const shape = (l) => ['QB', 'RB', 'WR', 'TE'].map((pos) => { const d = l.depth[pos]; return { pos, ...d, gap: r1(d.points - d.leagueMedian), top: r1(d.leagueBest - d.leagueMedian) }; });
  const posShare = (l) => { const m = { QB: 0, RB: 0, WR: 0, TE: 0 }; for (const r of l.roster) if (!r.taxi) m[P[r.id].pos] += r.value; return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v / l.rosterValue])); };
  const HOLD = { QB: [20, 32], RB: [20, 26], WR: [20, 28], TE: [20, 29] }; // ages value usually holds to (sample's age notes, plus common practice)
  const past = (l) => l.roster.filter((r) => !r.taxi && P[r.id].age > HOLD[P[r.id].pos]?.[1]).reduce((a, r) => a + r.value, 0) / l.rosterValue;

  /* ---------- the trade: four quantities, never one score ---------- */
  const T = D.trade, UNIT = T.you.future.delta / T.blend.future;   // two-year value that counts like one point of title chance
  function verdict(w) { const s = T.blend.now * w + T.blend.future * (1 - w); return { s, say: s >= 1.5 ? 'offer' : s >= 0.75 ? 'ask' : 'leave' }; }
  const flip = (t) => (T.blend.future - t) / (T.blend.future - T.blend.now);

  /* ---------- draft: how long each prospect lasts ---------- */
  const DR = D.draft, PR = Object.fromEntries(DR.prospects.map((p) => [p.id, p]));
  // Chance he is still there when pick n comes up, given that he is there at pick c
  const lasts = (p, n, c) => (n <= c ? 1 : Math.min(1, Math.exp(logSf((n - 0.5 - p.adp) / p.sd) - logSf((c - 0.5 - p.adp) / p.sd))));

  /* ---------- our own record ---------- */
  const wilson = (k, n, z = 1.96) => { const p = k / n, c = (p + z * z / (2 * n)) / (1 + z * z / n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n); return [c - h, c + h]; };

  root.Calc = { D, P, LG, DYN, byId, mine, pdf, cdf, inv, logSf, Z20, week, r1, short, last, seat, fits, FLEX, locked, plays, current, slots, odds, sundays, swap, beats, cover, calls, allCalls, advised, flexMoves, exposure, stress, wins, bookValue, holdings, shape, posShare, HOLD, past, T, UNIT, verdict, flip, DR, PR, lasts, wilson };
})(typeof window === 'undefined' ? globalThis : window);
