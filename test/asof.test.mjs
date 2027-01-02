// How old is what the screen shows, in words: js/lib/asof.js. What is due, what was read and what is known are never mixed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockTime, readAt, stripFor, adviceNotes, asksAgainAt, injuriesMissInactives, ROSTERS_OLD_MS } from '../js/lib/asof.js';

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const at = (h, m = 0, day = 15) => new Date(2026, 10, day, h, m).getTime(); // November 15, 2026 is a Sunday
const US = 'en-US';

test('clockTime: the time today, and the day as well when it was not today', () => {
  const now = at(11, 32);
  assert.equal(clockTime(at(8, 10), now, US), '8:10 AM');
  assert.equal(clockTime(at(20, 5, 14), now, US), 'yesterday 8:05 PM');
  assert.equal(clockTime(at(8, 10, 12), now, US), 'Thu 8:10 AM');
  assert.equal(clockTime(at(8, 10, 1), now, US), 'Nov 1, 8:10 AM');
  assert.equal(clockTime(at(23, 59, 14), at(0, 1), US), 'yesterday 11:59 PM', 'two minutes ago, across midnight');
  assert.equal(readAt(at(8, 10), now, US), 'at 8:10 AM');
  assert.equal(readAt(at(20, 5, 14), now, US), 'yesterday 8:05 PM');
});

test('the strip: silent when everything is current; otherwise what is old, since when, and whether the app is asking', () => {
  const now = at(11, 32), since = at(8, 10);
  assert.equal(stripFor({}, now), null);
  assert.equal(stripFor({ since: null, asking: true }, now), null, 'asking for something new is not worth a line');
  const off = stripFor({ online: false, since }, now);
  assert.match(off.text, /No connection.*from .*8:10/); assert.equal(off.retry, false);
  assert.match(stripFor({ online: false }, now).text, /No connection/);
  const busy = stripFor({ since, asking: true }, now);
  assert.equal(busy.tone, 'busy'); assert.match(busy.text, /Asking Sleeper.*8:10/);
  const down = stripFor({ since }, now);
  assert.equal(down.tone, 'warn'); assert.equal(down.retry, true); assert.match(down.text, /does not answer.*8:10/);
  assert.match(stripFor({ injuriesSince: at(8, 10, 14), injuriesAsking: true }, now).text, /Loading the newest injuries.*yesterday/);
  assert.equal(stripFor({ injuriesSince: at(8, 10, 14) }, now).retry, true);
  const both = stripFor({ since, notSaved: 'Could not save.' }, now);
  assert.match(both.text, /8:10.*Could not save/); assert.equal(both.retry, true);
  assert.equal(stripFor({ notSaved: 'Could not save.' }, now).text, '⚠ Could not save.');
});

test('the strip: old kick-offs and scores have their own words, and never make the rosters look old', () => {
  const now = at(11, 32), gamesSince = at(8, 10);
  const down = stripFor({ gamesSince }, now);
  assert.match(down.text, /Kick-off times and scores could not be loaded.*8:10/); assert.doesNotMatch(down.text, /rosters/); assert.equal(down.retry, true);
  assert.equal(stripFor({ gamesSince, gamesAsking: true }, now).tone, 'busy');
  assert.match(stripFor({ gamesSince, since: gamesSince }, now).text, /Leagues and rosters/);
});

test('kick-offs unknown in season: today can be a game day, so injuries from yesterday are said', () => {
  const now = at(11, 32);
  const r = adviceNotes({ rostersAt: now, injuriesAt: now - 22 * HOUR, kickoffsKnown: false, now });
  assert.match(r.notes[0], /Injuries were last read yesterday/); assert.ok(r.unsure);
  assert.deepEqual(adviceNotes({ rostersAt: now, injuriesAt: now - 5 * HOUR, kickoffsKnown: false, now }).notes, []);
  assert.deepEqual(adviceNotes({ rostersAt: now, injuriesAt: now - 22 * HOUR, kickoffsKnown: true, now }).notes, [], 'known, and nobody of yours plays within a day');
});

test('Refresh fetches the injuries anew when they miss the inactive players, however recently they were read', () => {
  const f = { injuriesAt: at(11, 27), nextKickoff: at(13) };
  assert.equal(injuriesMissInactives({ ...f, now: at(11, 29) }), false);
  assert.equal(injuriesMissInactives({ ...f, now: at(11, 31) }), true);
  assert.equal(injuriesMissInactives({ ...f, injuriesAt: at(11, 31), now: at(11, 35) }), false);
  assert.equal(injuriesMissInactives({ ...f, nextKickoff: null, now: at(11, 35) }), false);
});

test('advice on current facts has no note', () => {
  const now = at(9);
  assert.deepEqual(adviceNotes({ rostersAt: now - MIN, injuriesAt: now - HOUR, nextKickoff: at(13), now }), { notes: [], unsure: null });
});

test('inactive players: due 90 minutes before the kick-off. Injuries read before that are no confirmation, and the app never says the lists are out', () => {
  const kick = at(13), read = at(8, 10);
  assert.deepEqual(adviceNotes({ rostersAt: at(11, 29), injuriesAt: read, nextKickoff: kick, now: at(11, 29) }).notes, [], 'a minute before they are due');
  const r = adviceNotes({ rostersAt: at(11, 32), injuriesAt: read, nextKickoff: kick, now: at(11, 32) });
  assert.equal(r.notes.length, 1);
  assert.match(r.notes[0], /were due at .*11:30.*read before that, at .*8:10/);
  assert.match(r.unsure, /8:10.*before the inactive players were due/);
  assert.doesNotMatch(r.notes[0], /are out|have been (published|announced)/);
  assert.deepEqual(adviceNotes({ rostersAt: at(11, 45), injuriesAt: at(11, 40), nextKickoff: kick, now: at(11, 45) }).notes, [], 'read after they were due');
});

test('injuries from yesterday are fine on a Tuesday and not on game day', () => {
  const tuesday = at(9, 0, 10);
  assert.deepEqual(adviceNotes({ rostersAt: tuesday, injuriesAt: tuesday - 20 * HOUR, nextKickoff: at(13), now: tuesday }).notes, []);
  const sunday = at(9);
  const r = adviceNotes({ rostersAt: sunday, injuriesAt: sunday - 20 * HOUR, nextKickoff: at(13), now: sunday });
  assert.match(r.notes[0], /Injuries were last read yesterday/); assert.match(r.unsure, /injuries from yesterday/);
  assert.match(adviceNotes({ rostersAt: tuesday, injuriesAt: tuesday - 3 * DAY, now: tuesday }).notes[0], /last read/, 'the daily list has not come for days');
});

test('old rosters: a change made in Sleeper may be missing', () => {
  const now = at(9);
  const r = adviceNotes({ rostersAt: now - 2 * HOUR, injuriesAt: now, now });
  assert.match(r.notes[0], /Rosters and your lineup were last read at .*7:00.*not in here/); assert.match(r.unsure, /rosters from/);
  assert.equal(adviceNotes({ rostersAt: now - 2 * HOUR, injuriesAt: now - 2 * DAY, now }).notes.length, 2, 'both are said');
});

test('an open screen asks again 20 minutes after the rosters were read, and not in a loop when Sleeper stays silent', () => {
  assert.equal(asksAgainAt(1000, 2000), 2000 + ROSTERS_OLD_MS);
  assert.equal(asksAgainAt(5000, 2000), 5000 + ROSTERS_OLD_MS);
});
