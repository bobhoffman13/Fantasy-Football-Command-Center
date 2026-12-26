// Run: node --test research/ffcc-2027/d-trades/answer.test.mjs   (synthetic leagues only)
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLeague } from '../../../test/shared/js/fixtures.mjs';
import { deskFor } from './node.mjs';
import * as T from './trades.mjs';
import { answer, describeAnswer, OFFER } from './answer.mjs';

const { keyOf, twoTeam, sidesOf } = T, L = makeLeague('dynastySfTep', { seed: 4 }), D = deskFor(L, { me: 1, sims: 300 }), price = (a) => D.worth(a).price, best = (id, pos) => D.team.get(id).players.map(D.who).filter((p) => !pos || p.pos === pos).sort((a, b) => price(b.id) - price(a.id)).map((p) => p.id);
// what rivals would send: every deal that is good for them by their own desk, however thin the owner's reason
const offers = L.teams.slice(1).flatMap((t) => T.findTrades(deskFor(L, { me: t.rosterId, sims: 300 }), { partners: [1], minLevel: 1, show: 4 }).map((p) => p.trade)), answers = offers.map((o) => answer(D, o));
const differs = (a, b) => { const x = sidesOf(a).get(1), y = sidesOf(b).get(1), d = (p, q) => { const P = p.map(keyOf), Q = q.map(keyOf), out = P.filter((k) => !Q.includes(k)).length, into = Q.filter((k) => !P.includes(k)).length; return Math.max(out, into); }; return d(x.gives, y.gives) + d(x.gets, y.gets); };

// good trades at a fair price, with one more of the owner's pieces on top: worth it, but dear
const padded = L.teams.slice(0, 8).flatMap(({ rosterId: me }) => {
  const d = deskFor(L, { me, sims: 100 }), val = (a) => d.worth(a).price, open = Math.log(d.params.openAt.value);
  return T.findTrades(d, { show: 10 }).filter((x) => x.goal === 'now' && d.priceEdge(x.sides[me]) >= open).flatMap((x) => {
    const q = sidesOf(x.trade).get(me), used = new Set(q.gives.map(keyOf)), top = Math.max(...q.gives.map(val));
    for (const a of d.assetsOf(d.team.get(me)).filter((z) => !used.has(keyOf(z)) && val(z) < top).sort((a, b) => val(b) - val(a))) { const o = twoTeam(me, x.partner, [...q.gives, a], q.gets), e = d.evaluate(o, { method: 'linear' })[me], edge = d.priceEdge(e); if (edge < open && edge > -Math.log(d.params.maxRatio.value) && d.ownerGain(e, 'now') !== null && !d.problems(o).length) return [{ d, o, r: answer(d, o) }]; }
    return [];
  });
});

