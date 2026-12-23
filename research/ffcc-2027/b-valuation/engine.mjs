// Valuation engine: four quantities, never added together.
//   market      what the asset trades for today (consensus price, market points)
//   production  fantasy points it should score for the rest of this season (league scoring, team-independent)
//   utility     what it changes for ONE team this season: lineup points, wins, playoff and title odds, forced cuts
//   longTerm    what is left after this season: expected price in 12 and 24 months, points above replacement in years 2+
// Plain ES module, no dependencies, no file access (pass the JSON parameters in; Node helper: params.mjs).
import { startingSlots, activeRosterLimit, isSuperflex, leaguePpg, SLOT_ELIGIBILITY } from '../shared/js/league.mjs';
import { rng, hashSeed, normal, shuffle } from '../shared/js/prng.mjs';

const sum = (a) => a.reduce((x, y) => x + y, 0);
const clampAge = (table, age) => { const k = Object.keys(table).map(Number); return table[Math.max(k[0], Math.min(k[k.length - 1], Math.floor(age ?? 26)))]; };
const pdf = (z) => Math.exp(-z * z / 2) / 2.5066282746310002;
export function cdf(z) { // Abramowitz-Stegun 26.2.17, error < 1e-7
  const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = pdf(z) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}
const expectedExcess = (mean, bar, sd) => { const z = (mean - bar) / sd; return (mean - bar) * cdf(z) + sd * pdf(z); }; // E[max(0, X - bar)]

// ---------------------------------------------------------------- expected optimal lineup, exactly
// Which line-ups are legal only depends on how many players of each kind are in it (Hall's condition), so the expected
// optimal lineup under random availability is a small dynamic programme: walk the players from best to worst and track
// the probability of every legal composition. No simulation noise, any mix of flex slots.
export function lineupModel(slots, kinds = [['QB'], ['RB'], ['WR'], ['TE'], ['K'], ['DEF']]) {
  const bits = (m) => { let n = 0; for (; m; m &= m - 1) n++; return n; };
  const maskOf = (positions) => slots.reduce((m, s, i) => (positions.some((p) => (SLOT_ELIGIBILITY[s] || [s]).includes(p)) ? m | (1 << i) : m), 0);
  const parts = []; // players who share a slot belong to one component; components are independent of each other
  for (const m of new Set(kinds.map(maskOf))) {
    if (!m) continue;
    const hit = parts.filter((g) => g.some((x) => x & m)); for (const h of hit) parts.splice(parts.indexOf(h), 1);
    parts.push([m, ...hit.flat()]);
  }
  const groups = parts.map((masks) => {
    const cap = masks.map(bits), step = []; const size = cap.reduce((a, c, i) => { step[i] = a; return a * (c + 1); }, 1), count = (s, i) => Math.floor(s / step[i]) % (cap[i] + 1), legal = new Uint8Array(size);
    for (let s = 0; s < size; s++) {
      legal[s] = 1;
      for (let sub = 1; sub < 1 << masks.length && legal[s]; sub++) { // Hall: every subset of kinds needs enough slots
        let need = 0, have = 0; masks.forEach((m, i) => { if (sub >> i & 1) { need += count(s, i); have |= m; } });
        if (need > bits(have)) legal[s] = 0;
      }
    }
    const next = new Int32Array(size * masks.length).fill(-1);
    for (let s = 0; s < size; s++) for (let i = 0; i < masks.length; i++) if (legal[s] && count(s, i) < cap[i] && legal[s + step[i]]) next[s * masks.length + i] = s + step[i];
    return { masks, next, size, p: new Float64Array(size), a: new Float64Array(size), b: new Float64Array(size) };
  });
  const place = (positions) => { const m = maskOf(positions); for (let g = 0; g < groups.length; g++) { const k = groups[g].masks.indexOf(m); if (k >= 0) return { g, k }; } return { g: -1, k: -1 }; };
  // entries: [{ g, k (from place), v, avail, sd, ssd }] sorted by v, best first. off: bye week to skip. start[] receives each entry's chance of starting.
  function moments(entries, off = -1, start = null) {
    let mean = 0, varAvail = 0, noise = 0, persist = 0;
    for (let gi = 0; gi < groups.length; gi++) {
      const { next, size, masks, p, a, b } = groups[gi], K = masks.length; p.fill(0); a.fill(0); b.fill(0); p[0] = 1; let top = 0;
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i]; if (e.g !== gi || e.bye === off || !(e.avail > 0)) continue;
        let started = 0, reach = top; const av = e.avail, v = e.v;
        for (let s = top; s >= 0; s--) {
          const ps = p[s]; if (ps < 1e-10) continue;
          const to = next[s * K + e.k]; if (to < 0) continue;
          const q = ps * av, as = a[s], bs = b[s]; started += q; if (to > reach) reach = to;
          p[to] += q; a[to] += av * as + v * q; b[to] += av * (bs + 2 * v * as) + v * v * q;
          p[s] = ps - q; a[s] = as * (1 - av); b[s] = bs * (1 - av);
        }
        top = Math.min(size - 1, reach); noise += started * e.sd * e.sd; persist += (started * e.ssd) ** 2; if (start) start[i] = started;
      }
      let m1 = 0, m2 = 0; for (let s = 0; s <= top; s++) { m1 += a[s]; m2 += b[s]; }
      mean += m1; varAvail += Math.max(0, m2 - m1 * m1);
    }
    return { mean, sdWeek: Math.sqrt(varAvail + noise), sdSeason: Math.sqrt(persist) };
  }
  return { place, moments };
}

