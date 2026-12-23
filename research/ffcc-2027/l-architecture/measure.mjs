// Where can it run? Phone stand-in: Chromium with the processor slowed down 4 times. Writes results/speed.json.
//   node research/ffcc-2027/l-architecture/measure.mjs      (about 40 seconds)
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { makeLeague } from '../shared/js/fixtures.mjs';
import { makeMock } from '../g-draft/mock.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'), root = new URL('../', import.meta.url), RATE = 4;
const params = (f) => JSON.parse(readFileSync(new URL(`g-draft/params/${f}.json`, root))), curves26 = params('curves')['2026'], managed = params('room').managed;
const mock = (n) => { const { draft, picks, tradedPicks, league: l, rosters, me, players, list } = makeMock({ seat: 8, curves: curves26, room: managed, upTo: n }); return { draft, picks, tradedPicks, league: l, rosters, me, players, list }; };
const league = (k) => { const L = makeLeague(k, { seed: 4 }); return { ...L, universe: { players: L.universe.players } }; };
const worker = `import * as T from '/d-trades/trades.mjs';
onmessage = ({ data: { L, aging, picks, params, loop } }) => { const a = performance.now(); if (loop) { let x = 0; for (let i = 0; i < loop; i++) x += Math.sqrt(i); postMessage({ ms: performance.now() - a, x }); return; }
  L.universe.byId = new Map(L.universe.players.map((p) => [p.id, p])); const D = T.createTradeDesk(L, { me: 1, aging, picks, params }); L.teams.forEach((x) => D.profile(x.rosterId)); const n = L.teams.filter((x) => x.rosterId !== 1).flatMap((x) => T.findTrades(D, { partners: [x.rosterId], show: 4 })).length; postMessage({ ms: performance.now() - a, n }); };`;
