// PART 6. Is the engine right, repeatable, precise and fast enough for a phone? node quality.mjs [--browser] [--only season] [--old path/to/earlier/engine.mjs] writes results/engine_quality.json.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { PRESETS, startingSlots, leaguePpg } from '../shared/js/league.mjs';
import { optimalLineup } from '../shared/js/lineup.mjs';
import { makeLeague } from '../shared/js/fixtures.mjs';
import { rng, normal, shuffle } from '../shared/js/prng.mjs';
import { performance } from 'node:perf_hooks';
import * as now from './engine.mjs';
import { engineFor } from './params.mjs';
const round = (x, n = 3) => +x.toFixed(n), mean = (a) => a.reduce((s, x) => s + x, 0) / a.length, sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
const squad = (L, t) => t.players.filter((id) => !t.taxi.includes(id) && !t.reserve.includes(id)).map((id) => L.universe.byId.get(id));

// 1. Expected lineup against brute force: draw who is available, solve every week with the shared exact solver (separate code).
function lineupCheck(draws = 4000) {
  const z = [], gap = []; for (const key of Object.keys(PRESETS)) { const L = makeLeague(key, { seed: 3 }), e = engineFor(L, { sims: 20 }), slots = startingSlots(L.league), r = rng(5); for (const t of L.teams.slice(0, 6)) { const P = squad(L, t), v = Array.from({ length: draws }, () => optimalLineup(P.filter((p) => r() < p.pActive), slots, (p) => leaguePpg(p, L.league)).total), m = e.model.moments(P.map((p) => ({ ...e.model.place(p.positions), v: leaguePpg(p, L.league), avail: p.pActive, sd: 0, ssd: 0 })).sort((a, b) => b.v - a.v)); z.push((mean(v) - m.mean) / (sd(v) / Math.sqrt(draws))); gap.push(Math.abs(mean(v) - m.mean)); } }
  return { rosters: z.length, drawsEach: draws, largestDifferencePoints: round(Math.max(...gap)), largestZ: round(Math.max(...z.map(Math.abs)), 2), sdOfZ: round(sd(z), 2) };
}
// 2. A completely separate season simulator: single players, weekly availability (independent or in spells), own schedule, own bracket.
function bruteSeason(L, rosters, { seasons = 2500, spells = false, seed = 9 } = {}) {
  const r = rng(seed), slots = startingSlots(L.league), n = L.teams.length, S = Number(L.league.settings.playoff_week_start), P = Number(L.league.settings.playoff_teams), rounds = Math.ceil(Math.log2(P)), wire = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'].flatMap((pos) => { const f = L.freeAgents.map((id) => L.universe.byId.get(id)).filter((q) => q.pos === pos).sort((x, y) => leaguePpg(y, L.league) - leaguePpg(x, L.league))[2]; return f ? Array.from({ length: 4 }, (_, i) => ({ p: { id: `w${pos}${i}`, pos, positions: [pos], sdWeek: 6, pActive: 1, bye: null }, v: leaguePpg(f, L.league), lvl: leaguePpg(f, L.league), out: false })) : []; }), title = Array(n).fill(0), po = Array(n).fill(0), wins = Array(n).fill(0), stay = 0.75;
  for (let s = 0; s < seasons; s++) {
    const team = rosters.map((ps) => ps.map((p) => ({ p, v: leaguePpg(p, L.league), lvl: leaguePpg(p, L.league) + p.seasonSd * normal(r), out: r() > p.pActive }))), W = Array(n).fill(0), F = Array(n).fill(0);
    const play = (t, w) => { for (const x of team[t]) x.out = !spells ? r() > x.p.pActive : x.out ? r() < stay : r() < (1 - stay) * (1 - x.p.pActive) / x.p.pActive; const on = team[t].concat(wire).filter((x) => !x.out && x.p.bye !== w).map((x) => ({ ...x, positions: x.p.positions, pos: x.p.pos, id: x.p.id })); return optimalLineup(on, slots, (x) => x.v).starters.reduce((a, { player: x }) => a + (x ? x.lvl + x.p.sdWeek * normal(r) : 0), 0); };
    for (let w = 1; w < S; w++) { const o = shuffle(r, [...Array(n).keys()]), pts = o.map((t) => [t, play(t, w)]); for (const [t, x] of pts) F[t] += x; for (let i = 0; i < n; i += 2) W[pts[i][1] > pts[i + 1][1] ? pts[i][0] : pts[i + 1][0]]++; }
    let alive = [...Array(n).keys()].sort((a, b) => W[b] - W[a] || F[b] - F[a]).slice(0, P); alive.forEach((t) => po[t]++); W.forEach((x, t) => { wins[t] += x; });
    const order = [1, 2, 3].reduce((a) => (a.length >= 1 << rounds ? a : a.flatMap((x) => [x, 2 * a.length - 1 - x])), [0]); let field = order.map((i) => alive[i] ?? -1);
    for (let k = 0; k < rounds; k++) { const nx = []; for (let i = 0; i < field.length; i += 2) { const [a, b] = [field[i], field[i + 1]]; nx.push(a < 0 ? b : b < 0 ? a : play(a, S + k) >= play(b, S + k) ? a : b); } field = nx; } title[field[0]]++;
  }
  return { title: title.map((x) => x / seasons), playoffs: po.map((x) => x / seasons), wins: wins.map((x) => x / seasons) };
}
function seasonCheck() {
  return Object.fromEntries(['dynasty1QbTep', 'redraftHalf'].map((key) => { const L = makeLeague(key, { seed: 6 }), e = engineFor(L, { sims: 6000 }), b = Object.values(e.baseline()), ro = L.teams.map((t) => squad(L, t)), N = 2500, iid = bruteSeason(L, ro, { seasons: N }), sp = bruteSeason(L, ro, { seasons: N, spells: true }), cmp = (x) => ({ titleRmse: round(100 * Math.sqrt(mean(b.map((q, i) => (q.title - x.title[i]) ** 2))), 2), expectedFromChance: round(100 * Math.sqrt(mean(x.title.map((p) => p * (1 - p) / N))), 2), playoffsRmse: round(100 * Math.sqrt(mean(b.map((q, i) => (q.playoffs - x.playoffs[i]) ** 2))), 2), winsRmse: round(Math.sqrt(mean(b.map((q, i) => (q.wins - x.wins[i]) ** 2))), 2), favourite: [round(100 * Math.max(...b.map((q) => q.title)), 1), round(100 * x.title[b.map((q) => q.title).indexOf(Math.max(...b.map((q) => q.title)))], 1)] }); return [key, { independentWeeks: cmp(iid), injurySpells: cmp(sp), seasons: N }]; }));
}
// 3. How precise is a small change of title odds?
function noise(mod, sims, seeds = 40) {
  const L = makeLeague('dynastySfTep', { seed: 4 }), out = {}, e = engineFor(L, { sims: 20 }), base = L.teams.map((t) => e.weekly(squad(L, t).map((p) => p.id)));
  for (const d of [0.5, 1, 2]) { const v = Array.from({ length: seeds }, (_, s) => { const q = mod.seasonSimulator({ league: L.league, nTeams: 12, sims, seed: 100 + s }), up = base.map((x, i) => (i === 5 ? { ...x, mean: x.mean.map((m) => m + d) } : x)); return 100 * (q.run(up)[5].title - q.run(base)[5].title); }); out[`+${d} points a week`] = { titlePoints: round(mean(v), 2), sd: round(sd(v), 3), wrongSign: round(mean(v.map((x) => +(x <= 0))), 3) }; }
  return out;
}
const determinism = () => { const f = () => { const L = makeLeague('dynastySfDeep', { seed: 8 }), [a, b] = L.teams; return JSON.stringify(engineFor(L, { learning: 8 }).trade({ a: a.rosterId, b: b.rosterId, aGives: a.players.slice(0, 2), bGives: b.players.slice(0, 1) })); }; return f() === f(); };
export function bench(makeLeagueFn, make, clock = () => performance.now()) { // runs in Node and in the browser
  const med = (f, n = 9) => { const t = []; for (let i = 0; i < n; i++) { const a = clock(); f(); t.push(clock() - a); } return +t.sort((x, y) => x - y)[n >> 1].toFixed(1); }, out = {};
  for (const key of ['dynastySfTep', 'dynastySfDeep', 'dynasty1QbTep']) { const L = makeLeagueFn(key, { seed: 4 }), [a, b] = L.teams, m = { a: a.rosterId, b: b.rosterId, aGives: a.players.slice(0, 2), bGives: b.players.slice(0, 1) }; let e; const start = med(() => { e = make(L, {}); e.baseline(); }, 5), g = make(L, { learning: 12 }); g.baseline(); out[key] = { createMs: start, tradeMs: med(() => e.trade(m)), linearMs: (e.leverage(a.rosterId), e.leverage(b.rosterId), med(() => e.trade(m, { method: 'linear' }))), tradeWithLearningMs: med(() => g.trade(m)) }; }
  return out;
}
async function browser(slow = 4) {
  const root = new URL('..', import.meta.url), type = { js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', html: 'text/html' }, srv = createServer((q, s) => { const u = new URL('.' + q.url.split('?')[0], root); if (q.url === '/') { s.setHeader('content-type', 'text/html'); return s.end('<!doctype html><title>t</title>'); } if (!existsSync(u)) { s.statusCode = 404; return s.end(); } s.setHeader('content-type', type[q.url.split('.').pop()] ?? 'text/plain'); s.end(readFileSync(u)); }); await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { chromium } = createRequire(import.meta.url)('playwright'), br = await chromium.launch(), page = await br.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.text()) && errors.push(m.text())); await page.goto(`http://127.0.0.1:${srv.address().port}/`); if (slow > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slow });
  const out = await page.evaluate(`(async () => { const E = await import('/b-valuation/engine.mjs'), W = ${JSON.stringify(Object.fromEntries(['dynastySfTep', 'dynastySfDeep', 'dynasty1QbTep'].map((k) => [k, makeLeague(k, { seed: 4 })])))}, aging = await (await fetch('/shared/params/aging.json')).json(), picks = await (await fetch('/shared/params/picks.json')).json(), bench = ${bench.toString()}; return bench((k) => ({ ...W[k], universe: { players: W[k].universe.players } }), (L, o) => E.createEngine({ league: L.league, universe: L.universe, teams: L.teams, freeAgents: L.freeAgents, aging, pickValue: E.picksFromParams(picks, { league: L.league, teams: L.teams, season: L.season }), ...o })); })()`);
  await br.close(); srv.close(); return { cpuSlowdown: slow, errors, ...out };
}
const arg = (k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; }, src = readFileSync(new URL('engine.mjs', import.meta.url), 'utf8'), old = arg('--old') ? await import(pathToFileURL(arg('--old')).href) : null, file = new URL('results/engine_quality.json', import.meta.url), prev = existsSync(file) ? JSON.parse(readFileSync(file)) : {};
const only = arg('--only'), res = {}, add = (k, f) => { res[k] = only && only !== k ? prev[k] : f(); console.log(k, JSON.stringify(res[k])); };
add('imports', () => ({ nodeModules: /from 'node:|require\(/.test(src), list: [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]) })); add('speedNode', () => bench(makeLeague, engineFor)); const web = process.argv.includes('--browser') ? await browser() : prev.speedBrowser ?? null; add('speedBrowser', () => web); add('repeatable', determinism); add('lineup', () => lineupCheck());
add('titleNoise', () => ({ exactBracket1500: noise(now, 1500), exactBracket6000: noise(now, 6000, 20), sampledBracket1500: old ? noise(old, 1500) : prev.titleNoise?.sampledBracket1500 ?? null })); add('season', seasonCheck);
// what one extra lineup point a week is worth, by team: [lowest, median, highest] of all teams in one league per preset, in points of title odds and in wins
add('leverage', () => Object.fromEntries(['dynastySfTep', 'dynastySfDeep', 'dynasty1QbTep', 'redraftHalf', 'redraftSf'].map((k) => { const L = makeLeague(k, { seed: 4 }), e = engineFor(L, { sims: 1500 }), v = L.teams.map((x) => e.leverage(x.rosterId)), q3 = (f) => { const s = v.map(f).sort((x, y) => x - y); return [s[0], s[s.length >> 1], s[s.length - 1]].map((x) => round(x, 2)); }; return [k, { titlePoints: q3((x) => 100 * x.title), wins: q3((x) => x.wins) }]; })));
writeFileSync(file, JSON.stringify({ _meta: { label: 'SYNTHETIC leagues; the checks are about the software, not about football', command: 'node research/ffcc-2027/b-valuation/quality.mjs --browser', sampledBracket1500: 'the earlier engine (commit c9ea9cd), which also drew the play-off games at random' }, ...res }, null, 1) + '\n');
