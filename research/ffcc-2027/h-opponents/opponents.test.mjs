import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scoutLeague, PARAMS, NOT_LEARNABLE } from './opponents.mjs';
import { fake, NOW, START, DAY } from './synth.mjs';
import { check } from './card_check.mjs';
import { makeLeague } from '../shared/js/fixtures.mjs';
import { leaguePpg } from '../shared/js/league.mjs';

const ONE = Array(12).fill(1), ZERO = Array(12).fill(0), card = (o, id) => o.cards.find((c) => c.rosterId === id);
const trade = (id, a, b, daysAgo, extra = {}) => ({ transaction_id: `t${id}`, type: 'trade', status: 'complete', created: NOW - daysAgo * DAY, leg: 1, creator: `u${a}`, roster_ids: [a, b], consenter_ids: [a, b], adds: {}, drops: {}, draft_picks: [], waiver_budget: [], ...extra });

test('constants are the ones measured on real leagues', () => {
  const p = JSON.parse(readFileSync(new URL('./results/opponent_params.json', import.meta.url)));
  for (const k of Object.keys(PARAMS)) for (const [a, v] of Object.entries(PARAMS[k])) assert.equal(v, p[k][a], `${k}.${a}`);
});

test('adversarial: a manager with two loud trades must look average', () => {
  const { input } = fake({ seed: 5, months: 6, trade: ONE, pick: ONE });
  // nobody else traded much: strip the league's trades of team 2, then give him two one-sided running-back trades with the same partner within a week
  input.transactions = input.transactions.filter((t) => t.type !== 'trade' || !t.roster_ids.includes(2)).concat(trade(1, 2, 7, 5, { adds: { rb1: 2, rb2: 2, star: 7 } }), trade(2, 2, 7, 9, { adds: { rb3: 2, star2: 7 } }));
  const c = card(scoutLeague(input), 2), h = c.habits.trades;
  assert.equal(h.seen, 2); assert.ok(['about average', 'not enough evidence'].includes(h.level), JSON.stringify(h)); assert.ok(h.low < 1 && h.high > 1);
  assert.doesNotMatch(c.text.join(' '), /RB|running|partner|favou?rite|overpa|likes|%|chance|probab|accept/i);
  assert.deepEqual(Object.keys(c.habits).sort(), ['bids', 'neglect', 'pickups', 'trades']);
});

test('one event, no event and no data are "not enough evidence", never a habit', () => {
  const { input } = fake({ seed: 9, months: 1, weeks: 1, trade: ONE, pick: ONE, tradesPerMonth: 0.05, picksPerWeek: 0.1 });
  for (const c of scoutLeague(input).cards) for (const h of Object.values(c.habits)) assert.ok(h.level === 'not enough evidence' || h.seen >= 3, JSON.stringify(h));
  const empty = scoutLeague({ ...input, transactions: [], matchups: [] });
  for (const c of empty.cards) { assert.equal(c.habits.trades.level, 'not enough evidence'); assert.equal(c.habits.trades.times, 1); assert.equal(c.habits.bids, undefined); }
});

test('known truth: the card beats the raw record and the league average, its range is honest, its labels are right', () => {
  const c = check(150); for (const k of ['trades', 'pickups']) { assert.ok(c[k].error.card < c[k].error.raw && c[k].error.card < c[k].error.average, JSON.stringify(c[k])); assert.ok(c[k].truthInsideRange > 0.75 && c[k].truthInsideRange < 0.97, JSON.stringify(c[k])); }
  assert.ok(c.labels.given > 300 && c.labels.right > 0.93, JSON.stringify(c.labels));
});

test('twelve identical managers: hardly anybody is called special', () => {
  let loud = 0, all = 0;
  for (let seed = 1; seed <= 60; seed++) for (const c of scoutLeague(fake({ seed, trade: ONE, pick: ONE, bid: ZERO, careless: Array(12).fill(0.11) }).input).cards) for (const h of Object.values(c.habits)) { all++; loud += h.level === 'more' || h.level === 'less'; }
  assert.ok(loud / all < 0.09, `${loud} of ${all}`);
});

