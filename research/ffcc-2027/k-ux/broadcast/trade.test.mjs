import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from './make-trade.mjs';
const window = {}; new Function('window', readFileSync(new URL('../shared/demo.js', import.meta.url), 'utf8') + readFileSync(new URL('./js/trade-data.js', import.meta.url), 'utf8'))(window);
const T = window.FFCC.trade, r1 = (x) => Math.round(x * 10) / 10;
test('the rebuilt world reproduces the published deal', () => {
  const d = build(), base = d.sets[T.give[0].id];
  assert.equal(r1(base.me), T.you.points.delta); assert.equal(r1(base.them), T.them.points.delta); assert.equal(d.second, T.give[1].value);
});
test('the committed roster math is what the generator computes today', () => assert.deepEqual(window.FFCC_TRADE.sets, build().sets));
test('pick prices keep their order', () => { const { first, second, third } = window.FFCC_TRADE; assert.ok(first > second && second > third && third > 0); });
