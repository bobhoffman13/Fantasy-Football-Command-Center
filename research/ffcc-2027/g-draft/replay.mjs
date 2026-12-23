/** Replays whole REAL seasons: same rooms, same luck, one seat, one strategy at a time.
 *    node research/ffcc-2027/g-draft/replay.mjs run --cell=12one --view=real --drafts=96 --tag=main [--ppr=1] [--strategies=rule,vor,engine] [--loose=1.5]
 *    node research/ffcc-2027/g-draft/replay.mjs report --tag=main
 *  view=real       the season that followed. Unit of evidence: the season (6 at most).
 *  view=resampled  each player gets the real season of a similarly ranked player of ANOTHER year (curves fitted without that year). Same unit, less luck of
 *                  single players; it asks what each year's rank-to-points pattern was worth to a strategy. */
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { makeBoard, NEUTRAL } from './draft.mjs';
import { CURVES, FORMATS, donorMap, leagueOf, listOf, loadSeason, outcome, scoreTeams } from './season.mjs';
import { STRATEGIES, MANAGERS, DERIVED, engine, ownList, ownApp, ownNeed, makeRoom, overReplacement, runDraft } from './simulate.mjs';
import { hashSeed, normal, rng } from '../shared/js/prng.mjs';

const arg = Object.fromEntries(process.argv.slice(3).map((a) => a.replace(/^--/, '').split('='))), HERE = new URL('.', import.meta.url).pathname, OUT = `${HERE}results`;
export const ROOMS = existsSync(`${HERE}params/room.json`) ? JSON.parse(readFileSync(`${HERE}params/room.json`)) : { managed: NEUTRAL, sharp: NEUTRAL };
const oneEach = (sf) => (p, held) => { const n = held.filter((h) => h.pos === p).length; return p === 0 ? n < (sf ? 3 : 1) : p === 3 ? n < 1 : true; };
export const VARIANTS = {
  'engine d0': engine({ depth: 0, consensus: 0 }), 'engine d1': engine({ depth: 1, consensus: 0 }), 'engine d2': engine({ depth: 2, consensus: 0 }), 'engine d3': engine({ depth: 3, consensus: 0 }), 'engine all': engine({ depth: 'all', consensus: 0 }),
  'engine d1, no learning': engine({ depth: 1, learn: false, consensus: 0 }), 'engine d1, ignores rosters of others': engine({ depth: 1, useAppetite: false, consensus: 0 }), 'engine d1, one QB one TE': { pick: (c) => engine({ depth: 1, only: oneEach(c.sf), consensus: 0 }).pick(c) },
  'engine d2, one QB one TE': { pick: (c) => engine({ depth: 2, only: oneEach(c.sf), consensus: 0 }).pick(c) }, 'engine d1, kicker any time': engine({ depth: 1, lateKickers: false, consensus: 0 }),
  'engine d1, 30% consensus': engine({ depth: 1, consensus: 0.3 }), 'engine d1, 50% consensus': engine({ depth: 1, consensus: 0.5 }), 'engine d1, 70% consensus': engine({ depth: 1, consensus: 0.7 }), 'engine d0, 50% consensus': engine({ depth: 0, consensus: 0.5 }), 'engine d2, 50% consensus': engine({ depth: 2, consensus: 0.5 }), 'own list, simple rule': ownList, 'own list, app': ownApp, 'own list, starters first': ownNeed,
};
const right = [];                                                            // how often an invented owner's disagreement with the market points the right way
export function setup(year, f, key, { ppr = 0.5, curves = null, sd = 1, plays = null, skill = null, noise = 0 } = {}) {
  const s = loadSeason(year), list = listOf(s, f.sf); let board = makeBoard(list, { league: leagueOf(f, ppr), curves: curves || CURVES[key] });
  board.spread = board.ids.map((i) => list.find((p) => p.id === i).spread); board.team = board.ids.map((i) => s.players[+i].team); board.src = board.ids.map(Number);
  if (sd !== 1) for (let i = 0; i < board.n; i++) board.sd[i] = Math.max(0.05, board.sd[i] * sd); if (plays) board.plays.fill(plays);
  if (skill != null) {                                                       // an owner with his own ranks: noise (in points a game) plus a share of what the market missed; he gives RANKS, as in the app, not points
    const g = rng(hashSeed('own', year)), mine = new Map(); let hit = 0, seen = 0; for (let i = 0; i < board.n; i++) { const j = board.src[i], z = normal(g); if (board.pos[i] > 3) continue; let gp = 0, t = 0; for (let w = 0; w < s.usable; w++) if (s.act[w * s.n + j] > 0) { gp++; t += s.pts[w * s.n + j] + (ppr - 0.5) * s.rec[w * s.n + j]; } const miss = gp >= 4 ? t / gp - board.mu[i] : 0, d = skill * miss + noise * z; if (gp >= 4 && board.rank[i] <= 160) { seen++; hit += miss * d > 0; } mine.set(board.ids[i], board.rank[i] * Math.exp(-d / 1.6)); }
    const b = makeBoard(list.map((p) => (mine.has(p.id) ? { ...p, myRank: Math.max(1, mine.get(p.id)) } : p)), { league: leagueOf(f, ppr), curves: curves || CURVES[key] }); for (const k of ['spread', 'team', 'src']) b[k] = b.ids.map((id) => board[k][board.index.get(id)]); board = b; right.push(hit / seen);
  }
  return { s, board, vor: overReplacement(board, f.slots, f.teams), nfl: [...new Set(board.team)].filter(Boolean) };
}