// ---------------------------------------------------------------- season odds from weekly team means
export function roundRobin(n, weeks, r) { // random opponents, everyone plays once a week
  const out = []; let order = shuffle(r, [...Array(n).keys()]);
  for (let w = 0; w < weeks; w++) {
    const k = w % (n - 1); if (w && k === 0) order = shuffle(r, order);
    const c = [order[0], ...order.slice(1).slice(k), ...order.slice(1, 1 + k)], opp = new Int16Array(n);
    for (let i = 0; i < n / 2; i++) { opp[c[i]] = c[n - 1 - i]; opp[c[n - 1 - i]] = c[i]; }
    out.push(opp);
  }
  return out;
}

// Team-level season simulator with common random numbers: the same luck is replayed before and after a move.
export function seasonSimulator({ league, nTeams, week = 1, sims = 1500, seed = 1, records = null, schedule = null }) {
  const start = Number(league.settings.playoff_week_start) || 15, P = Math.min(nTeams, Number(league.settings.playoff_teams) || 6), rounds = Math.ceil(Math.log2(P));
  const reg = Math.max(0, start - week), W = reg + rounds, median = !!league.settings.league_average_match, r = rng(hashSeed('season', seed));
  const zw = new Float32Array(sims * nTeams * W), zs = new Float32Array(sims * nTeams);
  for (let i = 0; i < zw.length; i++) zw[i] = normal(r); for (let i = 0; i < zs.length; i++) zs[i] = normal(r);
  const plans = schedule ? [schedule] : Array.from({ length: 24 }, () => roundRobin(nTeams, reg, r));
  const pts = new Float64Array(nTeams), wins = new Float64Array(nTeams), wk = new Float64Array(nTeams), order = [...Array(nTeams).keys()];
  // stats[t] = { mean: [W], sdWeek: [W], sdSeason: [W] }
  const run = (stats) => {
    const out = stats.map(() => ({ wins: 0, playoffs: 0, title: 0 }));
    for (let s = 0; s < sims; s++) {
      const plan = plans[s % plans.length]; for (let t = 0; t < nTeams; t++) { wins[t] = records ? records[t] : 0; pts[t] = 0; }
      const score = (t, w) => { const q = stats[t]; return q.mean[w] + q.sdSeason[w] * zs[s * nTeams + t] + q.sdWeek[w] * zw[(s * nTeams + t) * W + w]; };
      for (let w = 0; w < reg; w++) {
        for (let t = 0; t < nTeams; t++) { wk[t] = score(t, w); pts[t] += wk[t]; }
        const opp = plan[w]; for (let t = 0; t < nTeams; t++) if (wk[t] > wk[opp[t]]) wins[t]++;
        if (median) { const m = Float64Array.from(wk).sort()[nTeams / 2 | 0]; for (let t = 0; t < nTeams; t++) if (wk[t] >= m) wins[t]++; }
      }
      order.sort((x, y) => wins[y] - wins[x] || pts[y] - pts[x]);
      for (let t = 0; t < nTeams; t++) out[t].wins += wins[t];
      let alive = order.slice(0, P); for (const t of alive) out[t].playoffs++;
      const full = 1 << rounds; let bracket = seedOrder(full).map((i) => (i < P ? alive[i] : -1)); // -1 = bye
      for (let k = 0, w = reg; k < rounds; k++, w++) { const nx = []; for (let i = 0; i < bracket.length; i += 2) { const a = bracket[i], b = bracket[i + 1]; nx.push(a < 0 ? b : b < 0 ? a : score(a, w) >= score(b, w) ? a : b); } bracket = nx; }
      out[bracket[0]].title++;
    }
    return out.map((o) => ({ wins: o.wins / sims, playoffs: o.playoffs / sims, title: o.title / sims }));
  };
  return { run, weeks: W, reg, start };
}
const seedOrder = (n) => { let a = [0]; while (a.length < n) { const m = a.length * 2; a = a.flatMap((x) => [x, m - 1 - x]); } return a; }; // 1 v 8, 4 v 5, 2 v 7, 3 v 6

