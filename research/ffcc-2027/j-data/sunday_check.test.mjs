import test from 'node:test';
import assert from 'node:assert/strict';
import { atLeast, compare, kickoffTime, slim } from './sunday_check.mjs';
const T = Date.parse('2027-10-10T17:00:00Z'), min = 6e4;

test('keeps five fields of active fantasy players only', () => {
  const p = { 1: { player_id: '1', gsis_id: ' 00-1 ', position: 'WR', active: true, status: 'Active', injury_status: 'Out', full_name: 'Synthetic One' }, 2: { player_id: '2', position: 'LB', active: true }, 3: { player_id: '3', position: 'RB', active: false } };
  assert.deepEqual(slim(p), [['1', '00-1', 'Active', 'Out', null]]);
});
test('only players who were not out before the lists count, and one Sunday is not enough', () => {
  const row = (id, s, long = 'Active') => [id, null, long, s, null], ids = (k, n) => Array.from({ length: n }, (_, i) => `${k}${i}`), day = 7 * 864e5;
  const sunday = (d, lateHit = () => true) => [
    { at: T + d - 105 * min, rows: [...ids(`a${d}`, 5).map((i) => row(i, 'Out')), row(`r${d}`, null, 'Injured Reserve'), ...ids(`q${d}`, 7).map((i) => row(i, 'Questionable')), ...ids(`h${d}`, 9).map((i) => row(i, null))] },
    { at: T + d - 50 * min, rows: [...ids(`q${d}`, 7).map((i, k) => row(i, lateHit(k) ? 'Out' : 'Questionable')), ...ids(`h${d}`, 9).map((i) => row(i, null))] },
    { at: T + d + 5 * min, rows: ids(`h${d}`, 9).map((i) => row(i, 'Out')) }];
  const absent = (d) => [...ids(`a${d}`, 5), `r${d}`, ...ids(`q${d}`, 7), ...ids(`h${d}`, 9)].map((id) => ({ id, kickoff: T + d }));
  const one = compare(sunday(0), absent(0)); assert.equal(one.alreadyOut, 6); assert.deepEqual(one.questionable, { players: 7, shown45: 7, shown10: 7, never: 0 }); assert.equal(one.noMark.never, 9); assert.equal(one.verdict, 'more Sundays needed');
  const days = [0, 1, 2, 3, 4].map((k) => k * day), five = compare(days.flatMap((d) => sunday(d)), days.flatMap(absent)); assert.equal(five.questionable.players, 35); assert.equal(five.verdict, 'in time');
  assert.equal(compare(days.flatMap((d) => sunday(d, (k) => k % 2)), days.flatMap(absent)).verdict, 'too late');
  assert.equal(compare(sunday(0).slice(1), absent(0)).notSeenBefore, 22, 'without a load before the lists nothing can be said');
});
test('times need a zone; the lower limit is the exact one', () => {
  assert.throws(() => kickoffTime('2026-12-27 13:00'), /without a time zone/); assert.equal(kickoffTime('2026-12-27T13:00:00-05:00'), Date.parse('2026-12-27T18:00:00Z'));
  assert.ok(Math.abs(atLeast(29, 29) - 0.05 ** (1 / 29)) < 1e-6); assert.ok(Math.abs(atLeast(18, 20) - 0.7174) < 1e-3);
});
