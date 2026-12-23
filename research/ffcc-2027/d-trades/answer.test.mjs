// Run: node --test research/ffcc-2027/d-trades/answer.test.mjs   (synthetic leagues only)
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLeague } from '../shared/js/fixtures.mjs';
import { deskFor } from './node.mjs';
import * as T from './trades.mjs';
import { answer, describeAnswer } from './answer.mjs';

const { keyOf, twoTeam, sidesOf } = T, L = makeLeague('dynastySfTep', { seed: 4 }), D = deskFor(L, { me: 1, sims: 300 }), price = (a) => D.worth(a).price, best = (id, pos) => D.team.get(id).players.map(D.who).filter((p) => !pos || p.pos === pos).sort((a, b) => price(b.id) - price(a.id)).map((p) => p.id);
// what rivals would send: every deal that is good for them by their own desk, however thin the owner's reason
const offers = L.teams.slice(1, 7).flatMap((t) => T.findTrades(deskFor(L, { me: t.rosterId, sims: 300 }), { partners: [1], minLevel: 1, show: 4 }).map((p) => p.trade)), answers = offers.map((o) => answer(D, o));
const differs = (a, b) => { const x = sidesOf(a).get(1), y = sidesOf(b).get(1), d = (p, q) => { const P = p.map(keyOf), Q = q.map(keyOf), out = P.filter((k) => !Q.includes(k)).length, into = Q.filter((k) => !P.includes(k)).length; return Math.max(out, into); }; return d(x.gives, y.gives) + d(x.gets, y.gets); };

test('the sample holds all three answers', () => { const n = Object.groupBy(answers, (r) => r.say); assert.ok(offers.length >= 20); for (const k of ['take', 'change', 'no']) assert.ok(n[k]?.length >= 1, `${k}: ${n[k]?.length}`); });
test('take: the offer reaches the owner\'s goal inside the limits, whatever the rival gets', () => {
  for (const r of answers.filter((x) => x.say === 'take')) { assert.ok(r.now >= D.params.minPoints.value || r.later > 0); assert.ok(r.edge >= -Math.log(D.params.maxRatio.value)); assert.ok(D.ownerGain(r.sides[1], r.goal) !== null); }
  const own = T.findTrades(D, { show: 3 })[0]; assert.equal(answer(D, own.trade).say, 'take', 'a proposal of the desk is taken when it comes from the other side');
  const [star] = best(2), gift = twoTeam(1, 2, [best(1).at(-6)], [star]); assert.equal(D.judge(gift, 'now'), null, 'the desk would never dare to propose it'); assert.equal(answer(D, gift).say, 'take');
});
test('change: legal, inside the limits, one or two pieces away, a main piece stays, and the rival has a reason', () => {
  const l = answers.flatMap((r, i) => (r.say === 'change' ? r.counters.flatMap((c) => [c.ask, c.settle].map((x) => ({ x, r, o: offers[i] }))) : [])); assert.ok(l.length >= 4);
  for (const { x, o } of l) {
    assert.deepEqual(D.problems(x.trade), []); assert.ok(x.level >= 2 && x.others[0].plus.length); assert.ok(D.judge(x.trade, x.goal)); assert.ok(x.changes <= 2 && differs(o, x.trade) <= 2 && differs(o, x.trade) >= 1);
    const s = sidesOf(o).get(1), t = sidesOf(x.trade).get(1), top = (q) => keyOf(q.reduce((a, b) => (price(b) > price(a) ? b : a))); assert.ok(t.gives.some((a) => keyOf(a) === top(s.gives)) || t.gets.some((a) => keyOf(a) === top(s.gets)));
  }
  for (const r of answers.filter((x) => x.say === 'change')) for (const c of r.counters) assert.ok(c.ask.key === c.settle.key || c.ask.gain >= c.settle.gain - 1e-9 && c.settle.his >= c.ask.his - 1e-9 && c.ask.his <= -Math.log(D.params.openAt.value) + 0.05, 'the first question is better for the owner, the last word closer to the offer');
});
test('a star for spare parts: never taken', () => { const r = answer(D, twoTeam(1, 2, [best(1)[0]], best(2).slice(-9, -6))); assert.notEqual(r.say, 'take'); assert.ok(r.dear); assert.match(describeAnswer(D, r)[0], /You would give \d+\.\d\d times what you get/); });
test('Superflex: an offer that leaves one quarterback is not taken', () => {
  const d = D.L.teams.map((t) => deskFor(L, { me: t.rosterId, sims: 100 })).find((x) => x.passersOf(x.me) === 2), he = d.L.teams.find((t) => t.rosterId !== d.me), qb = d.playable(d.team.get(d.me)).find((id) => d.passers.has(id)), r = answer(d, twoTeam(d.me, he.rosterId, [qb], [he.players.filter((id) => !d.passers.has(id)).sort((a, b) => d.worth(b).price - d.worth(a).price)[0]]));
  assert.notEqual(r.say, 'take'); assert.ok(r.short); assert.match(describeAnswer(d, r)[0], /one starting quarterback/);
});
test('an offer the league would refuse is named as such', () => { const r = answer(D, twoTeam(1, 2, [best(1)[3]], [best(3)[2]])); assert.equal(r.say, 'impossible'); assert.ok(describeAnswer(D, r).length >= 2); assert.equal(answer(D, twoTeam(2, 3, [best(2)[0]], [best(3)[0]])).say, 'impossible'); });
test('redraft: one goal, no word about next year', () => {
  const R = makeLeague('redraftHalf', { seed: 4 }), d = deskFor(R, { me: 1, sims: 200 }), l = R.teams.slice(1, 9).flatMap((t) => T.findTrades(deskFor(R, { me: t.rosterId, sims: 200 }), { partners: [1], minLevel: 1, show: 3 }).map((p) => p.trade)).map((o) => answer(d, o)); assert.ok(l.length >= 3);
  for (const r of l) { assert.ok(['take', 'change', 'no'].includes(r.say)); assert.doesNotMatch(describeAnswer(d, r).join(' '), /next.year/); }
});
test('words: short, with names, without a chance of a yes; the offer is left alone; same question, same answer', () => {
  answers.forEach((r, i) => { const w = describeAnswer(D, r), all = w.join(' '); assert.match(w[0], /^(Take it|Not like this|Say no)/); assert.doesNotMatch(all, /undefined|NaN|\bchance\b|probab|likely/i); assert.ok(w.every((x) => x.length < 300), w.join('\n')); assert.equal(r.offer, offers[i]); assert.deepEqual(describeAnswer(D, answer(D, structuredClone(offers[i]))), w); });
});
