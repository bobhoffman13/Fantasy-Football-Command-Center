// teamDirection (prototypes/trade/d-trades/direction.mjs): the rules that read the league, not an absolute number. A stub desk with 12 teams, so each case is one signal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamDirection } from '../prototypes/trade/d-trades/direction.mjs';

// me = team 1; `rest` fills the others. title: chance (1/12 = average), now/later: lineup and next-year value (higher = better), picks: pick capital per team.
function desk({ title, now, later, age = 26, value = 10000, picks = 1000, otherPicks = 1000, nowOthers = null, laterOthers = null }) {
  const ids = Array.from({ length: 12 }, (_, i) => i + 1), prof = new Map(ids.map((id, i) => [id, { title: id === 1 ? title : (1 - title) / 11, playoffs: 0.5, lineup: id === 1 ? now : (nowOthers ?? (j => 100 - j))(i), later: id === 1 ? later : (laterOthers ?? (j => 100 - j))(i), value: id === 1 ? value : 10000, age: id === 1 ? age : 26, mode: 'middle' }]));
  const team = new Map(ids.map((id) => [id, { picks: [{ price: id === 1 ? picks : otherPicks }] }]));
  return { dynasty: true, me: 1, L: { teams: ids.map((rosterId) => ({ rosterId })) }, profile: (id) => prof.get(id), team, worth: (a) => ({ price: a.price }), params: { perPoint: { value: { contend: 1, middle: 1, build: 1 } }, spend: { value: { contend: 0, middle: 0, build: 0 } }, giveUp: { value: { contend: 0, middle: 0, build: 0 } } } };
}
const label = (o) => teamDirection(desk(o)).auto;

test('pick capital is read against the league: a share that every team has is not pick-rich', () => {
  // a thin roster (value 4,000) with 1,000 of picks is 25% of its value, which the old absolute 20% rule called pick-rich; every team holds the same, so it is not
  assert.equal(label({ title: 0.02, now: 10, later: 10, value: 4000, picks: 1000, otherPicks: 1000 }), 'rebuilding');
  // the same team holding 1.5 times the middle team's picks is pick-rich
  assert.equal(label({ title: 0.02, now: 10, later: 10, value: 4000, picks: 1500, otherPicks: 1000 }), 'asset accumulation');
  // a young team is still collected under the same label
  assert.equal(teamDirection(desk({ title: 0.02, now: 10, later: 200, age: 23, value: 4000 })).auto, 'asset accumulation');
});
test('"retooling" needs next-year value clearly better than the line-up, not just a good rank for both', () => {
  const nowTop = (j) => 100 - j, same = { title: 0.9 / 12, now: 99.5, later: 99.5 }; // rank 1 for both
  assert.notEqual(label({ ...same, nowOthers: nowTop, laterOthers: nowTop }), 'retooling');
  assert.equal(label({ title: 0.9 / 12, now: 50, later: 150 }), 'retooling'); // later rank 1, now rank ~ 7 or worse
});
test('an old team that is strong now and clearly weaker next year is not called a strong contender, at any title chance', () => {
  assert.equal(label({ title: 2.5 / 12, now: 99.5, later: 50, age: 29 }), 'contender');
  assert.equal(label({ title: 1.6 / 12, now: 99.5, later: 50, age: 29 }), 'competitive but vulnerable');
  assert.equal(label({ title: 2.5 / 12, now: 99.5, later: 99.5, age: 29 }), 'strong contender', 'old but not falling: nothing changes');
  assert.equal(label({ title: 2.5 / 12, now: 99.5, later: 50, age: 24 }), 'strong contender', 'falling but young: nothing changes');
});
