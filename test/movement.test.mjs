// Experimental ranking movement prototype (prototypes/movement/). Invented players only.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ASSUMPTIONS, acquisitionNote, compare, fallers, forFreeAgents, forRoster, reconsider,
  risers, sameRef, sinceLast, tierOf, trend,
} from '../prototypes/movement/movement.js';
import * as x from '../prototypes/movement/example.js';

const P = (name, rank, value, extra = {}) => ({ name, pos: 'WR', team: 'AAA', rank, lifetimeValue: value, ...extra });
const S = (rows, extra = {}) => ({ date: '2026-01-01', format: 'f1', rows, ...extra });
const get = (c, name) => c.moves.find((m) => m.name === name);
const many = (n, value = (i) => 90 - i) => Array.from({ length: n }, (_, i) => P(`Filler ${i}`, i + 1, value(i)));

test('different or missing formats and empty snapshots are refused', () => {
  const a = S([P('One', 1, 50)]);
  for (const other of [S(a.rows, { format: 'f2' }), S(a.rows, { format: undefined }), S([])]) {
    const c = compare(a, other);
    assert.equal(c.comparable, false);
    assert.ok(c.why);
  }
  assert.equal(compare(undefined, a).comparable, false);
});

test('value, percent, rank and position rank changes; ties share a place', () => {
  const c = compare(
    S([P('Top', 1, 90), P('Back', 2, 30, { pos: 'RB' }), P('One', 3, 20), P('Two', 3, 20), P('Tiny', 5, 2)]),
    S([P('Top', 1, 90), P('One', 2, 33), P('Back', 3, 30, { pos: 'RB' }), P('Two', 4, 20), P('Tiny', 5, 4)]),
  );
  const one = get(c, 'One');
  assert.deepEqual([one.label, one.rankChange, one.posRankChange, one.valueChange, one.percentChange], ['rose', 1, 0, 13, 65]);
  assert.deepEqual([get(c, 'Two').label, get(c, 'Two').rankChange, get(c, 'Two').posRankChange], ['moved by others', -1, -1]);
  assert.equal(get(c, 'Back').label, 'moved by others');
  assert.equal(get(c, 'Top').label, 'unchanged');
  assert.equal(get(c, 'Tiny').percentChange, null);
  assert.equal(get(c, 'Tiny').valueChange, 2);
});

test('a missing value is unknown, never zero', () => {
  const m = get(compare(S([P('One', 1, null)]), S([P('One', 2, 40)])), 'One');
  assert.deepEqual([m.label, m.valueChange, m.percentChange, m.tier], ['unknown', null, null, null]);
});

test('tiers come from fixed value bands', () => {
  assert.deepEqual([tierOf(80), tierOf(79.9), tierOf(10), tierOf(null)], [1, 2, ASSUMPTIONS.tierFloors.length + 1, null]);
  const c = compare(S([P('One', 1, 62)]), S([P('One', 1, 58)]));
  assert.deepEqual(c.moves[0].tier, { from: 2, to: 3, direction: 'down' });
});

test('new and departed players are their own groups and do not move adjusted ranks', () => {
  const c = compare(
    S([P('Gone', 1, 90), P('One', 2, 50), P('Two', 3, 40)]),
    S([P('Rookie A', 1, 99), P('Rookie B', 2, 95), P('One', 3, 50), P('Two', 4, 40)]),
  );
  assert.deepEqual(c.added.map((r) => r.name), ['Rookie A', 'Rookie B']);
  assert.deepEqual(c.left.map((r) => r.name), ['Gone']);
  const one = get(c, 'One');
  assert.deepEqual([one.label, one.rankChange, one.adjustedRankChange, one.posRankChange], ['moved by others', -1, 0, 0]);
});

test('ids match first and identity corrections are not movement', () => {
  const c = compare(
    S([P('Jon Exmaple', 1, 50, { id: '1' }), P('Swing Man', 2, 40, { id: '2' })]),
    S([P('John Example', 1, 55, { id: '1' }), P('Swing Man', 2, 40, { id: '2', pos: 'TE' })]),
  );
  assert.equal(c.moves.length, 0);
  assert.deepEqual(c.corrections.map((m) => [m.was.name, m.was.pos]), [['Jon Exmaple', 'WR'], ['Swing Man', 'WR']]);
  assert.equal(c.corrections[1].posRankChange, null);
  assert.equal(c.added.length + c.left.length, 0);
});

test('names are normalised; an id on one side still matches by name', () => {
  const c = compare(S([P("D'Ante Sample Jr.", 1, 50)]), S([P('Dante Sample', 1, 51, { id: '9' })]));
  assert.equal(c.moves.length, 1);
  assert.equal(c.added.length, 0);
});

