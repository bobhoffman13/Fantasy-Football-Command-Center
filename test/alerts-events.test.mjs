import test from 'node:test';
import assert from 'node:assert/strict';
import { decide } from '../prototypes/alerts/core.mjs';
import { buildFeed, toEvent, validateFeed, SCHEMA } from '../prototypes/alerts/events.mjs';

const base = 'https://example.invalid/ffcc';
const now = Date.UTC(2026, 10, 22, 17, 0); // Sunday 9:00 AM Pacific
const kick = now + 4 * 36e5;
const cands = [
  { kind: 'inactive-starter', league: 'L1', subject: 'p7', episode: 'w11', value: 4.3, deadline: kick, text: 'Invented RB is out: start the bench RB' },
  { kind: 'trade-offer', league: 'L2', subject: 'o9', episode: 'o9', value: 0, deadline: now + 3 * 864e5, text: 'An invented rival sent an offer' },
  { kind: 'pickup-idea', league: 'L4', subject: 'p18', episode: 'w11', value: 2.5 },
  { kind: 'waiver-deadline', league: 'L4', subject: 'p18', episode: 'w11', value: 0.2, deadline: kick }, // too small: dropped
];

test('the feed carries urgency, expiry, a by-hand action and a link into FFCC', () => {
  const feed = buildFeed(decide(cands, {}, { now }), { now, baseUrl: base });
  assert.equal(feed.schema, SCHEMA);
  assert.deepEqual(validateFeed(feed, { now, baseUrl: base }), []);
  assert.equal(feed.dropped, 1);
  const [first] = feed.events;
  assert.equal(first.kind, 'inactive-starter'); assert.equal(first.urgency, 'interrupt');
  assert.equal(first.expiresAt, kick); assert.equal(first.action.byHand, true); assert.equal(first.action.where, 'sleeper');
  assert.ok(first.link.startsWith(base + '/#/leagues/lineup'));
  assert.equal(feed.events.find((e) => e.kind === 'pickup-idea').urgency, 'digest');
  assert.equal(feed.events.find((e) => e.kind === 'trade-offer').urgency, 'info');
});

test('the lock-screen line names no league, team or player', () => {
  const feed = buildFeed(decide(cands, {}, { now }), { now, baseUrl: base });
  for (const e of feed.events) { assert.doesNotMatch(e.neutral, /Invented|L\d|p\d|rival/); assert.ok(e.neutral.length <= 60); }
  assert.match(feed.events[0].neutral, /by \d{1,2}:\d\d [AP]M/);
});

test('quiet hours make an event "today", never "interrupt"', () => {
  const night = Date.UTC(2026, 10, 22, 7, 0); // 11 PM Pacific
  const d = decide([{ kind: 'trade-offer', league: 'L2', subject: 'o1', episode: 'o1', value: 0, deadline: night + 2 * 864e5 }], {}, { now: night });
  const feed = buildFeed(d, { now: night, baseUrl: base });
  assert.equal(feed.events[0].urgency, 'today');
});

test('a reader rejects stale feeds, expired or duplicate events, outside links and markup', () => {
  const feed = buildFeed(decide(cands, {}, { now }), { now, baseUrl: base });
  assert.ok(validateFeed(feed, { now: now + 2 * 864e5, baseUrl: base }).some((m) => /stale/.test(m)));
  const e = feed.events[0];
  const broken = { ...feed, events: [e, { ...e }, { ...e, id: 'x', link: 'https://evil.invalid/#/home' }, { ...e, id: 'y', title: '<b>hi</b>' }, { ...e, id: 'z', expiresAt: e.deadline + 1 }] };
  const bad = validateFeed(broken, { now, baseUrl: base }).join('\n');
  for (const m of ['duplicate id', 'link leaves FFCC', 'markup in text', 'outlives its deadline']) assert.match(bad, new RegExp(m));
  assert.deepEqual(validateFeed({ schema: 'other/9', events: [] }), ['unknown schema other/9']);
});

test('unknown kinds give no event; texts are clipped and stripped of markup', () => {
  assert.equal(toEvent({ kind: 'nope' }, 'now', { now, baseUrl: base }), null);
  const e = toEvent({ kind: 'trade-target', league: 'L3', subject: 's', episode: 1, text: '<i>' + 'x'.repeat(200) }, 'digest', { now, baseUrl: base });
  assert.ok(e.title.length <= 90); assert.doesNotMatch(e.title, /[<>]/); assert.equal(e.expiresAt, now + 7 * 864e5);
});
