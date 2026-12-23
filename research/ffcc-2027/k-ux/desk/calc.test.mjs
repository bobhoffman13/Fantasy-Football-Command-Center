// node --test research/ffcc-2027/k-ux/desk/calc.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const at = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const ctx = vm.createContext({}); ctx.window = ctx; vm.runInContext(at('../shared/demo.js'), ctx); vm.runInContext(at('./calc.js'), ctx);
const C = ctx.Calc, near = (a, b, e = 0.06) => assert.ok(Math.abs(a - b) <= e, `${a} is not within ${e} of ${b}`);

test('win chances reproduce the sample for current and best lineups', () => {
  for (const l of C.LG) { near(C.odds(l, C.current(l)).win, l.matchup.current.win); near(C.odds(l, l.matchup.best.starters.map((s) => s.id)).win, l.matchup.best.win); }
});
test('twenty Sundays carry the win chance', () => {
  for (const l of C.LG) { const o = C.odds(l, C.current(l)); assert.ok(Math.abs(C.sundays(o).filter((m) => m > 0).length - o.win / 5) <= 0.5 + 1e-9); }
});
test('a Thursday player is never advised on Sunday', () => {
  for (const c of C.allCalls.filter((x) => !x.locked)) assert.ok(c.a.order > 0 && c.b.order > 0);
  assert.equal(C.allCalls.filter((c) => c.locked).length, 1);
});
test('break-even: at that chance of sitting, both choices score the same', () => {
  for (const c of C.allCalls.filter((x) => x.doubt && !x.wait)) { const p = c.breakEven, alt = c.cover ? c.cover.proj : 0; near((1 - p) * c.a.proj + p * alt, c.b.proj, 1e-9); assert.ok(!c.cover || c.cover.order >= c.a.order); }
});
test('advised lineups are legal and never worse', () => {
  for (const l of C.LG) { const ids = C.advised(l), sl = C.slots(l); assert.equal(new Set(ids).size, ids.length); ids.forEach((id, i) => assert.ok(C.fits(sl[i], id))); assert.ok(C.odds(l, ids).win >= C.odds(l, C.current(l)).win); }
});
test('flex moves keep the same starters, stay legal and only push kickoffs later', () => {
  for (const l of C.LG) { const ids = C.advised(l), { moves, ids: out } = C.flexMoves(l, ids); assert.deepEqual([...ids].sort(), [...out].sort()); out.forEach((id, i) => assert.ok(C.fits(C.slots(l)[i], id))); for (const m of moves) assert.ok(m.up.order > m.down.order); }
});
test('chance to last is 1 now, falls with every pick, and survives far tails', () => {
  for (const p of C.DR.prospects) { let prev = 1; assert.equal(C.lasts(p, 9, 9), 1); for (let n = 10; n <= 48; n++) { const v = C.lasts(p, n, 9); assert.ok(Number.isFinite(v) && v >= 0 && v <= prev + 1e-6); prev = v; } }
});
test('verdict flips exactly where the slider says it does', () => {
  near(C.verdict(C.flip(1.5)).s, 1.5, 1e-9); near(C.verdict(C.flip(0.75)).s, 0.75, 1e-9); assert.equal(C.verdict(0).say, 'offer'); assert.equal(C.verdict(1).say, 'leave');
});
test('stress at the projection leaves expected wins close to unchanged', () => {
  const plan = Object.fromEntries(C.LG.map((l) => [l.id, C.current(l)])), id = C.D.exposure[1].id, base = C.LG.map((l) => C.seat(l, id)).find(Boolean).proj;
  near(C.stress(plan, id, base).reduce((a, r) => a + r.win, 0) / 100, C.wins(plan), 0.03);
});
test('player weeks reproduce the sample floor and ceiling', () => {
  for (const id of ['p008', 'p053', 'p057']) { const v = C.LG.map((l) => C.mine[l.id][id]).find(Boolean); near(C.week(v.proj, v.sd, C.inv(0.22)), v.floor, 0.8); near(C.week(v.proj, v.sd, C.inv(0.85)), v.ceil, 0.8); }
});

