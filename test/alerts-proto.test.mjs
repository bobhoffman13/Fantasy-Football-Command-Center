// Alert architecture prototype (sprint 3 item 5): decisions, quiet hours, fatigue, dedupe, missed schedules, runner hand-over, delivery off by default.
// Invented leagues and players; no network: fetch is a fake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, missed, keyOf, KINDS } from '../prototypes/alerts/core.mjs';
import { send, whoRuns, feed, pushoverBody } from '../prototypes/alerts/delivery.mjs';

const TZ = 'America/Los_Angeles', at = (iso) => Date.parse(iso); // -08:00 in December
const NOON = at('2027-11-07T12:00:00-08:00'), NIGHT = at('2027-11-07T23:30:00-08:00'), MIN = 6e4;
const c = (kind, o = {}) => ({ kind, league: 'L1', subject: 'p1', episode: 'w10', value: 3, deadline: null, text: `invented ${kind}`, ...o });

test('every kind has a priority and a reason; unknown kinds are dropped', () => {
  for (const [k, v] of Object.entries(KINDS)) { assert.ok(['urgent', 'high', 'normal', 'digest'].includes(v.priority), k); assert.ok(v.why.length > 20); }
  assert.equal(decide([c('lottery')], {}, { now: NOON, tz: TZ }).dropped[0].reason, 'unknown kind');
});

test('daytime: urgent and high go now, ideas go to the digest, past deadlines and small values are dropped', () => {
  const d = decide([c('pickup-idea'), c('inactive-starter', { deadline: NOON + 90 * MIN }), c('trade-offer', { subject: 'o1', episode: 'o1' }), c('waiver-deadline', { deadline: NOON - 1 }), c('waiver-deadline', { subject: 'p2', value: 0.4 })], {}, { now: NOON, tz: TZ });
  assert.deepEqual(d.now.map((x) => x.kind), ['inactive-starter', 'trade-offer']);
  assert.deepEqual(d.digest.map((x) => x.kind), ['pickup-idea']);
  assert.deepEqual(d.dropped.map((x) => x.reason).sort(), ['too late: the deadline has passed', 'too small: 0.4 points']);
});

test('dedupe: the same episode once; again only if the stake grew; a new episode is a new alert', () => {
  const first = decide([c('starter-injury')], {}, { now: NOON, tz: TZ });
  assert.equal(first.now.length, 1);
  assert.equal(decide([c('starter-injury')], first.state, { now: NOON + 60 * MIN, tz: TZ }).dropped[0].reason, 'already sent');
  assert.equal(decide([c('starter-injury', { value: 5 })], first.state, { now: NOON + 60 * MIN, tz: TZ }).now.length, 1, '+2 points at stake is news');
  assert.equal(decide([c('starter-injury', { episode: 'w11' })], first.state, { now: NOON + 60 * MIN, tz: TZ }).now.length, 1);
  assert.equal(decide([c('starter-injury'), c('starter-injury')], {}, { now: NOON, tz: TZ }).dropped[0].reason, 'same alert twice in this run');
  assert.equal(keyOf(c('trade-offer', { subject: 'o9', episode: 'o9' })), 'trade-offer:L1:o9:o9');
});

test('quiet hours: held until morning unless an urgent deadline falls inside them; health always goes', () => {
  const d = decide([c('trade-offer', { subject: 'o1' }), c('inactive-starter', { subject: 'p7', deadline: NIGHT + 60 * MIN }), c('inactive-starter', { subject: 'p8', deadline: at('2027-11-08T13:00:00-08:00') }), c('health', { league: null, subject: 'cloud' })], {}, { now: NIGHT, tz: TZ });
  assert.deepEqual(d.now.map((x) => x.subject).sort(), ['cloud', 'p7']);
  assert.deepEqual(d.later.map((x) => x.subject).sort(), ['o1', 'p8']);
  const morning = decide(d.later, d.state, { now: at('2027-11-08T08:05:00-08:00'), tz: TZ });
  assert.equal(morning.now.length, 2, 'held alerts go out with the first run after quiet hours');
});

