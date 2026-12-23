// Run: node --test research/ffcc-2027/k-ux/shared/demo.test.mjs      Is the shared sample data one consistent world? All of it is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = (f) => fileURLToPath(new URL(f, import.meta.url)), box = { window: {}, globalThis: {} }; vm.createContext(box);
vm.runInContext(readFileSync(here('./demo.js'), 'utf8'), box); await import('./brain.js');
const D = JSON.parse(JSON.stringify(box.window.FFCC)), B = globalThis.FFCC_BRAIN.make(D), near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m ?? ''} ${a} and ${b}`), byId = Object.fromEntries(D.leagues.map((l) => [l.id, l]));
const texts = []; (function walk(x, k) { if (typeof x === 'string') texts.push([k, x]); else if (x && typeof x === 'object') for (const [q, v] of Object.entries(x)) walk(v, `${k}.${q}`); })(D, 'demo');

test('the file is what the generator makes', () => { execFileSync(process.execPath, [here('./make-demo.mjs'), '--check'], { stdio: 'pipe' }); });
test('every id points to a player with a name, and nobody is on two rosters of one league or twice in a line-up', () => {
  for (const l of D.leagues) { const ids = l.roster.map((p) => p.id); assert.equal(new Set(ids).size, ids.length); for (const id of ids) assert.ok(D.players[id]?.name, id); for (const k of ['current', 'best']) { const s = l.matchup[k].starters.map((x) => x.id).filter(Boolean); assert.equal(new Set(s).size, s.length); for (const id of s) assert.ok(ids.includes(id)); } }
  for (const a of [...D.trade.give, ...D.trade.get]) assert.ok(a.pick || D.players[a.id]?.name);
});
test('points and chances of both line-ups are what the shared arithmetic gives', () => {
  for (const l of D.leagues) for (const k of ['current', 'best']) { const m = l.matchup[k], c = B.chance(l, B.seats(m.starters)); near(m.win, c.win, 0.051, `${l.name} ${k}`); near(m.total, c.total, 0.051, `${l.name} ${k}`); }
  for (const l of D.leagues) assert.ok(l.matchup.best.expected >= l.matchup.current.expected - 1e-9 && l.matchup.best.win >= l.matchup.current.win - 0.1, l.name);
});
test('nobody whose game has begun, who is out or on a bye is moved', () => {
  for (const l of D.leagues) for (const m of l.matchup.moves) for (const id of [m.in, m.out]) if (id) { const p = B.man(l, id); assert.ok(!p.played, `${l.name}: ${D.players[id].name} has played`); if (id === m.in) assert.ok(p.proj > 0 && p.plays > 0, D.players[id].name); }
});
test('following the moves slot by slot turns the line-up in Sleeper into the best one', () => {
  for (const l of D.leagues) { const now = B.seats(l.matchup.current.starters); for (const m of l.matchup.moves) now[m.at] = m.in; assert.deepEqual(now, B.seats(l.matchup.best.starters), l.name); }
  for (const [id, x] of Object.entries(D.moments.ruledOut.leagues)) for (const k of ['only', 'all']) { const now = B.seats(byId[id].matchup.current.starters); for (const m of x[k].moves) now[m.at] = m.in; assert.ok(!now.includes(D.moments.ruledOut.id)); near(B.chance(byId[id], now, { out: [D.moments.ruledOut.id] }).win, x[k].win, 0.051, `${id} ${k}`); }
});
test('8:31: replacing him helps, setting the whole line-up helps at least as much, ignoring it is worst', () => { for (const x of Object.values(D.moments.ruledOut.leagues)) assert.ok(x.ignored.win < x.only.win && x.only.win <= x.all.win + 0.051); });
test('standings, records and picks fit together', () => { for (const l of D.leagues) { const me = l.standings.find((t) => t.me); assert.equal(`${me.w}-${me.l}`, l.record); assert.equal(1 + l.standings.indexOf(me), l.place); assert.equal(l.standings.reduce((s, t) => s + t.w - t.l, 0), 0, l.name); assert.equal(l.standings.length, l.of); for (const p of l.picks) assert.ok(p.season > D.season); } });
test('the trade: two sides of one deal, one verdict, and no chance that somebody says yes', () => {
  const t = D.trade, cost = -t.you.future.delta / t.you.points.delta; near(t.you.market.delta, -t.them.market.delta, 1); near(cost, t.verdict.costPerPoint, 3); assert.equal(t.verdict.word, cost <= 0.75 * t.verdict.limit ? 'Offer it' : cost <= 1.25 * t.verdict.limit ? 'Too close to call' : 'Leave it');
  assert.ok(t.steps.open.you.later >= t.steps.target.you.later, 'the opening offer is cheaper for the owner'); assert.ok(!texts.some(([k, x]) => /trade/.test(k) && /\d+\s?%.*(accept|yes)/i.test(x)));
});
test('the plan: no number for a season nobody can see', () => { const o = D.outlook, far = o.sight.at(-1).text; assert.doesNotMatch(far, /\d/); assert.deepEqual(o.choices.map((c) => c.seasons), [3, 5]); assert.ok(!o.sight.some((s) => /\d\.\d%/.test(s.text)), 'no decimals'); });
test('managers are named or "they", and no sentence holds undefined, NaN or a double space', () => {
  for (const [k, x] of texts) { assert.doesNotMatch(x, /undefined|NaN|\[object|  /, k); if (/\.trade\.|partner|manager/.test(k) && !/players/.test(k)) assert.doesNotMatch(x, /\b(he|him|his|she|her)\b/i, `${k}: ${x}`); }
});
