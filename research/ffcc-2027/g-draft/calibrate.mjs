/** Do simulated rooms scatter like real ones, and does "he lasts to your next pick" hold in rooms the forecast was not built for? SYNTHETIC drafts on REAL
 *  consensus lists.   node research/ffcc-2027/g-draft/calibrate.mjs     -> results/calibration.json */
import { writeFileSync, readFileSync } from 'node:fs';
import { forecast } from './draft.mjs';
import { FORMATS } from './season.mjs';
import { DERIVED, MANAGERS, makeRoom, runDraft } from './simulate.mjs';
import { ROOMS, setup } from './replay.mjs';
import { hashSeed } from '../shared/js/prng.mjs';

const real = JSON.parse(readFileSync(new URL('results/availability.json', import.meta.url))), EDGE = [0, 12, 24, 48, 72, 96, 120, 150, 180], YEARS = [2021, 2022, 2023, 2024, 2025], out = { _meta: { label: 'SYNTHETIC drafts on REAL consensus lists', years: YEARS, spread: 'standard deviation of (pick minus list rank) by list rank' }, spread: {}, forecast: {} };
const phi = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), y = 1 - 0.3989422804 * Math.exp(-x * x / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x >= 0 ? y : 1 - y; };
for (const [cell, kinds] of [['12one', [['sharp', 1], ['sharp', 0.6], ['managed', 0.8], ['managed', 1.3], ['sharp', 0.8, 1], ['managed', 0.8, 1], ['managed', 1, 1]]], ['12sf', [['sharp', 1], ['managed', 0.8], ['managed', 1.3], ['managed', 0.8, 1], ['managed', 1, 1]]]]) for (const [kind, loose, derived] of kinds) {
  const f = FORMATS[cell], S = EDGE.map(() => [0, 0, 0]), half = [], label = `${kind} x${loose}, ${derived ? 'derived mix' : 'ten types'}`; let bad = 0, tot = 0;
  for (const y of YEARS) { const { board, nfl } = setup(y, f, String(y)); for (let k = 0; k < 24; k++) { const d = runDraft({ board, slots: f.slots, teams: f.teams, rounds: f.rounds, room: makeRoom({ teams: f.teams, seed: hashSeed('cal', y, k), room: ROOMS[kind], looseness: loose, board, nfl, mix: derived ? DERIVED : MANAGERS }) }), at = new Map(d.picks.map((p) => [p.id, p.no])), used = new Uint8Array(board.n), hs = Array.from({ length: f.teams }, () => [0, 0, 0, 0]);
    d.picks.forEach((p) => { const j = board.index.get(p.id); let r = 1; for (let i = 0; i < j; i++) r += !used[i]; used[j] = 1; if (p.pos < 4) { const h = hs[p.owner], o = Math.ceil(p.no / f.teams) % 2; h[o] += Math.log(r); h[2 + o]++; } }); half.push(...hs.map((h) => [h[0] / h[2], h[1] / h[3]]));
    for (let i = 0; i < 180; i++) { if (board.pos[i] > 3) continue; const no = at.get(board.ids[i]) ?? f.teams * f.rounds + 6, z = EDGE.findLastIndex((e) => board.rank[i] > e), x = no - board.rank[i]; if (z < 0 || z > 7) continue; S[z][0]++; S[z][1] += x; S[z][2] += x * x; tot++; if (!at.has(board.ids[i])) bad++; } } }
  const mx = [0, 1].map((i) => half.reduce((a, h) => a + h[i], 0) / half.length), cv = (i, j) => half.reduce((a, h) => a + (h[i] - mx[i]) * (h[j] - mx[j]), 0); (out.habits ??= {})[`${cell} ${label}`] = +(cv(0, 1) / Math.sqrt(cv(0, 0) * cv(1, 1))).toFixed(2);
  (out.spread[cell] ??= {})[label] = S.slice(0, 8).map(([n, a, b], i) => ({ rank: `${EDGE[i] + 1}-${EDGE[i + 1]}`, sd: +Math.sqrt(b / n - (a / n) ** 2).toFixed(1), shift: +(a / n).toFixed(1) }));
}
out.spread.real = { 'best ball 2022': real.bestBall.spreadTest, 'managed superflex 2020-2021': real.managedSuperflex.spreadTest };
for (const cell of ['12one', '12sf']) for (const [truth, loose] of [['sharp', 1], ['sharp', 1.6], ['managed', 1], ['managed', 1.6]]) {
  const f = FORMATS[cell], P = {}, sd = real[cell === '12one' ? 'bestBall' : 'managedSuperflex'].normalCurveSd, add = (k, p, y) => { const r = P[k] ??= { b: 0, n: 0, bins: Array.from({ length: 5 }, () => [0, 0, 0]) }; r.b += (p - y) ** 2; r.n++; const z = r.bins[Math.min(4, Math.floor(p * 5))]; z[0] += p; z[1] += y; z[2]++; };
  for (const y of YEARS) { const { board, nfl } = setup(y, f, String(y)); for (let k = 0; k < 10; k++) {
    const d = runDraft({ board, slots: f.slots, teams: f.teams, rounds: f.rounds, room: makeRoom({ teams: f.teams, seed: hashSeed('held', y, k), room: ROOMS[truth], looseness: loose, board, nfl }) }), at = new Map(d.picks.map((p) => [p.id, p.no])), size = f.teams * f.rounds, order = [null, ...d.picks.map((p) => ({ no: p.no, owner: p.owner }))];
    for (let seat = k % 3; seat < f.teams; seat += 3) { const nos = d.picks.filter((p) => p.owner === seat).map((p) => p.no); for (let r = 0; r + 1 < nos.length - 2; r++) { const c = nos[r], nx = nos[r + 1]; if (nx === c + 1) continue; const picks = d.picks.slice(0, c), state = { ok: true, teams: f.teams, size, slots: f.slots, order, picks, clock: c + 1, me: seat };
      const F = {}; for (const b of ['sharp', 'managed']) for (const learn of [false, true]) F[`${b}${learn ? ', learns' : ''}`] = forecast(state, board, { room: ROOMS[b], at: [nx], learn }).chance[0]; const gone = new Set(picks.map((p) => p.id)); let m = 0;
      for (let i = 0; i < board.n && m < 24; i++) { if (gone.has(board.ids[i])) continue; m++; const y1 = (at.get(board.ids[i]) ?? 999) >= nx ? 1 : 0, a = board.rank[i], s = Math.exp(Math.log(sd[0]) + sd[1] * Math.log(a)), up = 1 - phi((nx - .5 - a) / s), dn = 1 - phi((c + .5 - a) / s); for (const [q, S] of Object.entries(F)) add(q, S[i], y1); add('normal curve', Math.min(1, up / Math.max(1e-9, dn)), y1); add('rule: rank later than my next pick', a >= nx ? 1 : 0, y1); } } } } }
  (out.forecast[cell] ??= {})[`room ${truth} x${loose}`] = Object.fromEntries(Object.entries(P).map(([k, r]) => [k, { brier: +(r.b / r.n).toFixed(4), n: r.n, saidHappened: r.bins.map((z) => [+(z[0] / z[2]).toFixed(2), +(z[1] / z[2]).toFixed(2)]) }]));
}
writeFileSync(new URL('results/calibration.json', import.meta.url), JSON.stringify(out, null, 1));
for (const [c, r] of Object.entries(out.spread)) for (const [k, v] of Object.entries(r)) console.log(c.padEnd(6), k.padEnd(30), v.map((x) => x.sd).join(' '), v[0].shift != null ? `| shift ${v.map((x) => x.shift).join(' ')}` : v.map((x) => x.adp).join(' '));
console.log('split-half habit of following the list (real: 0.54 to 0.56 best ball, 0.44 managed)', JSON.stringify(out.habits));
for (const [c, r] of Object.entries(out.forecast)) for (const [k, v] of Object.entries(r)) console.log(c, k, Object.entries(v).map(([a, b]) => `${a} ${b.brier}`).join(' | '), 'n', Object.values(v)[0].n);
