// The Desk: derived numbers, in one place. Pure functions over window.FFCC, no DOM.
// Best lineup, moves and win chances come from the shared FFCC_BRAIN; this file only prepares its input and turns its answers into dots.
// Centres come from the synthetic sample. Spreads marked REAL were measured on public NFL data and only shape the dots.
(function (root) {
  const D = root.FFCC, P = D.players, LG = D.leagues, byId = Object.fromEntries(LG.map((l) => [l.id, l])), REAL = root.DESK_LATER;
  const sum = (a) => a.reduce((x, y) => x + y, 0), mean = (a) => sum(a) / a.length, r1 = (x) => Math.round(x * 10) / 10, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), num = Number.isFinite;

  /* ---------- missing is not zero: settled once, before anybody counts ---------- */
  // Only the injury status and the news say "out". A man without a projection is counted at his season average, says so, and keeps his seat.
  const cannot = (r, out = []) => r.status === 'Out' || r.status === 'Bye' || out.includes(r.id);
  for (const l of LG) {
    const usual = (pos, k, or) => { const a = l.roster.filter((r) => num(r[k]) && r[k] > 0 && P[r.id].pos === pos).map((r) => r[k]); return a.length ? mean(a) : or; };
    for (const r of l.roster) {
      const pos = P[r.id].pos;
      if (cannot(r)) { Object.assign(r, { proj: 0, floor: 0, ceil: 0, sd: 0, plays: 0 }); continue; }
      if (!num(r.plays)) r.plays = r.status === 'Questionable' ? 0.76 : 1;
      if (!num(r.proj)) { r.noProj = true; r.proj = num(P[r.id].ppg) ? P[r.id].ppg : usual(pos, 'proj', 8); }
      if (!num(r.sd)) r.sd = usual(pos, 'sd', 6);
      if (!num(r.floor) || !num(r.ceil)) { r.floor = Math.max(0, r1(r.proj - r.sd)); r.ceil = r1(r.proj + 1.1 * r.sd); }
    }
  }
  const B = root.FFCC_BRAIN.make(D), man = B.man, slots = (l) => l.matchup.current.starters.map((s) => s.slot), now = (l) => B.seats(l.matchup.current.starters);

  /* ---------- small maths ---------- */
  const cdf = root.FFCC_BRAIN.cdf;
  const inv = (p) => { // Acklam's inverse normal
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 0.97575) return -inv(1 - p);
    const q = p - 0.5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  };
  // log of the upper tail. From 2.5 on a continued fraction, so ratios of tiny chances stay right.
  const logSf = (z) => { if (z < 2.5) return Math.log(1 - cdf(z)); let f = z; for (let k = 24; k > 0; k--) f = z + k / f; return -z * z / 2 - Math.log(2.5066282746 * f); };
  const memo = (f, key = String) => { const m = new Map(); return (...a) => { const k = key(...a); if (!m.has(k)) m.set(k, f(...a)); return m.get(k); }; };

  /* ---------- the twenty: every exhibit is twenty equally likely outcomes against one line ---------- */
  const Z20 = Array.from({ length: 20 }, (_, i) => inv((i + 0.5) / 20)), quant = (vals, n) => { const s = Float64Array.from(vals).sort(); return Array.from({ length: n }, (_, i) => s[Math.floor((i + 0.5) / n * s.length)]); };
  const twenty = (vals) => quant(vals, 20), past = (vals, line = 0) => vals.filter((v) => v > line).length;
  const BAR = 14, EVEN = 9, FAV = 12;                        // house rules: advise from 14 of 20, 9 to 13 is too close to call, "favored" only from 12 of 20
  const SMALL = 2;                                           // under two points a week nothing is called better or worse
  // One player's week: skewed like the sample's floor and ceiling (gamma, Wilson-Hilferty)
  const week = (m, sd, z) => { if (m <= 0) return 0; const k = (m / sd) ** 2, t = 1 - 1 / (9 * k) + z / (3 * Math.sqrt(k)); return Math.max(0, m * t * t * t); };
  // Twenty weeks of one man. A questionable one sits out as many of them as such men do.
  const week20 = (r) => { const sit = Math.round(20 * (1 - r.plays)), n = 20 - sit; return [...Array(sit).fill(0), ...Array.from({ length: n }, (_, i) => week(r.proj, r.sd, inv((i + 0.5) / n)))]; };
  // Stack values into columns `bin` wide, counted from the line, so nothing sits on it
  function pile(vals, bin, line = 0) { const h = {}; return vals.map((v) => { const c = Math.floor((v - line) / bin), y = (h[c] = (h[c] || 0) + 1) - 1; return { x: line + (c + 0.5) * bin, y }; }); }
  // Beeswarm: keep x, step off the axis when two marks would touch. xs in pixels, returns the row of each mark: 0, 1, -1, 2, -2 ...
  function swarm(xs, gap, rows = 3) {
    const order = xs.map((x, i) => i).sort((a, b) => xs[a] - xs[b]), end = Array(rows).fill(-1e9), out = Array(xs.length);
    for (const i of order) { let k = end.findIndex((e) => xs[i] - e >= gap - 1e-9); if (k < 0) k = end.indexOf(Math.min(...end)); end[k] = xs[i]; out[i] = k ? (k % 2 ? 1 : -1) * Math.ceil(k / 2) : 0; }
    return out;
  }

  /* ---------- names ---------- */
  const words = Object.fromEntries(LG.map((l) => [l.id, l.name.replace(/^the /i, '').split(' ')]));
  // The first word of a league's name, more words if two leagues share it
  const label = Object.fromEntries(LG.map((l) => { const w = words[l.id]; let k = 1; while (k < w.length && LG.some((o) => o !== l && words[o.id].slice(0, k).join(' ') === w.slice(0, k).join(' '))) k++; return [l.id, w.slice(0, k).join(' ')]; }));
  const short = (l) => label[typeof l === 'string' ? l : l.id];
  const last = (id) => (P[id].pos === 'DEF' ? P[id].name : P[id].name.slice(P[id].name.indexOf(' ') + 1));
  const nick = (id, l) => (l && l.roster.some((r) => r.id !== id && last(r.id) === last(id)) ? `${P[id].name[0]}. ${last(id)}` : last(id)); // with an initial when a team-mate shares it

  /* ---------- a lineup against its opponent, all of it asked from the shared brain ---------- */
  // While somebody who can't play is in the lineup, nobody has looked after it: his spot scores zero (replace: false).
  const ask = (l, line, out) => B.chance(l, line, { out, replace: !line.some((id) => id && cannot(man(l, id), out)) });
  const chance = memo(ask, (l, line, out = []) => `${l.id}|${line}|${out}`);
  // Sundays won, of twenty. The gain is rounded once, itself, so two rounded counts never make it look larger than it is.
  const count = (l, line, out = []) => { const a = chance(l, now(l), []).win; return clamp(Math.round(a / 5) + Math.round((chance(l, line, out).win - a) / 5), 0, 20); };
  const stand = (n) => (n >= FAV ? 'favored' : n >= EVEN ? 'even' : 'behind');
  // Twenty equally likely margins with exactly that many past the line
  const sundays = (l, line, out = []) => {
    const n = count(l, line, out), w = clamp(clamp(chance(l, line, out).win / 100, (n - 0.49) / 20, (n + 0.49) / 20), 0.005, 0.995), v = sum(line.map((id) => { const r = id && man(l, id); return r && !r.played && !cannot(r, out) ? r.sd ** 2 : 0; }));
    return Z20.map((z) => (z + inv(w)) * Math.sqrt(v + l.matchup.oppSd ** 2));
  };
  // The same count if every projection ran `by` points hot or cold
  function firm(l, line, out = [], by = 5) { const M = l.matchup, e = M.oppExpected, w = chance(l, line, out).win, n = count(l, line, out); return [by, -by].map((d) => { M.oppExpected = e + d; const c = ask(l, line, out).win; M.oppExpected = e; return clamp(n + Math.round((c - w) / 5), 0, 20); }); }
  // Best lineup. Men without a projection stay where they are: a starter keeps his seat, a bench man is not advised in.
  function best(l, line = now(l), out = []) {
    const shy = l.roster.filter((r) => r.noProj), was = shy.map((r) => r.proj); shy.forEach((r) => { r.proj = line.includes(r.id) ? 999 : 0; });
    const b = B.best(l, { out, from: line }); shy.forEach((r, i) => { r.proj = was[i]; }); return b || line;
  }
  const put = (l, line, start, sit) => B.seat(l, line, [...line.filter((id) => id && id !== sit), start]) || line; // one man for another, everybody else moved as little as possible
  const arrange = (l, from, men) => B.seat(l, from, men.filter(Boolean)) || from;
  // The single changes between a lineup and the best one, with their points and chance
  const calls = memo((l, line, out = []) => B.changes(l, line, best(l, line, out), { out }).map((c) => ({ ...c, league: l.id, key: `${l.id}:${c.start}`, a: man(l, c.start), b: c.sit ? man(l, c.sit) : null, small: c.points < SMALL || c.win < 0 })), (l, line, out = []) => `${l.id}|${line}|${out}`);
  // Who comes in for somebody who can't play: the best man still to start who fits, as FFCC_BRAIN.chance does it
  function standIn(l, line, id, out = []) {
    const g = man(l, id), rest = line.filter((x) => x && x !== id), free = l.roster.filter((r) => !line.includes(r.id) && !r.taxi && !r.played && !cannot(r, out) && r.proj > 0 && r.order >= g.order).sort((x, y) => y.proj * y.plays - x.proj * x.plays);
    for (const r of free) { const s = B.seat(l, line.map((x) => (x === id ? null : x)), [...rest, r.id]); if (s) return { l, id, man: r, line: s }; }
    return { l, id, man: null, line };
  }
  // A row ticked on the list: what Sleeper does when you put `in` at a spot. A starter from another spot trades places with the man there.
  const done = (l, line, m) => { const a = line.slice(), was = a[m.at], j = a.indexOf(m.in); a[m.at] = m.in; if (j >= 0 && j !== m.at) a[j] = was && B.fits(slots(l)[j], was) ? was : null; return a; };
  // Twenty equally likely Sundays between two men: by how much a outscores b. If a sits and b can still come in, nothing is lost.
  const duel = memo((a, b) => {
    const v = [], add = (w, f) => { for (let i = 0; w > 0 && i < 40; i++) v.push([f(inv((i + 0.5) / 40)), w / 40]); }, pb = b ? b.plays : 0, mid = b ? b.proj : 0, sd = b ? b.sd : 0, late = !b || b.order >= a.order;
    add(a.plays * pb, (z) => a.proj - mid + z * Math.hypot(a.sd, sd)); add(a.plays * (1 - pb), (z) => Math.max(0.5, a.proj + z * a.sd)); add(1 - a.plays, (z) => (late ? -0.5 : Math.min(-0.5, -mid - z * sd)));
    v.sort((x, y) => x[0] - y[0]); let k = 0, c = v[0][1]; return Z20.map((_, i) => { while (c < (i + 0.5) / 20 && k < v.length - 1) c += v[++k][1]; return v[k][0]; });
  }, (a, b) => `${a.id}|${a.proj}|${a.plays}|${b && b.id}|${b && b.proj}`);
  // One decision per player: the same man on two benches is one call, not two
  const grouped = (list) => Object.values(list.reduce((m, c) => { (m[c.start] ||= []).push(c); return m; }, {})).sort((a, b) => sum(b.map((c) => c.win)) - sum(a.map((c) => c.win)));
  // Same starters, later kickoffs moved into the flexible slots. Costs no points, keeps a change possible for longer.
  function flexMoves(l, line0) {
    let line = line0.slice(); const sl = slots(l), moves = [], wide = (s) => s.includes('FLEX'), at = (i) => { const r = line[i] && man(l, line[i]); return r && !r.played ? r : null; };
    for (let guard = 0; guard < 6; guard++) {
      let b = null;
      sl.forEach((f, i) => { const low = wide(f) && at(i); if (low) sl.forEach((p, j) => { const up = !wide(p) && at(j); if (up && up.order > low.order && B.fits(p, low.id) && B.fits(f, up.id) && (!b || up.order - low.order > b.gain)) b = { gain: up.order - low.order, i, j, up, low }; }); });
      if (!b) break; line = line.map((x, k) => (k === b.i ? b.up.id : k === b.j ? b.low.id : x)); moves.push(b);
    }
    return { moves, line };
  }

  /* ---------- exposure: who plays in more than one of your games ---------- */
  function exposure(lineOf) {
    const rows = {}, add = (id, l, how, v) => { const r = (rows[id] ||= { id, marks: {}, games: 0, swing: 0 }); if (r.marks[l.id]) return; r.marks[l.id] = how; if (how !== 'bench') { r.games++; r.swing += (how === 'for' ? 1 : -1) * ((v.ceil - v.floor) || 0); } };
    for (const l of LG) { for (const id of lineOf(l)) if (id) add(id, l, 'for', man(l, id)); for (const o of l.matchup.oppStarters) add(o.id, l, 'against', o); }
    for (const l of LG) for (const r of l.roster) if (rows[r.id]) add(r.id, l, 'bench', r);
    return Object.values(rows).filter((r) => Object.keys(r.marks).length > 1).sort((a, b) => b.games - a.games || Math.abs(b.swing) - Math.abs(a.swing));
  }
  // Twenty seasons from here: titles, playoff trips without one, misses
  const seasons = (l) => { const t = Math.round(l.titlePct / 5), p = Math.max(t, Math.round(l.playoffPct / 5)); return { title: t, playoffs: p - t, miss: 20 - p }; };

  /* ---------- a roster against the line: the average starter on a median team ---------- */
  const POS = ['QB', 'RB', 'WR', 'TE'], need = (l) => ({ QB: slots(l).includes('SUPER_FLEX') ? 2 : 1, RB: 3, WR: 4, TE: 1 }); // as in the sample's depth figures
  const FADE = { QB: 34, RB: 26, WR: 29, TE: 28 };           // REAL: from this age the typical player loses half his price within a year (shared/params/aging.json, valueRetention)
  const fades = (id) => Math.floor(P[id].age) >= (FADE[P[id].pos] || 99);
  const bench = memo((l) => {
    const nd = need(l);
    return POS.map((pos) => {
      const d = l.depth[pos], line = d.leagueMedian / nd[pos], all = l.roster.filter((r) => P[r.id].pos === pos), top = all.filter((r) => !r.taxi).map((r) => P[r.id].ppg || 0).sort((a, b) => b - a).slice(0, nd[pos]);
      const k = d.points / (sum(top) || 1);                  // this league's scoring (tight-end premium), from the sample's own depth figure
      const men = all.map((r) => ({ ...r, pos, age: P[r.id].age, ppg: r1((P[r.id].ppg || 0) * k), over: (P[r.id].ppg || 0) * k - line, old: fades(r.id) })).sort((a, b) => b.over - a.over), start = men.filter((m) => !m.taxi).slice(0, nd[pos]);
      return { pos, need: nd[pos], line, rank: d.rank, of: d.of, men, start, rest: men.filter((m) => !start.includes(m)) };
    });
  }, (l) => l.id);
  const fading = (l) => sum(l.roster.filter((r) => fades(r.id)).map((r) => r.value || 0)) / (l.rosterValue || 1);

  /* ---------- in a year: what happened to real players like these ---------- */
  // REAL: share of his Superflex price a player had left after 12 months, Oct 2020 to Dec 2026 (value-spread.py, later.js). Null where fewer than ten such players exist.
  const like = (id, price = P[id].sf) => { const p = P[id], g = (REAL[p.pos] || []).find(([a, b]) => p.age >= a && p.age < b), x = g && g[2].find(([lo, hi]) => price >= lo && price < hi); return x ? { n: x[2], q: x[3], mid: (x[3][9] + x[3][10]) / 2 } : null; };
  const later = (id, price = P[id].sf) => { const g = like(id, price); return g && g.q.map((x) => x * price); };
  const argue = (price) => (REAL.price.find(([lo, hi]) => price >= lo && price < hi) || REAL.price[REAL.price.length - 1])[2]; // REAL: how far experts disagree, as a share of the price

  /* ---------- the trade: four quantities, never one score ---------- */
  const T = D.trade, LIMIT = T.verdict.limit, WORDS = ['Offer it', 'Too close to call', 'Leave it'], NAMES = { open: 'First ask', target: 'Our offer', other: 'Another way', simple: 'One pick', stop: 'Last offer' };
  const SEASON_SD = { QB: 3.11, RB: 3.21, WR: 2.76, TE: 2.18 }; // REAL: a season projection's miss in points a week (shared/params/base.json)
  const tag = (s) => s.give.map((a) => a.id || a.pick).join('+'), OFFERS = [];
  for (const k of ['open', 'target', 'other', 'simple', 'stop']) { const o = T.steps[k]; if (o && OFFERS.length < 4 && !OFFERS.some((x) => tag(x) === tag(o))) OFFERS.push({ key: k, name: NAMES[k], ...o }); }
  const priceOf = (a) => (a.pick ? a.value : P[a.id].sf || 0), get = P[T.get[0].id], sdPoints = SEASON_SD[get.pos] * Math.SQRT2; // the man you get and the man he replaces
  const inYear = (a) => (a.pick ? Z20.map((z) => a.value * (1 + z * argue(a.value))) : later(a.id) || [priceOf(a)]); // a pick this far off moves as much as experts disagree (ASSUMED)
  const next = memo((o) => { let v = [0]; const add = (list, k) => { v = quant(v.flatMap((x) => list.map((y) => x + k * y)), 60); }; for (const a of o.get) add(inYear(a), 1); for (const a of o.give) add(inYear(a), -1); return v; }, tag);
  // The rows of the exhibit. Points: only the share that really arrives (87 of 100, REAL). Next year: what real players of this age and price kept.
  const deal = memo((o, side) => { const t = o[side], me = side === 'you' ? 1 : -1, sd = Math.sqrt(sum([...o.give, ...o.get].map((a) => (priceOf(a) * argue(priceOf(a))) ** 2))); return { price: Z20.map((z) => t.price + z * sd), points: Z20.map((z) => t.arrives + z * sdPoints), later: twenty(next(o)).map((x) => me * x).sort((a, b) => a - b) }; }, (o, side) => tag(o) + side);
  const futures = (limit, o, points = o.you.arrives, shift = 0) => Z20.flatMap((z) => { const t = limit * (points + z * sdPoints); return next(o).map((f) => t + f + shift); });
  const better = (v) => { let low = 0; for (const x of v) if (x <= 0) low++; let n = 0; for (let i = 0; i < 20; i++) if (Math.floor((i + 0.5) / 20 * v.length) >= low) n++; return n; };
  // Two counts. The strict one decides: arriving points, history's own fading. The kind one takes every promised point and the lab's average for next year.
  const strict = memo((limit, o) => better(futures(limit, o)), (limit, o) => limit + tag(o)), kind = (limit, o) => better(futures(limit, o, o.you.points, o.you.later - mean(next(o))));
  // The shared rule: what a weekly point costs in next year's value, against what you would pay
  const cost = (o) => (o.you.points <= 0 ? Infinity : Math.max(0, -o.you.later / o.you.points)), rule = (limit, o) => (cost(o) <= 0.75 * limit ? 0 : cost(o) <= 1.25 * limit ? 1 : 2);
  // The verdict: the more careful of the shared rule and the strict count
  const judge = (limit, o) => { const n = strict(limit, o), i = Math.max(rule(limit, o), n >= BAR ? 0 : n >= EVEN ? 1 : 2); return { n, i, word: WORDS[i] }; };
  const TOP = 1000, turn = memo((o) => { for (let x = 0; x <= TOP; x += 20) if (!judge(x, o).i) return x; return null; }, tag); // from here on the word is "Offer it"

  /* ---------- draft: the list decides, the dots say how long each prospect lasts ---------- */
  const DR = D.draft, PR = Object.fromEntries(DR.prospects.map((p) => [p.id, p])), ME = (byId[DR.league].standings.find((t) => t.me) || {}).name;
  const lasts = (p, n, c) => (n <= c ? 1 : Math.min(1, Math.exp(logSf((n - 0.5 - p.adp) / p.sd) - logSf((c - 0.5 - p.adp) / p.sd)))); // chance he is still there at pick n, given that he is there at pick c
  // Twenty equally likely drafts from here: the point on the pick scale where he goes. Still there at pick n if it lies past n - 0.5.
  const goes = memo((p, c) => { const s = Math.exp(logSf((c - 0.5 - p.adp) / p.sd)); return Z20.map((_, i) => p.adp + p.sd * -inv(s * (1 - (i + 0.5) / 20))); }, (p, c) => p.id + c);
  const listed = (left) => left.slice().sort((a, b) => a.rank - b.rank);
  // Whom to expect at pick n: the first on the list who is there in at least half the drafts
  const waiting = (left, n, c) => listed(left).map((p) => ({ p, there: past(goes(p, c), n - 0.5) })).filter((x) => x.there >= 10);

  /* ---------- our own record ---------- */
  // The middle 95% of what a fair coin gets right in n tries
  function coinRange(n) { let c = 1, tot = 0; const pr = []; for (let k = 0; k <= n; k++) { pr.push(c); c = c * (n - k) / (k + 1); } const all = sum(pr); let lo = 0, hi = n; while ((tot += pr[lo] / all) < 0.025) lo++; tot = 0; while ((tot += pr[hi] / all) < 0.025) hi--; return [lo, hi]; }

  root.Calc = { D, P, LG, B, byId, man, now, slots, cannot, cdf, inv, logSf, sum, mean, r1, Z20, twenty, past, BAR, EVEN, FAV, SMALL, week, week20, pile, swarm, short, last, nick, chance, count, stand, sundays, firm, best, put, arrange, calls, standIn, done, duel, grouped, flexMoves, exposure, seasons,
    POS, need, FADE, fades, bench, fading, like, later, argue, T, LIMIT, TOP, WORDS, OFFERS, priceOf, sdPoints, next, deal, strict, kind, cost, rule, judge, turn, futures, DR, PR, ME, lasts, goes, listed, waiting, coinRange };
})(typeof window === 'undefined' ? globalThis : window);
