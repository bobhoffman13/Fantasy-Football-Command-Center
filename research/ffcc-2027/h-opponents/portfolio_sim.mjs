// SYNTHETIC: five leagues, one owner, the same NFL season for all of them. What does spreading players over the leagues buy, and what does it cost?
// Real inputs: same-team weekly correlations (shared/params/weekly_dist.json version 2), weekly and season spread by position (base.json), 24% of an own opinion comes true (d-trades).
// ASSUMED: size of the owner's disagreements (SIZE = 60% of the season spread; also run with 30% and 100%), absences of three weeks on average, no trades or pick-ups during the season.
//   node portfolio_sim.mjs run <weight of own opinion> <first world> <worlds> <file>     node portfolio_sim.mjs merge <files...>
import { readFileSync, writeFileSync } from 'node:fs';
import { makeUniverse } from '../shared/js/fixtures.mjs';
import { PRESETS, startingSlots, leaguePpg, isSuperflex } from '../shared/js/league.mjs';
import { makeLineupScorer } from '../shared/js/lineup.mjs';
import { rng, hashSeed, normal } from '../shared/js/prng.mjs';

const COR = JSON.parse(readFileSync(new URL('../shared/params/weekly_dist.json', import.meta.url))).correlations.use, TRUE = 0.24, SIZE = Number(process.env.SIZE || 0.6), SEASONS = 30, W = 17, REG = 14;
const LEAGUES = Object.values(PRESETS).map((l) => ({ ...l, roster_positions: l.roster_positions.filter((s) => s !== 'K' && s !== 'DEF') }));
export const RULES = { // how the owner treats a player he already owns elsewhere
  'same list everywhere': { x: 0 }, 'tie-break within 3%': { x: 0.03 }, 'tie-break within 10%': { x: 0.1 }, 'give up to 30%': { x: 0.3 }, 'never own a player twice': { x: 1 }, 'prefer the same players (within 10%)': { x: 0.1, same: true },
};
const POSN = ['QB', 'RB', 'WR', 'TE'], posIx = (p) => POSN.indexOf(p.pos);

function values(u, lg, d, w) {
  const t = lg.total_rosters, S = startingSlots(lg), n = (s) => S.filter((x) => x === s).length, F = n('FLEX'), sf = isSuperflex(lg);
  const need = [t * (1 + (sf ? 0.9 : 0)) + 2, t * (n('RB') + 0.4 * F) + 2, t * (n('WR') + 0.5 * F) + 2, t * (n('TE') + 0.1 * F) + 2], v = [0, 1].map(() => new Float64Array(u.players.length));
  const ppg = [u.players.map((p) => leaguePpg(p, lg)), u.players.map((p, i) => leaguePpg(p, lg) + w * d[i])];
  for (let q = 0; q < 4; q++) { const pool = u.players.map((p, i) => i).filter((i) => posIx(u.players[i]) === q).sort((a, b) => ppg[0][b] - ppg[0][a]), repl = ppg[0][pool[Math.min(pool.length - 1, Math.round(need[q]) - 1)]]; for (const k of [0, 1]) for (const i of pool) v[k][i] = 1.5 * Math.log1p(Math.exp((ppg[k][i] - repl) / 1.5)); }
  return v;
}

// Snake draft. Rivals use the public list with their own noise, the owner his own list. owned[i]: in how many of his other leagues the owner has player i.
function draft(u, lg, seed, v, rule, owned) {
  const t = lg.total_rosters, S = startingSlots(lg), sf = isSuperflex(lg), n = u.players.length, r = rng(seed), slot = Math.floor(r() * t), rounds = lg.type === 'dynasty' ? 20 : 15, F = S.filter((s) => s === 'FLEX').length;
  const full = [sf ? 2 : 1, S.filter((s) => s === 'RB').length + F * 0.5, S.filter((s) => s === 'WR').length + F * 0.5, 1], cap = [sf ? 4 : 2, 8, 9, 3], teams = Array.from({ length: t }, () => []), cnt = teams.map(() => [0, 0, 0, 0]), noise = teams.map(() => Float64Array.from({ length: n }, () => Math.exp(0.15 * normal(r)))), free = new Uint8Array(n).fill(1);
  const pos = u.players.map(posIx), must = [1, 2, 2, 1];
  for (let rd = 0; rd < rounds; rd++) for (let k = 0; k < t; k++) {
    const m = rd % 2 ? t - 1 - k : k, me = m === slot, c = cnt[m], miss = must.reduce((s, x, q) => s + Math.max(0, x - c[q]), 0), force = miss >= rounds - rd; let best = -1, bv = -1; const val = (i) => { const q = pos[i]; if (!free[i] || c[q] >= cap[q] || (force && c[q] >= must[q])) return -1; return (me ? v[1][i] : v[0][i] * noise[m][i]) * 0.72 ** Math.max(0, c[q] + 1 - full[q]); };
    for (let i = 0; i < n; i++) { const x = val(i); if (x > bv) { bv = x; best = i; } }
    if (me && rule.x > 0) { let pick = best, key = rule.same ? -owned[best] : owned[best]; for (let i = 0; i < n; i++) { const x = val(i); if (x < 0 || x < bv * (1 - rule.x) || (rule.x === 1 && x < 1e-3)) continue; const o = rule.same ? -owned[i] : owned[i]; if (o < key || (o === key && x > val(pick))) { key = o; pick = i; } } best = pick; }
    teams[m].push(best); c[pos[best]]++; free[best] = 0;
  }
  return { teams, slot };
}