const server = createServer((q, r) => {
  const u = q.url.split('?')[0], send = (type, body) => { r.writeHead(200, { 'content-type': type }); r.end(body); };
  if (u === '/') return send('text/html', '<!doctype html><meta charset="utf-8"><title>bench</title>');
  if (u === '/worker.mjs') return send('text/javascript', worker);
  if (u.startsWith('/league/')) return send('application/json', JSON.stringify(league(u.slice(8))));
  if (u.startsWith('/mock/')) return send('application/json', JSON.stringify(mock(Number(u.slice(6)))));
  const f = new URL(`.${u}`, root); if (!f.pathname.startsWith(root.pathname) || !existsSync(f)) { r.writeHead(404); return r.end(); }
  send(u.endsWith('.mjs') ? 'text/javascript' : 'application/json', readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch();
const page = await browser.newPage(); page.on('pageerror', (e) => console.error(e.message)); await page.goto(base); const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
const r = await page.evaluate(async () => {
  const json = (u) => fetch(u).then((x) => x.json()), out = {}, rest = () => new Promise((ok) => setTimeout(ok, 30));
  const time = async (name, f, n = 5) => { const t = []; for (let i = 0; i < n; i++) { const a = performance.now(); await f(); t.push(performance.now() - a); await rest(); } t.sort((a, b) => a - b); out[name] = { median_ms: Math.round(10 * t[n >> 1]) / 10, slowest_ms: Math.round(10 * t.at(-1)) / 10 }; };
  const [L, aging, picks, params, curves, room, decisions, policy] = await Promise.all(['/league/dynastySfTep', '/shared/params/aging.json', '/shared/params/picks.json', '/d-trades/params.json', '/g-draft/params/curves.json', '/g-draft/params/room.json', '/l-architecture/examples/decisions.json', '/l-architecture/policy.json'].map((u) => json(u).catch(() => undefined)));
  const { optimalLineup } = await import('/shared/js/lineup.mjs'), { startingSlots } = await import('/shared/js/league.mjs'), M = await import('/g-draft/draft.mjs'), X = await import('/l-architecture/explain.mjs'), F = await import('/l-architecture/freshness.mjs'), V = await import('/l-architecture/vault.mjs'), T = await import('/d-trades/trades.mjs');
  L.universe.byId = new Map(L.universe.players.map((p) => [p.id, p])); const mine = L.teams.slice(0, 5).map((t) => t.players.map((id) => L.universe.byId.get(id)));
  await time('age check of 40 inputs', () => { for (let i = 0; i < 40; i++) F.assess('weekly', { source: 'x', at: Date.now() - 1e6, season: 2026, week: 16 }, { now: Date.now(), season: 2026, week: 16 }, policy); });
  await time('five best line-ups', () => mine.forEach((p) => optimalLineup(p, startingSlots(L.league), (x) => x.ppg)));
  await time('explain four decisions and check the text', () => Object.values(decisions).forEach((d) => X.validate(X.explain(d).why, d)));
  const person = (i) => ({ player_id: String(i), full_name: `Synthetic Player ${i}`, position: 'WR', team: 'ASH', status: 'Active', injury_status: null, search_rank: i, ids: Array.from({ length: 12 }, (_, k) => `${i}-${k}-0000000000`), notes: 'x'.repeat(90) }), big = JSON.stringify(Object.fromEntries(Array.from({ length: 11000 }, (_, i) => [i, person(i)]))), small = JSON.stringify(Object.fromEntries(Array.from({ length: 1900 }, (_, i) => [i, person(i)])));
  await time(`read a player list of ${(big.length / 1e6).toFixed(1)} MB`, () => JSON.parse(big)); await time(`read a filtered player list of ${(small.length / 1e6).toFixed(1)} MB`, () => JSON.parse(small));
  await time('checksum of 1 MB before saving', () => V.sha(big.slice(0, 1e6)));
  for (const [n, name] of [[30, 'pick 31'], [100, 'pick 101']]) { const m = await json(`/mock/${n}`), s = M.readDraft(m); m.board = M.makeBoard(m.list, { league: m.league, curves: curves['2026'] }); for (const depth of [0, 1]) await time(`draft advice at ${name}, ${depth ? 'looking one pick ahead' : 'quick'}`, () => M.advise(s, m.board, { room: room.managed, depth })); }
  // The long one: trades with all partners. On the page itself, partner by partner, and in a worker. Freeze = longest time without a reaction.
  const watch = async (f) => { let last = performance.now(), worst = 0, on = true; const tick = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; if (on) setTimeout(tick, 5); }; tick(); const a = performance.now(), x = await f(); await rest(); on = false; return { total_ms: Math.round(performance.now() - a - 30), freeze_ms: Math.round(worst), found: x }; };
  const run = (msg) => new Promise((ok, no) => { const w = new Worker('/worker.mjs', { type: 'module' }); w.onmessage = (e) => { w.terminate(); ok(e.data); }; w.onerror = no; w.postMessage(msg); });
  const D = T.createTradeDesk(L, { me: 1, aging, picks, params }); L.teams.forEach((x) => D.profile(x.rosterId)); const others = L.teams.filter((x) => x.rosterId !== 1);
  out['find trades with all partners, on the page in one go'] = await watch(async () => others.flatMap((x) => T.findTrades(D, { partners: [x.rosterId], show: 4 })).length);
  const D2 = T.createTradeDesk(L, { me: 1, aging, picks, params }); L.teams.forEach((x) => D2.profile(x.rosterId));
  out['find trades with all partners, on the page with a pause after each partner'] = await watch(async () => { let n = 0; for (const x of others) { n += T.findTrades(D2, { partners: [x.rosterId], show: 4 }).length; await rest(); } return n; });
  const plain = { L: { ...L, universe: { players: L.universe.players } }, aging, picks, params }; out['find trades with all partners, set-up included, in a worker'] = await watch(async () => (await run(plain)).n);
  const loop = 3e7, a = performance.now(); let x = 0; for (let i = 0; i < loop; i++) x += Math.sqrt(i); const here = performance.now() - a, there = (await run({ loop })).ms; out['same loop, page against worker'] = { page_ms: Math.round(here), worker_ms: Math.round(there), slowdown_applies_to_workers: there > here / 2, x: x > 0 };
  return out;
});
await browser.close(); server.close();
writeFileSync(new URL('./results/speed.json', import.meta.url), JSON.stringify({ _meta: { label: 'SYNTHETIC leagues, wall time', device: `Chromium, processor slowed down ${RATE} times. Not an iPhone, not Safari`, made: '2026-12-23' }, ...r }, null, 1) + '\n');
for (const [k, v] of Object.entries(r)) console.log(k.padEnd(76), JSON.stringify(v));
