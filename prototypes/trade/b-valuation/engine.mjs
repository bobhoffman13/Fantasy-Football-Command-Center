// Valuation engine: four quantities, never added together.
//   market      what the asset trades for today (consensus price, market points)
//   production  fantasy points it should score for the rest of this season (league scoring, team-independent)
//   utility     what it changes for ONE team this season: lineup points, wins, playoff and title odds, forced cuts
//   longTerm    what is left after this season: expected price in 12 and 24 months, points above replacement in years 2+
// Plain ES module, no dependencies, no file access (pass the JSON parameters in; Node helper: params.mjs).
import { startingSlots, activeRosterLimit, isSuperflex, leaguePpg, leagueKind, winsOf, kindsOf, nextDraftOf, SLOT_ELIGIBILITY } from '../../../test/shared/js/league.mjs';
import { rng, hashSeed, normal, shuffle } from '../../../test/shared/js/prng.mjs';
import { irEligible, taxiEligible, reserveSlots, taxiSlots } from './rules.mjs';

const sum = (a) => a.reduce((x, y) => x + y, 0);
const ageRange = new WeakMap(), clampAge = (table, age) => { // value at this age, ends held constant
  let r = ageRange.get(table); if (!r) { const k = Object.keys(table).map(Number); ageRange.set(table, r = [Math.min(...k), Math.max(...k)]); }
  return table[Math.max(r[0], Math.min(r[1], Math.floor(age ?? 26)))];
};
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
  const plain = new Set(kinds.filter((k) => k.length === 1).map(maskOf));
  const groups = parts.map((found) => {
    // A state says how many starters of each kind there are. Only states that fit into the slots are kept (Hall: every subset of kinds needs enough slots), and
    // all of them can be reached one starter at a time. Players with two positions come last, so a team without any stays in the first few states.
    const masks = [...found].sort((x, y) => plain.has(y) - plain.has(x)), K = masks.length, cap = masks.map(bits), step = []; cap.reduce((a, c, i) => { step[i] = a; return a * (c + 1); }, 1);
    const room = Array.from({ length: 1 << K }, (_, g) => bits(masks.reduce((u, m, i) => (g >> i & 1 ? u | m : u), 0))), fits = (c) => room.every((r, g) => { let n = 0; for (let i = 0; i < K; i++) if (g >> i & 1) n += c[i]; return n <= r; });
    const seen = new Map([[0, masks.map(() => 0)]]); // a Map also visits what is added on the way
    for (const [s, c] of seen) for (let i = 0; i < K; i++) if (c[i] < cap[i] && !seen.has(s + step[i])) { const q = [...c]; q[i]++; if (fits(q)) seen.set(s + step[i], q); }
    const order = [...seen.keys()].sort((x, y) => x - y), at = new Map(order.map((s, j) => [s, j])), size = order.length, next = new Int32Array(size * K).fill(-1);
    order.forEach((s, j) => { const c = seen.get(s); for (let i = 0; i < K; i++) if (c[i] < cap[i]) next[j * K + i] = at.get(s + step[i]) ?? -1; });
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
export function roundRobin(n, weeks, r) { // random opponents, everyone plays once a week; with an odd number of teams one team rests (opponent = itself)
  const m = n + (n & 1), out = []; let order = shuffle(r, [...Array(m).keys()]);
  for (let w = 0; w < weeks; w++) {
    const k = w % (m - 1); if (w && k === 0) order = shuffle(r, order);
    const c = [order[0], ...order.slice(1).slice(k), ...order.slice(1, 1 + k)], opp = new Int16Array(m);
    for (let i = 0; i < m / 2; i++) { const x = c[i], y = c[m - 1 - i]; opp[x] = y < n ? y : x; opp[y] = x < n ? x : y; }
    out.push(opp.subarray(0, n));
  }
  return out;
}

// Team-level season simulator with common random numbers: the same luck is replayed before and after a move. The regular season is
// simulated; the playoff bracket is computed exactly for every simulated season, which removes most of the noise from title odds.
// records: wins so far, scored: points so far (the tie-break). In the first play-off week the seeds follow from both; later the engine would let
// beaten teams play again, so it refuses.
export function seasonSimulator({ league, nTeams, week = 1, sims = 1500, seed = 1, records = null, scored = null, schedule = null }) {
  if (week > (Number(league.settings.playoff_week_start) || 15)) throw new Error(`Week ${week}: the play-offs are under way. This engine only knows the season up to their first week.`);
  const start = Number(league.settings.playoff_week_start) || 15, P = Math.min(nTeams, Number(league.settings.playoff_teams) || 6), rounds = Math.ceil(Math.log2(P)), type = Number(league.settings.playoff_round_type) || 0;
  const reg = Math.max(0, start - week), long = (k) => (type === 2 || (type === 1 && k === rounds - 1) ? 2 : 1), W = reg + Array.from({ length: rounds }, (_, k) => long(k)).reduce((x, y) => x + y, 0); // Sleeper: 1 = two-week final, 2 = two weeks per round
  const median = !!league.settings.league_average_match, r = rng(hashSeed('season', seed)), zw = new Float32Array(sims * nTeams * reg), zs = new Float32Array(sims * nTeams);
  for (let i = 0; i < zw.length; i++) zw[i] = normal(r); for (let i = 0; i < zs.length; i++) zs[i] = normal(r);
  const plans = schedule ? [schedule] : Array.from({ length: 24 }, () => roundRobin(nTeams, reg, r)), full = 1 << rounds, seeds = seedOrder(full);
  const pts = new Float64Array(nTeams), wins = new Float64Array(nTeams), wk = new Float64Array(nTeams), who = new Int16Array(full), pr = new Float64Array(full), nx = new Float64Array(full);
  // stats[t] = { mean: [W], sdWeek: [W], sdSeason: [W] }. titles (optional Float32Array sims x teams) receives every season's title chance.
  const run = (stats, titles = null) => {
    const out = stats.map(() => ({ wins: 0, playoffs: 0, title: 0 })), M = new Float64Array(rounds * nTeams), S = new Float64Array(rounds * nTeams), V = new Float64Array(rounds * nTeams);
    for (let t = 0; t < nTeams; t++) for (let k = 0, w = reg; k < rounds; k++) for (let j = long(k); j > 0; j--, w++) { M[k * nTeams + t] += stats[t].mean[w]; S[k * nTeams + t] += stats[t].sdSeason[w]; V[k * nTeams + t] += stats[t].sdWeek[w] ** 2; }
    for (let s = 0; s < sims; s++) {
      const plan = plans[s % plans.length], luck = s * nTeams; for (let t = 0; t < nTeams; t++) { wins[t] = records ? records[t] : 0; pts[t] = scored ? scored[t] : 0; }
      for (let w = 0; w < reg; w++) {
        for (let t = 0; t < nTeams; t++) { const q = stats[t]; pts[t] += wk[t] = q.mean[w] + q.sdSeason[w] * zs[luck + t] + q.sdWeek[w] * zw[(luck + t) * reg + w]; }
        const opp = plan[w]; for (let t = 0; t < nTeams; t++) if (wk[t] > wk[opp[t]]) wins[t]++;
        if (median) { const m = Float64Array.from(wk).sort()[nTeams / 2 | 0]; for (let t = 0; t < nTeams; t++) if (wk[t] >= m) wins[t]++; }
      }
      const order = Array.from(wins, (_, t) => t).sort((x, y) => wins[y] - wins[x] || pts[y] - pts[x]); for (let t = 0; t < nTeams; t++) out[t].wins += wins[t];
      for (let i = 0; i < full; i++) { who[i] = seeds[i] < P ? order[seeds[i]] : -1; pr[i] = who[i] < 0 ? 0 : 1; if (who[i] >= 0) out[who[i]].playoffs++; }
      for (let k = 0, size = 1; k < rounds; k++, size *= 2) {
        nx.fill(0);
        for (let lo = 0; lo < full; lo += 2 * size) for (let i = lo; i < lo + size; i++) for (let j = lo + size; j < lo + 2 * size; j++) {
          const x = who[i], y = who[j]; if (x < 0 || y < 0) { if (size === 1) { if (x >= 0) nx[i] = 1; if (y >= 0) nx[j] = 1; } continue; } // bye: only in the first round
          const both = pr[i] * pr[j]; if (both < 1e-12) continue; const a = k * nTeams + x, b = k * nTeams + y, q = both * cdf((M[a] + S[a] * zs[luck + x] - M[b] - S[b] * zs[luck + y]) / Math.sqrt(V[a] + V[b] || 1e-12));
          nx[i] += q; nx[j] += both - q;
        }
        pr.set(nx);
      }
      for (let i = 0; i < full; i++) if (who[i] >= 0) { out[who[i]].title += pr[i]; if (titles) titles[luck + who[i]] = pr[i]; }
    }
    return out.map((o) => ({ wins: o.wins / sims, playoffs: o.playoffs / sims, title: o.title / sims }));
  };
  return { run, weeks: W, reg, start, sims };
}
const seedOrder = (n) => { let a = [0]; while (a.length < n) { const m = a.length * 2; a = a.flatMap((x) => [x, m - 1 - x]); } return a; }; // 1 v 8, 4 v 5, 2 v 7, 3 v 6

// ---------------------------------------------------------------- picks: default plug-in for shared/params/picks.json
// An unknown future slot is a distribution. params.slotOutlook.correlation says how well today's strength predicts the final order, by seasons
// ahead; at 0 every slot is equally likely. Later price: waiting pays the discount back, after the draft the class's own path counts.
// price is what a future pick COSTS (discount.charged, by round, from real trades), expected what it is WORTH (discount.perYear). They differ.
export function picksFromParams(params, { league, teams, season, nextDraft = nextDraftOf({ teams, season }), discount = params.discount?.perYear ?? 0.85, correlation = params.slotOutlook?.correlation ?? [0.75, 0.35, 0.15, 0] }) {
  const table = params[isSuperflex(league) ? 'superflex' : 'oneQb'], charged = params.discount?.charged?.[isSuperflex(league) ? 'superflex' : 'oneQb'], n = teams.length, rank = [...teams].sort((a, b) => (a.strength ?? 0) - (b.strength ?? 0)).map((t) => t.rosterId);
  const z = Array.from({ length: n }, (_, i) => { let lo = -5, hi = 5; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (cdf(m) < (i + 0.5) / n) lo = m; else hi = m; } return lo; });
  return (pick) => {
    if (pick.used || Number(pick.season) < Number(nextDraft)) return { price: 0, expected: 0, sd: 0, years: 0, price12: 0, price24: 0 }; // used: value the player who was drafted
    const years = pick.season - nextDraft, mid = rank.indexOf(pick.origRosterId), rho = mid < 0 ? 0 : correlation[Math.min(years, correlation.length - 1)];
    const w = z.map((x, i) => (pick.slot ? +(pick.slot === i + 1) : Math.exp(0.5 * x * x - 0.5 * (x - rho * (mid < 0 ? 0 : z[mid])) ** 2 / (1 - rho * rho)))), W = sum(w);
    const at = (i) => table[Math.min(table.length - 1, (pick.round - 1) * n + i)], E = (f) => w.reduce((s, x, i) => s + x * f(at(i)), 0) / W, d = discount ** years, ev = E((x) => x.expectedValue), price = E((x) => x.consensusAtDraft);
    const cost = (y) => (y > 0 ? (charged?.[pick.round] ?? discount) * discount ** (y - 1) : 1), later = (h) => (years >= h ? price * cost(years - h) : E((x) => x[`value${h - years}y`] ?? x.expectedValue));
    return { price: price * cost(years), expected: ev * d, sd: Math.sqrt(E((x) => x.sd ** 2 + (x.expectedValue - ev) ** 2)) * d, years, price12: later(1), price24: later(2) };
  };
}

// ---------------------------------------------------------------- quantity 1 is a replaceable model
// curve: consensus price -> market points. rule: how several assets on one side are added up. medianGap: in half of all accepted trades the
// larger side was worth at least this many times the smaller one, so a price is a range. Replace the whole object when better evidence exists.
// lasting: share of a paper gain that is left after 12 and 24 months (r-real-leagues/markets/results/shrinkage.json, REAL: 0.47 [0.29, 0.61] and 0.34 [0.11, 0.52]).
// trust: share of what the age table and the pick table say about next year that comes true (REAL, 12 months; for 24 months ASSUMED the same). Both shrink the gap
// between the two sides of a trade in longTerm. age: 1.20 [0.97, 1.45] when the judged season is left out of the table (d-trades/results/age_trust.json), so it
// counts in full; on 15,698 accepted trades 107 [89, 124] of 100 points promised arrive (lasting_check_curve.json). Until December 23 it was 0.65, a number that
// had been measured on another, coarser table. picks: 0.5 (lasting_check.json).
export const MARKET = { label: 'consensus-based, plain sum (ASSUMED rule)', source: 'expert consensus on the DynastyProcess scale; gap from 32,000 accepted trades (r-real-leagues)', curve: (v) => v, rule: { kind: 'sum' }, medianGap: 1.58, lasting: [0.47, 0.34], trust: { age: 1, picks: 0.5 } };
export function sideValue(prices, others, rule = MARKET.rule) { // prices of one side, prices of the other side
  const s = sum(prices), extra = Math.max(0, prices.length - others.length), t = rule.value ?? 0, top = Math.max(0, ...prices);
  switch (rule.kind) {
    case 'flatTax': return s * Math.max(0, 1 - t * extra);                       // t = share lost per extra player
    case 'rosterSpot': return s - t * extra;                                     // t = price of the spot every extra player needs
    case 'power': return sum(prices.map((v) => Math.max(0, v) ** t)) ** (1 / t); // t > 1 favours the star
    case 'bestAsset': return s + (top > Math.max(0, ...others) ? t * top : 0);   // t = premium on the single best asset of the trade
    default: return s;
  }
}

// ---------------------------------------------------------------- the engine
// learning: number of possible player levels averaged over (0 = off, 12 = recommended for a final decision). reality: share of a predicted lineup
// change that really arrives; on real players 0.71 [0.55, 0.87], with learning 0.80 [0.62, 0.99] (results/engine_real.json). 1 = take projections at face value.
export function createEngine({ league, universe, teams, freeAgents = [], aging, pickValue = null, week = 1, seed = 1, sims = 1500, discount = 0.85, horizon = 5, schedule = null, useRecords = week > 1, market = MARKET, learning = 0, learnShare = 0.5, reality = 1, offseason = false }) {
  const byId = universe.byId ?? new Map(universe.players.map((p) => [p.id, p])), slots = startingSlots(league), limit = activeRosterLimit(league), dynasty = leagueKind(league) === 'dynasty', fmt = isSuperflex(league) ? 'superflex' : 'oneQb';
  const kindSets = [...new Set(universe.players.map((p) => kindsOf(p, slots).join()))].map((s) => s.split(',')), model = lineupModel(slots, kindSets), index = new Map(teams.map((t, i) => [t.rosterId, i]));
  const sim = seasonSimulator({ league, nTeams: teams.length, week, sims, seed, schedule, records: useRecords ? teams.map(winsOf) : null, scored: useRecords ? teams.map((t) => Number(t.pointsFor ?? 0)) : null });
  const price = (p) => market.curve(p.market?.[fmt] ?? 0, p), ppg = new Map(), points = (p) => { let v = ppg.get(p.id); if (v === undefined) ppg.set(p.id, v = leaguePpg(p, league)); return v; };
  const entries = new Map(universe.players.map((p) => [p.id, { id: p.id, ...model.place(kindsOf(p, slots)), v: points(p), avail: p.pActive ?? 1, sd: p.sdWeek ?? 7, ssd: p.seasonSd ?? 0, bye: p.bye }]));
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
    const all = sorted(ids), byes = new Set(all.map((e) => e.bye)), full = model.moments(all), out = { mean: [], sdWeek: [], sdSeason: [] }, L = learning ? learned(all, full) : null;
    for (let k = 0; k < sim.weeks; k++) { const w = k < sim.reg ? week + k : sim.start + k - sim.reg, m = byes.has(w) ? model.moments(all, w) : full; out.mean.push(m.mean + (L ? L.gain : 0)); out.sdWeek.push(m.sdWeek); out.sdSeason.push(L ? L.sdSeason : m.sdSeason); }
    return out;
  }
  // Optional: managers learn during the season who is better than projected and start him. Every player gets the same evenly spread set of
  // possible levels (in his own fixed random order), so the comparison before and after a move is not blurred by luck.
  const levels = Array.from({ length: learning }, (_, i) => { let lo = -6, hi = 6; const q = (i + 0.5) / learning; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (cdf(m) < q) lo = m; else hi = m; } return lo; }), spread = Math.sqrt(sum(levels.map((z) => z * z)) / (learning || 1)) || 1, shifts = new Map();
  const shiftOf = (id) => { if (!shifts.has(id)) shifts.set(id, shuffle(rng(hashSeed('level', String(id))), levels.slice()).map((z) => z / spread)); return shifts.get(id); };
  function learned(all, full) {
    let m = 0, m2 = 0, rest = 0; const know = Math.sqrt(learnShare), left = Math.sqrt(1 - learnShare);
    for (let i = 0; i < learning; i++) { const q = model.moments(all.map((e) => (e.ssd ? { ...e, v: e.v + shiftOf(e.id)[i] * e.ssd * know, ssd: e.ssd * left } : e)).sort((x, y) => y.v - x.v)); m += q.mean; m2 += q.mean * q.mean; rest += q.sdSeason ** 2; }
    m /= learning; return { gain: m - full.mean, sdSeason: Math.sqrt(rest / learning + Math.max(0, m2 / learning - m * m)) };
  }
  // Who can play, who counts against the roster limit. taxi: never plays. reserve (injured reserve): IN SEASON he stands outside the limit but still has his chance to come back
  // (p.pActive), the same for the team that gives him and the team that gets him. In the OFFSEASON nobody is hurt and every reserve player is an ordinary active player again
  // (Sleeper lets you move them freely): he counts for the limit and the cuts due in August decide, for both sides.
  const taxiOf = (t) => t.taxi ?? [], reserveOf = (t) => (offseason ? [] : t.reserve ?? []);
  const playable = (t) => t.players.filter((id) => !taxiOf(t).includes(id)), activeOf = (t) => playable(t).filter((id) => !reserveOf(t).includes(id));
  const avgLineup = (s) => sum(s.mean.slice(0, Math.max(1, sim.reg))) / Math.max(1, sim.reg);

  // Title odds per extra lineup point, one number per team: makes "linear" evaluations almost free.
  const slope = new Map();
  function leverage(i) {
    if (!slope.has(i)) { const up = (d) => sim.run(base.map((s, j) => (j === i ? { ...s, mean: s.mean.map((x) => x + d) } : s)))[i], a = up(4), b = up(-4); slope.set(i, { wins: (a.wins - b.wins) / 8, playoffs: (a.playoffs - b.playoffs) / 8, title: (a.title - b.title) / 8 }); }
    return slope.get(i);
  }

  // Legal roster after a move: over the limit -> cut, spots opened by the move -> best free agent.
  // POINT: market points per weekly lineup point, only used to choose cuts (real consensus history: 48 to 64 per season point, about 800 to 1,100 per weekly point).
  const keepScore = (p) => (dynasty ? price(p) : points(p) * 100), quick = (ids) => model.moments(sorted(ids)).mean, POINT = 1000;
  // Whoever is needed to fill a slot of his own position is never cut. On paper a kicker is free on waivers, but the next one takes this very roster spot.
  const ownSlots = Object.fromEntries(kinds.map((pos) => [pos, slots.filter((s) => s === pos).length]));
  const cuttable = (ids) => { const all = ids.map((id) => byId.get(id)), n = {}; for (const p of all) n[p.pos] = (n[p.pos] ?? 0) + 1; const l = all.filter((p) => n[p.pos] > (ownSlots[p.pos] ?? 0)); return l.length ? l : all; };
  // Result: ids = everybody who can play (taxi excluded; in season injured reserve included with his chance to be back), active = ids without injured reserve (what counts for the limit),
  // cuts = who has to go, taxi = who moves to the taxi squad instead of being cut, reserve = received players who go on injured reserve (league rules: irEligible, free slots).
  function rosterAfter(rosterId, { add = [], drop = [] }, taken = new Set()) { // taken: free agents another team picked up in the same move
    const t = teams[index.get(rosterId)], gone = new Set(drop), before = activeOf(t).length, cuts = [], pickups = [], toTaxi = [], toReserve = []; let ids = playable(t).filter((id) => !gone.has(id)).concat(add);
    const ir = new Set(reserveOf(t).filter((id) => !gone.has(id))), act = () => ids.filter((id) => !ir.has(id)); let irFree = reserveSlots(league) - ir.size, taxiFree = taxiSlots(league) - taxiOf(t).filter((id) => !gone.has(id)).length;
    if (!offseason) for (const id of add) if (irFree > 0 && irEligible(byId.get(id), league)) { ir.add(id); toReserve.push(id); irFree--; } // a received player who may stand on injured reserve does, if there is a spot
    while (act().length > limit) { // among the five least valuable players drop the one whose price plus lineup loss is smallest; an eligible one may go to the taxi squad instead (keeps his price)
      const full = quick(ids), ranked = cuttable(act()).sort((a, b) => keepScore(a) - keepScore(b)), pool = [...new Set([...ranked.slice(0, 5), ...(taxiFree > 0 ? ranked.filter((p) => taxiEligible(p, league)).slice(0, 5) : [])])], low = pool.flatMap((p) => { const rest = ids.filter((id) => id !== p.id), loss = POINT * (full - quick(rest)), o = [{ id: p.id, rest, cost: keepScore(p) + loss, taxi: false }]; if (taxiFree > 0 && taxiEligible(p, league)) o.push({ id: p.id, rest, cost: loss + 1e-6 * keepScore(p), taxi: true }); return o; });
      const c = low.reduce((x, y) => (y.cost < x.cost ? y : x)); if (c.taxi) { toTaxi.push(c.id); taxiFree--; } else cuts.push(c.id); ids = c.rest;
    }
    while (act().length < Math.min(limit, before)) { // the best free agent at each position competes for the open spot
      const c = kinds.map((pos) => free.filter((p) => p.pos === pos && !ids.includes(p.id) && !taken.has(p.id)).sort((a, b) => points(b) - points(a) || keepScore(b) - keepScore(a))[0]).filter(Boolean).map((p) => ({ id: p.id, gain: quick(ids.concat(p.id)) + 1e-4 * keepScore(p) }));
      if (!c.length) break; const best = c.reduce((x, y) => (y.gain > x.gain ? y : x)); ids = ids.concat(best.id); pickups.push(best.id); taken.add(best.id);
    }
    return { ids, active: act(), cuts, pickups, taxi: toTaxi, reserve: toReserve };
  }
  // Before the cuts of August a roster may stand above the limit (Sleeper lets you draft and trade there). Those players are lost with or without a trade, so
  // every move is compared with the roster AFTER the cuts that are due anyway: only additional cuts count against a trade, and a player it saves counts for it.
  const due = new Map(teams.map((t) => { const r = activeOf(t).length > limit ? rosterAfter(t.rosterId, {}) : null; return [t.rosterId, { cuts: r?.cuts ?? [], taxi: r?.taxi ?? [] }]; }));
  const base = teams.map((t) => weekly(playable(t).filter((id) => !due.get(t.rosterId).cuts.includes(id) && !due.get(t.rosterId).taxi.includes(id)))); let odds0 = null; const titles0 = new Float32Array(sims * teams.length), baseline = () => (odds0 ??= sim.run(base, titles0));

  // One standard error of a team's baseline title and playoff chance from this very run (Monte Carlo error, not a model error): title from the spread of the per-season
  // title chances, playoffs from the share of seasons in. Measurement only: nothing in the engine reads it.
  const noise0 = new Map(), noiseOf = (i, o) => { if (!noise0.has(i)) { let q = 0; for (let s = i; s < titles0.length; s += teams.length) q += (titles0[s] - o.title) ** 2; noise0.set(i, { titleNoise: Math.sqrt(q / Math.max(1, sims - 1) / sims), playoffsNoise: Math.sqrt(o.playoffs * (1 - o.playoffs) / sims) }); } return noise0.get(i); };
  // Quantity 3. moves: { rosterId: { add, drop } }. Returns one result per team involved. titleNoise = one standard error of the title change.
  function utility(moves, { method = 'season' } = {}) {
    const stats = base.slice(), info = {}, taken = new Set(), season = method === 'season', ids = Object.keys(moves).map((id) => (index.has(Number(id)) ? Number(id) : id));
    for (const id of ids) { if (!index.has(id)) throw new Error(`unknown roster ${id}`); const i = index.get(id), a = rosterAfter(id, moves[id], taken), w = weekly(a.ids); stats[i] = reality === 1 ? w : { ...w, mean: w.mean.map((m, k) => base[i].mean[k] + reality * (m - base[i].mean[k])) }; info[id] = { i, ...a }; }
    if (season) baseline(); const titles = season ? new Float32Array(titles0.length) : null, now = season ? sim.run(stats, titles) : null;
    return Object.fromEntries(ids.map((id) => {
      const { i, cuts, pickups, taxi, reserve } = info[id], lineup = avgLineup(stats[i]) - avgLineup(base[i]), g = season ? null : leverage(i), d = (k) => (now ? now[i][k] - baseline()[i][k] : g[k] * lineup); let noise = null;
      if (season) { let q = 0; const m = d('title'); for (let s = i; s < titles.length; s += teams.length) q += (titles[s] - titles0[s] - m) ** 2; noise = Math.sqrt(q) / sims; }
      const out = new Set(moves[id].drop), must = due.get(id).cuts; // saved: stays only because of this move; spare: given away, but would have been cut anyway
      return [id, { lineupPerWeek: lineup, wins: d('wins'), playoffs: d('playoffs'), title: d('title'), titleNoise: noise, titleNow: baseline()[i].title, cuts: cuts.filter((c) => !must.includes(c)), pickups, taxi: taxi.filter((c) => !due.get(id).taxi.includes(c)), reserve, saved: must.filter((c) => !cuts.includes(c) && !out.has(c)), spare: must.filter((c) => out.has(c)) }];
    }));
  }

  // Quantities 1, 2 and 4 for one asset. They do not depend on the team.
  const isPick = (a) => typeof a === 'object' && a.round !== undefined;
  function parts(a) {
    if (isPick(a)) { // a pick goes through the same curve as a player, or it would look too cheap or too dear next to him
      const v = pickValue ? pickValue(a) : { price: 0, expected: 0, sd: 0 }, c = (x) => (x > 0 ? market.curve(x, a) : 0);
      return { pick: true, market: c(v.price), production: { ppg: 0, points: 0, aboveReplacement: 0 }, longTerm: { price12: c(v.price12 ?? v.expected), price24: c(v.price24 ?? v.expected), sd: v.sd, futureAboveReplacement: null } };
    }
    if (!byId.has(typeof a === 'object' ? a.id : a)) throw new Error(`unknown player ${typeof a === 'object' ? a.id : a}`);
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
  // Next year as far as it comes true, for trades. drift: what a point of price in this league becomes on average. owned: an asset a team cuts or picks
  // up counts whole; gap: what an asset adds to the difference between two sides, of which only `lasting` stays. Same rule as d-trades/desk.mjs.
  let driftOf = null; const YEARS = ['price12', 'price24'];
  const drift = () => (driftOf ??= (() => { const q = teams.flatMap((t) => t.players).map(parts), m = sum(q.map((x) => x.market)) || 1; return YEARS.map((k) => sum(q.map((x) => x.longTerm[k])) / m || 1); })());
  const nextYear = (x, h, gap) => { const m = x.market; if (!dynasty || !(m > 0)) return 0; const k = drift()[h], T = market.trust ?? { age: 1, picks: 1 }, tilt = Math.max(-1, (x.pick ? T.picks : T.age) * (x.longTerm[YEARS[h]] / m / k - 1)); return m * (gap ? (market.lasting?.[h] ?? k) + k * tilt : k * (1 + tilt)); };
  const oneSide = (market.medianGap ?? 1) ** Math.SQRT1_2; // both sides of a trade are equally uncertain (ASSUMED), so one side carries 1/sqrt(2) of the gap
  const total = (list) => {
    const q = list.map(parts), add = (f) => sum(q.map(f));
    const v = add((x) => x.market); return { market: { value: v, low: v / oneSide, high: v * oneSide, source: market.label }, production: { points: add((x) => x.production.points), aboveReplacement: add((x) => x.production.aboveReplacement), ...(list.length === 1 ? { ppg: q[0].production.ppg, replacementPpg: q[0].production.replacementPpg } : {}) },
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
  // Both sides of a trade, same shape as evaluate(). Every net is received - given - forced cuts + free-agent pickups and saved players. A given player who had to be cut anyway costs nothing.
  // The market part also says how the sides compare under the package rule and how many accepted real trades were at least this lopsided.
  const owns = (id, l) => { const t = teams[index.get(id)]; if (!t) throw new Error(`unknown roster ${id}`); if (new Set(playersOf(l)).size < playersOf(l).length) throw new Error('the same player twice'); for (const x of l) if (isPick(x) ? (x.ownerRosterId ?? id) !== id : !t.players.includes(typeof x === 'object' ? x.id : x)) throw new Error(`roster ${id} does not own ${isPick(x) ? 'this pick' : typeof x === 'object' ? x.id : x}`); };
  function trade({ a, b, aGives = [], bGives = [] }, opts) {
    owns(a, aGives); owns(b, bGives);
    const u = utility({ [a]: { add: playersOf(bGives), drop: playersOf(aGives) }, [b]: { add: playersOf(aGives), drop: playersOf(bGives) } }, opts), side = (id, get, give) => {
      const lost = give.filter((x) => isPick(x) || !u[id].spare.includes(typeof x === 'object' ? x.id : x)), more = [...u[id].pickups, ...u[id].saved];
      const [g, l, c, f] = [get, lost, u[id].cuts, more].map(total), net = (q) => Object.fromEntries(['value', 'points', 'aboveReplacement', 'price12', 'price24', 'futureAboveReplacement'].filter((k) => k in g[q]).map((k) => [k, g[q][k] - l[q][k] - c[q][k] + f[q][k]]));
      const m = [get, give].map((q) => q.map((x) => parts(x).market)), R = sideValue(m[0], m[1], market.rule), G = sideValue(m[1], m[0], market.rule), ratio = G > 0 && R > 0 ? R / G : null;
      const long = net('longTerm'), at = (list, h, gap) => sum(list.map((x) => nextYear(parts(x), h, gap))); // paper gains fade
      YEARS.forEach((k, h) => { long[k] = at(get, h, true) - at(lost, h, true) - at(u[id].cuts, h, false) + at(more, h, false); });
      return { market: { value: net('market').value, received: R, given: G, ratio, asLopsided: ratio && market.medianGap > 1 ? 2 * (1 - cdf(Math.abs(Math.log(ratio)) * 0.6745 / Math.log(market.medianGap))) : null, source: market.label }, production: net('production'), longTerm: long, utility: u[id] };
    };
    return { [a]: side(a, bGives, aGives), [b]: side(b, aGives, bGives) };
  }
  return { evaluate, trade, utility, rosterAfter, due: (id) => due.get(id).cuts, dueTaxi: (id) => due.get(id).taxi, playable, activeOf, reserveOf, replacement, baseline: () => Object.fromEntries(baseline().map((o, i) => [teams[i].rosterId, { ...o, lineup: avgLineup(base[i]), ...noiseOf(i, o) }])), leverage: (id) => leverage(index.get(id)), weekly, model, sim };
}
