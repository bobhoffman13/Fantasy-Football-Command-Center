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