function nfl(u, d, seed) { // one NFL season: points, projections and who can play, for every player and week
  const P = u.players, n = P.length, r = rng(seed), truth = P.map((p, i) => { const s = p.seasonSd, own = SIZE * s; return Math.max(0.2, p.ppg + TRUE * d[i] + Math.sqrt(s * s - (TRUE * own) ** 2) * normal(r)); });
  const teams = {}; P.forEach((p, i) => (teams[p.team] ||= []).push(i)); const role = {}; for (const [t, l] of Object.entries(teams)) { const o = (q) => l.filter((i) => P[i].pos === q).sort((a, b) => P[b].ppg - P[a].ppg); role[t] = { QB: o('QB')[0], mates: [[o('WR')[0], COR.sameTeam['QB-WR1']], [o('WR')[1], COR.sameTeam['QB-WR2']], [o('WR')[2], COR.sameTeam['QB-WR3']], [o('TE')[0], COR.sameTeam['QB-TE1']], [o('RB')[0], COR.sameTeam['QB-RB1']]].filter((x) => x[0] != null) }; }
  const pts = new Float64Array(n * W), proj = new Float64Array(n * W), sum = new Float64Array(n), g = new Float64Array(n), out = new Uint8Array(n), z = new Float64Array(n), names = Object.keys(teams);
  for (let w = 0; w < W; w++) {
    for (let i = 0; i < n; i++) z[i] = normal(r);
    const opp = {}, sh = [...names]; for (let i = sh.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [sh[i], sh[j]] = [sh[j], sh[i]]; } for (let i = 0; i < sh.length; i++) { if (i % 2 === 0) opp[sh[i]] = normal(r); else opp[sh[i]] = opp[sh[i - 1]]; }
    for (const t of names) { const { QB, mates } = role[t]; if (QB == null) continue; let s = 0, v = 0; for (const [i, c] of mates) { s += c * z[i]; v += c * c; } const a = COR.sameGame['QB-oppQB']; z[QB] = s + Math.sqrt(a) * opp[t] + Math.sqrt(1 - v - a) * z[QB]; } // receivers of a team stay independent of each other, as measured
    for (let i = 0; i < n; i++) {
      const p = P[i], q = p.pActive; out[i] = out[i] ? r() > 1 / 3 : r() < (1 - q) / q / 3; const plays = !out[i] && p.bye !== w + 1, c = p.pos === 'QB' ? 0.05 : 0.2;
      proj[i * W + w] = plays ? (5 * (p.ppg + TRUE * d[i]) + sum[i]) / (5 + g[i]) : -1; // five games of weight for the preseason view (REAL, weekly_dist restOfSeason)
      if (plays) { const x = Math.max(0, truth[i] + p.sdWeek * (z[i] + c * (z[i] * z[i] - 1)) / Math.sqrt(1 + 2 * c * c)); pts[i * W + w] = x; sum[i] += x; g[i]++; }
    }
  }
  return { pts, proj };
}

