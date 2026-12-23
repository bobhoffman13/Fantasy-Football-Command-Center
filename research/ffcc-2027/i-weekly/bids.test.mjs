import test from 'node:test';
import assert from 'node:assert/strict';
import { weeklyBids, processClaims, chance, typicalPrice } from './bids.mjs';
import { planClaims } from './exp/planner.mjs';
import { evaluator, bestMoves, dropCosts } from './exp/roster.mjs';
import { rng } from '../shared/js/prng.mjs';

test('claims run from the highest bid down, equal bids in the given order, money and dropped player checked each time', () => {
  const c = [{ id: 'a', drop: 'x', bid: 10 }, { id: 'b', drop: 'x', bid: 20 }, { id: 'c', drop: 'y', bid: 85 }, { id: 'd', drop: 'z', bid: 10 }];
  assert.deepEqual(processClaims(c, {}, 100).won.map((w) => w.id), ['c', 'a']);            // c takes 85, b no longer fits, a does, d does not
  assert.deepEqual(processClaims(c.slice(0, 2), {}, 100).won.map((w) => w.id), ['b']);      // b first although listed second; x is gone, so a fails
  assert.deepEqual(processClaims(c.slice(0, 2), { b: 20 }, 100).won.map((w) => w.id), ['a']);   // a tie is lost, the backup claim steps in
  assert.deepEqual(processClaims([{ id: 'a', drop: 'x', bid: 5 }, { id: 'b', drop: 'x', bid: 5 }], {}, 9).won.map((w) => w.id), ['a']);
  assert.equal(processClaims([{ id: 'a', drop: 'x', bid: 0 }], {}, 0).won.length, 1);
});

test('the exact plan equals trying out every set of bids and every order, by the rules of processClaims', () => {
  const u = rng(12);
  for (let k = 0; k < 60; k++) {
    const B = 5, o = ['a', 'b', 'c'].map((id) => { const top = Array.from({ length: B + 2 }, () => u()); const s = top.reduce((x, y) => x + y, 0), p = top.map((x) => x / s); return { id, worth: 2 + 20 * u(), p, chance: (b) => p.slice(0, b + 1).reduce((x, y) => x + y, 0) }; });
    const rate = 2 * u(), cost = (x) => rate * x;                             // p[j] = chance that the best other bid is j - 1 (so a bid of b wins if j - 1 < b)
    let best = 0;
    const worth = (claims) => { let s = 0; for (let i = 0; i <= B + 1; i++) for (let j = 0; j <= B + 1; j++) for (let l = 0; l <= B + 1; l++) { const r = processClaims(claims, { a: i - 1, b: j - 1, c: l - 1 }, B), w = o[0].p[i] * o[1].p[j] * o[2].p[l]; for (const x of r.won) s += w * (o.find((q) => q.id === x.id).worth - cost(x.bid)); } return s; };
    const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    if (k < 6) for (const ord of orders) for (let x = -1; x <= B; x++) for (let y = -1; y <= B; y++) for (let z = -1; z <= B; z++) { const bid = [x, y, z]; best = Math.max(best, worth(ord.filter((i) => bid[i] >= 0).map((i) => ({ id: o[i].id, drop: 'd', bid: bid[i] })))); }
    const plan = planClaims(o, { budget: B, cost }), got = worth(plan.claims.map((c) => ({ ...c, drop: 'd' })));
    assert.ok(Math.abs(plan.value - got) < 1e-9, 'the promised value is the value of the claims');
    if (k < 6) assert.ok(Math.abs(plan.value - best) < 1e-9, `${plan.value} ${best}`);
  }
});

test('weekly rule: best player gets the highest bid, never over budget, nothing for players who add nothing', () => {
  const b = weeklyBids([{ id: 'b', worth: 10 }, { id: 'a', worth: 20, typical: 12 }, { id: 'n', worth: 0 }, { id: 'c', worth: 4 }], { budget: 60 });
  assert.deepEqual(b.map((x) => [x.id, x.bid, x.low, x.high]), [['a', 20, 15, 30], ['b', 10, 8, 15], ['c', 4, 3, 6]]);
  assert.ok(b[0].atLeast > .5 && b[0].atLeast < .8);
  assert.deepEqual(weeklyBids([{ id: 'a', worth: 5 }], { budget: 0 }).map((x) => x.bid), [0]);
  assert.deepEqual(weeklyBids([], { budget: 50 }), []);
  const u = rng(4);
  for (let k = 0; k < 200; k++) { const o = Array.from({ length: 5 }, (_, i) => ({ id: i, worth: 30 * u() - 5 })), B = Math.floor(101 * u()), r = weeklyBids(o, { budget: B }); r.forEach((x, i) => { assert.ok(x.bid >= 0 && x.bid <= B && x.low <= x.bid && x.bid <= x.high); if (i) assert.ok(x.bid <= r[i - 1].bid); }); }
});

