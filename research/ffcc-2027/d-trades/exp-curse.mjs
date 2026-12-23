// The winner's curse: the best-looking of N trades is partly the biggest error. How much of the promised gain is real, and which correction repairs it?
// Run: node research/ffcc-2027/d-trades/exp-curse.mjs synthetic   -> results/curse_synthetic.json (made-up leagues with known truth)
//      node research/ffcc-2027/d-trades/exp-curse.mjs real        -> results/curse_real_points.json (real players, seasons 2020 to 2026, needs real_curse_data.py)
// Promised = gain of the weekly line-up under the beliefs of that method. True = the same trade scored with what the players really did; line-ups are set by the
// consensus in every method, so methods differ only in the trade they pick. Candidates: 1 or 2 for 1 or 2, price ratio within 1.25.
import { readFileSync, writeFileSync } from 'node:fs';
import { quickLineup } from './desk.mjs';
import { rng, normal, hashSeed } from '../shared/js/prng.mjs';

const mode = process.argv[2] || 'synthetic', POS = ['QB', 'RB', 'WR', 'TE'], SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX'], FITS = { FLEX: [1, 2, 3], SUPER_FLEX: [0, 1, 2, 3] }, quick = quickLineup(SLOTS, POS.map((p) => [p])), NS = [1, 10, 100, 1000, 10000], M = NS.at(-1);
const room0 = Array.from({ length: 16 }, (_, g) => SLOTS.filter((s) => (FITS[s] ?? [POS.indexOf(s)]).some((k) => g >> k & 1)).length), groups = POS.map((_, k) => room0.map((_, g) => g).filter((g) => g >> k & 1));
function score(ids, order, truth, pos) { const l = [...ids].sort((a, b) => order[b] - order[a]), room = [...room0]; let t = 0; for (const i of l) { const x = Math.min(1, ...groups[pos[i]].map((g) => room[g])); if (x > 0) { for (const g of groups[pos[i]]) room[g] -= x; t += x * truth[i]; } } return t; }