// ---------------------------------------------------------------- picks: default plug-in for shared/params/picks.json
// Unknown future slots are handled as a distribution: near drafts follow the original owner's strength, far ones are uniform.
// price12/price24 are PRICES, like a player's: a pick used now grows as recent rookie classes did, a later pick only comes one year closer.
// `expected` is something else (what the slot returned including points, in veteran price units) and is passed through under its own name.
export function picksFromParams(params, { league, teams, season, discount = params.discount?.perYear ?? 0.85 }) {
  const fmt = isSuperflex(league) ? 'superflex' : 'oneQb', table = params[fmt], n = teams.length, rank = [...teams].sort((a, b) => (a.strength ?? 0) - (b.strength ?? 0)).map((t) => t.rosterId);
  const recent = Object.entries(params.premium?.[fmt]?.decemberValueOverPriceByClass ?? {}).sort(([a], [b]) => b - a).slice(0, 3).map(([, v]) => v), growth = recent.length ? sum(recent) / recent.length : 1;
  return (pick) => {
    const years = Math.max(0, pick.season - season), mid = rank.indexOf(pick.origRosterId) + 1, sd = years === 0 ? 2.5 : years === 1 ? 4.5 : Infinity;
    const w = Array.from({ length: n }, (_, i) => (pick.slot ? +(pick.slot === i + 1) : sd === Infinity || !mid ? 1 : Math.exp(-0.5 * ((i + 1 - mid) / sd) ** 2))), W = sum(w);
    const at = (i) => table[Math.min(table.length - 1, (pick.round - 1) * n + i)], E = (f) => w.reduce((s, x, i) => s + x * f(at(i)), 0) / W, d = discount ** years;
    const ev = E((x) => x.expectedValue), price = E((x) => x.consensusAtDraft) * d, later = E((x) => x.value2y ?? 1) / E((x) => x.value1y ?? 1), step = [growth, later], price12 = price * (years ? 1 / discount : step[0]), price24 = price12 * (years > 1 ? 1 / discount : years ? step[0] : step[1]);
    return { price, price12, price24, expected: ev * d, sd: Math.sqrt(E((x) => x.sd ** 2 + (x.expectedValue - ev) ** 2)) * d, years };
  };
}