test('the twenty: a strip counts what it shows', () => { assert.equal(C.Z20.length, 20); assert.equal(C.past(C.Z20), 10); assert.equal(C.twenty([3, 1, 2]).length, 20); const p = C.pile([1, 1, 9], 8); assert.deepEqual([...p.map((d) => d.y)], [0, 1, 0]); });
test('trade: twenty dots average to the sample, and Priya sees the mirror', () => {
  const y = C.deal('you'), t = C.deal('them'), mean = (a) => a.reduce((x, v) => x + v, 0) / a.length;
  assert.ok(Math.abs(y.price.mid - C.T.you.market.delta) < 1e-9 && Math.abs(y.later.mid - C.T.you.future.delta) < 1e-9);
  assert.ok(Math.abs(mean(y.later.vals) - y.later.mid) < 0.08 * Math.abs(y.later.mid) + 150, `later averages ${mean(y.later.vals)}`);
  assert.equal(C.past(y.price.vals) + C.past(t.price.vals), 20); assert.ok(C.past(t.later.vals) <= 6);
});
test('trade: more picks never help the sender, and the 1st is where to stop', () => {
  const pick = (round, season = 2028) => ({ round, season, price: C.pickPrice(season, round) }); assert.equal(C.pickPrice(2028, 2), C.PICK); assert.ok(C.pickPrice(2028, 1) > 2 * C.PICK && C.pickPrice(2028, 3) < C.PICK && C.pickPrice(2029, 2) < C.PICK);
  for (const w of [0, 0.25, 0.5, 0.75, 1]) { let last = 21; for (const o of [[], [pick(3)], [pick(2)], [pick(1)], [pick(1), pick(2)]]) { const n = C.past(C.mix(w, o)); assert.ok(n <= last + (w === 1 ? 0 : 0), `w ${w}`); last = n; } }
  assert.equal(C.judge(0.5, [pick(2)]).say, 'send'); assert.notEqual(C.judge(0.5, [pick(1), pick(2)]).say, 'send'); assert.equal(C.judge(1, []).say, 'keep');
});
test('a starter ruled out is replaced by a healthy, legal man, and the news can be taken back', () => {
  const plan = Object.fromEntries(C.LG.map((l) => [l.id, C.current(l)])); assert.equal(C.holes(plan).length, 0); const before = C.wins(plan), back = C.ruleOut('p053'), h = C.holes(plan);
  assert.equal(h.length, 3); assert.ok(C.wins(plan) < before);
  for (const x of h) { const sl = C.slots(x.l); assert.ok(x.man && !x.ids.includes('p053')); if (x.man.status === 'Questionable') assert.ok(!x.l.roster.some((r) => !plan[x.l.id].includes(r.id) && C.P[r.id].pos === 'RB' && C.plays(r) && !r.status && !r.taxi && !C.locked(r))); assert.equal(new Set(x.ids).size, sl.length); x.ids.forEach((id, i) => assert.ok(C.fits(sl[i], id))); assert.ok(C.odds(x.l, x.ids).win > C.odds(x.l, plan[x.l.id]).win); }
  back(); assert.equal(C.wins(plan), before);
});
test('draft: twenty drafts agree with the chance to last, and nobody goes before now', () => {
  for (const p of C.DR.prospects.slice(8, 40)) { const g = C.goes(p, 9); assert.ok(Math.min(...g) >= 8.49, p.name); assert.ok(Math.abs(C.past(g, 20.5) / 20 - C.lasts(p, 21, 9)) <= 0.05, p.name); }
  const gone = new Set(C.DR.script.slice(0, 8)), left = C.DR.prospects.filter((p) => !gone.has(p.id)), c = C.choose(left, 9, 21, C.DR.needs); assert.equal(c[0].p.id, 'r6'); assert.ok(c[0].total > c[1].total);
});
test('roster lanes: the count past the line and the depth rank tell the same story', () => { for (const l of C.LG) for (const b of C.bench(l)) { assert.equal(b.past, b.men.filter((m) => m.over > 0 && !m.taxi).length); if (b.rank === b.of) assert.ok(b.past < b.need); } });
test('seasons add to twenty and a fair coin has a wide range', () => { for (const l of C.LG) { const s = C.seasons(l); assert.equal(s.title + s.playoffs + s.miss, 20); assert.ok(s.playoffs >= 0 && s.miss >= 0); } const [a, b] = C.coinRange(29); assert.ok(a <= 10 && b >= 19); });
test('the fast count equals the twenty it stands for', () => { const o = [[], [{ round: 2, price: 850 }], [{ round: 1, price: 4250 }]]; for (const w of [0, 0.3, 0.5, 0.65, 1]) for (const p of o) assert.equal(C.clear(w, p), C.past(C.mix(w, p))); }); // counted without building
test('history is the sterner test for this trade, never the kinder one', () => { for (const w of [0, 0.25, 0.5, 0.75]) for (const p of [[], [{ round: 2, price: 850 }]]) assert.ok(C.stern(w, p) <= C.clear(w, p), `w ${w}`); assert.ok(C.stern(0.5, [{ round: 2, price: 850 }]) < C.BAR); }); // sterner