test('fatigue: past the daily and per-league caps non-urgent alerts go to the digest; urgent ones never do; the count resets the next day', () => {
  const many = Array.from({ length: 8 }, (_, i) => c('starter-injury', { subject: `p${i}`, league: i < 4 ? 'L1' : `L${i}` }));
  const d = decide([...many, c('inactive-starter', { subject: 'x', deadline: NOON + 30 * MIN })], {}, { now: NOON, tz: TZ, config: { maxPerDay: 4, maxPerLeaguePerDay: 2 } });
  assert.ok(d.now.some((x) => x.kind === 'inactive-starter'));
  assert.equal(d.now.filter((x) => x.kind === 'starter-injury').length, 4); assert.equal(d.now.filter((x) => x.league === 'L1' && x.kind === 'starter-injury').length, 2, 'per-league cap');
  assert.equal(d.digest.length, 4);
  const next = decide([c('starter-injury', { subject: 'new' })], d.state, { now: NOON + 864e5, tz: TZ, config: { maxPerDay: 4 } });
  assert.equal(next.now.length, 1); assert.equal(next.state.countToday, 1);
});

test('missed schedules: never reported, failed, late, fine', () => {
  const hb = [{ source: 'cloud', at: NOON - 200 * MIN, ok: true }, { source: 'pc', at: NOON - 5 * MIN, ok: false, error: 'ENOTFOUND' }, { source: 'app', at: NOON - 10 * MIN, ok: true }];
  const m = missed(hb, { cloud: 90, pc: 90, app: 60, r2d2: 60 }, NOON);
  assert.deepEqual(m.map((x) => x.subject).sort(), ['cloud', 'pc', 'r2d2']);
  assert.match(m.find((x) => x.subject === 'cloud').text, /200 minutes ago/); assert.match(m.find((x) => x.subject === 'pc').text, /failed/);
  assert.ok(m.every((x) => x.kind === 'health'));
  assert.equal(decide(m, {}, { now: NIGHT, tz: TZ }).now.length, 3, 'problems with the alerts themselves are never held');
});

test('one runner at a time: the primary runs; the PC takes over only when the cloud is late, and hands back', () => {
  const fresh = [{ source: 'cloud', at: NOON - 10 * MIN }], stale = [{ source: 'cloud', at: NOON - 120 * MIN }];
  assert.equal(whoRuns(fresh, 'cloud', { now: NOON }), true); assert.equal(whoRuns(fresh, 'pc', { now: NOON }), false);
  assert.equal(whoRuns(stale, 'pc', { now: NOON }), true);
  assert.equal(whoRuns([...stale, { source: 'cloud', at: NOON - MIN }], 'pc', { now: NOON }), false);
  assert.equal(whoRuns([{ source: 'cloud', at: NOON - MIN, ok: false }], 'pc', { now: NOON }), true, 'a failing primary does not count as alive');
});

test('delivery is off unless switched on; with it on the keys go only into the request body and never into results', async () => {
  const calls = [], fake = async (url, o) => { calls.push({ url, body: String(o.body) }); return { ok: true, status: 200 }; };
  const list = [{ ...c('trade-offer'), key: 'k1' }];
  assert.deepEqual((await send(list, { fetch: fake, keys: { token: 'T0KEN-INVENTED', user: 'USER-INVENTED' } }))[0], { key: 'k1', sent: false, why: 'dry run: delivery is off' });
  assert.equal(calls.length, 0);
  const r = await send(list, { enabled: true, fetch: fake, keys: { token: 'T0KEN-INVENTED', user: 'USER-INVENTED' }, priorityOf: () => 'high' });
  assert.equal(calls.length, 1); assert.equal(r[0].sent, true); assert.ok(!JSON.stringify(r).includes('INVENTED'));
  assert.match(calls[0].body, /title=Soon/);
  assert.equal(pushoverBody(c('health'), { token: 't', user: 'u' }, 'health').get('priority'), '1');
  const failing = await send(list, { enabled: true, fetch: async () => { throw new Error('offline'); }, keys: { token: 't', user: 'u' } });
  assert.match(failing[0].why, /^network/);
});

test('the feed keeps the newest 50 decisions without keys', () => {
  const d = decide([c('trade-offer'), c('pickup-idea', { subject: 'z' })], {}, { now: NOON, tz: TZ });
  const f = feed(Array.from({ length: 60 }, (_, i) => ({ at: i })), d, NOON);
  assert.equal(f.length, 50); assert.equal(f[0].how, 'now'); assert.equal(f[1].how, 'digest'); assert.ok(!('token' in f[0]));
});