test('a new manager does not inherit the habits of the old one', () => {
  const { input } = fake({ seed: 3, trade: ONE, pick: ONE, months: 10 }), own = (n, u, day) => ({ transaction_id: `o${n}`, type: 'free_agent', status: 'complete', created: NOW - day * DAY, leg: 8, creator: u, roster_ids: [4], adds: { [`z${n}`]: 4 }, drops: null });
  input.transactions = input.transactions.filter((t) => !t.roster_ids.includes(4)).concat(Array.from({ length: 12 }, (_, i) => trade(100 + i, 4, 1 + (i % 3), 60 + i * 5)), own(1, 'gone', 40), own(2, 'gone', 30), own(3, 'u4', 12));
  const c = card(scoutLeague(input), 4); assert.equal(c.changed, true); assert.equal(c.habits.trades.seen, 0); assert.notEqual(c.habits.trades.level, 'more'); assert.match(c.text[0], /New manager/);
  // the same record without a change of manager is a real trader
  input.transactions = input.transactions.map((t) => (t.creator === 'gone' ? { ...t, creator: 'u4' } : t));
  const k = card(scoutLeague(input), 4); assert.equal(k.changed, false); assert.equal(k.habits.trades.seen, 12); assert.equal(k.habits.trades.level, 'more');
  // a co-manager is not a change, and a manager who joined this season has no older record
  input.rosters[3].co_owners = ['gone']; input.transactions = input.transactions.map((t) => (t.transaction_id === 'o1' ? { ...t, creator: 'gone' } : t)); assert.equal(card(scoutLeague(input), 4).changed, false);
  const prev = { rosters: input.rosters.map((r) => (r.roster_id === 5 ? { ...r, owner_id: 'left' } : r)), transactions: Array.from({ length: 9 }, (_, i) => trade(300 + i, 5, 6, 420 + i)), seasonStart: START - 365 * DAY };
  const o = scoutLeague({ ...input, previous: [prev] }); assert.equal(card(o, 5).changed, true); assert.equal(card(o, 5).habits.trades.seen, card(scoutLeague(input), 5).habits.trades.seen); assert.ok(card(o, 6).habits.trades.seen >= 9);
});

test('missing weeks do not turn anybody into a quiet or a busy manager', () => {
  const { input } = fake({ seed: 21, trade: ONE.map((_, i) => (i === 2 ? 4 : 1)), pick: ONE.map((_, i) => (i === 2 ? 4 : 1)), months: 12 });
  const cut = scoutLeague({ ...input, transactions: input.transactions.filter((t) => !(t.type !== 'trade' && [3, 4, 5].includes(t.leg)) && !(t.type === 'trade' && NOW - t.created > 200 * DAY && NOW - t.created < 280 * DAY)) });
  const avg = cut.cards.reduce((s, c) => s + c.habits.pickups.times, 0) / 12; assert.ok(Math.abs(avg - 1) < 0.25, String(avg)); assert.equal(card(cut, 3).habits.pickups.level, 'more');
});

test('failed claims, commissioner moves, doubles and unknown states are not activity', () => {
  const { input } = fake({ seed: 8 }), before = scoutLeague(input), f = (n, note) => ({ transaction_id: `f${n}`, type: 'waiver', status: 'failed', created: NOW - 5 * DAY, leg: 8, creator: 'u2', roster_ids: [2], adds: { q: 2 }, settings: { waiver_bid: 17 + n }, metadata: { notes: note } });
  const after = scoutLeague({ ...input, transactions: [...input.transactions, ...input.transactions.slice(0, 50), f(1, 'This player was claimed by another owner.'), f(2, 'This player was claimed by another owner.'), f(3, 'Unfortunately, your roster will have too many players after this transaction.'),
    { ...f(4), type: 'commissioner', status: 'complete' }, { ...trade(9, 2, 3, 3), status: 'pending' }, null, { type: 'trade' }] });
  for (const c of after.cards) assert.deepEqual(c.habits, card(before, c.rosterId).habits);
  assert.deepEqual(card(after, 2).lostClaims, { n: 2, highestBid: 19 }); assert.match(card(after, 2).text.join(' '), /Lost 2 waiver claims/);
});

