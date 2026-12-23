import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, slim } from './sunday_check.mjs';
const T = Date.parse('2027-10-10T17:00:00Z'), min = 6e4;

test('keeps five fields of active fantasy players only', () => {
  const p = { 1: { player_id: '1', gsis_id: ' 00-1 ', position: 'WR', active: true, status: 'Active', injury_status: 'Out', full_name: 'Synthetic One' }, 2: { player_id: '2', position: 'LB', active: true }, 3: { player_id: '3', position: 'RB', active: false } };
  assert.deepEqual(slim(p), [['1', '00-1', 'Active', 'Out', null]]);
});
test('counts how early each absent player was shown, never after kickoff, and needs enough cases for a pass', () => {
  const row = (id, s) => [id, null, 'Active', s, null], ids = Array.from({ length: 12 }, (_, i) => `p${i}`);
  const snaps = [{ at: T - 85 * min, rows: ids.map((i) => row(i, 'Questionable')) }, { at: T - 50 * min, rows: ids.map((i, k) => row(i, k ? 'Out' : 'Questionable')) }, { at: T + 5 * min, rows: ids.map((i) => row(i, 'Out')) }];
  const r = compare(snaps, ids.map((id) => ({ id, kickoff: T }))); assert.equal(r.inactive, 12); assert.equal(r.never, 1); assert.ok(Math.abs(r.shown45 - 11 / 12) < 1e-9); assert.equal(r.pass, false);
  assert.equal(compare(snaps, ids.slice(1).map((id) => ({ id, kickoff: T }))).pass, true); assert.equal(compare(snaps, [{ id: 'p1', kickoff: T }]).pass, false);
});