test('namesakes: position or team separates them, otherwise nothing is guessed', () => {
  const apart = compare(
    S([P('Sam Twin', 1, 50), P('Sam Twin', 2, 20, { pos: 'RB' })]),
    S([P('Sam Twin', 1, 25, { pos: 'RB' }), P('Sam Twin', 2, 20)]),
  );
  assert.deepEqual(apart.moves.map((m) => [m.pos, m.valueChange]), [['RB', 5], ['WR', -30]]);
  const byTeam = compare(
    S([P('Sam Twin', 1, 50), P('Sam Twin', 2, 20, { team: 'BBB' })]),
    S([P('Sam Twin', 1, 25, { team: 'BBB' }), P('Sam Twin', 2, 20)]),
  );
  assert.deepEqual(byTeam.moves.map((m) => [m.team, m.valueChange]), [['BBB', 5], ['AAA', -30]]);
  const unclear = compare(S([P('Sam Twin', 1, 50), P('Sam Twin', 2, 20)]), S([P('Sam Twin', 1, 25), P('Sam Twin', 2, 20)]));
  assert.equal(unclear.moves.length, 0);
  assert.equal(unclear.ambiguous.length, 2);
  assert.equal(unclear.added.length + unclear.left.length, 0);
  const otherId = compare(S([P('Sam Twin', 1, 50, { id: '1' })]), S([P('Sam Twin', 1, 50, { id: '2' })]));
  assert.deepEqual([otherId.moves.length, otherId.added.length, otherId.left.length], [0, 1, 1]);
});

test('a common value factor, a list-size jump or a new universe note makes the comparison unreliable', () => {
  const before = S(many(20));
  const scaled = compare(before, S(many(20, (i) => (90 - i) * 1.1)));
  assert.equal(scaled.reliable, false);
  assert.match(scaled.why[0], /same factor/);
  assert.deepEqual(risers(scaled), []);
  assert.match(compare(before, S(many(30))).why[0], /list size/i);
  assert.equal(compare(before, S(many(20), { universeNote: 'now with rookies' })).reliable, false);
  assert.equal(compare(before, S(many(20, (i) => (i === 0 ? 99 : 90 - i)))).reliable, true);
});

test('risers and fallers are ordered by value change, not rank change', () => {
  const c = compare(
    S([P('Big', 1, 60), P('Small', 9, 20), P('Drop', 3, 50), P('Dip', 4, 45)]),
    S([P('Big', 1, 80), P('Small', 4, 22), P('Drop', 2, 40), P('Dip', 9, 44)]),
  );
  assert.deepEqual(risers(c).map((m) => m.name), ['Big', 'Small']);
  assert.deepEqual(fallers(c).map((m) => m.name), ['Drop', 'Dip']);
  assert.deepEqual(risers(c, 1).map((m) => m.name), ['Big']);
});

test('roster, free agent and target filters', () => {
  const moves = [P('One', 1, 1, { id: '1' }), P('Two', 2, 1)];
  assert.deepEqual(forRoster(moves, [{ id: '1', name: 'Other spelling' }]).map((m) => m.name), ['One']);
  assert.deepEqual(forFreeAgents(moves, [{ name: 'two', pos: 'WR' }]).map((m) => m.name), ['One']);
  assert.equal(sameRef(moves[1], { name: 'Two', pos: 'RB' }), false);
});

test('trend takes the newest snapshot not after the target date, never interpolating', () => {
  const at = (date, value) => S([P('One', 1, value)], { date });
  const list = [at('2026-03-15', 60), at('2026-03-01', 40), at('2026-03-09', 45), at('2026-03-07', 41)];
  const week = trend(list, 7);
  assert.deepEqual([week.result.from, week.result.moves[0].valueChange, week.spanDays], ['2026-03-07', 19, 8]);
  assert.equal(trend(list, 6).result.from, '2026-03-09');
  const month = trend(list, 30);
  assert.equal(month.result, null);
  assert.match(month.why, /30 days/);
  assert.equal(trend([], 7).result, null);
  assert.equal(trend([at('2026-03-15', 1)], 0).result, null);
  assert.equal(trend([at('not a date', 1), at('2026-02-30', 1)], 7).result, null);
  assert.equal(trend([{ ...at('2026-03-01', 1), format: 'f2' }, at('2026-03-15', 2)], 7).result, null);
});

