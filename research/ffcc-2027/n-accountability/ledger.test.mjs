import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRecord, settle, verdict, calibration } from './ledger.mjs';
import { rng, normal } from '../shared/js/prng.mjs';

const rec = (i, extra = {}) => makeRecord({ id: `r${i}`, at: `2027-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}T10:00:00Z`, league: 'syn', kind: 'lineup', engine: 'e1', inputs: 'h', options: [{ id: 'a' }, { id: 'b' }], pick: 'a', alt: 'b', ...extra });
const run = (n, edge, seed, pWin = null) => { const r = rng(seed); return Array.from({ length: n }, (_, i) => settle(rec(i, { pWin }), { a: 12 + edge + 6.96 * normal(r), b: 12 + 6.96 * normal(r) })); };

test('17 wins in 29 calls is reported as too early to tell', () => {
  const s = Array.from({ length: 29 }, (_, i) => settle(rec(i), i < 17 ? { a: 15, b: 9 } : { a: 8, b: 14 }));
  const v = verdict(s);
  assert.match(v.text, /Too early to tell\. 17 of 29/); assert.ok(v.low < 0 && v.high > 0);
});
test('no real edge: false claims of help stay near the stated 10% even with 500 decisions', () => {
  let claims = 0; for (let k = 0; k < 400; k++) if (/has helped/.test(verdict(run(500, 0, 1000 + k)).text)) claims++;
  assert.ok(claims / 400 < 0.12, `${claims / 400}`);
});
test('a true 2-point edge is recognised with enough decisions', () => {
  let seen = 0; for (let k = 0; k < 100; k++) if (/has helped/.test(verdict(run(400, 2, 9000 + k)).text)) seen++;
  assert.ok(seen >= 90, `${seen}`);
});
test('small samples are shrunk toward no edge', () => { const v = verdict(run(5, 6, 3)); assert.ok(Math.abs(v.edge) < Math.abs(v.rawEdge) * 0.1); });
test('the advice cannot be edited or settled twice', () => {
  const s = settle(rec(1), { a: 3, b: 2 });
  assert.throws(() => { s.pick = 'b'; }, TypeError); assert.throws(() => settle(s, { a: 1, b: 9 }));
  assert.throws(() => makeRecord({ id: 'x' })); assert.throws(() => rec(1, { alt: 'a' }));
  assert.equal(settle(rec(2), { a: 3 }).settled, null, 'a missing result leaves the record open');
});
test('calibration flags overconfident win chances', () => {
  const c = calibration(run(4000, 0.6, 5, 0.75));
  assert.ok(c.skill < 0); assert.ok(c.bins[0].said - c.bins[0].happened > 0.15);
});