test('the sample holds all answers', () => { const n = Object.groupBy(answers, (r) => r.say); assert.ok(offers.length >= 20); for (const k of ['change', 'no']) assert.ok(n[k]?.length >= 1, `${k}: ${n[k]?.length}`); assert.ok(padded.length >= 5, `${padded.length} dear offers`); assert.ok(padded.filter((x) => x.r.say === 'ask').length >= 0.7 * padded.length, `${padded.map((x) => x.r.say)}`); });
test('take: the offer reaches the owner\'s goal at about the full price, whatever the rival gets', () => {
  for (const r of answers.filter((x) => x.say === 'take')) { assert.ok(r.now >= D.params.minPoints.value || r.later > 0); assert.ok(r.edge >= -Math.log(D.params.maxRatio.value)); assert.equal(r.full, r.edge >= Math.log(D.params.openAt.value)); assert.ok(r.full || /I found no better version/.test(describeAnswer(D, r)[1])); assert.ok(D.ownerGain(r.sides[1], r.goal) !== null); }
  const own = T.findTrades(D, { show: 10 }).filter((x) => x.goal === 'now' && D.priceEdge(x.sides[1]) >= Math.log(D.params.openAt.value)); assert.ok(own.length); for (const x of own) assert.equal(answer(D, x.trade).say, 'take', 'a win-now proposal of the desk at the full price is taken when it comes from the other side');
  const [star] = best(2), gift = twoTeam(1, 2, [best(1).at(-6)], [star]); assert.equal(D.judge(gift, 'now'), null, 'the desk would never dare to propose it'); assert.equal(answer(D, gift).say, 'take');
});
test('ask: worth it but dear, the first question costs about the full price, the offer itself is the last word', () => {
  for (const { d, r } of padded) {
    const w = describeAnswer(d, r); assert.ok(['ask', 'take'].includes(r.say)); assert.equal(r.full, false); assert.ok(r.edge < Math.log(d.params.openAt.value) && r.edge >= -Math.log(d.params.maxRatio.value)); if (r.say === 'take') { assert.match(w[1], /You give 1\.\d\d times what you get, and I found no better version/); continue; }
    const [c] = r.counters; assert.equal(r.counters.length, 1); assert.equal(c.settle, null); assert.ok(c.ask.his <= -Math.log(d.params.openAt.value) + 1e-6); assert.ok(c.ask.level >= 2 && d.judge(c.ask.trade, c.goal)); assert.match(w[0], /you would give 1\.\d\d times what you get/); assert.ok(w.some((x) => /^If they refuse, the offer as it stands still helps you/.test(x))); assert.ok(w.every((x) => x.length < 300));
  }
});
test('an offer that comes in: next year counts less, and a rebuilding team that is paid well does not count this season', () => {
  answers.forEach((r) => { const raw = r.sides[1].longTerm.price12; assert.ok(Math.abs(r.later - (raw > 0 ? OFFER.trust.value * raw : raw)) < 1e-9); });
  const d = L.teams.map((t) => deskFor(L, { me: t.rosterId, sims: 100 })).find((x) => x.profile(x.me).mode === 'build'), he = L.teams.find((t) => t.rosterId !== d.me).rosterId, val = (a) => d.worth(a).price, runner = d.playable(d.team.get(d.me)).filter((id) => d.who(id).pos === 'RB').sort((a, b) => val(b) - val(a))[0], picks = d.assetsOf(d.team.get(he)).filter(T.isPick).sort((a, b) => val(b) - val(a));
  let pay = []; for (const x of picks) { pay.push(x); const e = d.evaluate(twoTeam(d.me, he, [runner], pay), { method: 'linear' })[d.me]; if (e.market.get >= 1.45 * e.market.give) break; } const r = answer(d, twoTeam(d.me, he, [runner], pay)); assert.ok(r.now < -2, `${r.now}`); assert.equal(r.say, 'take'); assert.equal(r.goal, 'later');
});
test('change: legal, inside the limits, one or two pieces away, with the piece they asked for and nothing dearer, and the rival has a reason', () => {
  const l = answers.flatMap((r, i) => (r.say === 'change' ? r.counters.flatMap((c) => [c.ask, c.settle].map((x) => ({ x, r, o: offers[i] }))) : [])); assert.ok(l.length >= 4);
  for (const { x, o } of l) {
    assert.deepEqual(D.problems(x.trade), []); assert.ok(x.level >= 2 && x.others[0].plus.length); assert.ok(D.judge(x.trade, x.goal)); assert.ok(x.changes <= 2 && differs(o, x.trade) <= 2 && differs(o, x.trade) >= 1);
    const s = sidesOf(o).get(1), t = sidesOf(x.trade).get(1), top = (q) => keyOf(q.reduce((a, b) => (price(b) > price(a) ? b : a))); assert.ok(t.gives.some((a) => keyOf(a) === top(s.gives))); const dearest = Math.max(...s.gives.map(price)); assert.ok(t.gives.every((a) => price(a) <= 1.001 * dearest));
  }
  for (const r of answers.filter((x) => x.say === 'change')) for (const c of r.counters) assert.ok(c.ask.key === c.settle.key || c.ask.gain >= c.settle.gain - 1e-9 && c.settle.his >= c.ask.his - 1e-9 && c.ask.his <= -Math.log(D.params.openAt.value) + 0.05, 'the first question is better for the owner, the last word closer to the offer');
});
test('the quick estimate that picks the counters has the price of the exact judgement', () => {
  const l = [...answers, ...padded.map((x) => x.r)].flatMap((r) => (r.counters ?? []).flatMap((c) => [c.ask, c.settle].filter(Boolean))); assert.ok(l.length >= 10, `${l.length}`);
  for (const x of l) assert.ok(Math.abs(x.guess - x.his) < 0.01, `${x.guess} against ${x.his}`);
});
test('a star for spare parts: never taken', () => { const r = answer(D, twoTeam(1, 2, [best(1)[0]], best(2).slice(-9, -6))); assert.notEqual(r.say, 'take'); assert.ok(r.dear); assert.match(describeAnswer(D, r)[0], /You would give \d+\.\d\d times what you get/); });
test('Superflex: an offer that leaves one quarterback is not taken', () => {
  const d = D.L.teams.map((t) => deskFor(L, { me: t.rosterId, sims: 100 })).find((x) => x.passersOf(x.me) === 2), he = d.L.teams.find((t) => t.rosterId !== d.me), qb = d.playable(d.team.get(d.me)).find((id) => d.passers.has(id)), r = answer(d, twoTeam(d.me, he.rosterId, [qb], [he.players.filter((id) => !d.passers.has(id)).sort((a, b) => d.worth(b).price - d.worth(a).price)[0]]));
  assert.notEqual(r.say, 'take'); assert.ok(r.short); assert.match(describeAnswer(d, r)[0], /one starting quarterback/);
});
test('an offer the league would refuse is named as such', () => { const r = answer(D, twoTeam(1, 2, [best(1)[3]], [best(3)[2]])); assert.equal(r.say, 'impossible'); assert.ok(describeAnswer(D, r).length >= 2); assert.equal(answer(D, twoTeam(2, 3, [best(2)[0]], [best(3)[0]])).say, 'impossible'); });
test('redraft: one goal, no word about next year', () => {
  const R = makeLeague('redraftHalf', { seed: 4 }), d = deskFor(R, { me: 1, sims: 200 }), l = R.teams.slice(1, 9).flatMap((t) => T.findTrades(deskFor(R, { me: t.rosterId, sims: 200 }), { partners: [1], minLevel: 1, show: 3 }).map((p) => p.trade)).map((o) => answer(d, o)); assert.ok(l.length >= 3);
  for (const r of l) { assert.ok(['take', 'ask', 'change', 'no'].includes(r.say)); assert.doesNotMatch(describeAnswer(d, r).join(' '), /next.year/); }
});
test('words: short, with names, without a chance of a yes; the offer is left alone; same question, same answer', () => {
  answers.forEach((r, i) => { const w = describeAnswer(D, r), all = w.join(' '); assert.match(w[0], /^(Take it|Worth it, but not yet|Not like this|Say no)/); assert.doesNotMatch(all, /undefined|\bNaN\b|\bchance\b|probab|likely/i); assert.ok(w.every((x) => x.length < 300), w.join('\n')); assert.equal(r.offer, offers[i]); assert.deepEqual(describeAnswer(D, answer(D, structuredClone(offers[i]))), w); });
});
