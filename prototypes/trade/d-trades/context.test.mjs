// Forced cuts said by name, FantasyCalc context, roster summary. Invented leagues only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLeague } from '../../../test/shared/js/fixtures.mjs';
import { deskFor } from './node.mjs';
import * as T from './trades.mjs';
import { answer, describeAnswer } from './answer.mjs';
import { rosterNotes, marketContext, withContext, rosterSummary, describeRoster, LOPSIDED_AT } from './context.mjs';

const { twoTeam, keyOf } = T, L = makeLeague('dynastySfTep', { seed: 4 }), D = deskFor(L, { me: 1, sims: 200 }), price = (id) => D.worth(id).price;
const active = (id) => D.active(D.team.get(id)).sort((a, b) => price(b) - price(a));
// raw FantasyCalc-like values: the universe's own market numbers (invented)
const raw = Object.fromEntries(L.universe.players.map((p) => [p.id, p.market.superflex]));
// team 1 stands at the limit; it gives its cheapest player and gets two good ones: somebody has to leave the active list
const two = () => { const mine = active(1).at(-1), theirs = active(2).slice(0, 2); return twoTeam(1, 2, [mine], theirs); };

test('the answer says by name who has to be cut', () => {
  const offer = two(), e = D.evaluate(offer, { method: 'linear' })[1], must = [...e.utility.cuts, ...e.utility.taxi];
  assert.equal(must.length, 1, 'one more player than the limit allows'); const a = answer(D, offer), text = describeAnswer(D, a).join('\n'), name = D.who(must[0]).name;
  assert.ok(['take', 'ask', 'change', 'no'].includes(a.say)); assert.ok(text.includes(name), `the text names ${name}: ${text}`);
  assert.match(text, e.utility.cuts.length ? /You must cut/ : /taxi squad/);
});
test('rosterNotes: names cuts, taxi moves and injured reserve moves of either side', () => {
  const side = { rosterId: 1, utility: { cuts: [active(1).at(-1)], taxi: [active(1).at(-2)], reserve: [active(1).at(-3)] } }, lines = rosterNotes(D, side).join('\n');
  assert.match(lines, new RegExp(`must cut .*${D.who(side.utility.cuts[0]).name}`)); assert.match(lines, /taxi squad instead of cutting/); assert.match(lines, /injured reserve/);
  assert.match(rosterNotes(D, { rosterId: 2, utility: { cuts: [active(2).at(-1)], taxi: [], reserve: [] } }, 'Team B').join(), /^Team B must cut/);
});
test('FantasyCalc context: sums per side, ratio stated, lopsided flagged as unfair for the other manager', () => {
  const star = active(2)[0], filler = active(1).at(-1), c = marketContext(D, twoTeam(1, 2, [filler], [star]), raw);
  assert.equal(c.gives, raw[filler]); assert.equal(c.gets, raw[star]); assert.ok(c.ratio > LOPSIDED_AT && c.favours === 'you' && c.lopsided && c.complete);
  assert.match(c.text, /FantasyCalc values: you send [\d,]+, you get [\d,]+ \(\d+\.\d\d to 1 for you\)/); assert.match(c.text, /The other manager will likely see this as unfair/);
  const back = marketContext(D, twoTeam(1, 2, [star], [filler]), raw); assert.equal(back.favours, 'them'); assert.ok(back.lopsided); assert.ok(!/unfair/.test(back.text));
  const even = marketContext(D, twoTeam(1, 2, [active(1)[3]], [active(2)[3]]), { ...raw, [active(1)[3]]: 1000, [active(2)[3]]: 1100 }); assert.ok(!even.lopsided); assert.ok(Math.abs(even.ratio - 1.1) < 1e-9);
  assert.ok(marketContext(D, twoTeam(1, 2, [filler], [star]), raw, { lopsidedAt: 1e9 }).lopsided === false, 'the limit is only for display and can be changed');
});
test('FantasyCalc context: a missing value makes it incomplete and never flags', () => {
  const star = active(2)[0], filler = active(1).at(-1), c = marketContext(D, twoTeam(1, 2, [filler], [star]), { [filler]: 50 }); assert.equal(c.complete, false); assert.deepEqual(c.missing, [star]); assert.ok(!c.lopsided); assert.match(c.text, /without a FantasyCalc value/);
  assert.ok(marketContext(D, twoTeam(1, 2, [filler], [star]), new Map([[filler, 10], [star, 100]])).lopsided, 'a Map works too');
});
test('the context shows in answers and proposals, and the answer is the same with or without it', () => {
  const offer = twoTeam(1, 2, [active(1).at(-1)], [active(2)[0]]), a = answer(D, offer, { raw }), b = answer(D, offer);
  assert.equal(a.say, b.say); assert.ok(a.context.lopsided); assert.ok(describeAnswer(D, a).some((l) => /unfair/.test(l))); assert.ok(!describeAnswer(D, b).some((l) => /FantasyCalc/.test(l)));
  const found = withContext(D, T.findTrades(D, { show: 3 }), raw); assert.ok(found.length); for (const p of found) { assert.ok(p.context); assert.ok(T.describe(D, p).some((l) => l.startsWith('FantasyCalc values'))); }
});
test('roster summary: active, taxi and injured reserve counted separately; taxi and IR players in the best list, marked', () => {
  const t = L.teams[0], ir = active(1)[0], L2 = { ...L, teams: L.teams.map((x) => (x === t ? { ...x, reserve: [ir] } : x)) }, D2 = deskFor(L2, { me: 1, sims: 100 });
  const s = rosterSummary(D2, 1, { top: 40 }), nTaxi = t.taxi.length; assert.equal(s.taxi, nTaxi); assert.equal(s.ir, 1); assert.equal(s.active, t.players.length - nTaxi - 1); assert.equal(s.text, `${s.active} active + ${nTaxi} taxi + 1 IR`);
  assert.ok(s.best.some((r) => r.where === 'IR' && r.id === ir)); assert.ok(s.best.filter((r) => r.where === 'taxi').length === nTaxi, 'taxi players are in the list');
  const text = describeRoster(D2, 1, { top: 40 }).join('\n'); assert.match(text, /\[IR\]/); assert.match(text, /\[taxi\]/); assert.ok(!/\[active\]/.test(text));
  assert.ok(s.best.every((r, i, l) => !i || l[i - 1].price >= r.price), 'sorted by value');
});
test('applyTrade keeps taxi and reserve lists in step with the moves the engine chose', () => {
  const offer = two(), L2 = T.applyTrade(L, offer, D), t = L2.teams[0], e = D.evaluate(offer, { method: 'linear' })[1];
  for (const id of e.utility.taxi) assert.ok(t.taxi.includes(id) && t.players.includes(id)); for (const id of e.utility.cuts) assert.ok(!t.players.includes(id));
  assert.ok(t.players.length - t.taxi.length - t.reserve.length <= D.limit); void keyOf;
});