test('DST-crossing dates count the same days in any timezone', () => {
  const zone = process.env.TZ;
  const at = (date) => S([P('One', 1, 1)], { date });
  try {
    for (const tz of ['America/New_York', 'Australia/Sydney', 'UTC']) {
      process.env.TZ = tz;
      for (const [old, latest] of [['2026-03-07', '2026-03-14'], ['2026-10-31', '2026-11-07']]) {
        assert.equal(trend([at(old), at(latest)], 7).spanDays, 7, `${tz} ${old}`);
      }
    }
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test('since last update needs two snapshots', () => {
  assert.equal(sinceLast([S([P('One', 1, 1)])]).result, null);
});

test('reconsider: still holds, closer, reversed, or unknown', () => {
  const ref = (name) => ({ name, pos: 'WR' });
  const prev = { add: ref('Add'), drop: ref('Drop') };
  const before = S([P('Add', 1, 40), P('Drop', 2, 30)]);
  const check = (add, drop) => reconsider(prev, before, S([P('Add', 1, add), P('Drop', 2, drop)])).status;
  assert.equal(check(40, 31), 'still holds');
  assert.equal(check(40, 37), 'closer than before');
  assert.equal(check(40, 40), 'closer than before');
  assert.equal(check(30, 40), 'reversed');
  assert.equal(check(null, 30), 'unknown');
  assert.equal(reconsider(prev, before, S([P('Add', 1, 40)])).status, 'unknown');
  assert.equal(reconsider(prev, before, S(before.rows, { format: 'f2' })).status, 'unknown');
  assert.equal(reconsider(prev, S([P('Add', 1, 10), P('Drop', 2, 30)]), before).status, 'unknown');
});

const squad = (positions) => positions.map((pos) => ({ pos }));
const ctx = { starters: { RB: 1, WR: 1 }, roster: squad(['RB', 'RB', 'WR', 'WR']), claimCost: false };

test('a higher rank alone never means add', () => {
  const close = acquisitionNote(P('Add', 100, 20.2), P('Drop', 160, 20), ctx);
  assert.equal(close.lean, 'too close');
  assert.ok(close.reasons.some((r) => r.includes('60 places')));
  assert.equal(acquisitionNote(P('Add', 1, 10), P('Drop', 90, 30), ctx).lean, 'hold');
  assert.equal(acquisitionNote(P('Add', 1, null), P('Drop', 90, 30), ctx).lean, 'too close');
});

test('need, lineup requirements, age and cost are weighed', () => {
  const add = P('Add', 10, 40, { pos: 'RB' });
  const drop = P('Drop', 30, 30);
  assert.equal(acquisitionNote(add, drop, ctx).lean, 'add');
  assert.equal(acquisitionNote(add, drop, { ...ctx, roster: squad(['RB', 'WR']) }).lean, 'hold');
  const costly = { ...ctx, claimCost: 'uses your top waiver claim' };
  assert.equal(acquisitionNote({ ...add, age: 31 }, { ...drop, age: 23 }, costly).lean, 'too close');
  // Short at QB in superflex: need is noted, but a gap within noise still does not become "add".
  const short = { ...ctx, starters: { QB: 1 }, superflex: true, roster: squad(['QB', 'WR']) };
  const qb = acquisitionNote(P('Add', 10, 30.5, { pos: 'QB' }), drop, short);
  assert.equal(qb.lean, 'too close');
  assert.ok(qb.reasons.includes('You are short at QB.'));
  assert.ok(qb.reasons.some((r) => /not added again/.test(r)));
  assert.ok(acquisitionNote(add, drop).unknown.length >= 3);
});

test('the invented example has the intended shape', () => {
  const [month, , before, after] = x.snapshots;
  const last = compare(before, after);
  assert.equal(last.reliable, true);
  const move = (p) => last.moves.find((m) => m.id === p.id);
  assert.ok(move(x.A).rankChange <= -35 && move(x.A).valueChange >= -5);
  assert.ok(move(x.B).rankChange >= 30 && move(x.B).valueChange > 0);
  assert.ok(move(x.C).rankChange < 0 && move(x.C).rankChange > -10);
  assert.ok(Math.abs(move(x.D).rankChange) <= 5);
  for (const add of [x.C, x.D]) for (const drop of [x.A, x.B]) assert.ok(move(add).rankAfter < move(drop).rankAfter);
  assert.deepEqual(x.advice.map((a) => reconsider(a, before, after).status), ['still holds', 'closer than before']);
  const long = compare(month, after);
  assert.deepEqual([long.corrections.length, long.added.length, long.left.length], [1, 1, 1]);
  assert.ok(trend(x.snapshots, 7).result.reliable && trend(x.snapshots, 30).result.reliable);
});