function run() {
  const cell = arg.cell || '12one', f = FORMATS[cell], view = arg.view || 'real', n = +(arg.drafts || 48), ppr = +(arg.ppr || 0.5), tag = arg.tag || 'main', loose = +(arg.loose || 1), hi = +(arg.waiver || 8), t0 = Date.now(), kind = arg.room || 'managed';
  const names = (arg.strategies || Object.keys(STRATEGIES).join('|')).split('|'), get = (k) => STRATEGIES[k] || VARIANTS[k], years = (arg.years || '2020,2021,2022,2023,2024,2025').split(',').map(Number).filter((y) => !f.sf || y > 2020);
  const res = {}, put = (unit, k, o, seat, base) => { const r = (res[unit] ??= {})[k] ??= { n: 0, points: 0, allPlay: 0, playoffs: 0, title: 0, d: 0, d2: 0, slot: [0, 0, 0], ns: [0, 0, 0], qb: 0, rb: 0, wr: 0, te: 0 }; r.n++; for (const m of ['points', 'allPlay', 'playoffs', 'title']) r[m] += o[m] ?? 0; const x = o.allPlay - base.allPlay; r.d += x; r.d2 += x * x; const z = Math.floor(3 * seat / f.teams); r.slot[z] += x; r.ns[z]++; o.mix.forEach((v, i) => { r[['qb', 'rb', 'wr', 'te'][i]] += v; }); };
  const play = (set, k, unit, scoreOf, reps) => {
    const { board, vor, nfl } = set, seat = k % f.teams, room = makeRoom({ teams: f.teams, seed: hashSeed(cell, set.s.year, k), room: ROOMS[kind], looseness: loose, board, nfl, mix: arg.mix === 'derived' ? DERIVED : MANAGERS });
    const done = names.map((nm) => { const d = runDraft({ board, slots: f.slots, teams: f.teams, rounds: f.rounds, room, strategies: { [seat]: get(nm) }, vor, engineRoom: ROOMS[arg.belief || kind] }), mix = [0, 0, 0, 0]; for (const j of d.rosters[seat]) if (board.pos[j] < 4) mix[board.pos[j]]++; return { nm, mix, r: d.rosters.map((x) => x.map((j) => board.src[j])) }; });
    for (let q = 0; q < reps; q++) { const sc = scoreOf(q), o = done.map((d) => ({ ...sc(d.r, seat, k), mix: d.mix })), b = o[Math.max(0, names.indexOf(arg.base || 'rule'))]; done.forEach((d, i) => put(unit, d.nm, o[i], seat, b)); }
  };
  if (view === 'real') for (const y of years) { const set = setup(y, f, arg.loo ? `loo${y}` : String(y), { ppr, sd: +(arg.sd || 1), plays: arg.plays ? +arg.plays : null, skill: arg.skill != null ? +arg.skill : null, noise: +(arg.noise || 0) }); for (let k = 0; k < n; k++) play(set, k, y, () => (r, seat, kk) => outcome(scoreTeams(set.s, r, f, { ppr, hi, lo: +(arg.waiverLo || 3) }), f.teams, set.s.usable, seat, { reg: set.s.reg, po: f.po, seed: kk }), 1); }
  else for (const d of years) { const don = loadSeason(d); for (const y of years) { if (y === d) continue; const set = setup(y, f, `loo${d}`, { ppr, sd: +(arg.sd || 1), plays: arg.plays ? +arg.plays : null, skill: arg.skill != null ? +arg.skill : null, noise: +(arg.noise || 0) }); for (let k = 0; k < n; k++) play(set, k + 1000, d, (q) => { const g = rng(hashSeed('donor', d, y, k, q)), donor = { season: don, map: donorMap(set.s, don, g) }; return (r, seat, kk) => outcome(scoreTeams(set.s, r, f, { ppr, donor, hi }), f.teams, don.usable, seat, { reg: don.reg, po: f.po, seed: kk + q, sims: 0 }); }, 6); } }
  const o = {}; for (const [u, rs] of Object.entries(res)) { o[u] = {}; for (const [k, r] of Object.entries(rs)) o[u][k] = { n: r.n, ...Object.fromEntries(['points', 'allPlay', 'playoffs', 'title'].map((m) => [m, +(r[m] / r.n).toFixed(4)])), d: +(r.d / r.n).toFixed(4), se: +Math.sqrt(Math.max(0, r.d2 / r.n - (r.d / r.n) ** 2) / r.n).toFixed(4), slot: r.slot.map((v, i) => +(v / Math.max(1, r.ns[i])).toFixed(4)), mix: ['qb', 'rb', 'wr', 'te'].map((m) => +(r[m] / r.n).toFixed(1)) }; }
  mkdirSync(`${OUT}/replay`, { recursive: true }); const file = `${OUT}/replay/${tag}.${view}.${cell}.json`, old = arg.add && existsSync(file) ? JSON.parse(readFileSync(file)) : null;
  if (old) for (const u of Object.keys(o)) o[u] = { ...old.seasons[u], ...o[u] };
  writeFileSync(file, JSON.stringify({ _meta: { label: view === 'real' ? 'REAL outcomes, simulated rooms' : 'REAL outcomes resampled among similarly ranked players, simulated rooms', cell, view, ppr, drafts: n, room: kind, belief: arg.belief || kind, managers: arg.mix || 'ten types', sd: +(arg.sd || 1), skill: arg.skill ?? null, ownRanksPointTheRightWay: right.length ? +(right.reduce((a, b) => a + b, 0) / right.length).toFixed(3) : undefined, noise: +(arg.noise || 0), curves: view === 'real' ? (arg.loo ? 'every other season' : 'earlier seasons only') : 'every season except the outcome season', loose, waiver: [+(arg.waiverLo || 3), hi], base: arg.base || 'rule', d: 'all-play win rate minus the base strategy, same rooms', seconds: Math.round((Date.now() - t0) / 1000) }, seasons: o }));
  console.log(tag, view, cell, `${Math.round((Date.now() - t0) / 1000)}s`);
}
const T = { 1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571, 6: 2.447, 7: 2.365 };
export function tInterval(v) { const n = v.length, m = v.reduce((a, b) => a + b, 0) / n, s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)), h = T[n - 1] * s / Math.sqrt(n); return { mean: m, lo: m - h, hi: m + h, n, better: v.filter((x) => x > 0).length, withoutBest: (v.reduce((a, b) => a + b, 0) - Math.max(...v)) / (n - 1) }; }
export function pooled(tag, view, metric = 'allPlay', base = 'rule', cells = Object.keys(FORMATS)) {
  const by = {}; for (const c of cells) { const file = `${OUT}/replay/${tag}.${view}.${c}.json`; if (!existsSync(file)) continue; for (const [y, rs] of Object.entries(JSON.parse(readFileSync(file)).seasons)) for (const [k, r] of Object.entries(rs)) if (rs[base]) ((by[k] ??= {})[y] ??= []).push([r[metric] - rs[base][metric], r[metric]]); }
  return Object.fromEntries(Object.entries(by).map(([k, ys]) => { const v = Object.values(ys).map((a) => a.reduce((s, x) => s + x[0], 0) / a.length), l = Object.values(ys).map((a) => a.reduce((s, x) => s + x[1], 0) / a.length); return [k, { level: l.reduce((a, b) => a + b, 0) / l.length, ...tInterval(v), seasons: Object.fromEntries(Object.keys(ys).map((y, i) => [y, +v[i].toFixed(4)])) }]; }));
}
function report() {
  const tag = arg.tag || 'main', base = arg.base || 'rule', files = readdirSync(`${OUT}/replay`).filter((x) => x.startsWith(`${tag}.`)), f1 = (x) => (100 * x).toFixed(1);
  for (const view of ['real', 'resampled']) { if (!files.some((x) => x.includes(`.${view}.`))) continue; for (const cells of [Object.keys(FORMATS), ...(arg.cells ? Object.keys(FORMATS).map((c) => [c]) : [])]) { const p = pooled(tag, view, 'allPlay', base, cells), q = pooled(tag, view, 'points', base, cells), z = pooled(tag, view, 'title', base, cells); if (!Object.keys(p).length) continue; console.log(`\n${tag} ${view} ${cells.join(' ')}: all-play win rate, points, difference to '${base}' in percentage points (95% t interval over seasons), seasons better, without its best season, points a week, title %`);
    for (const [k, r] of Object.entries(p).sort((a, b) => b[1].mean - a[1].mean)) console.log(k.padEnd(36), f1(r.level), `${f1(r.mean)} (${f1(r.lo)} to ${f1(r.hi)})`, `${r.better}/${r.n}`, `wo ${f1(r.withoutBest)}`, `pts ${q[k].mean.toFixed(2)} (${q[k].lo.toFixed(1)} to ${q[k].hi.toFixed(1)})`, view === 'real' ? `title ${f1(z[k].level)}` : '', Object.values(r.seasons).map(f1).join(' ')); } }
}
if (process.argv[1]?.endsWith('replay.mjs')) { if (process.argv[2] === 'report') report(); else if (process.argv[2] === 'run') run(); }
