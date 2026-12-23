import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LADDER, chooseList, checkTimes, dynastyDays, sitOutState } from './ladder.mjs';
const now = '2027-10-10T15:40:00Z';                                             // a Sunday, 11:40 New York

test('the costs shown to the owner are the measured ones', () => {
  const r = JSON.parse(readFileSync(new URL('./results/staleness.json', import.meta.url))).weekly_file_missing, m = (d, k) => r[d].inactives_removed.points_lost_vs_fresh_file[k].mean;
  for (const [id, k] of [['season', 'rest_of_season'], ['last-week-filled', 'last_week_filled'], ['recent-games', 'trailing_expected']]) {
    const c = LADDER.weekly.find((x) => x.id === id).cost; assert.ok(Math.abs(c[0] - m('deep_roster_22', k)) < 0.06 && Math.abs(c[1] - m('short_roster_15', k)) < 0.06, id);
  }
});

test('the preferred list is used while fresh; a substitute always says so, why and what it costs', () => {
  const have = { 'pp-week': { at: '2027-10-10T13:20:00Z', week: 5 }, season: { at: '2027-10-08T12:00:00Z' } };
  const a = chooseList('weekly', have, { now, week: 5 }); assert.equal(a.id, 'pp-week'); assert.equal(a.fallback, false); assert.doesNotMatch(a.label, /Substitute/);
  have['pp-week'].week = 4; const b = chooseList('weekly', have, { now, week: 5 });
  assert.equal(b.id, 'season'); assert.equal(b.fallback, true); assert.match(b.label, /Substitute: PlayerProfiler, this week is for week 4\. Costs about 0\.3 to 0\.4 points a week/);
});

test("last week's list is never used as it is, an old or future file never at all", () => {
  assert.equal(chooseList('weekly', { 'pp-week': { at: '2027-10-03T13:00:00Z', week: 4 } }, { now, week: 5 }).id, null);
  assert.equal(chooseList('weekly', { 'pp-week': { at: '2027-10-11T13:00:00Z', week: 5 } }, { now, week: 5 }).id, null);
  assert.match(chooseList('weekly', {}, { now, week: 5 }).label, /No usable list/);
});

test('dynasty limits follow the calendar', () => {
  assert.deepEqual(['2027-01-15', '2027-04-01', '2027-07-01', '2027-10-10'].map(dynastyDays), [7, 14, 28, 7]);
  const have = { 'pp-dynasty': { at: '2027-06-20T00:00:00Z' }, fantasycalc: { at: '2027-07-10T00:00:00Z' } };
  assert.equal(chooseList('dynasty', have, { now: '2027-07-10T12:00:00Z' }).id, 'pp-dynasty');
  const old = chooseList('dynasty', { ...have, fantasycalc: { at: '2027-10-10T00:00:00Z' } }, { now }); assert.equal(old.id, 'fantasycalc'); assert.match(old.label, /112 days old, limit 7/);
});

const early = '2027-10-10T17:00:00Z', late = '2027-10-10T20:25:00Z', s = (o = {}) => [{ id: 'a', kickoff: early, status: null }, { id: 'b', kickoff: late, status: 'Questionable' }].map((x) => ({ ...x, ...(o[x.id] || {}) }));
test('all clear only after a check that came after the inactive lists', () => {
  assert.equal(sitOutState(s(), { now: '2027-10-10T14:00:00Z', checkedAt: '2027-10-10T13:59:00Z' }).state, 'early');
  assert.equal(sitOutState(s(), { now, checkedAt: '2027-10-10T15:36:00Z' }).state, 'clear');
  assert.equal(sitOutState(s(), { now, checkedAt: '2027-10-10T15:31:00Z' }).state, 'unknown');          // the feed needs a few minutes
});
test('a failed or old check is never shown as good news', () => {
  for (const checkedAt of [null, 'nonsense', '2027-10-09T15:36:00Z']) { const r = sitOutState(s(), { now, checkedAt }); assert.equal(r.state, 'unknown'); assert.deepEqual(r.ids, ['a']); assert.match(r.text, /Look in Sleeper/); }
});
test('an absent starter wins over everything; started games are left alone', () => {
  assert.deepEqual(sitOutState(s({ a: { status: 'Out' } }), { now, checkedAt: null }).ids, ['a']);
  assert.equal(sitOutState(s({ a: { status: 'Out' } }), { now: '2027-10-10T17:01:00Z', checkedAt: null }).state, 'early');
  assert.equal(sitOutState(s(), { now: '2027-10-10T21:00:00Z' }).state, 'locked');
});
test('few loads on a game day, placed where most starters play', () => {
  const k = (id, kickoff) => ({ id, kickoff }), all = [k(1, early), k(2, early), k(3, '2027-10-10T20:05:00Z'), k(4, late), k(5, '2027-10-11T00:20:00Z')];
  assert.deepEqual(checkTimes(all), ['2027-10-10T15:35:00.000Z', '2027-10-10T19:00:00.000Z']); assert.equal(checkTimes(all, { max: 1 }).length, 1);
});