// world: { pos, cons, truth, price, own:[a,b], teams:[[ids]], wire:[ids] }
function run(w, me, methods, rand) {
  const mine = [...w.teams[me], ...w.wire], n = w.cons.length, at = methods.beliefs.map((b) => { const l = [...mine].sort((x, y) => b[y] - b[x]), ix = new Int32Array(n).fill(-1); l.forEach((p, i) => { ix[p] = i; }); return { ix, base: { n: l.length, v: l.map((i) => b[i]), s: l.map(() => 1), k: l.map((i) => w.pos[i]) }, marks: new Uint8Array(l.length) }; }), zero = at.map((a) => quick(a.base)), cand = [];
  const pool = w.teams.map((t) => t.filter((i) => w.price[i] > 0)); let guard = 0;
  while (cand.length < M && guard++ < 4e6) {
    const j = Math.floor(rand() * w.teams.length); if (j === me) continue; const draw = (p) => { const a = p[Math.floor(rand() * p.length)]; if (rand() < 0.5) return [a]; const b = p[Math.floor(rand() * p.length)]; return a === b ? [a] : [a, b]; }, S = draw(pool[me]), T = draw(pool[j]), r = S.reduce((s, i) => s + w.price[i], 0) / T.reduce((s, i) => s + w.price[i], 0); if (r <= 1.25 && r >= 0.8) cand.push([S, T]);
  }
  const best = methods.list.map(() => ({ v: -Infinity, c: null, p: 0 })), out = [], base = score(mine, w.cons, w.truth, w.pos), P = new Float64Array(at.length);
  for (let i = 0; i < cand.length; i++) {
    const [S, T] = cand[i];
    for (let q = 0; q < at.length; q++) { const a = at[q], b = methods.beliefs[q]; for (const s of S) a.marks[a.ix[s]] = 1; const add = T.map((t) => ({ v: b[t], s: 1, k: w.pos[t] })); if (add.length > 1 && add[0].v < add[1].v) add.reverse(); P[q] = quick(a.base, a.marks, add) - zero[q]; for (const s of S) a.marks[a.ix[s]] = 0; }
    methods.list.forEach((m, k) => { const v = m.rank(P, S, T, i + 1), o = best[k]; if (v > o.v) { o.v = v; o.c = cand[i]; o.p = (m.promise ?? m.rank)(P, S, T, i + 1); o.fit = P[0]; } });
    if (NS.includes(i + 1)) out.push(best.map((o) => { if (!o.c) return null; const [S1, T1] = o.c, t = score([...mine.filter((x) => !S1.includes(x)), ...T1], w.cons, w.truth, w.pos) - base; return [o.p, t, o.fit]; }));
  }
  return out;
}
// Beliefs: 0 consensus, then own opinions moved by a share of the way. Every method picks one trade out of the first N.
// inside: a smaller share for one player against the others at his position; the level of the whole position moves by k (own first source only).
function methodsFor(w, k, sdOf, inside) {
  const mix = (a, t) => w.cons.map((c, i) => c + t * (a[i] - c)), [a, b] = w.own, avg = a.map((x, i) => (x + b[i]) / 2), beliefs = [w.cons, mix(a, 1), mix(a, k), mix(a, Math.min(1, 2 * k)), mix(a, k / 2), mix(b, 1), mix(avg, 1)].map((x) => Float64Array.from(x)); if (inside !== undefined) { const lv = POS.map((_, g) => mean(a.map((x, i) => (w.pos[i] === g ? x - w.cons[i] : NaN)).filter(Number.isFinite))); beliefs.push(Float64Array.from(w.cons.map((c, i) => c + k * lv[w.pos[i]] + inside * (a[i] - c - lv[w.pos[i]])))); }
  const noise = (S, T) => Math.sqrt([...S, ...T].reduce((s, i) => s + sdOf(i) ** 2, 0));
  return { beliefs, list: [
    { name: 'market only (share 0)', rank: (P) => P[0] }, { name: 'no correction (share 1)', rank: (P) => P[1] }, { name: 'measured share', rank: (P) => P[2] }, { name: 'twice the measured share', rank: (P) => P[3] }, { name: 'half the measured share', rank: (P) => P[4] },
    { name: 'two sources must agree', rank: (P) => Math.min(P[1], P[5]) }, { name: 'average of two sources', rank: (P) => P[6] }, { name: 'penalty for the number searched', rank: (P, S, T, n) => P[1] - noise(S, T) * Math.sqrt(2 * Math.log(Math.max(2, n))) / 2 }, { name: 'only if promised 3 or more', rank: (P) => (P[1] >= 3 ? P[1] : -Infinity) }, ...(inside === undefined ? [] : [{ name: 'measured share, smaller inside a position', rank: (P) => P[7] }]),
  ] };
}
const mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : NaN), r2 = (x) => (Number.isFinite(x) ? +x.toFixed(2) : null);
function summary(runs, names, unit) { // runs: [{ unit, out }]; interval: whole units resampled
  const res = {}; let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, units = [...new Set(runs.map((r) => r.unit))];
  names.forEach((nm, m) => { res[nm] = {}; NS.forEach((N, q) => {
    const by = units.map((u) => runs.filter((r) => r.unit === u).map((r) => r.out[q]?.[m]).filter(Boolean)), flat = by.flat(); if (!flat.length) return; const stat = (l) => { const f = l.flat(), p = mean(f.map((x) => x[0])), t = mean(f.map((x) => x[1])); return [p, t, t / p]; }, b = Array.from({ length: 500 }, () => stat(by.map(() => by[Math.floor(rnd() * by.length)]))), ci = (i) => { const v = b.map((x) => x[i]).filter(Number.isFinite).sort((x, y) => x - y); return [v[Math.floor(0.025 * v.length)], v[Math.floor(0.975 * v.length)]].map(r2); }, [p, t, ratio] = stat(by);
    res[nm][N] = { promised: r2(p), real: r2(t), realCI: ci(1), shareReal: r2(ratio), shareRealCI: ci(2), badForOwner: r2(mean(flat.map((x) => (x[1] < 0 ? 1 : 0)))), fitPart: r2(mean(flat.map((x) => x[2]))), trades: flat.length }; }); });
  // Same leagues, same candidates: real gain of each method minus the uncorrected one at the largest N.
  const last = NS.length - 1, ref = names.indexOf('no correction (share 1)'), against = {}; names.forEach((nm, m) => { const by = units.map((u) => runs.filter((r) => r.unit === u && r.out[last]?.[m] && r.out[last]?.[ref]).map((r) => r.out[last][m][1] - r.out[last][ref][1])), b = Array.from({ length: 1000 }, () => mean(by.map(() => by[Math.floor(rnd() * by.length)]).flat())).sort((x, y) => x - y); against[nm] = [mean(by.flat()), b[25], b[974]].map(r2); });
  return { units: units.length, unit, methods: res, realGainAgainstNoCorrection: against };
}
function deal(w, teams, size, rand) { // snake draft by consensus price with some noise; keeps line-ups sensible
  const need = { 0: 3, 1: 6, 2: 7, 3: 2 }, left = new Set(w.price.map((_, i) => i)), out = Array.from({ length: teams }, () => []); const key = w.price.map((p) => p * Math.exp(0.25 * normal(rand)));
  const order = [...left].sort((a, b) => key[b] - key[a]);
  for (let r = 0; r < size; r++) for (let t = 0; t < teams; t++) { const i = r % 2 ? teams - 1 - t : t, count = (k) => out[i].filter((x) => w.pos[x] === k).length, x = order.find((q) => left.has(q) && count(w.pos[q]) < need[w.pos[q]] + (r > size - 4 ? 2 : 0)); if (x === undefined) continue; left.delete(x); out[i].push(x); }
  w.teams = out; const free = [...left]; w.wire = POS.map((_, k) => { const l = free.filter((i) => w.pos[i] === k).sort((a, b) => w.cons[b] - w.cons[a]); return l[Math.min(2, l.length - 1)]; }).filter((x) => x !== undefined); return w;
}
function addPrices(w, teams) { const starters = { 0: 1.8, 1: 2.4, 2: 3.4, 3: 1.4 }; const rep = POS.map((_, k) => { const l = w.cons.filter((_, i) => w.pos[i] === k).sort((a, b) => b - a); return l[Math.min(l.length - 1, Math.round(starters[k] * teams * 1.25))]; }); w.price = w.cons.map((c, i) => Math.max(0.15, c - rep[w.pos[i]] + 0.4)); return w; }