function season(u, lg, D, N, ratio, seed) { // the league's season on these points: scores, titles, playoffs
  const t = D.teams.length, S = startingSlots(lg), sc = Array.from({ length: t }, () => new Float64Array(W));
  D.teams.forEach((T, m) => { const f = D.score[m], a = new Float64Array(T.length), b = new Float64Array(T.length); for (let w = 0; w < W; w++) { for (let j = 0; j < T.length; j++) { const i = T[j] * W + w; a[j] = N.pts[i] * ratio[T[j]]; b[j] = N.proj[i] * ratio[T[j]]; } sc[m][w] = f(a, b); } });
  const r = rng(seed), o = Array.from({ length: t }, (_, i) => i); for (let i = t - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } const win = new Float64Array(t), pf = new Float64Array(t);
  for (let w = 0; w < REG; w++) { const ring = [o[0], ...o.slice(1).map((_, i, a) => a[(i + w) % (t - 1)])]; for (let i = 0; i < t / 2; i++) { const a = ring[i], b = ring[t - 1 - i]; win[sc[a][w] > sc[b][w] ? a : b]++; } for (let m = 0; m < t; m++) pf[m] += sc[m][w]; }
  const seeds = [...o].sort((a, b) => win[b] - win[a] || pf[b] - pf[a]).slice(0, lg.settings.playoff_teams), duel = (a, b, w) => (sc[a][w] >= sc[b][w] ? a : b); let f;
  if (seeds.length === 6) { const x = duel(seeds[2], seeds[5], 14), y = duel(seeds[3], seeds[4], 14); f = [duel(seeds[0], seeds.indexOf(x) > seeds.indexOf(y) ? x : y, 15), duel(seeds[1], seeds.indexOf(x) > seeds.indexOf(y) ? y : x, 15)]; } else f = [duel(seeds[0], seeds[3], 15), duel(seeds[1], seeds[2], 15)];
  const me = D.slot, champ = duel(f[0], f[1], 16); let ap = 0; for (let m = 0; m < t; m++) ap += pf[m] < pf[me]; const mw = Float64Array.from({ length: REG }, (_, w) => sc[me][w] - sc.reduce((s, x) => s + x[w], 0) / t);
  return { title: +(champ === me), playoff: +seeds.includes(me), best: +(ap === t - 1), rel: mw, week1: D.lineup1 };
}

function world(seed, w) {
  const u = makeUniverse({ seed, withKDef: false }), r = rng(hashSeed('own', seed)), d = u.players.map((p) => SIZE * p.seasonSd * normal(r)), ratio = LEAGUES.map((l) => u.players.map((p) => leaguePpg(p, l) / p.ppg)), V = LEAGUES.map((l) => values(u, l, d, w)), out = {}, plans = {};
  for (const [name, rule] of Object.entries(RULES)) {
    const owned = new Float64Array(u.players.length); plans[name] = LEAGUES.map((l, j) => { const D = draft(u, l, hashSeed('draft', seed, j), V[j], rule, owned); for (const i of D.teams[D.slot]) owned[i]++; const S = startingSlots(l); D.score = D.teams.map((T) => makeLineupScorer(T.map((i) => u.players[i]), S)); const T = D.teams[D.slot], hon = T.map((i) => (u.players[i].ppg + TRUE * d[i]) * ratio[j][i]); D.points = D.score[D.slot](Float64Array.from(hon)); // honest preseason projection
      const all = T.map((i, k) => [i, hon[k]]).sort((a, b) => b[1] - a[1]), at = S.map(() => null), ok = (s, i) => ({ FLEX: [1, 2, 3], SUPER_FLEX: [0, 1, 2, 3], QB: [0], RB: [1], WR: [2], TE: [3] }[s]).includes(posIx(u.players[i])), seat = (i, seen) => S.some((s, k) => { if (seen[k] || !ok(s, i)) return false; seen[k] = 1; if (at[k] == null || seat(at[k], seen)) { at[k] = i; return true; } return false; }); for (const [i] of all) seat(i, []); D.first = new Set(at); return D; });
    let sh = 0; for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) for (const i of plans[name][a].first) sh += plans[name][b].first.has(i) / 10; const cnt = new Map(); for (const D of plans[name]) for (const i of D.first) cnt.set(i, (cnt.get(i) || 0) + 1);
    out[name] = { points: plans[name].reduce((s, D) => s + D.points, 0) / 5, shared: sh, most: Math.max(...cnt.values()), n: 0, titles: Array(6).fill(0), po: Array(6).fill(0), tt: 0, t1: 0, wk: 0, wv: 0, bb: 0, b1: 0 };
  }
  for (let s = 0; s < SEASONS; s++) { const N = nfl(u, d, hashSeed('nfl', seed, s)); for (const name of Object.keys(RULES)) { const R = plans[name].map((D, j) => season(u, LEAGUES[j], D, N, ratio[j], hashSeed('sch', seed, s, j))), o = out[name], T = R.reduce((a, x) => a + x.title, 0), Q = R.reduce((a, x) => a + x.playoff, 0), Bt = R.reduce((a, x) => a + x.best, 0); o.n++; o.titles[T]++; o.po[Q]++; o.t1 += T; o.tt += T * (T - 1); o.b1 += Bt; o.bb += Bt * (Bt - 1);
    for (let a = 0; a < 5; a++) for (let w_ = 0; w_ < REG; w_++) { o.wv += R[a].rel[w_] ** 2 / 5; for (let b = a + 1; b < 5; b++) o.wk += R[a].rel[w_] * R[b].rel[w_] / 10; } } }
  return out;
}