test('without a source for "did he play" the card says nothing about line-up care', () => {
  const { input } = fake({ seed: 4 }); for (const didNotPlay of [null, () => null]) for (const c of scoutLeague({ ...input, didNotPlay }).cards) assert.equal(c.habits.neglect, undefined);
});

test('team without a manager, order of the list and speed', () => {
  const { input } = fake({ seed: 2, months: 24, picksPerWeek: 4 }), a = scoutLeague(input); assert.deepEqual(scoutLeague({ ...input, transactions: [...input.transactions].reverse() }), a);
  input.rosters[6].owner_id = null; const o = scoutLeague(input); assert.deepEqual(card(o, 7).habits, {}); assert.ok(!o.approachOrder.includes(7) && !o.approachOrder.includes(1));
  const t0 = performance.now(); for (let i = 0; i < 5; i++) scoutLeague(input); const ms = (performance.now() - t0) / 5; assert.ok(ms < 400, `${ms} ms for ${input.transactions.length} transactions`);
});

test('roster needs and spare starters come from the rosters, for any league shape', () => {
  for (const key of ['dynastySfTep', 'dynasty1QbTep', 'redraftHalf']) {
    const L = makeLeague(key, { seed: 4 }), P = (id) => { const p = L.universe.byId.get(id); return p ? { pos: p.pos, age: p.age, value: leaguePpg(p, L.league) } : null; };
    const rosters = L.teams.map((t) => ({ roster_id: t.rosterId, owner_id: `u${t.rosterId}`, players: [...t.players], settings: { wins: 0, losses: 0 } }));
    const rb = (r) => r.players.filter((x) => P(x)?.pos === 'RB'), give = rb(rosters[2]); rosters[2].players = rosters[2].players.filter((x) => !give.includes(x)); rosters[8].players.push(...give); // team 3 hands all its running backs to team 9
    const o = scoutLeague({ league: L.league, rosters, transactions: [], player: P, now: NOW, dynasty: L.league.type === 'dynasty' });
    assert.equal(card(o, 3).needs[0].pos, 'RB', key); assert.equal(card(o, 3).needs[0].rank, rosters.length); assert.ok(card(o, 9).spare.some((s) => s.pos === 'RB')); assert.ok(card(o, 3).text.some((s) => s.startsWith('Weak at RB')));
    assert.equal(card(o, 3).text.some((s) => /youth and picks|this season/.test(s)), L.league.type === 'dynasty' && card(o, 3).timeline.level !== 'in between');
  }
});

test('broken or half-empty answers do not break the card', () => {
  const { input } = fake({ seed: 6 }), junk = [{}, { transaction_id: 'junk1' }, { transaction_id: 'junk2', type: 'trade', status: 'complete', created: NOW - DAY, roster_ids: null }, { transaction_id: 'junk3', type: 'waiver', status: 'complete', created: NOW - DAY, roster_ids: [2], adds: null, settings: null }, { transaction_id: 'junk4', type: 'waiver', status: 'failed', created: NOW - DAY, roster_ids: [2], metadata: null }, { transaction_id: 'junk5', type: 'free_agent', status: 'complete', created: NOW + DAY, roster_ids: [2], adds: { a: 2 } }];
  const a = scoutLeague(input), b = scoutLeague({ ...input, league: {}, rosters: input.rosters.map((r) => ({ ...r, players: null })), transactions: [...input.transactions, ...junk], matchups: [{ week: 1 }, { week: 2, rows: [{ roster_id: 1 }] }, ...input.matchups], tradedPicks: null, dynasty: true });
  b.cards.forEach((c, i) => { assert.deepEqual(c.habits.trades, a.cards[i].habits.trades); assert.deepEqual(c.habits.pickups, a.cards[i].habits.pickups); for (const h of Object.values(c.habits)) assert.ok([h.times, h.low, h.high].every(Number.isFinite)); });
});

test('the list of things we refuse to claim is there for the app to show', () => assert.ok(NOT_LEARNABLE.length >= 6 && NOT_LEARNABLE.every((x) => x.length === 2)));
