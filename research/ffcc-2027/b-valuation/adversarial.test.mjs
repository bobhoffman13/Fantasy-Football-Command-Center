import test from 'node:test';
import assert from 'node:assert/strict';
import { CASES } from './adversarial.mjs';
for (const c of CASES) test(`adversarial ${c.id}: ${c.name}`, () => { const r = c.run(); assert.ok(r.pass, r.shown); });
