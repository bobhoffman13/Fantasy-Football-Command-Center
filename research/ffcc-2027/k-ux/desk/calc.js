// The Desk: every derived number, in one place. Pure functions over window.FFCC, no DOM.
// Centres come from the synthetic sample. Spreads marked REAL were measured on public NFL data and only shape the dots.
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
  // log of the upper tail. From 2.5 on a continued fraction, so ratios of tiny chances stay right.
  const logSf = (z) => { if (z < 2.5) return Math.log(1 - cdf(z)); let f = z; for (let k = 24; k > 0; k--) f = z + k / f; return -z * z / 2 - Math.log(2.5066282746 * f); };
  const sum = (a) => a.reduce((x, y) => x + y, 0), mean = (a) => sum(a) / a.length;
  const r1 = (x) => Math.round(x * 10) / 10;

  /* ---------- the twenty: every exhibit is twenty equally likely outcomes against one line ---------- */
  const Z20 = Array.from({ length: 20 }, (_, i) => inv((i + 0.5) / 20));
  const twenty = (vals) => { const s = Float64Array.from(vals).sort(); return Z20.map((_, i) => s[Math.floor((i + 0.5) / 20 * s.length)]); };
  const memo = (f, key = String) => { const m = new Map(); return (...a) => { const k = key(...a); if (!m.has(k)) m.set(k, f(...a)); return m.get(k); }; };
  const past = (vals, line = 0) => vals.filter((v) => v > line).length;
  const BAR = 14;                                            // house rule: we advise from 14 of 20. Below that it is a coin flip.
  const coin = (n) => n > 20 - BAR + 1 && n < 12;            // 8 to 11 of 20
  // One player's week: skewed like the sample's floor and ceiling (gamma, Wilson-Hilferty)
  const week = (m, sd, z) => { if (m <= 0) return 0; const k = (m / sd) ** 2, t = 1 - 1 / (9 * k) + z / (3 * Math.sqrt(k)); return Math.max(0, m * t * t * t); };
  // Stack values into columns `bin` wide, counted from the line, so nothing sits on it
  function pile(vals, bin, line = 0) { const h = {}; return vals.map((v) => { const c = Math.floor((v - line) / bin), y = (h[c] = (h[c] || 0) + 1) - 1; return { x: line + (c + 0.5) * bin, y }; }); }
  // Beeswarm: keep x, step off the axis when two marks would touch. xs in pixels, returns the row of each mark: 0, 1, -1, 2, -2 ...
  function swarm(xs, gap, rows = 3) {
    const order = xs.map((x, i) => i).sort((a, b) => xs[a] - xs[b]), end = Array(rows).fill(-1e9), out = Array(xs.length);
    for (const i of order) { let k = end.findIndex((e) => xs[i] - e >= gap - 1e-9); if (k < 0) k = end.indexOf(Math.min(...end)); end[k] = xs[i]; out[i] = k ? (k % 2 ? 1 : -1) * Math.ceil(k / 2) : 0; }
    return out;
  }

  /* ---------- leagues, players, kickoffs ---------- */
  const short = (l) => (typeof l === 'string' ? byId[l] : l).name.split(' ')[0];
  const last = (id) => (P[id].pos === 'DEF' ? P[id].name : P[id].name.slice(P[id].name.indexOf(' ') + 1));
  const mine = Object.fromEntries(LG.map((l) => [l.id, Object.fromEntries(l.roster.map((r) => [r.id, r]))]));
  // Last name, with an initial when a team-mate shares it
  const nick = (id, l) => (l && l.roster.some((r) => r.id !== id && last(r.id) === last(id)) ? `${P[id].name[0]}. ${last(id)}` : last(id));
  const seat = (l, id) => mine[l.id][id] || l.matchup.oppStarters.find((s) => s.id === id);
  const FLEX = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'] };
  const fits = (slot, id) => (FLEX[slot] || [slot]).includes(P[id].pos);
  const locked = (v) => v.order === 0 && !!v.kick;           // Thursday's game is over by Sunday morning
  const plays = (v) => v.status !== 'Out' && v.status !== 'Bye';

  /* ---------- a lineup against its opponent ---------- */
  const current = (l) => l.matchup.current.starters.map((s) => s.id);
  const slots = (l) => l.matchup.current.starters.map((s) => s.slot);
  function odds(l, ids) {
    const v = ids.map((id) => mine[l.id][id]), total = r1(sum(v.map((s) => s.proj))), vr = sum(v.map((s) => s.sd ** 2)) + l.matchup.oppSd ** 2;
    const margin = total - l.matchup.oppProj, sd = Math.sqrt(vr); return { total, margin, sd, win: 100 * cdf(margin / sd) };
  }
  const sundays = (o) => Z20.map((z) => o.margin + z * o.sd); // twenty equally likely margins
  const swap = (ids, out, inn) => ids.map((x) => (x === out ? inn : x));
  const beats = (a, b) => cdf((a.proj - b.proj) / Math.sqrt(a.sd ** 2 + b.sd ** 2));
  const duel = (a, b) => Z20.map((z) => a.proj - b.proj + z * Math.hypot(a.sd, b.sd)); // by how much a outscores b

  /* ---------- calls: a change worth making, tested for locks, doubt and coin flips ---------- */
  // Best bench player who can still be put in when `forId` turns out inactive (kicks off no earlier than he does).
  function cover(l, ids, forId) {
    const slot = slots(l)[ids.indexOf(forId)], at = mine[l.id][forId].order;
    return l.roster.filter((r) => !ids.includes(r.id) && fits(slot, r.id) && plays(r) && r.status !== 'Questionable' && r.order >= at && !r.taxi).sort((a, b) => b.proj - a.proj)[0] || null;
  }
  function calls(l) {
    const raw = l.matchup.changes.map((c) => ({ ...c, league: l.id, key: `${l.id}:${c.start}`, a: mine[l.id][c.start], b: mine[l.id][c.sit] }));
    const open = raw.filter((c) => !locked(c.a) && !locked(c.b)), full = open.reduce((ids, c) => swap(ids, c.sit, c.start), current(l));
    for (const c of raw) {
      c.locked = !open.includes(c); c.doubt = c.a.status === 'Questionable' && !c.locked; c.right = beats(c.a, c.b); c.n = past(duel(c.a, c.b)); c.coin = c.n < 12;
      if (!c.doubt) continue;
      c.wait = c.b.order >= c.a.order;                        // the man we sit is still available after the news
      c.cover = c.wait ? c.b : cover(l, full, c.start);
      c.breakEven = c.wait ? 1 : (c.a.proj - c.b.proj) / (c.a.proj - (c.cover ? c.cover.proj : 0));
      c.fragile = c.breakEven < 1 / 3;                        // our rule: he must be right even if one time in three he sits
    }
    return raw;
  }
  const allCalls = LG.flatMap(calls), worth = allCalls.filter((c) => !c.locked && !c.fragile && !c.coin);
  const advised = (l) => worth.filter((c) => c.league === l.id).reduce((ids, c) => (ids.includes(c.sit) ? swap(ids, c.sit, c.start) : ids), current(l));
  // One decision per player: the same man on two benches is one call, not two
  const grouped = (list) => Object.values(list.reduce((m, c) => { (m[c.start] ||= []).push(c); return m; }, {})).sort((a, b) => sum(b.map((c) => c.win)) - sum(a.map((c) => c.win)));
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

  /* ---------- a starter who cannot play ---------- */
  // The best healthy man for the open spot. A flex starter may slide over, so the bench is searched for every spot that can move.
  function standIn(l, ids, id) {
    const sl = slots(l), at = ids.indexOf(id), free = l.roster.filter((r) => !ids.includes(r.id) && plays(r) && !r.taxi && !locked(r)).sort((a, b) => b.proj - a.proj); let best = null, bench = free.filter((r) => r.status !== 'Questionable');
    const offer = (r, via) => { if (r && (!best || r.proj > best.man.proj + 1e-9)) best = { man: r, via }; };
    const search = () => { offer(bench.find((r) => fits(sl[at], r.id)), null); ids.forEach((x, j) => { if (j !== at && fits(sl[at], x) && !locked(mine[l.id][x]) && plays(mine[l.id][x])) offer(bench.find((r) => fits(sl[j], r.id)), j); }); };
    search(); if (!best) { bench = free; search(); } // nobody healthy fits: a questionable man beats a zero
    if (!best) return { l, id, man: null, ids }; const next = ids.slice(); if (best.via === null) next[at] = best.man.id; else { next[at] = ids[best.via]; next[best.via] = best.man.id; }
    return { l, id, man: best.man, ids: next };
  }
  const holes = (plan) => LG.flatMap((l) => plan[l.id].filter((id) => !locked(mine[l.id][id]) && !plays(mine[l.id][id])).map((id) => standIn(l, plan[l.id], id)));
  // Late news on one player: he scores nothing in any of your lineups. Returns the way back.
  function ruleOut(id) { const old = LG.map((l) => mine[l.id][id]).filter(Boolean).map((r) => [r, { ...r }]); old.forEach(([r]) => Object.assign(r, { status: 'Out', proj: 0, floor: 0, ceil: 0, sd: 0 })); return () => old.forEach(([r, o]) => Object.assign(r, o)); }
  // The same twenty Sundays if every projection ran `by` points hot or cold: how firm the count is
  const firm = (o, by = 5) => [-by, by].map((d) => past(sundays({ ...o, margin: o.margin + d })));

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
  const wins = (plan) => sum(LG.map((l) => odds(l, plan[l.id]).win)) / 100;
  // Twenty seasons from here: titles, playoff trips without one, misses
  const seasons = (l) => { const t = Math.round(l.titlePct / 5), p = Math.max(t, Math.round(l.playoffPct / 5)); return { title: t, playoffs: p - t, miss: 20 - p }; };

  /* ---------- a roster against the line: the average starter on a median team ---------- */
  const DYN = LG.filter((l) => l.type === 'dynasty'), POS = ['QB', 'RB', 'WR', 'TE'];
  const need = (l) => ({ QB: slots(l).includes('SUPER_FLEX') ? 2 : 1, RB: 3, WR: 4, TE: 1 }); // as in the sample's depth figures
  const HOLD = { QB: 32, RB: 26, WR: 28, TE: 29 };           // age to which value at the position usually holds (the sample's age notes)
  function bench(l) {
    const nd = need(l);
    return POS.map((pos) => {
      const d = l.depth[pos], line = d.leagueMedian / nd[pos], all = l.roster.filter((r) => P[r.id].pos === pos);
      const k = pos === 'TE' ? d.points / Math.max(...all.filter((r) => !r.taxi).map((r) => P[r.id].ppg)) : 1; // tight-end premium, from the sample's own depth figure
      const men = all.map((r) => ({ ...r, age: P[r.id].age, ppg: r1(P[r.id].ppg * k), over: P[r.id].ppg * k - line, old: P[r.id].age > HOLD[pos] })).sort((a, b) => b.over - a.over);
      return { pos, need: nd[pos], line, rank: d.rank, of: d.of, gap: r1(d.points - d.leagueMedian), men, past: men.filter((m) => m.over > 0 && !m.taxi).length };
    });
  }
  const bookValue = sum(DYN.map((l) => l.rosterValue));
  function holdings() {
    const m = {}; for (const l of DYN) for (const r of l.roster) if (!r.taxi) { const h = (m[r.id] ||= { id: r.id, value: 0, at: {} }); h.value += r.value; h.at[l.id] = r.value / l.rosterValue; }
    return Object.values(m).map((h) => ({ ...h, share: h.value / bookValue })).sort((a, b) => b.value - a.value);
  }
  const fading = (l) => sum(l.roster.filter((r) => !r.taxi && P[r.id].age > HOLD[P[r.id].pos]).map((r) => r.value)) / l.rosterValue;

  /* ---------- two years out: what happened to real players like these ---------- */
  // REAL shape: share of his Superflex value a player had left after 24 months, Oct 2020 to Dec 2026, n players, value-spread.py.
  const LATER = {
    QB: [{ to: 24, n: 17, q: [0, 0.01, 0.05, 0.14, 0.34, 0.44, 0.51, 0.65, 0.81, 0.97, 1.14, 1.21, 1.32, 1.47, 1.56, 1.58, 1.6, 1.76, 1.99, 2.39] }, { to: 30, n: 17, q: [0.06, 0.13, 0.15, 0.2, 0.27, 0.42, 0.53, 0.65, 0.77, 0.8, 0.83, 0.92, 0.93, 0.99, 1.04, 1.07, 1.15, 1.22, 1.38, 1.56] }],
    RB: [{ to: 24, n: 19, q: [0.02, 0.04, 0.09, 0.13, 0.14, 0.18, 0.27, 0.34, 0.38, 0.46, 0.51, 0.55, 0.62, 0.76, 0.87, 0.99, 1.06, 1.15, 1.26, 1.41] }, { to: 26, n: 21, q: [0.03, 0.08, 0.11, 0.14, 0.16, 0.21, 0.22, 0.28, 0.36, 0.4, 0.45, 0.51, 0.6, 0.67, 0.72, 0.82, 0.9, 1.18, 1.32, 1.43] }, { to: 28, n: 13, q: [0, 0.01, 0.01, 0.02, 0.03, 0.05, 0.1, 0.14, 0.15, 0.18, 0.19, 0.25, 0.28, 0.3, 0.34, 0.39, 0.46, 0.54, 0.64, 0.88] }],
    WR: [{ to: 25, n: 27, q: [0.05, 0.18, 0.29, 0.43, 0.48, 0.55, 0.63, 0.68, 0.75, 0.83, 0.88, 0.97, 1.01, 1.03, 1.06, 1.19, 1.27, 1.4, 1.45, 1.82] }, { to: 28, n: 27, q: [0.01, 0.03, 0.04, 0.13, 0.23, 0.27, 0.32, 0.38, 0.42, 0.48, 0.52, 0.55, 0.61, 0.64, 0.72, 0.77, 0.82, 0.93, 0.99, 1.31] }],
  };
  // SAMPLE centre: the two-year retention make-demo.mjs assumes, so the dots average to the shared world's numbers
  const keep2 = (p) => ({ RB: p.age < 24 ? 0.85 : p.age < 26 ? 0.6 : 0.3, WR: p.age < 25 ? 1.05 : p.age < 28 ? 0.8 : 0.45, TE: p.age < 26 ? 1.05 : 0.7, QB: p.age < 30 ? 0.95 : 0.6 }[p.pos]);
  const like = (id) => (LATER[P[id].pos] || []).find((g) => P[id].age < g.to) || null;
  const later = (id, value = P[id].sf) => { const g = like(id); if (!g) return null; const k = value * keep2(P[id]) / mean(g.q); return g.q.map((x) => x * k); };

  /* ---------- the trade: four quantities, never one score ---------- */
  const T = D.trade, PICK = T.give[1].value;
  // Picks: the sample prices one 2nd. The other rounds follow the REAL curve of rookie picks (shared/params/picks.json, superflex, mean value of slots 1-12, 13-24, 25-36); a year of waiting costs 15% (ASSUMED there).
  const CURVE = { 1: 3018, 2: 604, 3: 150 }, YEAR = 0.85;
  const pickPrice = (season, round) => Math.round(PICK * CURVE[round] / CURVE[2] * YEAR ** (season - 2028) / 10) * 10;
  // REAL: one-year return of a pick as a multiple of its average, 10th to 90th percentile (same file), rescaled to average 1. Most picks fizzle, a few pay for all.
  const LUCK = Object.fromEntries(Object.entries({ 1: [0.384, 0.559, 0.726, 1.524, 1.864], 2: [0.063, 0.108, 0.328, 1.662, 2.647], 3: [0.025, 0.054, 0.1, 0.369, 1.425] }).map(([r, q]) => [r, q.map((x) => x * 5 / sum(q))]));
  const worthOf = (picks) => sum(picks.map((p) => p.price)), KEEP = 0.9; // the sample keeps 90% of a pick's price over two years
  const asPicks = (x) => (x === true ? [{ round: 2, price: PICK }] : x ? x : []);
  const UNIT = T.you.future.delta / T.blend.future;          // two-year value that counts like one point of title chance (sample)
  const PRICE_SD = 0.145;                                    // REAL: experts disagree by about this share of a price (value-spread.py)
  const SEASON_SD = { QB: 3.11, RB: 3.21, WR: 2.76, TE: 2.18 }; // REAL: a season projection's miss in points a week (shared/params/base.json)
  const give = P[T.give[0].id], get = P[T.get[0].id];
  const sdPrice = PRICE_SD * Math.hypot(give.sf, get.sf), sdPoints = Math.hypot(SEASON_SD[give.pos], SEASON_SD[get.pos]);
  const gaps20 = twenty(later(T.get[0].id).flatMap((a) => later(T.give[0].id).map((b) => a - b))); // receiver minus back, two years out
  // What the picks you send could be worth in two years: five equally likely outcomes, the dearest pick sets the shape
  function pickLater(picks) { if (!picks.length) return [0]; const r = Math.min(...picks.map((p) => p.round)), v = worthOf(picks) * KEEP; return LUCK[r].map((x) => x * v); }
  // Every row of the exhibit for one side: price, points, title, later. `offer` = the picks that go with him (true = the sample's 2nd).
  const deal = memo((side, offer = true) => {
    const picks = asPicks(offer), me = side === 'you' ? 1 : -1, t = T[side], price = me * (T.you.market.delta + PICK - worthOf(picks)), far = twenty(pickLater(picks).flatMap((x) => gaps20.map((g) => me * (g - x))));
    return {
      price: { mid: price, vals: Z20.map((z) => price + z * sdPrice) }, points: { mid: t.points.delta, vals: Z20.map((z) => t.points.delta + z * sdPoints) },
      title: { mid: t.title.delta, vals: Z20.map((z) => t.title.delta + z * sdPoints * t.title.delta / t.points.delta) },
      later: { mid: me * (T.you.future.delta + (PICK - worthOf(picks)) * KEEP), vals: far },
    };
  }, (side, o = true) => side + asPicks(o).map((p) => p.round + ':' + p.price).join());
  // Your own weighting of this season against two years out. Only here do the units meet, and only because you set the weight.
  const now20 = Z20.map((z) => T.blend.now + z * sdPoints * 1.1);
  const mix = memo((w, offer = true) => { const cut = pickLater(asPicks(offer)), all = []; for (const g of gaps20) for (const c of cut) for (const t of now20) all.push(w * t + (1 - w) * (g - c) / UNIT); return twenty(all); }, (w, o = true) => w + '|' + asPicks(o).map((p) => p.round + ':' + p.price).join());
  // How many of the twenty clear the line, counted without building or sorting them: fast enough for a finger on the slider
  function clear(w, offer, pairs = gaps20) { const cut = pickLater(asPicks(offer)), N = 400 * cut.length; let low = 0, n = 0; for (const c of cut) for (const g of pairs) { const f = (1 - w) * (g - c) / UNIT; for (const t of now20) if (w * t + f <= 0) low++; } for (let i = 0; i < 20; i++) if (Math.floor((i + 0.5) / 20 * N) >= low) n++; return n; }
  // The same count on history's own averages. The sample lets players keep more value than real ones did, so this is the sterner test.
  const past20 = twenty(like(T.get[0].id).q.flatMap((a) => like(T.give[0].id).q.map((b) => a * get.sf - b * give.sf)));
  const stern = (w, offer) => clear(w, offer, past20);
  // The advice for an offer at a weighting: send it, take something out, or leave it
  function judge(w, picks) {
    const n = clear(w, picks); if (n >= BAR) return { n, say: 'send', out: null };
    const dear = picks.slice().sort((a, b) => b.price - a.price)[0], less = picks.filter((p) => p !== dear), bare = clear(w, []);
    return { n, bare, say: picks.length && bare >= BAR ? 'trim' : 'keep', out: dear || null, enough: picks.length ? clear(w, less) >= BAR : false };
  }
  const flip = (t) => (T.blend.future - t) / (T.blend.future - T.blend.now); // the weighting at which the average gain is t
  function verdict(w) { // the dearest offer that still clears the bar
    const s = T.blend.now * w + T.blend.future * (1 - w), full = past(mix(w, true)), bare = past(mix(w, []));
    return { s, full, bare, say: full >= BAR ? 'offer' : bare >= BAR ? 'ask' : 'leave', second: full >= BAR || bare < BAR };
  }
  const turn = memo((offer) => { let a = 0, b = 1; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; clear(m, offer) >= BAR ? (a = m) : (b = m); } return a; }, (o) => asPicks(o).map((p) => p.price).join()); // where an offer stops clearing the bar
  // Twenty plausible prices for the man you want, and how many of them an offer meets
  const prices = Z20.map((z) => get.sf * (1 + z * PRICE_SD)), meets = (v) => prices.filter((p) => p <= v).length;
  // The most you should send at this weighting, in today's prices: add value until the bar is missed
  const limit = memo(function (w) { let a = 0, b = 6000; const ok = (x) => clear(w, [{ round: 1, price: x }]) >= BAR; if (clear(w, []) < BAR) return null; for (let i = 0; i < 10; i++) { const m = (a + b) / 2; ok(m) ? (a = m) : (b = m); } return give.sf + a; });

  /* ---------- draft: how long each prospect lasts ---------- */
  const DR = D.draft, PR = Object.fromEntries(DR.prospects.map((p) => [p.id, p])), ME = 'Night Shift';
  // Chance he is still there when pick n comes up, given that he is there at pick c
  const lasts = (p, n, c) => (n <= c ? 1 : Math.min(1, Math.exp(logSf((n - 0.5 - p.adp) / p.sd) - logSf((c - 0.5 - p.adp) / p.sd))));
  // Twenty equally likely drafts from here: the point on the pick scale where he goes. Still there at pick n if it lies past n - 0.5.
  const goes = memo((p, c) => { const s = Math.exp(logSf((c - 0.5 - p.adp) / p.sd)); return Z20.map((_, i) => p.adp + p.sd * -inv(s * (1 - (i + 0.5) / 20))); }, (p, c) => p.id + c);
  const WEIGHT = { Thin: 1.15, Weak: 1.1, Better: 1.03, Set: 1 }; // our rule: how much a need lifts a prospect
  const fill = { Thin: 'Better', Weak: 'Better', Better: 'Set', Set: 'Set' };
  // Best expected value left at pick n: the best man if he lasts, else the next, and so on
  function leftover(pool, n, c, needs) { let miss = 1, v = 0; for (const [p, val] of pool.map((p) => [p, p.value * WEIGHT[needs[p.pos]]]).sort((a, b) => b[1] - a[1])) { const q = lasts(p, n, c); v += miss * q * val; miss *= 1 - q; if (miss < 1e-4) break; } return v; }
  // Rank the men worth taking now by what you end up with: him, plus the best likely to reach your next pick
  function choose(left, c, n, needs) {
    return left.slice(0, 9).map((p) => { const after = { ...needs, [p.pos]: fill[needs[p.pos]] }; return { p, now: p.value * WEIGHT[needs[p.pos]], then: n ? leftover(left.filter((x) => x !== p), n, c + 1, after) : 0 }; })
      .map((x) => ({ ...x, total: x.now + x.then })).sort((a, b) => b.total - a.total);
  }
  // Who to expect at pick n: likely there (at least half the drafts), best for you first
  const waiting = (left, n, c, needs) => left.map((p) => ({ p, there: past(goes(p, c), n - 0.5) })).filter((x) => x.there >= 10).sort((a, b) => b.p.value * WEIGHT[needs[b.p.pos]] * b.there - a.p.value * WEIGHT[needs[a.p.pos]] * a.there);

  /* ---------- our own record ---------- */
  const wilson = (k, n, z = 1.96) => { const p = k / n, c = (p + z * z / (2 * n)) / (1 + z * z / n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n); return [c - h, c + h]; };
  // The middle 95% of what a fair coin gets right in n tries
  function coinRange(n) { let c = 1, tot = 0; const pr = []; for (let k = 0; k <= n; k++) { pr.push(c); c = c * (n - k) / (k + 1); } const all = sum(pr); let lo = 0, hi = n; while ((tot += pr[lo] / all) < 0.025) lo++; tot = 0; while ((tot += pr[hi] / all) < 0.025) hi--; return [lo, hi]; }

  root.Calc = { D, P, LG, DYN, POS, byId, mine, pdf, cdf, inv, logSf, sum, mean, Z20, twenty, past, BAR, coin, pile, swarm, week, r1, short, last, nick, seat, fits, FLEX, locked, plays, current, slots, odds, sundays, swap, beats, duel, cover, calls, allCalls, worth, advised, grouped, flexMoves, standIn, holes, ruleOut, firm, exposure, stress, wins, seasons, need, HOLD, bench, bookValue, holdings, fading,
    LATER, keep2, like, later, T, PICK, CURVE, LUCK, pickPrice, worthOf, UNIT, PRICE_SD, sdPrice, sdPoints, give, get, deal, mix, clear, stern, judge, verdict, flip, turn, prices, meets, limit, DR, PR, ME, lasts, goes, WEIGHT, fill, leftover, choose, waiting, wilson, coinRange };
})(typeof window === 'undefined' ? globalThis : window);
