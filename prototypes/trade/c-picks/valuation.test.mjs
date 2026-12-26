// Pick valuation methods (valuation.mjs). Invented leagues and invented price rows only, plus the saved public pick rows of one date.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMarket, rowsFor, methods, slotInfo, projectLeague, originOf, valuePick, roundRatio, UTILITY } from './valuation.mjs';
import { createPicks, pricesFromNames, third } from './picks.mjs';
import { picks as pickParams } from '../b-valuation/params.mjs';
import { DATA, gapOf } from './experiments/gap.mjs';
import { evaluate } from './experiments/simulate.mjs';

const ROWS = [['2027 1st (Early)', 5300], ['2027 1st (Mid)', 3500], ['2027 1st', 2950], ['2027 1st (Late)', 2750], ['2027 2nd', 1750], ['2028 1st', 2430], ['2028 2nd', 1560], ['2029 1st', 2050]].map(([name, value]) => ({ name, value }));
const n = 12, M = readMarket(ROWS, { n }), R27 = rowsFor(M, 2027, 1);
const teams = (k = n) => Array.from({ length: k }, (_, i) => ({ rosterId: i + 1, strength: i * 1.5 })); // roster 1 weakest, roster k strongest
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const shuffled = (a, seed) => { const b = [...a]; let s = seed; for (let i = b.length - 1; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };

test('provider rows are read per season and round; the first row of a pick counts; slot rows go by slot', () => {
  const m = readMarket([...ROWS, { name: '2027 1st', value: 9999 }, { name: '2027 Pick 1.03', value: 5600 }, { name: '2027 Pick 1.13', value: 100 }, { name: 'nonsense', value: 5 }], { n });
  assert.deepEqual({ ...m[2027][1], slots: undefined }, { generic: 2950, early: 5300, mid: 3500, late: 2750, slots: undefined });
  assert.deepEqual(m[2027][1].slots, { 3: 5600 }, 'a slot the league does not have is skipped');
});

test('A, B, C and D meet at both ends: no information gives the generic row (C, D), a known slot gives its own price (B, C, D)', () => {
  const none = methods(R27, { n });
  assert.equal(none.A, 2950); close(none.C, 2950); close(none.D, 2950); close(none.B, (5300 + 3500 + 2750) / 3);
  assert.equal(none.confidence, 0);
  for (const [slot, price] of [[2, 5300], [6, 3500], [12, 2750]]) { const k = methods(R27, { n, slot }); assert.equal(k.confidence, 1); close(k.B, price); close(k.C, price); close(k.D, price); }
});

test('D never prices a pick below the worst slot it can still become, and never above its projected value', () => {
  for (const r of [0.1, 0.3, 0.44, 0.66, 0.82, 0.95]) {
    const P = projectLeague(teams(), { r, n });
    for (const [id, p] of P) {
      const m = methods(R27, { p, n }), reachable = p.map((x, i) => (x > 1e-9 ? R27.tiers[third(i + 1, n)] : Infinity));
      assert.ok(m.D >= Math.min(...reachable) - 1e-6, `r ${r}, team ${id}: D ${m.D} below the worst slot`);
      assert.ok(m.D <= m.B + 1e-6, `r ${r}, team ${id}: D above B`);
      if (id === n && [0.44, 0.66].includes(r)) assert.ok(m.Dmult < R27.tiers.late, 'the rejected multiplicative variant does fall below Late for the strongest team');
    }
  }
});

test('confidence is the share of the slot variance resolved: 0 for a random slot, 1 for a known one, rising with r', () => {
  assert.equal(slotInfo(new Array(n).fill(1 / n)).confidence, 0);
  assert.equal(slotInfo(Array.from({ length: n }, (_, i) => (i === 4 ? 1 : 0))).confidence, 1);
  const c = [0.2, 0.44, 0.82].map((r) => slotInfo(projectLeague(teams(), { r, n }).get(1)).confidence);
  assert.ok(c[0] < c[1] && c[1] < c[2]);
});

test('a traded pick is projected by its ORIGINAL team, never by its holder', () => {
  const P = projectLeague(teams(), { r: 0.66, n }), at = (pick) => valuePick({ market: M, pick, n, projection: P, mode: 'middle' }).methods;
  const own = at({ season: 2027, round: 1, origRosterId: 1, ownerRosterId: 1 }), traded = at({ season: 2027, round: 1, origRosterId: 1, ownerRosterId: n });
  assert.deepEqual(traded, own, 'the weakest team\'s first held by the strongest team is still the weakest team\'s first');
  assert.ok(at({ season: 2027, round: 1, origRosterId: n, ownerRosterId: 1 }).B < own.B, 'the strongest team\'s first held by the weakest team stays a late-ish pick');
});

test('unknown, foreign or conflicting original team falls back to the generic row with the reason stated', () => {
  const P = projectLeague(teams(), { r: 0.66, n });
  for (const [pick, why] of [[{ season: 2027, round: 1 }, /unknown/], [{ season: 2027, round: 1, origRosterId: 99 }, /not in this league/], [{ season: 2027, round: 1, origRosterId: 2, origins: [2, 5] }, /disagree/]]) {
    const v = valuePick({ market: M, pick, n, projection: P });
    close(v.methods.D, 2950); close(v.methods.C, 2950); assert.equal(v.confidence, 0);
    assert.ok(v.reasons.some((t) => why.test(t)), `reason for ${JSON.stringify(pick)}`);
  }
  assert.equal(originOf({ origRosterId: 3, origins: [3] }, [1, 2, 3]).id, 3, 'the same team reported twice is no conflict');
});

test('no projection depends on roster ids or on the order of the team list; equal strength gives equal chances', () => {
  const base = teams(), P = projectLeague(base, { r: 0.6, n });
  for (const seed of [3, 17, 2026]) {
    const s = shuffled(base, seed), Q = projectLeague(s, { r: 0.6, n });
    for (const t of base) assert.deepEqual(Q.get(t.rosterId), P.get(t.rosterId));
    const relabel = new Map(s.map((t, i) => [t.rosterId, 100 + i])), Z = projectLeague(s.map((t) => ({ rosterId: relabel.get(t.rosterId), strength: t.strength })), { r: 0.6, n });
    for (const t of base) assert.deepEqual(Z.get(relabel.get(t.rosterId)), P.get(t.rosterId), 'other ids, same strengths: same chances');
  }
  const tied = base.map((t) => ({ ...t, strength: t.rosterId <= 3 ? 0 : t.strength })), T = projectLeague(tied, { r: 0.6, n }), T2 = projectLeague([...tied].reverse(), { r: 0.6, n });
  assert.deepEqual(T.get(1), T.get(3)); assert.deepEqual(T.get(2), T2.get(2));
});

test('the pick board (picks.mjs) also gives tied teams the same slot chances, whatever the order of the list', () => {
  const lg = { total_rosters: n, roster_positions: ['QB', 'SUPER_FLEX'], settings: { type: 2 } }, tied = teams().map((t) => ({ ...t, strength: t.rosterId <= 4 ? 1 : t.strength + 10 }));
  const a = createPicks({ params: pickParams, league: lg, teams: tied, nextDraft: 2027 }), b = createPicks({ params: pickParams, league: lg, teams: [...tied].reverse(), nextDraft: 2027 });
  const ps = (board, id) => board.slotsOf({ season: 2027, round: 1, origRosterId: id }).map((s) => s.p);
  assert.deepEqual(ps(a, 1), ps(a, 4), 'four teams of equal strength, four equal distributions');
  for (const id of [1, 2, 7, 12]) assert.deepEqual(ps(a, id), ps(b, id), `team ${id}: the order of the list changes nothing`);
});

test('time: a season the provider lists is used as it is; a later one gets the round\'s ratio once per missing year (no double discount)', () => {
  const P = projectLeague(teams(), { r: 0.3, n });
  const v28 = valuePick({ market: M, pick: { season: 2028, round: 1, origRosterId: 6 }, n, projection: P, nextDraft: 2027 });
  assert.equal(v28.methods.A, 2430, 'the 2028 row already holds the market\'s wait: no per-year factor on top');
  const q = roundRatio(M, 1).value; close(q, Math.sqrt((2430 / 2950) * (2050 / 2430)));
  close(rowsFor(M, 2030, 1).generic, 2050 * q); close(rowsFor(M, 2031, 1).generic, 2050 * q * q);
  close(rowsFor(M, 2029, 2).generic, 1560 * (1560 / 1750), 1e-9);
  const only = readMarket([{ name: '2029 4th', value: 800 }], { n }); close(rowsFor(only, 2031, 4).generic, 800, 1e-9); // 4th: ratio 1 (market: no time discount)
  close(rowsFor(readMarket([{ name: '2029 2nd', value: 1000 }], { n }), 2030, 2).generic, 890, 1e-9);
  // the trade lab's own reader: a provider row for a later season is not multiplied by perYear either
  const p = pricesFromNames(ROWS, { source: 'x', format: 'superflex', n }), even = Array.from({ length: n }, (_, i) => ({ inRound: i + 1, overall: i + 1, p: 1 / n }));
  assert.equal(p.price({ format: 'superflex', season: 2028, round: 1, slots: even, n, years: 1 }), 2430);
  assert.equal(p.price({ format: 'superflex', season: 2029, round: 1, slots: even, n, years: 2 }), 2050);
});

test('tier shape borrowed for a later season keeps that season\'s generic price for a pick with no information', () => {
  const r = rowsFor(M, 2028, 1); assert.equal(r.borrowed, 2027); close(r.tiers.early, 5300 * 2430 / 2950);
  close(methods(r, { n }).D, 2430);
});

test('five outputs: market, future, utility, ceiling and floor; ceiling <= floor always, equal only where nothing separates the views', () => {
  const P = projectLeague(teams(), { r: 0.44, n });
  for (const mode of Object.keys(UTILITY.value)) for (const id of [1, 6, 12]) {
    const v = valuePick({ market: M, pick: { season: 2027, round: 1, origRosterId: id }, n, projection: P, mode });
    assert.equal(v.market.generic, 2950); assert.ok(v.market.tier.value > 0 && v.market.tier.chance > 0);
    close(v.future.value, v.methods.B); close(v.utility.value, v.methods.D * UTILITY.value[mode]);
    assert.ok(v.ceiling.value <= v.utility.value + 1e-9 && v.ceiling.value <= v.methods.B + 1e-9, `${mode} ${id}: never pay above your value or the expected worth`);
    assert.ok(v.floor.value >= v.utility.value - 1e-9 && v.floor.value >= v.methods.B - 1e-9, `${mode} ${id}: never sell below your value or the expected worth`);
    assert.ok(v.floor.value - v.ceiling.value > 50, `${mode} ${id}: a real gap between buying and selling while the slot is uncertain (${v.ceiling.value} / ${v.floor.value})`);
    assert.ok(v.range.low <= v.methods.A && v.range.low <= v.methods.D && v.range.high >= v.methods.B);
  }
  const mid = valuePick({ market: M, pick: { season: 2027, round: 1, origRosterId: 6 }, n, projection: P, mode: 'middle' });
  assert.ok(mid.ceiling.value < mid.floor.value, 'middle mode no longer collapses to one number');
  const contender = valuePick({ market: M, pick: { season: 2027, round: 1, origRosterId: 1 }, n, projection: P, mode: 'contend' });
  assert.ok(contender.floor.value >= contender.methods.B - 1e-9 && contender.floor.value > 1.4 * 2950, 'a contender does not sell the weakest team\'s first near a generic price');
  for (const [pick, why] of [[{ season: 2027, round: 1, origRosterId: 6, slot: 6 }, 'known slot'], [{ season: 2027, round: 2, origRosterId: 6 }, 'one row for the round'], [{ season: 2027, round: 1 }, 'nothing known']]) {
    const e = valuePick({ market: M, pick, n, projection: P, mode: 'middle' }); close(e.ceiling.value, e.floor.value); // equal only where nothing separates the views
    assert.ok(why);
  }
  const build = valuePick({ market: M, pick: { season: 2027, round: 1, origRosterId: 1 }, n, projection: P, mode: 'build' }), win = valuePick({ market: M, pick: { season: 2027, round: 1, origRosterId: 1 }, n, projection: P, mode: 'contend' });
  assert.ok(build.utility.value > win.utility.value);
  const known = valuePick({ market: M, pick: { season: 2027, round: 1, origRosterId: 1, slot: 5 }, n, projection: P });
  assert.deepEqual(known.market.tier, { tier: 'mid', value: 3500 }); assert.ok(known.reasons.some((t) => /only broad tiers/.test(t)));
  assert.equal(valuePick({ market: M, pick: { season: 2026, round: 1, origRosterId: 1 }, n, nextDraft: 2027 }).status, 'used');
  assert.equal(valuePick({ market: M, pick: { season: 2027, round: 3, origRosterId: 1 }, n }).status, 'unpriced');
  const second = valuePick({ market: M, pick: { season: 2027, round: 2, origRosterId: 1 }, n, projection: P });
  assert.equal(second.methods.B, 1750); assert.ok(second.reasons.some((t) => /only with a generic row/.test(t)));
});

test('saved provider rows (2026-12-26): the generic row sits between Late and Mid in every round, at 0.764 of the equal mix for a 1st', () => {
  assert.equal(DATA.evidence, 'MARKET'); assert.ok(Object.values(DATA.settings).every((rows) => rows.every((r) => /^20\d\d /.test(r.name) && Object.keys(r).every((k) => ['name', 'value', 'trend30Day'].includes(k)))), 'pick rows only');
  for (const rows of Object.values(DATA.settings)) {
    const m = readMarket(rows, { n });
    for (const round of [1, 2, 3, 4]) assert.equal(gapOf(m[2027][round]).between, true, `round ${round}`);
    close(gapOf(m[2027][1]).k, 0.764, 0.005);
  }
});

// IDENTITY CHECK, not evidence: every simulated season fills each slot once and the slot matrix is doubly stochastic, so league-wide B has no bias, A's bias is
// generic minus the equal mix and the unbiased blend weight is 1, for any r and any draft rule. The evidence is the per-strength and out-of-sample tables (simulate.mjs).
test('simulation identities: fixed seed gives the same result; league-wide B bias 0, A bias = generic - equal mix, unbiased blend weight 1', () => {
  const a = evaluate({ n: 12, leagues: 150, at: [0, 9] }), b = evaluate({ n: 12, leagues: 150, at: [0, 9] });
  assert.deepEqual(a, b);
  for (const x of a) {
    assert.ok(Math.abs(x.all.B.bias) < 15, 'B averages to the realised slot price within each league');
    assert.ok(x.all.A.bias < -500, 'the generic row is below the average slot price');
    close(x.cUnbiased, 1, 1e-3);
  }
});

test('simulation evidence: B is calibrated by strength group under reverse standings and over-confident under a toilet bowl', () => {
  const [pre] = evaluate({ n: 12, leagues: 600, at: [0] }), [toilet] = evaluate({ n: 12, rule: 'toilet', leagues: 600, at: [9] });
  for (const g of ['weakest', 'middle', 'strongest']) assert.ok(Math.abs(pre.byStrength[g].B.bias) < 150, `${g}: ${pre.byStrength[g].B.bias}`);
  assert.ok(pre.byStrength.weakest.A.bias - pre.all.A.bias < -300 && pre.byStrength.strongest.A.bias - pre.all.A.bias > 300, 'the generic row cannot tell weak from strong');
  assert.ok(toilet.byStrength.weakest.B.bias > 150 && toilet.slopeVonB < 0.9, 'with the standings r a toilet bowl is over-confident');
});