test('chance rises with the bid and price with rank and weeks left', () => {
  for (let x = 1; x < 100; x++) assert.ok(chance(x, 8) > chance(x - 1, 8));
  assert.ok(Math.abs(chance(8, 8) - .5) < 1e-9);
  assert.ok(typicalPrice({ pos: 'RB', ros: 11, weeksLeft: 10 }) > typicalPrice({ pos: 'RB', ros: 8, weeksLeft: 10 }));
});

const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'], mk = (id, pos, ros, o = {}) => ({ id, pos, ros, ...o });
const TEAM = [mk('q1', 'QB', 18), mk('r1', 'RB', 15), mk('r2', 'RB', 12), mk('r3', 'RB', 9), mk('w1', 'WR', 14), mk('w2', 'WR', 12), mk('w3', 'WR', 11), mk('w4', 'WR', 8), mk('t1', 'TE', 9), mk('t2', 'TE', 5)];

test('worth to this roster: need counts, not the size of the number', () => {
  const free = [mk('q9', 'QB', 15), mk('r9', 'RB', 9.5), mk('t9', 'TE', 10), mk('w9', 'WR', 7)];
  const m = bestMoves({ roster: TEAM, free, slots: SLOTS, weeks: 10 }), gain = Object.fromEntries(m.map((x) => [x.add.id, x.gain]));
  assert.ok(gain.t9 > gain.q9, 'a slightly better tight end beats a quarterback who only covers one week');
  assert.ok(gain.r9 > (gain.w9 || 0));
  assert.ok(m.every((x) => x.drop && x.drop.id !== 'q1' && x.drop.id !== 'r1'));
  const twice = bestMoves({ roster: TEAM, free, slots: SLOTS, weeks: 10 });
  assert.deepEqual(twice.map((x) => x.gain), m.map((x) => x.gain));                   // same dice every time
});

test('with certain players and no absences the worth is plain arithmetic', () => {
  const sure = TEAM.map((p) => ({ ...p, sd: 1e-9, miss: 0 })), add = mk('x', 'WR', 13, { sd: 1e-9, miss: 0 });
  const [m] = bestMoves({ roster: sure, free: [add], slots: SLOTS, weeks: 5, floor: {} });
  assert.ok(Math.abs(m.gain - 5 * (13 - 11)) < 1e-6);                                  // he replaces w3 (11) in the flex
  const c = dropCosts({ roster: sure, slots: SLOTS, weeks: 5, floor: {} });
  assert.ok(c[0].cost < 1e-6 && Math.abs(c.find((x) => x.player.id === 'q1').cost - 90) < 1e-6 && Math.abs(c.find((x) => x.player.id === 'r2').cost - 15) < 1e-6);        // without him r3 (9) must start for 12
  assert.ok(Math.abs(dropCosts({ roster: sure, slots: SLOTS, weeks: 5, floor: { QB: 16 } }).find((x) => x.player.id === 'q1').cost - 10) < 1e-6);   // a free quarterback of 16 points makes the loss small
});

test('looking only at the cheapest drops finds the same move as looking at all of them; an open spot needs no drop; kept players stay', () => {
  const u = rng(30), P = ['QB', 'RB', 'WR', 'TE'];
  let same = 0;
  for (let k = 0; k < 40; k++) {
    const roster = Array.from({ length: 14 }, (_, i) => mk(`p${k}-${i}`, P[Math.min(3, Math.floor(u() * 4))], 3 + 15 * u())), free = Array.from({ length: 12 }, (_, i) => mk(`f${k}-${i}`, P[i % 4], 3 + 9 * u()));
    const a = bestMoves({ roster, free, slots: SLOTS, weeks: 8, draws: 32 }), b = bestMoves({ roster, free, slots: SLOTS, weeks: 8, draws: 32, prune: false });
    if (!b.length || (a[0] && b[0].gain - a[0].gain < .25)) same++;
    const open = bestMoves({ roster, free, slots: SLOTS, weeks: 8, draws: 32, open: 1 }); if (b.length) assert.ok(open[0].drop === null && open[0].gain >= b[0].gain - 1e-9);
    const keep = roster.slice(0, 13).map((p) => p.id); assert.ok(bestMoves({ roster, free, slots: SLOTS, weeks: 8, draws: 32, keep }).every((m) => m.drop.id === roster[13].id));
  }
  assert.ok(same >= 39, `${same} of 40`);
});

test('this week counts: with the only quarterback on bye the free one is worth his points now', () => {
  const free = [mk('q9', 'QB', 14), mk('w9', 'WR', 10)], soon = Object.fromEntries([...TEAM, ...free].map((p) => [p.id, p.id === 'q1' ? 0 : p.ros]));
  const m = bestMoves({ roster: TEAM, free, slots: SLOTS, weeks: 4, soon });
  assert.equal(m[0].add.id, 'q9'); assert.ok(m[0].gain > 13);
});

test('more draws do not change the picture: 64 draws are within a point of 1024', () => {
  const on = TEAM.map(() => 1), a = evaluator(TEAM, SLOTS, { weeks: 1, draws: 64 })(on), b = evaluator(TEAM, SLOTS, { weeks: 1, draws: 1024 })(on);
  assert.ok(Math.abs(a - b) < 1, `${a} ${b}`);
});