if (mode === 'synthetic') {
  const worlds = Number(process.argv[3] || 150), base = JSON.parse(readFileSync(new URL('../shared/params/base.json', import.meta.url))).pos, count = { QB: 36, RB: 72, WR: 84, TE: 30 }, res = {};
  const ids = POS.flatMap((p, k) => base[p].ppgByPreseasonRank.slice(0, count[p]).map((c) => [k, c]));
  for (const [k, so] of [[0, 2], [0.15, 1], [0.15, 2], [0.15, 3], [0.3, 2], [0.5, 2], [0.8, 2]]) {
    const runs = []; let names;
    for (let s = 0; s < worlds; s++) {
      const rand = rng(hashSeed('curse', s)), w = { pos: ids.map((x) => x[0]), cons: ids.map((x) => x[1]) }, sd = w.cons.map((c) => Math.min(3.1, c / 2.2)); w.truth = w.cons.map((c, i) => Math.max(0, c + sd[i] * normal(rand)));
      const opin = () => { const a = k * so * so / 9.61, e = Math.sqrt(Math.max(0, so * so - a * a * 9.61)); return w.cons.map((c, i) => c + a * (w.truth[i] - c) + (sd[i] / 3.1) * e * normal(rand)); }; w.own = [opin(), opin()];
      deal(addPrices(w, 12), 12, 15, rand); const m = methodsFor(w, k, (i) => so * sd[i] / 3.1); names = m.list.map((x) => x.name); runs.push({ unit: s, out: run(w, s % 12, m, rand) });
    }
    res[`reliability ${k}, opinions differ by ${so} points`] = summary(runs, names, 'made-up league'); console.log(k, so);
  }
  writeFileSync(new URL('./results/curse_synthetic.json', import.meta.url), JSON.stringify({ _meta: { label: 'SYNTHETIC', world: '12 teams, 15 real-shaped rosters slots each, consensus is right on average, truth differs by up to 3.1 points a game (seasonSd of the lab)', reliability: 'share of a private deviation from the consensus that comes true on average', candidates: NS, interval: '95%, leagues resampled' }, res }, null, 1));
  for (const [t, r] of Object.entries(res)) { console.log(t, JSON.stringify(r.realGainAgainstNoCorrection)); for (const [n, v] of Object.entries(r.methods)) console.log('  ', n.padEnd(34), NS.map((N) => (v[N] ? `${N}: ${v[N].promised} -> ${v[N].real} (${Math.round(100 * v[N].badForOwner)}% bad)` : '-')).join(' | ')); }
} else {
  const data = JSON.parse(readFileSync(`${process.env.FFCC_TRADES_TMP || '/tmp/d-trades'}/real_points.json`)), drafts = Number(process.argv[3] || 40), out = {};
  for (const [fmt, D] of Object.entries(data.formats)) {
    const runs = []; let names; const ks = {}, ki = {}; // ki: the same share measured inside positions, from earlier seasons only
    const inside = (S) => { let xy = 0, xx = 0; for (const q of D.seasons) if (q.season < S.season) for (const g of POS) { const ix = q.pos.flatMap((p, i) => (p === g ? [i] : [])), mx = mean(ix.map((i) => q.own[i] - q.cons[i])), my = mean(ix.map((i) => q.real[i] - q.cons[i])); for (const i of ix) { const x = q.own[i] - q.cons[i] - mx; xy += x * (q.real[i] - q.cons[i] - my); xx += x * x; } } return Math.max(0, xy / xx); };
    for (const S of D.seasons.filter((x) => x.kBefore !== null)) { ks[S.season] = S.kBefore; ki[S.season] = +inside(S).toFixed(3); for (let s = 0; s < drafts; s++) { const rand = rng(hashSeed('real', S.season, s)), w = { pos: S.pos.map((p) => POS.indexOf(p)), cons: S.cons, own: [S.own, S.tree], truth: S.real }; deal(addPrices(w, 12), 12, 14, rand); const m = methodsFor(w, S.kBefore, () => S.sdOwn, ki[S.season]); names = m.list.map((x) => x.name); runs.push({ unit: S.season, out: run(w, s % 12, m, rand) }); } }
    out[fmt] = { reliabilityMeasuredBefore: ks, insideAPositionMeasuredBefore: ki, reliability: D.reliability, ...summary(runs, names, 'season') };
    console.log(fmt, JSON.stringify(out[fmt].realGainAgainstNoCorrection)); for (const [n, v] of Object.entries(out[fmt].methods)) console.log('  ', n.padEnd(34), NS.map((N) => (v[N] ? `${N}: ${v[N].promised} -> ${v[N].real} [${v[N].realCI}] ${Math.round(100 * v[N].badForOwner)}%` : '-')).join(' | '));
  }
  writeFileSync(new URL('./results/curse_real_points.json', import.meta.url), JSON.stringify({ _meta: { label: 'REAL points, invented leagues', source: 'preseason consensus (FantasyPros via DynastyProcess), workstream E own model trained on earlier seasons only, points per game really scored; leagues are random drafts of these real players', whose: 'the opinion that was weighed is the model of workstream E, not the ranking of the owner', caveat: 'the share 0.24 has the interval [0.13, 0.34] when players are resampled, and is 0.15 [0.04, 0.27] inside a position (review/1, a9_curse.json); seven seasons, 2020 to 2026, and 2026 is still being played; players who did not play are left out', candidates: NS, interval: '95%, seasons resampled' }, ...out }, null, 1));
}