const [cmd, ...a] = process.argv.slice(2);
if (cmd === 'run') { const w = +a[0], from = +a[1], k = +a[2], t0 = Date.now(), all = []; for (let i = 0; i < k; i++) all.push(world(1000 + from + i, w)); writeFileSync(a[3], JSON.stringify({ w, size: SIZE, all })); console.log(k, 'worlds', Math.round((Date.now() - t0) / 1000), 's'); }
if (cmd === 'merge') {
  const files = a.map((x) => JSON.parse(readFileSync(x))), out = { _meta: { label: 'SYNTHETIC', real_inputs: 'same-team correlations, spreads, 24% of an own opinion comes true', leagues: 'three dynasty and two redraft presets without K and DEF', intervals: '95%, whole worlds (player universe and five drafts) resampled', seasons_per_world: SEASONS } };
  for (const key of [...new Set(files.map((x) => `${x.w} ${x.size ?? 0.6}`))]) {
    const [w, size] = key.split(' ').map(Number), all = files.filter((x) => x.w === w && (x.size ?? 0.6) === size).flatMap((x) => x.all), names = Object.keys(all[0]), r = rng(7), sum = (ix, n, f) => ix.reduce((s, i) => s + f(all[i][n]), 0), base = names[0];
    const stat = { titles: [(o) => o.t1, (o) => o.n], atLeastOne: [(o) => o.n - o.titles[0], (o) => o.n], twoOrMore: [(o) => o.n - o.titles[0] - o.titles[1], (o) => o.n], noPlayoffsAnywhere: [(o) => o.po[0], (o) => o.n], playoffs: [(o) => o.po.reduce((s, x, i) => s + x * i, 0), (o) => o.n], pointsPerWeek: [(o) => o.points, () => 1], sharedStartersPerPair: [(o) => o.shared, () => 1], mostTeamsWithOneStarter: [(o) => o.most, () => 1], weeklyCorrelation: [(o) => o.wk, (o) => o.wv] }, ids = all.map((_, i) => i), boots = Array.from({ length: 400 }, () => ids.map(() => Math.floor(r() * ids.length))), ci = (v) => { v.sort((x, y) => x - y); return [v[9], v[389]].map((x) => +x.toFixed(4)); }, res = {};
    for (const n of names) { res[n] = {}; for (const [k, [f, g]] of Object.entries(stat)) { const q = (ix, m) => sum(ix, m, f) / sum(ix, m, g); res[n][k] = { v: +q(ids, n).toFixed(4), ci: ci(boots.map((ix) => q(ix, n))) }; if (n !== base) Object.assign(res[n][k], { diff: +(q(ids, n) - q(ids, base)).toFixed(4), diffCi: ci(boots.map((ix) => q(ix, n) - q(ix, base))) }); }
      const N = sum(ids, n, (o) => o.n), p = sum(ids, n, (o) => o.t1) / N / 5; res[n].titleCorrelation = +((sum(ids, n, (o) => o.tt) / N / 20 - p * p) / (p * (1 - p))).toFixed(4); res[n].sdOfTitles = +Math.sqrt(sum(ids, n, (o) => o.titles.reduce((s, x, i) => s + x * i * i, 0)) / N - (5 * p) ** 2).toFixed(4); const pb = sum(ids, n, (o) => o.b1) / N / 5; res[n].bestTeamCorrelation = +((sum(ids, n, (o) => o.bb) / N / 20 - pb * pb) / (pb * (1 - pb))).toFixed(4); }
    out[`own opinion at ${Math.round(w * 100)}%${size === 0.6 ? '' : `, size ${size}`}`] = { worlds: all.length, seasons: all.length * SEASONS, rules: res };
    console.log('w', w, 'size', size, 'worlds', all.length); for (const n of names) { const o = res[n], f = (k, d = 3) => `${o[k].v.toFixed(d)}${o[k].diff == null ? '' : ` (${(o[k].diff >= 0 ? '+' : '') + o[k].diff.toFixed(d)} [${o[k].diffCi.map((x) => x.toFixed(d)).join(',')}])`}`; console.log(n.padEnd(38), 'pts', f('pointsPerWeek', 2), 'shared', o.sharedStartersPerPair.v.toFixed(2), 'most', o.mostTeamsWithOneStarter.v.toFixed(1), '| titles', f('titles'), '| >=1', f('atLeastOne'), '| >=2', f('twoOrMore'), '| no po', f('noPlayoffsAnywhere'), '| r wk', o.weeklyCorrelation.v.toFixed(3), 'title', o.titleCorrelation, 'best', o.bestTeamCorrelation); }
  }
  writeFileSync(new URL('./results/portfolio_sim.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
}
