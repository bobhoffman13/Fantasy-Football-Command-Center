// Pick positions (positions.mjs). Invented leagues and invented price rows only: no real league, team, manager, player or market row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { positionPicks, valuePositions, resolveHolders, pickInRound, readBracket } from './positions.mjs';
import { readMarket, rowsFor } from './valuation.mjs';
import { picks as params } from '../b-valuation/params.mjs';

const ROWS = [['2027 1st (Early)', 5000], ['2027 1st (Mid)', 3400], ['2027 1st', 2900], ['2027 1st (Late)', 2700], ['2027 2nd', 1700], ['2028 1st', 2400], ['2028 2nd', 1500]].map(([name, value]) => ({ name, value }));
// roster i+1: i wins of 14, so roster 1 is the weakest and roster n the strongest; Max PF runs the other way round on request
const league = (n = 12, over = {}) => ({ season: '2026', status: 'complete', total_rosters: n, roster_positions: ['QB', 'SUPER_FLEX'], settings: { playoff_teams: 6, playoff_week_start: 15 }, ...over });
const rosters = (n = 12, f = (i) => ({ wins: i, losses: 14 - i, ties: 0, fpts: 1000 + i * 10, fpts_decimal: 50, ppts: 1500 + i * 7 })) => Array.from({ length: n }, (_, i) => ({ roster_id: i + 1, owner_id: `u${i + 1}`, settings: f(i) }));
const draft = (n, order, over = {}) => ({ draft_id: 'd27', season: '2027', status: 'pre_draft', type: 'linear', settings: { rounds: 4, player_type: 1 }, draft_order: null, slot_to_roster_id: order ? Object.fromEntries(order.map((r, i) => [String(i + 1), r])) : null, ...over });
const run = (o = {}) => positionPicks({ league: league(), rosters: rosters(), params, ...o });
const find = (out, season, round, orig) => out.picks.find((p) => p.season === season && p.round === round && p.origRosterId === orig);
const shuffled = (a, seed) => { const b = [...a]; let s = seed; for (let i = b.length - 1; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };

test('the module does no I/O: no fetch, no file or network import', () => {
  const src = readFileSync(new URL('./positions.mjs', import.meta.url), 'utf8');
  assert.ok(!/\bfetch\s*\(|node:fs|node:http|XMLHttpRequest|WebSocket|https?:\/\//.test(src.replace(/^\/\/.*$/gm, '')));
});

test('confirmed: the slot comes from Sleeper slot_to_roster_id, for every round, and an unstarted draft says the commissioner can still change it', () => {
  const order = shuffled([...Array(12)].map((_, i) => i + 1), 7), out = run({ drafts: [draft(12, order)] });
  const p = find(out, 2027, 2, order[4]);
  assert.equal(p.status, 'confirmed'); assert.equal(p.slot, 5); assert.equal(p.pickInRound, 5); assert.equal(p.overall, 17); assert.equal(p.flags.commissionerCanStillChange, true);
  assert.match(p.why, /commissioner can still change it/); assert.equal(p.inputs.source, 'draft.slot_to_roster_id');
  const started = run({ drafts: [draft(12, order, { status: 'drafting' })] });
  assert.equal(find(started, 2027, 1, order[0]).flags.commissionerCanStillChange, false);
});

test('confirmed: draft_order (user id -> slot) works through the rosters when slot_to_roster_id is missing; draft_order null is NOT confirmed', () => {
  const d = draft(12, null, { draft_order: Object.fromEntries([...Array(12)].map((_, i) => [`u${i + 1}`, 12 - i])) });
  assert.equal(find(run({ drafts: [d] }), 2027, 1, 12).slot, 1);
  assert.equal(find(run({ drafts: [d] }), 2027, 1, 12).status, 'confirmed');
  const none = run({ drafts: [draft(12, null)] }), missing = run({ drafts: [{ ...draft(12, null), draft_order: undefined, slot_to_roster_id: undefined }] });
  for (const o of [none, missing]) { const p = find(o, 2027, 1, 3); assert.equal(p.status, 'projected', 'falls through to the results'); assert.notEqual(p.status, 'confirmed'); }
  const empty = run({ drafts: [draft(12, null, { draft_order: {}, slot_to_roster_id: {} })] });
  assert.equal(find(empty, 2027, 1, 3).status, 'projected');
});

test('confirmed: an incomplete or doubled Sleeper order is reported and not trusted', () => {
  const half = Object.fromEntries([...Array(6)].map((_, i) => [String(i + 1), i + 1])), dup = Object.fromEntries([...Array(12)].map((_, i) => [String(i + 1), Math.min(i + 1, 11)]));
  for (const slots of [half, dup]) {
    const out = run({ drafts: [draft(12, null, { slot_to_roster_id: slots })] });
    assert.equal(find(out, 2027, 1, 3).status, 'projected'); assert.ok(out.issues.some((t) => /incomplete or inconsistent/.test(t)));
  }
});

test('configured: a whole-order override and a single-pick override both position a pick; each wins over the projection', () => {
  const whole = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1], out = run({ config: { overrides: [{ season: 2027, order: whole }] } });
  assert.equal(find(out, 2027, 1, 12).status, 'configured'); assert.equal(find(out, 2027, 1, 12).slot, 1); assert.equal(find(out, 2027, 3, 1).slot, 12);
  assert.ok(find(out, 2027, 1, 12).projection, 'the projection stays visible next to the note'); assert.match(find(out, 2027, 1, 12).why, /results point elsewhere/);
  const one = run({ config: { overrides: [{ season: 2027, round: 1, origRosterId: 5, slot: 2 }] } });
  assert.equal(find(one, 2027, 1, 5).status, 'configured'); assert.equal(find(one, 2027, 1, 5).slot, 2); assert.equal(find(one, 2027, 2, 5).status, 'projected', 'only round 1 was overridden');
  const all = run({ config: { overrides: [{ season: 2027, origRosterId: 5, slot: 2 }] } });
  assert.equal(find(all, 2027, 3, 5).slot, 2, 'no round given = every round');
});

test('precedence: confirmed beats configured, and the disagreement is reported on the pick, not hidden', () => {
  const order = [...Array(12)].map((_, i) => i + 1), out = run({ drafts: [draft(12, order)], config: { overrides: [{ season: 2027, origRosterId: 4, slot: 9 }, { season: 2027, origRosterId: 5, slot: 5 }] } });
  const c = find(out, 2027, 1, 4), ok = find(out, 2027, 1, 5);
  assert.equal(c.status, 'confirmed'); assert.equal(c.slot, 4);
  assert.deepEqual(c.flags.conflict, { confirmedSlot: 4, configuredSlot: 9 }); assert.match(c.why, /disagree/);
  assert.equal(ok.flags.conflict, null, 'a note that agrees is no conflict');
});

test('configured notes that contradict each other are dropped and reported; bad notes never throw', () => {
  const out = run({ config: { overrides: [{ season: 2027, origRosterId: 4, slot: 9 }, { season: 2027, origRosterId: 4, slot: 3 }, { season: 2027, origRosterId: 99, slot: 3 }, { season: 2027, origRosterId: 2, slot: 40 }, { season: 2028, order: [1, 2, 3] }] } });
  assert.notEqual(find(out, 2027, 1, 4).status, 'configured'); assert.ok(out.issues.length >= 4);
  const two = run({ config: { overrides: [{ season: 2027, order: [...Array(12)].map((_, i) => i + 1) }, { season: 2027, order: [...Array(12)].map((_, i) => 12 - i) }] } });
  assert.notEqual(find(two, 2027, 1, 1).status, 'configured'); assert.ok(two.issues.some((t) => /Two configured orders/.test(t)));
});

test('projected, season over: non-playoff teams by reverse standings, the worst record picks first, the order rule is said to be assumed', () => {
  const out = run(), p = (r) => find(out, 2027, 1, r);
  assert.equal(p(1).status, 'projected'); assert.equal(p(1).slot, 1); assert.equal(p(6).slot, 6, 'the best of six non-playoff teams');
  assert.equal(p(1).flags.orderRuleAssumed, true); assert.match(p(1).why, /nobody has confirmed/); assert.equal(p(1).inputs.orderRuleSource, 'assumed');
  const set = run({ config: { orderRule: 'standings' } }); assert.equal(find(set, 2027, 1, 1).flags.orderRuleAssumed, false); assert.doesNotMatch(find(set, 2027, 1, 1).why, /nobody has confirmed/); assert.equal(find(set, 2027, 1, 1).inputs.orderRuleSource, 'configured');
});

test('projected, Max PF rule: non-playoff teams by reverse potential points, not by record', () => {
  const r = rosters(12, (i) => ({ wins: i, losses: 14 - i, ties: 0, fpts: 1000 + i, ppts: 2000 - i * 20 })), a = positionPicks({ league: league(), rosters: r, params, config: { orderRule: 'potentialPoints' } });
  assert.equal(find(a, 2027, 1, 6).slot, 1, 'team 6 has the lowest Max PF of the six non-playoff teams'); assert.equal(find(a, 2027, 1, 1).slot, 6);
  const s = positionPicks({ league: league(), rosters: r, params, config: { orderRule: 'standings' } });
  assert.equal(find(s, 2027, 1, 1).slot, 1);
});

test('projected: ties are broken by points for, then reported as tied with a range, whatever the order of the list or the ids', () => {
  const f = (i) => ({ wins: i < 4 ? 2 : i, losses: i < 4 ? 12 : 14 - i, ties: 0, fpts: i === 0 ? 900 : i === 1 ? 950 : 1000, fpts_decimal: 0, ppts: 1500 + i });
  const out = run({ rosters: rosters(12, f) });
  assert.equal(find(out, 2027, 1, 1).slot, 1, 'lowest points for goes first'); assert.equal(find(out, 2027, 1, 2).slot, 2);
  const t3 = find(out, 2027, 1, 3), t4 = find(out, 2027, 1, 4);
  assert.equal(t3.slot, null); assert.equal(t3.flags.tied, true); assert.deepEqual(t3.range, [3, 4]); assert.deepEqual(t4.range, [3, 4]); assert.match(t3.why, /level with other teams/);
  const rev = run({ rosters: [...rosters(12, f)].reverse() }); assert.deepEqual(find(rev, 2027, 1, 3).range, [3, 4]);
});

test('projected: without a playoff bracket the playoff teams get their record order as most likely and the whole playoff block as range', () => {
  const out = run(), p = find(out, 2027, 1, 10);
  assert.equal(p.status, 'projected'); assert.equal(p.slot, null); assert.equal(p.mostLikely, 10); assert.deepEqual(p.range, [7, 12]); assert.match(p.why, /bracket is not known/);
  assert.ok(Math.abs(p.distribution.reduce((s, x) => s + x, 0) - 1) < 1e-9); assert.equal(p.distribution.slice(0, 6).every((x) => x === 0), true);
});

test('projected: a finished playoff bracket orders the playoff teams by finish, champion last; an unfinished one is not used', () => {
  // teams 7..12 play. Round 1: 8 beats 9, 7 beats 10 (7 and 8 have byes in a real bracket; here every game is just a game). Final: 11 beats 12; 3rd place: 8 beats 7.
  const g = (r, t1, t2, w, l, p) => ({ r, m: r, t1, t2, w, l, ...(p ? { p } : {}) });
  const bracket = [g(1, 7, 10, 7, 10), g(1, 8, 9, 8, 9), g(2, 11, 8, 11, 8), g(2, 12, 7, 12, 7), g(3, 11, 12, 11, 12, 1), g(3, 8, 7, 8, 7, 3)];
  const out = run({ bracket }), at = (r) => find(out, 2027, 1, r);
  assert.equal(readBracket(bracket).final, true); assert.equal(out.order.bracketUsed, true);
  assert.equal(at(11).slot, 12, 'champion picks last'); assert.equal(at(12).slot, 11, 'runner-up second last'); assert.equal(at(8).slot, 10); assert.equal(at(7).slot, 9);
  assert.equal(at(9).status, 'projected'); assert.ok(at(9).slot === 8 || at(9).slot === 7); assert.match(at(11).why, /pick/i);
  const open = run({ bracket: bracket.map((x, i) => (i === 4 ? { ...x, w: null, l: null } : x)) });
  assert.equal(open.order.bracketUsed, false); assert.equal(find(open, 2027, 1, 11).slot, null); assert.ok(open.issues.some((t) => /not finished/.test(t)));
  const rec = run({ bracket, config: { playoffOrder: 'record' } }); assert.equal(rec.order.bracketUsed, false); assert.equal(rec.order.playoffOrderSource, 'configured');
});

test('projected: a tie exactly at the playoff line is reported, with ranges, and never split by roster id', () => {
  const wins = { 12: 12, 11: 11, 10: 10, 9: 9, 8: 8, 7: 7, 6: 7, 5: 7, 4: 3, 3: 2, 2: 1, 1: 0 }; // three teams level on 7-7 and equal points for, with one playoff place left
  const rs = rosters(12, (i) => ({ wins: wins[i + 1], losses: 14 - wins[i + 1], ties: 0, fpts: wins[i + 1] === 7 ? 1200 : 900 + i, ppts: 1500 + i })), out = run({ rosters: rs }), at = (r) => find(out, 2027, 1, r);
  for (const r of [5, 6, 7]) { assert.equal(at(r).flags.lineTie, true); assert.equal(at(r).slot, null, 'none is guessed'); assert.deepEqual(at(r).range, at(5).range); }
  assert.equal(at(1).slot, null); assert.deepEqual(at(1).range, [1, 3], 'the worst team could be pushed back by the two level teams that miss the playoffs');
  assert.match(at(5).why, /playoff line/);
  assert.deepEqual(run({ rosters: [...rs].reverse() }).picks.map((p) => [p.key, p.range]).sort(), out.picks.map((p) => [p.key, p.range]).sort(), 'the order of the list changes nothing');
});

test('projected, season unfinished: a distribution from the existing forecast (slotDistribution), a most likely slot, a range and a confidence', () => {
  const lg = league(12, { status: 'in_season' }), rs = rosters(12, (i) => ({ wins: i % 6, losses: 6 - (i % 6), ties: 0, fpts: 500 + i * 9, ppts: 700 + i }));
  const out = positionPicks({ league: lg, rosters: rs, params }), p = find(out, 2027, 1, 1), strong = find(out, 2027, 1, 12);
  assert.equal(p.status, 'projected'); assert.equal(p.slot, null); assert.equal(out.order.weeksPlayed, 6); assert.equal(p.distribution.length, 12);
  assert.ok(Math.abs(p.distribution.reduce((s, x) => s + x, 0) - 1) < 1e-9); assert.ok(p.range[0] <= p.mostLikely && p.mostLikely <= p.range[1]);
  assert.ok(p.inputs.correlation > 0.7 && p.inputs.correlation < 0.8, 'week 6 uses the measured correlation'); assert.ok(p.inputs.confidence > 0);
  assert.ok(strong.mostLikely >= p.mostLikely); assert.match(p.why, /6 of 14 weeks/);
  const pp = positionPicks({ league: lg, rosters: rs, params, config: { orderRule: 'potentialPoints' } }); assert.equal(find(pp, 2027, 1, 1).inputs.orderRuleSource, 'configured');
});

test('projected: the next draft after the next is only a weak forecast; two or more years out is unknown with the reason, never an invented slot', () => {
  const out = run(), weak = find(out, 2028, 1, 1), far = find(out, 2029, 1, 1);
  assert.equal(weak.status, 'projected'); assert.ok(weak.inputs.confidence < 0.5); assert.match(weak.why, /explain little/);
  assert.equal(far.status, 'unknown'); assert.equal(far.slot, null); assert.equal(far.range, null); assert.equal(far.distribution, null); assert.match(far.why, /^Unknown:/);
  const wide = run({ config: { projectAhead: 2 } }); assert.equal(find(wide, 2029, 1, 1).status, 'projected');
});

test('unknown: no results at all, missing records, missing Max PF under the Max PF rule, an auction draft, a season in the past', () => {
  const week0 = positionPicks({ league: league(12, { status: 'in_season' }), rosters: rosters(12, () => ({ wins: 0, losses: 0, ties: 0, fpts: 0, ppts: 0 })), params });
  assert.equal(find(week0, 2027, 1, 1).status, 'unknown'); assert.match(find(week0, 2027, 1, 1).why, /no games/);
  const few = run({ rosters: rosters(12).slice(0, 10) }); assert.equal(find(few, 2027, 1, 1).status, 'unknown'); assert.ok(few.issues.some((t) => /12 teams but 10 rosters/.test(t)));
  const nopp = run({ rosters: rosters(12, (i) => ({ wins: i, losses: 14 - i, fpts: 1000 })), config: { orderRule: 'potentialPoints' } }); assert.equal(find(nopp, 2027, 1, 1).status, 'unknown'); assert.match(find(nopp, 2027, 1, 1).why, /Max PF/);
  assert.equal(find(run({ rosters: rosters(12, (i) => ({ wins: i, losses: 14 - i, fpts: 1000 })) }), 2027, 1, 1).status, 'projected', 'standings do not need Max PF');
  const auc = run({ drafts: [draft(12, [...Array(12)].map((_, i) => i + 1), { type: 'auction' })] }); assert.equal(find(auc, 2027, 1, 1).status, 'unknown'); assert.ok(auc.issues.some((t) => /auction/.test(t)));
  const past = run({ config: { seasons: [2026] } }); assert.equal(find(past, 2026, 1, 1).status, 'unknown'); assert.match(find(past, 2026, 1, 1).why, /past/);
  assert.throws(() => positionPicks({}), /needs a league/);
});

test('unknown stays unknown without forecast parameters; a finished season still projects from results', () => {
  const o = positionPicks({ league: league(12, { status: 'in_season' }), rosters: rosters(12, (i) => ({ wins: i % 5, losses: 4 - (i % 5), fpts: 400 + i })) });
  assert.equal(find(o, 2027, 1, 1).status, 'unknown'); assert.match(find(o, 2027, 1, 1).why, /no forecast parameters/);
  const fin = positionPicks({ league: league(), rosters: rosters() }); assert.equal(find(fin, 2027, 1, 1).slot, 1); assert.equal(find(fin, 2028, 1, 1).status, 'unknown');
});

test('a traded pick follows its ORIGINAL roster for the slot; the holder is whoever owns it now', () => {
  const traded = [{ season: 2027, round: 1, roster_id: 2, previous_owner_id: 2, owner_id: 11 }], out = run({ tradedPicks: traded }), p = find(out, 2027, 1, 2);
  assert.equal(p.holderRosterId, 11); assert.equal(p.origRosterId, 2); assert.equal(p.slot, 2, 'the weak original team decides the slot, not the strong holder'); assert.equal(p.traded, true);
  const c = out.picks.filter((x) => x.holderRosterId === 11 && x.season === 2027 && x.round === 1); assert.deepEqual(c.map((x) => x.origRosterId).sort((a, b) => a - b), [2, 11]);
  const order = [...Array(12)].map((_, i) => 12 - i), conf = run({ tradedPicks: traded, drafts: [draft(12, order)] }); assert.equal(find(conf, 2027, 1, 2).slot, 11);
});

test('a pick traded several times, back to its original owner, duplicated or contradicted', () => {
  const ids = [1, 2, 3, 4, 5];
  const row = (prev, owner, orig = 1) => ({ season: 2027, round: 1, roster_id: orig, previous_owner_id: prev, owner_id: owner }), key = '2027|1|1';
  const chain = resolveHolders([row(4, 3), row(1, 2), row(2, 4)], ids).get(key);
  assert.equal(chain.holder, 3); assert.equal(chain.trades, 3);
  const back = resolveHolders([row(1, 2), row(2, 1)], ids).get(key); assert.equal(back.holder, 1); assert.equal(back.back, true);
  const single = resolveHolders([row(1, 1)], ids).get(key); assert.equal(single.back, true);
  const issues = []; const dup = resolveHolders([row(1, 2), row(1, 2)], ids, issues).get(key); assert.equal(dup.holder, 2); assert.ok(issues.some((t) => /Duplicate/.test(t)));
  const bad = []; const clash = resolveHolders([row(1, 2), row(1, 3)], ids, bad).get(key);
  assert.equal(clash.holder, null); assert.equal(clash.contradictory, true); assert.deepEqual(clash.candidates, [2, 3]); assert.ok(bad.some((t) => /contradict/.test(t)));
  const stray = []; resolveHolders([row(1, 99)], ids, stray); assert.ok(stray.some((t) => /not in this league/.test(t)));
  const out = run({ tradedPicks: [row(1, 2), row(1, 3)] }), p = find(out, 2027, 1, 1);
  assert.equal(p.holderRosterId, null); assert.equal(p.holderContradiction, true); assert.equal(p.slot, 1, 'the slot does not depend on the holder');
  const multi = run({ tradedPicks: [row(1, 2), row(2, 3), row(3, 1)] }); assert.equal(find(multi, 2027, 1, 1).holderRosterId, 1); assert.equal(find(multi, 2027, 1, 1).tradedBack, true); assert.equal(find(multi, 2027, 1, 1).traded, false);
});

test('every league size (8, 10, 12, 14), linear and snake, positions the right number of picks and keeps slots inside the league', () => {
  for (const n of [8, 10, 12, 14]) for (const type of ['linear', 'snake']) {
    const order = shuffled([...Array(n)].map((_, i) => i + 1), n), out = positionPicks({ league: league(n), rosters: rosters(n), params, drafts: [draft(n, order, { type })] });
    assert.equal(out.picks.filter((p) => p.season === 2027).length, n * 4, `${n} teams x 4 rounds`);
    for (const round of [1, 2, 3, 4]) {
      const r = out.picks.filter((p) => p.season === 2027 && p.round === round);
      assert.deepEqual(r.map((p) => p.pickInRound).sort((a, b) => a - b), [...Array(n)].map((_, i) => i + 1), `${n} ${type} round ${round}`);
      assert.deepEqual(r.map((p) => p.slot).sort((a, b) => a - b), [...Array(n)].map((_, i) => i + 1));
    }
    const first = out.picks.find((p) => p.season === 2027 && p.round === 2 && p.slot === 1);
    assert.equal(first.pickInRound, type === 'snake' ? n : 1); assert.equal(first.overall, n + (type === 'snake' ? n : 1));
  }
  const proj = positionPicks({ league: league(10), rosters: rosters(10), params, config: { draftType: 'snake' } });
  assert.equal(find(proj, 2027, 2, 1).pickInRound, 10, 'snake: the worst team picks last in round 2'); assert.equal(find(proj, 2027, 2, 1).inputs.draftTypeFrom, 'config'); assert.equal(pickInRound(3, 2, 12, 'linear'), 3);
  assert.equal(find(proj, 2027, 1, 1).inputs.draftType, 'snake');
  const linDefault = run(); assert.equal(find(linDefault, 2027, 2, 1).pickInRound, 1); assert.equal(find(linDefault, 2027, 1, 1).inputs.draftTypeFrom, 'assumed');
});

test('snake reverses the distribution of even rounds so that the price tiers follow the place in the round', () => {
  const lg = league(12, { status: 'in_season' }), rs = rosters(12, (i) => ({ wins: i % 6, losses: 6 - (i % 6), fpts: 500 + i * 9 })), out = positionPicks({ league: lg, rosters: rs, params, config: { draftType: 'snake' } });
  const a = find(out, 2027, 1, 1), b = find(out, 2027, 2, 1); assert.deepEqual(b.distribution, [...a.distribution].reverse()); assert.equal(b.mostLikely, 13 - a.mostLikely);
});

test('rounds come from the config, the draft, the league, else 4 with the assumption visible', () => {
  const count = (o) => o.picks.filter((p) => p.season === 2027 && p.origRosterId === 1).length, info = (o) => o.seasonInfo[2027];
  assert.equal(count(run()), 4); assert.equal(info(run()).roundsFrom, 'assumed');
  const l = run({ league: league(12, { settings: { playoff_teams: 6, draft_rounds: 5 } }) }); assert.equal(count(l), 5); assert.equal(info(l).roundsFrom, 'league');
  const d = run({ drafts: [draft(12, null, { settings: { rounds: 3 } })] }); assert.equal(count(d), 3); assert.equal(info(d).roundsFrom, 'draft');
  const c = run({ drafts: [draft(12, null, { settings: { rounds: 3 } })], config: { rounds: 2 } }); assert.equal(count(c), 2); assert.equal(info(c).roundsFrom, 'config');
});

test('two drafts for one season: the rookie draft is chosen when it can be told apart, else nothing is confirmed and it is reported', () => {
  const order = [...Array(12)].map((_, i) => i + 1), startup = draft(12, order.slice().reverse(), { draft_id: 'startup', settings: { rounds: 4, player_type: 0 } }), rookie = draft(12, order);
  assert.equal(find(run({ drafts: [startup, rookie] }), 2027, 1, 1).slot, 1);
  const both = run({ drafts: [startup, { ...startup, draft_id: 'x' }] }); assert.equal(find(both, 2027, 1, 1).status, 'projected'); assert.ok(both.issues.some((t) => /none can be told apart/.test(t)));
  assert.equal(find(run({ drafts: [startup, { ...startup, draft_id: 'x' }], config: { draftIds: { 2027: 'x' } } }), 2027, 1, 1).slot, 12);
});

test('PROPERTY: when every pick of a round is confirmed or configured, its slots are a permutation of 1..n (random orders, every league size, both draft types)', () => {
  let seed = 11;
  for (const n of [8, 10, 12, 14]) for (const type of ['linear', 'snake']) for (let t = 0; t < 8; t++) {
    const order = shuffled([...Array(n)].map((_, i) => i + 1), (seed += 7)), kind = t % 3;
    const cfg = { draftType: type, ...(kind === 1 ? { overrides: [{ season: 2027, order }] } : kind === 2 ? { overrides: order.map((r, i) => ({ season: 2027, origRosterId: r, slot: i + 1 })) } : {}) };
    const out = positionPicks({ league: league(n), rosters: rosters(n), params, config: cfg, drafts: kind === 0 ? [draft(n, order, { type })] : [] });
    for (let round = 1; round <= 4; round++) {
      const r = out.picks.filter((p) => p.season === 2027 && p.round === round);
      assert.ok(r.every((p) => p.status === (kind === 0 ? 'confirmed' : 'configured')));
      assert.deepEqual(r.map((p) => p.slot).sort((a, b) => a - b), [...Array(n)].map((_, i) => i + 1));
      assert.deepEqual(r.map((p) => p.pickInRound).sort((a, b) => a - b), [...Array(n)].map((_, i) => i + 1));
      assert.equal(new Set(r.map((p) => p.overall)).size, n);
    }
  }
});

test('the result does not depend on the order of the rosters, the drafts or the traded-pick rows', () => {
  const rs = rosters(12, (i) => ({ wins: i % 5, losses: 14 - (i % 5), ties: 0, fpts: 900 + (i % 3), ppts: 1500 + i })), tp = [{ season: 2027, round: 2, roster_id: 3, previous_owner_id: 3, owner_id: 8 }, { season: 2028, round: 1, roster_id: 4, previous_owner_id: 4, owner_id: 9 }];
  const a = positionPicks({ league: league(), rosters: rs, params, tradedPicks: tp }), b = positionPicks({ league: league(), rosters: shuffled(rs, 5), params, tradedPicks: [...tp].reverse() });
  const slim = (o) => o.picks.map((p) => [p.key, p.status, p.slot, p.range, p.holderRosterId, p.why]).sort((x, y) => (x[0] < y[0] ? -1 : 1));
  assert.deepEqual(slim(a), slim(b));
});

const market = readMarket(ROWS, { n: 12 });
test('values: B (projected worth) first, A (generic price) beside it, D (negotiation range), C (experimental); a known slot is priced at its own tier by every method', () => {
  const order = [...Array(12)].map((_, i) => i + 1), out = valuePositions(run({ drafts: [draft(12, order)] }), { market }), v = find(out, 2027, 1, 1).values;
  assert.equal(v.status, 'ok'); assert.equal(v.A, 2900); assert.equal(v.B, 5000, 'slot 1 is an Early pick'); assert.equal(v.D, 5000); assert.equal(v.C, 5000); assert.equal(v.confidence, 1);
  assert.equal(find(out, 2027, 1, 12).values.B, 2700, 'slot 12 is a Late pick'); assert.equal(v.unknownFallback, false);
  assert.ok(v.negotiation.low <= v.negotiation.high);
});

test('values: a snake round prices by the place in the round, not by the column', () => {
  const order = [...Array(12)].map((_, i) => i + 1), out = valuePositions(run({ drafts: [draft(12, order, { type: 'snake' })] }), { market });
  assert.equal(find(out, 2027, 1, 1).values.B, 5000); assert.equal(find(out, 2027, 2, 1).pickInRound, 12); assert.equal(find(out, 2027, 2, 1).values.B, 1700, 'round 2 has no tier rows here, so only the generic row applies');
});

test('values: a projected pick sits between the generic price and the slot price; an unknown pick falls back to what valuation.mjs does for an unknown slot and says so', () => {
  const out = valuePositions(run(), { market }), p = find(out, 2027, 1, 3).values, far = find(out, 2029, 1, 1).values, wk = find(out, 2028, 1, 1).values;
  assert.equal(p.B, 5000); assert.equal(p.A, 2900); assert.ok(p.D > p.A && p.D <= p.B, 'D lies between A and B'); assert.ok(p.C > p.A && p.C <= p.B);
  assert.ok(wk.status === 'ok' && wk.confidence > 0 && wk.confidence < 0.5);
  assert.equal(far.status, 'ok'); assert.equal(far.unknownFallback, true); assert.match(far.note, /every slot equally likely/); assert.ok(Math.abs(far.D - far.A) < 1e-6, 'unknown: D is the generic price');
  const g = rowsFor(market, 2029, 1).generic; assert.ok(Math.abs(far.B - g / 2900 * (5000 + 3400 + 2700) / 3) < 1e-6, 'B is the average of the (scaled) tiers: what valuation.mjs does for an unknown slot');
});

test('values: personal factors are configurable and labelled as direction factors; used and unpriced picks are said so', () => {
  const rows = run(), a = valuePositions(rows, { market, mode: 'contend' }), b = valuePositions(rows, { market, mode: 'build' }), c = valuePositions(rows, { market, mode: 'build', utility: { build: 2 } });
  const at = (o) => find(o, 2027, 1, 3).values;
  assert.equal(at(a).personalFactor, 0.85); assert.equal(at(b).personalFactor, 1.15); assert.ok(Math.abs(at(b).personal - at(b).D * 1.15) < 1e-9); assert.equal(at(c).personalFactor, 2);
  const used = valuePositions(run({ drafts: [draft(12, null, { status: 'complete' })] }), { market }); assert.equal(find(used, 2027, 1, 1).values.status, 'used');
  const none = valuePositions(run(), { market: readMarket([], { n: 12 }) }); assert.equal(find(none, 2027, 1, 1).values.status, 'unpriced');
});

test('every pick carries a plain-words why and the inputs that reproduce it', () => {
  const out = run({ drafts: [draft(12, [...Array(12)].map((_, i) => i + 1))], config: { overrides: [{ season: 2028, origRosterId: 1, slot: 5 }] } });
  for (const p of out.picks) { assert.ok(typeof p.why === 'string' && p.why.length > 10 && !/undefined|NaN|\[object/.test(p.why), p.key); assert.ok(p.inputs && p.inputs.orderRule && p.inputs.draftType, p.key); assert.ok(['confirmed', 'configured', 'projected', 'unknown'].includes(p.status)); }
  assert.deepEqual(new Set(out.picks.map((p) => p.status)), new Set(['confirmed', 'configured', 'projected', 'unknown']));
});
