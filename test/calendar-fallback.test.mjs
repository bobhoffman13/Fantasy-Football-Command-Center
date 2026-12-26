// When Sleeper's week lookup fails, the app estimates the NFL week from the calendar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarFallbackState } from '../js/api/sleeper.js';

const at = (s) => { const r = calendarFallbackState(new Date(s)); return [r.season, r.season_type, r.display_week]; };

test('calendar fallback: weeks of the regular season, including the January weeks', () => {
  assert.deepEqual(at('2026-09-08T12:00'), ['2026', 'regular', 1]);  // Tuesday after Labor Day
  assert.deepEqual(at('2026-12-26T09:00'), ['2026', 'regular', 16]);
  assert.deepEqual(at('2027-01-03T10:00'), ['2026', 'regular', 17]); // was week 1 of 2026 before the repair
  assert.deepEqual(at('2027-01-06T10:00'), ['2026', 'regular', 18]);
  assert.deepEqual(at('2027-09-14T10:00'), ['2027', 'regular', 2]);  // a year where September 1 is a Wednesday
});

test('calendar fallback: NFL play-offs, offseason and preseason', () => {
  assert.deepEqual(at('2027-01-20T10:00'), ['2026', 'post', 18]);
  assert.deepEqual(at('2027-02-08T10:00'), ['2026', 'post', 18]);   // Super Bowl week
  assert.deepEqual(at('2027-03-15T10:00'), ['2027', 'off', 1]);     // the coming season, as before
  assert.deepEqual(at('2027-08-20T10:00'), ['2027', 'pre', 1]);
  assert.equal(calendarFallbackState(new Date('2027-03-15T10:00'))._fallback, true);
});