// ---------------------------------------------------------------- the engine
export function createEngine({ league, universe, teams, freeAgents = [], aging, pickValue = null, week = 1, seed = 1, sims = 1500, discount = 0.85, horizon = 5, schedule = null, useRecords = week > 1 }) {
  const byId = universe.byId ?? new Map(universe.players.map((p) => [p.id, p])), slots = startingSlots(league), limit = activeRosterLimit(league), dynasty = league.type === 'dynasty', fmt = isSuperflex(league) ? 'superflex' : 'oneQb';
  const kindSets = [...new Set(universe.players.map((p) => (p.positions ?? [p.pos]).join()))].map((s) => s.split(',')), model = lineupModel(slots, kindSets), index = new Map(teams.map((t, i) => [t.rosterId, i]));
  const sim = seasonSimulator({ league, nTeams: teams.length, week, sims, seed, schedule, records: useRecords ? teams.map((t) => t.record?.wins ?? 0) : null });
  const price = (p) => p.market?.[fmt] ?? 0, ppg = new Map(), points = (p) => { let v = ppg.get(p.id); if (v === undefined) ppg.set(p.id, v = leaguePpg(p, league)); return v; };
  const entries = new Map(universe.players.map((p) => [p.id, { id: p.id, ...model.place(p.positions ?? [p.pos]), v: points(p), avail: p.pActive ?? 1, sd: p.sdWeek ?? 7, ssd: p.seasonSd ?? 0, bye: p.bye }]));
  const free = freeAgents.map((id) => byId.get(id)).filter((p) => p && slots.some((s) => (SLOT_ELIGIBILITY[s] || [s]).includes(p.pos)));
  const kinds = [...new Set(slots.flatMap((s) => SLOT_ELIGIBILITY[s] || [s]))];
  // A slot nobody on the roster can fill is streamed from waivers: the third-best free agent, because others want the best two.
  const wire = kinds.flatMap((pos) => { const v = free.filter((p) => p.pos === pos).map(points).sort((a, b) => b - a)[2] ?? 0, e = { id: `wire-${pos}`, ...model.place([pos]), v, avail: 1, sd: 6, ssd: 0 }; return v > 0 ? slots.filter((s) => (SLOT_ELIGIBILITY[s] || [s]).includes(pos)).map(() => e) : []; });
  const replacement = replacementLevels();

  // Replacement: fill the whole league's slots with the best players, each supplying only the share of weeks he is available.
  function replacementLevels() {
    const pool = universe.players.filter((p) => kinds.includes(p.pos)).sort((a, b) => points(b) - points(a)), need = slots.map((s) => ({ ok: SLOT_ELIGIBILITY[s] || [s], left: teams.length })).sort((a, b) => a.ok.length - b.ok.length), out = {};
    for (const p of pool) {
      let a = (p.pActive ?? 1) * (p.bye ? 13 / 14 : 1);
      for (const s of need) if (a > 0 && s.left > 0 && s.ok.includes(p.pos)) { const u = Math.min(a, s.left); s.left -= u; a -= u; }
      if (a > 0 && out[p.pos] === undefined) out[p.pos] = points(p);
    }
    return out;
  }

  // Weekly means and spreads for a roster; weeks without a bye on the roster are computed once.
  const sorted = (ids) => ids.map((id) => entries.get(id)).concat(wire).sort((a, b) => b.v - a.v);
  function weekly(ids) {
    const all = sorted(ids), byes = new Set(all.map((e) => e.bye)), full = model.moments(all), out = { mean: [], sdWeek: [], sdSeason: [] };
    for (let k = 0; k < sim.weeks; k++) { const w = k < sim.reg ? week + k : sim.start + k - sim.reg, m = byes.has(w) ? model.moments(all, w) : full; out.mean.push(m.mean); out.sdWeek.push(m.sdWeek); out.sdSeason.push(m.sdSeason); }
    return out;
  }
  const playable = (t) => t.players.filter((id) => !t.taxi.includes(id) && !t.reserve.includes(id));
  const base = teams.map((t) => weekly(playable(t))); let odds0 = null; const baseline = () => (odds0 ??= sim.run(base));
  const avgLineup = (s) => sum(s.mean.slice(0, Math.max(1, sim.reg))) / Math.max(1, sim.reg);

  // Title odds per extra lineup point, one number per team: makes "linear" evaluations almost free.
  const slope = new Map();
  function leverage(i) {
    if (!slope.has(i)) { const up = (d) => sim.run(base.map((s, j) => (j === i ? { ...s, mean: s.mean.map((x) => x + d) } : s)))[i], a = up(4), b = up(-4); slope.set(i, { wins: (a.wins - b.wins) / 8, playoffs: (a.playoffs - b.playoffs) / 8, title: (a.title - b.title) / 8 }); }
    return slope.get(i);
  }

  // Legal roster after a move: over the limit -> cut, spots opened by the move -> best free agent.
  const keepScore = (p) => (dynasty ? price(p) : points(p) * 100), quick = (ids) => model.moments(sorted(ids)).mean, POINT = 1000; // market points per weekly lineup point, only used to choose cuts
  function rosterAfter(rosterId, { add = [], drop = [] }) {
    const t = teams[index.get(rosterId)], gone = new Set(drop), before = playable(t).length, cuts = [], pickups = []; let ids = playable(t).filter((id) => !gone.has(id)).concat(add);
    while (ids.length > limit) { // among the five least valuable players drop the one whose price plus lineup loss is smallest
      const full = quick(ids), low = ids.map((id) => byId.get(id)).sort((a, b) => keepScore(a) - keepScore(b)).slice(0, 5).map((p) => { const rest = ids.filter((id) => id !== p.id); return { id: p.id, rest, cost: keepScore(p) + POINT * (full - quick(rest)) }; });
      const c = low.reduce((x, y) => (y.cost < x.cost ? y : x)); cuts.push(c.id); ids = c.rest;
    }
    while (ids.length < Math.min(limit, before)) { // the best free agent at each position competes for the open spot
      const c = kinds.map((pos) => free.filter((p) => p.pos === pos && !ids.includes(p.id)).sort((a, b) => points(b) - points(a) || keepScore(b) - keepScore(a))[0]).filter(Boolean).map((p) => ({ id: p.id, gain: quick(ids.concat(p.id)) + 1e-4 * keepScore(p) }));
      if (!c.length) break; const best = c.reduce((x, y) => (y.gain > x.gain ? y : x)); ids = ids.concat(best.id); pickups.push(best.id);
    }
    return { ids, cuts, pickups };
  }

  // Quantity 3. moves: { rosterId: { add, drop } }. Returns one result per team involved.
  function utility(moves, { method = 'season' } = {}) {
    const stats = base.slice(), info = {};
    for (const [id, m] of Object.entries(moves)) { const i = index.get(Number(id)) ?? index.get(id), a = rosterAfter(teams[i].rosterId, m); stats[i] = weekly(a.ids); info[teams[i].rosterId] = { i, ...a }; }
    const now = method === 'season' ? sim.run(stats) : null;
    return Object.fromEntries(Object.entries(info).map(([id, { i, cuts, pickups }]) => {
      const lineup = avgLineup(stats[i]) - avgLineup(base[i]), g = method === 'season' ? null : leverage(i), d = (k) => (now ? now[i][k] - baseline()[i][k] : g[k] * lineup);
      return [id, { lineupPerWeek: lineup, wins: d('wins'), playoffs: d('playoffs'), title: d('title'), titleNow: baseline()[i].title, cuts, pickups }];
    }));
  }

  // Quantities 1, 2 and 4 for one asset. They do not depend on the team.
  const isPick = (a) => typeof a === 'object' && a.round !== undefined;
  function parts(a) {
    if (isPick(a)) { const v = pickValue ? pickValue(a) : { price: 0 }; return { market: v.price, production: { ppg: 0, points: 0, aboveReplacement: 0 }, longTerm: { price12: v.price12 ?? v.price, price24: v.price24 ?? v.price12 ?? v.price, expected: v.expected ?? null, sd: v.sd ?? null, futureAboveReplacement: null } }; }
    const p = byId.get(typeof a === 'object' ? a.id : a), v = points(p), avail = p.pActive ?? 1, games = sim.weeks - (p.bye >= week && p.bye < sim.start ? 1 : 0), bar = replacement[p.pos] ?? 0, cur = aging?.pos?.[p.pos];
    const production = { ppg: v, points: v * avail * games, aboveReplacement: Math.max(0, v - bar) * avail * games, replacementPpg: bar };
    if (!cur || !dynasty) return { market: price(p), production, longTerm: { price12: dynasty ? price(p) : 0, price24: dynasty ? price(p) : 0, sd: null, futureAboveReplacement: 0 } };
    const keep = cur.valueRetentionMean ?? cur.valueRetention, k1 = clampAge(keep, p.age), k2 = k1 * clampAge(keep, p.age + 1); let mult = 1, live = 1, future = 0;
    for (let h = 1; h < horizon; h++) { // years 2..horizon: aged points, chance of still playing, and never worse than a free replacement
      mult *= clampAge(cur.production, p.age + h - 1); live *= clampAge(cur.plays ?? cur.survival, p.age + h - 1);
      future += discount ** h * live * avail * 15 * expectedExcess(v * mult, bar, (p.seasonSd ?? 3) * Math.sqrt(1 + 0.35 * h));
    }
    return { market: price(p), production, longTerm: { price12: price(p) * k1, price24: price(p) * k2, sd: null, futureAboveReplacement: future } };
  }
  const total = (list) => {
    const q = list.map(parts), add = (f) => sum(q.map(f));
    return { market: { value: add((x) => x.market) }, production: { points: add((x) => x.production.points), aboveReplacement: add((x) => x.production.aboveReplacement), ...(list.length === 1 ? { ppg: q[0].production.ppg, replacementPpg: q[0].production.replacementPpg } : {}) },
      longTerm: { price12: add((x) => x.longTerm.price12), price24: add((x) => x.longTerm.price24), futureAboveReplacement: add((x) => x.longTerm.futureAboveReplacement ?? 0) } };
  };
  const asList = (a) => (Array.isArray(a) ? a : [a]), playersOf = (l) => l.filter((a) => !isPick(a)).map((a) => (typeof a === 'object' ? a.id : a));

  // One asset or a package, seen from one team. Owned players are valued by what losing them would cost.
  function evaluate(assets, rosterId, opts) {
    const list = asList(assets), ids = playersOf(list), t = teams[index.get(rosterId)], own = ids.filter((id) => t.players.includes(id)), add = ids.filter((id) => !t.players.includes(id));
    if (own.length && add.length) throw new Error('mix of owned and new players: use trade()');
    const u = utility({ [rosterId]: { add, drop: own } }, opts)[rosterId], sign = own.length ? -1 : 1;
    return { ...total(list), utility: { ...u, lineupPerWeek: sign * u.lineupPerWeek, wins: sign * u.wins, playoffs: sign * u.playoffs, title: sign * u.title, owned: own.length > 0 } };
  }
  // Both sides of a trade, same shape as evaluate(). Every net is received - given - forced cuts + free-agent pickups.
  function trade({ a, b, aGives = [], bGives = [] }, opts) {
    const u = utility({ [a]: { add: playersOf(bGives), drop: playersOf(aGives) }, [b]: { add: playersOf(aGives), drop: playersOf(bGives) } }, opts), side = (id, get, give) => {
      const [g, l, c, f] = [get, give, u[id].cuts, u[id].pickups].map(total), net = (q) => Object.fromEntries(['value', 'points', 'aboveReplacement', 'price12', 'price24', 'futureAboveReplacement'].filter((k) => k in g[q]).map((k) => [k, g[q][k] - l[q][k] - c[q][k] + f[q][k]]));
      return { market: net('market'), production: net('production'), longTerm: net('longTerm'), utility: u[id] };
    };
    return { [a]: side(a, bGives, aGives), [b]: side(b, aGives, bGives) };
  }
  // parts(asset) = quantities 1, 2 and 4 of one asset without any team. entry, wire and playable are the exact line-up inputs, so a search can screen moves without copying the rules above.
  return { evaluate, trade, utility, parts, rosterAfter, replacement, wire, entry: (id) => entries.get(id), playable: (id) => playable(teams[index.get(id)]), baseline: () => Object.fromEntries(baseline().map((o, i) => [teams[i].rosterId, { ...o, lineup: avgLineup(base[i]) }])), leverage: (id) => leverage(index.get(id)), weekly, model, sim };
}
