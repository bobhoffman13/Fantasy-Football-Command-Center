// The watcher that keeps an open screen honest across a kick-off: one timer, a check on returning to the app, no polling.
// Fully clock-controlled: fake Date.now, setTimeout, document and window; nothing waits in real time.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { watchClock } from '../js/lib/clockwatch.js';

const real = { now: Date.now, st: globalThis.setTimeout, ct: globalThis.clearTimeout, doc: globalThis.document, win: globalThis.window };
let t, timers, listeners, doc;
const fire = async (i = timers.findIndex((x) => !x.cleared && !x.done)) => { const x = timers[i]; x.done = true; await x.fn(); };
const live = () => timers.filter((x) => !x.cleared && !x.done);
const emit = async (target, type) => { for (const fn of [...(listeners[target + type] || [])]) await fn(); };

beforeEach(() => {
  t = 1_000_000; timers = []; listeners = {};
  Date.now = () => t;
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length - 1; };
  globalThis.clearTimeout = (id) => { if (timers[id]) timers[id].cleared = true; };
  doc = {
    visibilityState: 'visible',
    addEventListener: (ty, fn) => { (listeners['doc' + ty] ||= []).push(fn); },
    removeEventListener: (ty, fn) => { listeners['doc' + ty] = (listeners['doc' + ty] || []).filter((f) => f !== fn); },
  };
  globalThis.document = doc;
  globalThis.window = {
    addEventListener: (ty, fn) => { (listeners['win' + ty] ||= []).push(fn); },
    removeEventListener: (ty, fn) => { listeners['win' + ty] = (listeners['win' + ty] || []).filter((f) => f !== fn); },
  };
});
afterEach(() => { Date.now = real.now; globalThis.setTimeout = real.st; globalThis.clearTimeout = real.ct; globalThis.document = real.doc; globalThis.window = real.win; });

test('one timer for the next boundary, just after it; firing calls onDue once and arms the next boundary', async () => {
  const bounds = [t + 60_000, t + 600_000];
  let due = 0;
  watchClock({ next: () => bounds.find((b) => b > Date.now()) ?? null, onDue: () => { due++; } });
  assert.equal(live().length, 1);
  assert.equal(timers[0].ms, 60_000 + 250);
  t += 60_250; await fire();
  assert.equal(due, 1);
  assert.equal(live().length, 1, 're-armed for the second boundary');
  assert.equal(live()[0].ms, 600_000 - 60_250 + 250);
  t += 600_000; await fire();
  assert.equal(due, 2);
  assert.equal(live().length, 0, 'nothing ahead: no timer, no polling');
});

test('a timer iOS suspended: coming back to the foreground after the boundary calls onDue at once', async () => {
  let due = 0;
  const at = t + 60_000;
  watchClock({ next: () => (at > Date.now() ? at : null), onDue: () => { due++; } });
  t += 5 * 60_000; // backgrounded across the kick-off; the timer never fired
  doc.visibilityState = 'hidden'; await emit('doc', 'visibilitychange');
  assert.equal(due, 0, 'hidden: nothing');
  doc.visibilityState = 'visible'; await emit('doc', 'visibilitychange');
  assert.equal(due, 1);
  await emit('doc', 'visibilitychange');
  assert.equal(due, 1, 'and only once');
});

test('focus and pageshow (back-forward cache) do the same check', async () => {
  for (const type of ['focus', 'pageshow']) {
    let due = 0;
    const at = t + 1000;
    const stop = watchClock({ next: () => (at > Date.now() ? at : null), onDue: () => { due++; } });
    t += 2000; await emit('win', type);
    assert.equal(due, 1, type);
    stop();
    t = 1_000_000; timers.length = 0;
  }
});

test('back in the app BEFORE the boundary: nothing is called and the timer is set again for the remaining time', async () => {
  let due = 0;
  const at = t + 600_000;
  watchClock({ next: () => (at > Date.now() ? at : null), onDue: () => { due++; } });
  t += 120_000;
  await emit('doc', 'visibilitychange');
  assert.equal(due, 0);
  assert.equal(live().length, 1, 'one timer, not two');
  assert.equal(live()[0].ms, 480_000 + 250);
});

test('a boundary further away than a timer can wait is waited for in steps, without calling onDue early', async () => {
  let due = 0;
  const at = t + 40 * 24 * 3600e3;
  watchClock({ next: () => (at > Date.now() ? at : null), onDue: () => { due++; } });
  assert.equal(timers[0].ms, 2 ** 31 - 1);
  t += 2 ** 31 - 1; await fire();
  assert.equal(due, 0);
  assert.equal(live().length, 1);
});

test('when the screen is gone the watcher removes itself: timer cleared, listeners removed, onDue never called', async () => {
  let due = 0;
  const host = { isConnected: true };
  const at = t + 1000;
  watchClock({ host, next: () => (at > Date.now() ? at : null), onDue: () => { due++; } });
  host.isConnected = false; t += 2000;
  await fire();
  assert.equal(due, 0);
  assert.equal(live().length, 0);
  for (const k of ['docvisibilitychange', 'winfocus', 'winpageshow']) assert.equal((listeners[k] || []).length, 0, k);
});

test('stop() clears everything; a failing onDue or next() never breaks the watcher', async () => {
  const stop = watchClock({ next: () => t + 1000, onDue: () => {} });
  stop();
  assert.equal(live().length, 0);
  assert.equal((listeners.docvisibilitychange || []).length, 0);

  let calls = 0; const at = t + 1000;
  watchClock({ next: () => (at > Date.now() ? at : null), onDue: () => { calls++; throw new Error('boom'); } });
  t += 2000; await fire();
  assert.equal(calls, 1);
  let threw = false;
  watchClock({ next: () => { threw = true; throw new Error('bad'); }, onDue: () => {} });
  assert.equal(threw, true);
});
