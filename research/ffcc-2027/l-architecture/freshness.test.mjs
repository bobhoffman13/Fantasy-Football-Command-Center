import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assess, choose, chooseRanking, label, newYork, instant, layoutProblem, oddNumbers, span, ago } from './freshness.mjs';

const P = JSON.parse(readFileSync(new URL('./policy.json', import.meta.url)));
const T = (s) => Date.parse(s), now = T('2026-12-27T16:40:00Z'); // Sunday of week 16, 8:40 in Los Angeles
const ctx = { now, season: 2026, week: 16, kickoff: T('2026-12-27T18:00:00Z'), zone: 'America/Los_Angeles' };
const pp = (o) => ({ source: 'PlayerProfiler', at: '2026-12-27T15:15:00Z', season: 2026, week: 16, ...o });

test('a list from this morning for this week is used, and says how old it is', () => {
  assert.equal(assess('weekly', pp(), ctx, P).verdict, 'use');
  assert.equal(label('weekly', pp(), ctx, P), 'PlayerProfiler, week 16, as of Sun, Dec 27, 7:15 AM (85 minutes ago)');
});
test('the age counts from the supplier, not from the moment the phone got the file', () => {
  const late = pp({ at: '2026-12-22T15:15:00Z', received: now });
  const a = assess('weekly', late, ctx, P);
  assert.equal(a.verdict, 'refuse');
  assert.match(label('weekly', late, ctx, P), /5 days ago/);
});
test('a list for another week is refused, whatever its age', () => {
  for (const week of [15, 17]) assert.deepEqual(assess('weekly', pp({ week }), ctx, P).why, ['other week']);
  assert.equal(assess('weekly', pp({ season: 2025 }), ctx, P).verdict, 'refuse');
});
test('unchanged is not the same as unchecked', () => {
  const base = { source: 'FantasyCalc', at: '2026-12-01T15:00:00Z' };
  assert.equal(assess('market', { ...base, checked: '2026-12-26T15:00:00Z' }, ctx, P).verdict, 'use');
  assert.match(label('market', { ...base, checked: '2026-12-26T15:00:00Z' }, ctx, P), /unchanged since Tue, Dec 1/);
  assert.equal(assess('market', base, ctx, P).verdict, 'warn');
  assert.equal(assess('market', { ...base, at: '2026-08-01T15:00:00Z' }, ctx, P).verdict, 'refuse');
});
test('a time without a zone, no time, or a damaged file is refused', () => {
  for (const at of ['2026-12-27T07:15:00', '2026-12-27', null, undefined, 'yesterday', NaN]) assert.equal(assess('weekly', pp({ at }), ctx, P).verdict, 'refuse', String(at));
  assert.equal(assess('weekly', pp({ problem: 'checksum differs' }), ctx, P).verdict, 'refuse');
  assert.equal(assess('weekly', null, ctx, P).verdict, 'refuse');
});
test('a wrong clock is said, and nothing counts as current any more', () => {
  const back = { ...ctx, now: now - 2 * 864e5, lastSeen: now - 6e4 };
  assert.ok(assess('dynasty', { source: 'x', at: '2026-12-24T00:00:00Z' }, back, P).why.includes('clock'));
  assert.equal(assess('weekly', pp(), back, P).verdict, 'warn');
  assert.ok(assess('weekly', pp({ at: '2026-12-28T03:00:00Z' }), ctx, P).why.includes('future'));
});
test('injuries: only a copy from after the final list counts as final', () => {
  const inj = (at) => ({ source: 'Sleeper', at });
  assert.equal(assess('injuries', inj('2026-12-27T16:35:00Z'), ctx, P).verdict, 'use');
  assert.deepEqual(assess('injuries', inj('2026-12-27T16:20:00Z'), ctx, P).why, ['before the final list']);
  assert.equal(assess('injuries', inj('2026-12-26T10:00:00Z'), ctx, P).verdict, 'refuse');
  assert.deepEqual(assess('injuries', inj('2026-12-27T14:00:00Z'), { ...ctx, now: T('2026-12-27T14:05:00Z') }, P).why, ['not final yet']);
});
test('fallback names what was skipped and why; nothing usable is an answer too', () => {
  const pub = { source: 'Public expert list', at: '2026-12-26T14:00:00Z', season: 2026, week: 16 };
  const c = choose('weekly', [pp({ week: 15 }), pub], ctx, P);
  assert.equal(c.verdict, 'fallback'); assert.equal(c.input, pub);
  assert.match(c.text, /PlayerProfiler not used: made for week 15, not for week 16/);
  assert.equal(choose('weekly', [pp({ week: 15 }), null], ctx, P).verdict, 'refuse');
});
test('rankings follow the ladder of workstream J, damaged and undated copies never reach it', () => {
  const season = { source: 'PlayerProfiler season list', at: '2026-12-20T15:00:00Z', season: 2026 }, r = (a, b, c = ctx) => chooseRanking('weekly', { 'pp-week': a, season: b }, c, P);
  assert.equal(r(pp(), season).verdict, 'use'); const s = r(pp({ week: 15 }), season); assert.equal(s.verdict, 'fallback'); assert.equal(s.id, 'season'); assert.match(s.text, /^season list, absent players and byes removed, 7 days old\. Substitute: PlayerProfiler, this week is for week 15\. Costs about 0\.3 to 0\.4 points a week\./);
  assert.match(r(pp({ problem: 'the copy on this phone is damaged' }), season).text, /The copy on this phone is damaged\.$/); assert.equal(r(pp({ at: '2026-12-27T07:15' }), null).verdict, 'refuse'); assert.equal(r(pp({ season: 2025 }), null).verdict, 'refuse'); assert.equal(r(null, { ...season, at: '2026-12-10T15:00:00Z' }).verdict, 'refuse'); assert.equal(r(pp(), season, { ...ctx, lastSeen: now + 864e5 }).verdict, 'warn');
});
test('fuzz: "use" never happens without a believable, recent time for the right week (50,000 random cases)', () => {
  let s = 12345; const r = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, kinds = Object.keys(P.kinds); let used = 0;
  for (let i = 0; i < 50000; i++) {
    const kind = kinds[Math.floor(r() * kinds.length)], rule = P.kinds[kind], shift = (r() - 0.2) * span(rule.warn) * 1.5;
    const input = { source: 'x', at: r() < 0.05 ? undefined : now - shift, ...(r() < 0.3 && { checked: now - shift * r() }), week: r() < 0.1 ? undefined : 15 + Math.floor(r() * 3), season: 2026, ...(r() < 0.05 && { problem: 'damaged' }), received: now };
    const c = { ...ctx, lastSeen: r() < 0.1 ? now + 864e5 : now - 1e6, kickoff: r() < 0.5 ? ctx.kickoff : undefined }, a = assess(kind, input, c, P), confirmed = input.checked ?? input.at;
    if (a.verdict !== 'use') { assert.ok(a.why.length, 'a verdict other than use always has a reason'); continue; }
    used++;
    assert.ok(!input.problem && now - confirmed <= span(rule.use) && confirmed <= now + 6e5 && c.lastSeen <= now + 6e5);
    if (rule.bound) assert.equal(input.week, 16);
    if (rule.final && c.kickoff) assert.ok(confirmed >= c.kickoff - 51e5);
  }
  assert.ok(used > 5000);
});
test('New York kick-off times survive the change of daylight saving', () => {
  assert.equal(newYork('2026-10-25', '13:00'), T('2026-10-25T17:00:00Z'));
  assert.equal(newYork('2026-11-01', '13:00'), T('2026-11-01T18:00:00Z'));
  assert.equal(newYork('2026-11-01', '9:30'), T('2026-11-01T14:30:00Z'));
  assert.equal(newYork('2026-12-27', '20:20'), T('2026-12-28T01:20:00Z'));
  assert.ok(Number.isNaN(newYork('soon', '13:00')));
});
test('a changed or half-empty provider file is recognised', () => {
  const need = ['player', 'projected_points'], good = `player,projected_points\n${Array.from({ length: 30 }, (_, i) => `P${i},${i}`).join('\n')}`;
  assert.equal(layoutProblem(good, { need, minRows: 20 }), null);
  assert.match(layoutProblem(good.replace('projected_points', 'pts'), { need, minRows: 20 }), /no column projected_points/);
  assert.match(layoutProblem('player,projected_points\nA,1', { need, minRows: 20 }), /only 1 rows/);
  assert.match(layoutProblem('<!doctype html><p>Log in</p>', { need, minRows: 20 }), /web page/);
  assert.match(layoutProblem(`player,projected_points\n${'A,1\n'.repeat(30)}`, { need, minRows: 20 }), /the same players several times/);
  const last = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`p${i}`, 20 - i / 5])), as = (f) => Object.fromEntries(Object.entries(last).map(([k, v], i) => [k, f(v, i)]));
  assert.equal(oddNumbers(as((v, i) => v + ((i * 7) % 5) - 2), last), null, 'an ordinary new week'); assert.match(oddNumbers(as((v, i) => i), last), /order has nothing to do/); assert.match(oddNumbers(as(() => 0), last), /same number/);
  assert.equal(oddNumbers(as((v) => v * 1.3), last), null, 'known limit: another scoring keeps the order');
});
test('small helpers', () => { assert.equal(span('36h'), 129600000); assert.throws(() => span('soon')); assert.equal(ago(50 * 36e5), '2 days ago'); assert.ok(Number.isNaN(instant('2026-12-27T07:15'))); });
