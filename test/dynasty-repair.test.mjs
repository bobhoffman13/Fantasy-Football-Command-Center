// The repairs after the independent trade review of 2026-12-28 (prototypes/dynasty): one verdict per trade, one price scale per card, one title chance from the season
// simulation with its noise, headings that follow their panel, labels that do not flip on noise, labelled next-year figures, the cost beyond one year, and the minor points.
// INVENTED leagues only, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadParams } from '../prototypes/dynasty/params.mjs';
import { openLeague } from '../prototypes/dynasty/invented.mjs';
import { evaluateOffer, borderOf, titleOf, chanceWords, NOISE_K, MODE_CUTS, SIMS } from '../prototypes/dynasty/analysis.mjs';
import { opportunitiesFor, ownVerdict, verdictOf, headingOf, cardTable, beyondYear, fiveValues, SCALES } from '../prototypes/dynasty/opportunities.mjs';
import { CUTS } from '../prototypes/trade/d-trades/direction.mjs';
import { sidesOf, keyOf, isPick } from '../prototypes/trade/d-trades/trades.mjs';

globalThis.fetch = () => { throw new Error('network access is not allowed in the dynasty prototype'); };
const params = await loadParams(async (url) => JSON.parse(readFileSync(new URL(url))));
const moves = new Map(), movesOf = async (key, me) => { const k = `${key}|${me}`; if (!moves.has(k)) { const ctx = openLeague(key, { me, params }); moves.set(k, { ctx, o: await opportunitiesFor(ctx) }); } return moves.get(k); };
const evalCard = (ctx, x) => evaluateOffer(ctx, { partner: x.partner, give: x.giveKeys, get: x.getKeys });

// ---- 1. one verdict per trade, everywhere
// The teams whose Moves screen showed trades the owner's own desk turned down as an offer (review, blocker 1: sf-tep 10 and 11, oneqb 4, 6, 8 "no"; oneqb 9 "change").
const ONCE_WRONG = [['sf-tep', 10], ['sf-tep', 11], ['sf-tep', 12], ['oneqb', 4], ['oneqb', 6], ['oneqb', 8], ['oneqb', 9]];
test('one verdict: every trade Moves shows is accepted when the same trade is evaluated as an offer (or is an explicit counter)', async () => {
  let shown = 0;
  for (const [key, me] of ONCE_WRONG) {
    const { ctx, o } = await movesOf(key, me);
    for (const x of o.items) {
      assert.equal(x.type, 'trade', 'a hold never fills a trade slot'); shown++;
      const ev = await evalCard(ctx, x), v = verdictOf(ev);
      assert.equal(ownVerdict(ctx, x.trade).say, ev.say, 'Moves and Offers use the same rule');
      if (x.counter) { assert.equal(v, 'counter'); assert.equal(ev.say, 'ask'); assert.match(x.answers.do, /^Counter: /); } else assert.equal(v, 'accept', `${key} ${me} -> ${x.partner}: Moves proposes, Offers says ${ev.say}`);
    }
    if (!o.items.length) assert.ok(o.none?.reasons.length >= 2, `${key} ${me}: nothing realistic, and why`);
  }
  assert.ok(shown > 0);
});
test('one verdict: a trade your desk would say no to as an offer is refused even when your proposal test (judge) passes', async () => {
  const { o } = await movesOf('sf-tep', 10);
  assert.ok(o.searched.refused.yours > 0, 'some candidates are refused by your own answer');
  for (const x of o.pool) assert.ok(['take', 'ask'].includes(x.acc.mine), x.acc.mine);
});

// ---- 2. one price scale per table and per card
test('one price scale: a card table is all trade-engine prices and its totals are the headline figures; picks keep their list prices apart, labelled', async () => {
  const { ctx, o } = await movesOf('sf-tep', 1), D = ctx.D; let withPick = 0;
  for (const x of o.items) {
    const t = x.table, e = D.evaluate(x.trade)[ctx.me];
    assert.equal(t.scale, SCALES.engine);
    assert.ok(Math.abs(t.total.give - e.market.give) < 1e-6 && Math.abs(t.total.give - x.numbers.marketGive) < 1e-6, 'prices out add up to the headline');
    assert.ok(Math.abs(t.total.get - e.market.get) < 1e-6 && Math.abs(t.total.get - x.numbers.marketGet) < 1e-6, 'prices in add up to the headline');
    assert.ok(Math.abs(t.total.effect - x.numbers.nextYear) < 1e-6, 'the next-year column adds up to the headline next-year value in full');
    for (const r of t.rows.filter((r) => r.side === 'give' || r.side === 'get')) assert.equal(r.price, D.worth(r.key.includes('.') ? D.L.teams.flatMap((tm) => tm.picks ?? []).find((p) => keyOf(p) === r.key) : r.key).price, `${r.label} on the trade-engine scale`);
    for (const l of t.listRows) { assert.equal(l.scale, SCALES.list); withPick++; }
  }
  assert.ok(withPick > 0, 'a card with a pick was checked');
  const pick = fiveValues(ctx, keyOf(D.team.get(1).picks[0]), 'sell'), man = fiveValues(ctx, D.team.get(1).players[0], 'sell');
  assert.equal(pick.scale, 'list price'); assert.equal(man.scale, 'trade-engine price');
  assert.match(pick.notes.join(' '), /lower of value for you and projected worth/); assert.match(man.notes.join(' '), /per-trade allowance/);
});

// ---- 3. one title chance per team and state, from the season simulation, with its noise
test('the desk passes the engine\'s title noise through, and profiles carry the noise of the baseline chances', async () => {
  const { ctx, o } = await movesOf('sf-tep', 1), u = ctx.D.evaluate(o.items[0].trade)[ctx.me].utility, p = ctx.D.profile(ctx.me);
  assert.ok(Number.isFinite(u.titleNoise) && u.titleNoise > 0, `titleNoise ${u.titleNoise}`);
  assert.equal(ctx.D.evaluate(o.items[0].trade, { method: 'linear' })[ctx.me].utility.titleNoise, null, 'the linear slope has no noise figure');
  assert.ok(p.titleNoise > 0 && p.titleNoise < 0.05 && p.playoffsNoise > 0 && p.playoffsNoise < 0.05, JSON.stringify(p));
  assert.ok(Math.abs(p.playoffsNoise - Math.sqrt(p.playoffs * (1 - p.playoffs) / SIMS)) < 1e-12);
});
test('one title chance: the card, the answers and the Offers columns show the same season-simulation figure, never below 0% or above 100%', async () => {
  for (const [key, me] of [['sf-tep', 12], ['sf-tep', 9], ['sf-tep', 1]]) {
    const { ctx, o } = await movesOf(key, me);
    for (const x of o.items) {
      const t = titleOf(ctx.D, ctx.D.evaluate(x.trade)), ev = x.evaluation, line = x.answers.givingUp.find((g) => g.startsWith('Title chance')) ?? '';
      assert.equal(x.numbers.titleAfter, t.after); assert.equal(ev.columns.accept.title, t.after, 'Offers column = card headline');
      assert.ok(t.before >= 0 && t.after >= 0 && t.after <= 1);
      if (line) { assert.match(line, /season simulation/); assert.ok(!/-\d+%/.test(line), line); assert.ok(line.includes(`${Math.round(100 * t.after)}% after`), line); }
    }
  }
  assert.equal(chanceWords(0.181, 0.0075), '18% (17 to 20%)'); assert.equal(chanceWords(0.001, 0.0004), 'under 1%'); assert.equal(chanceWords(0.6, 0.001), '60%');
});

// ---- 4. headings follow the facts of their panel
test('headings: "ask" is acceptable as it stands, a no with a working change is a counter, and reject never sits above a working change', () => {
  const works = { counterSearch: { works: [{}] }, flips: [{ same: true }] }, none = { counterSearch: { works: [] }, flips: [{ same: true }] };
  assert.equal(verdictOf({ say: 'no', answers: works }), 'counter'); assert.equal(verdictOf({ say: 'no', answers: none }), 'reject');
  assert.equal(verdictOf({ say: 'no', answers: { counterSearch: { works: [] }, flips: [{ same: false }] } }), 'hold');
  assert.match(headingOf({ say: 'ask', answers: none }), /^Acceptable as it stands/);
  assert.match(headingOf({ say: 'change', answers: none }), /^Not good enough as it stands/);
  assert.match(headingOf({ say: 'no', answers: works }), /one change to it works for both sides/);
  assert.doesNotMatch(headingOf({ say: 'no', answers: none }), /nothing close/);
});

// ---- 5. labels that do not flip on noise: the rule, not the label
const near = (x, cuts, half) => cuts.some((c) => Math.abs(x - c) <= half);
test('borderline rule: a team is borderline exactly when a cut lies within two standard errors of its title chance (label and mode)', () => {
  for (const [key, n] of [['sf-tep', 12], ['oneqb', 10]]) {
    const c = openLeague(key, { me: 1, params }), D = c.D;
    for (const t of D.L.teams) {
      const b = borderOf(D, t.rosterId), p = D.profile(t.rosterId), half = NOISE_K * p.titleNoise * n, times = p.title * n;
      const modeRule = times >= MODE_CUTS.contend ? 'contend' : times <= MODE_CUTS.build ? 'build' : 'middle';
      assert.equal(modeRule, p.mode, `${key} ${t.rosterId}: the prototype's mode cuts are the desk's`);
      assert.equal(b.mode.borderline, near(times, [MODE_CUTS.contend, MODE_CUTS.build], half), `${key} ${t.rosterId} mode`);
      if (b.label.borderline) assert.ok(near(times, [CUTS.strong, CUTS.contend, CUTS.vulnerable, CUTS.rebuild], half + 1e-9), `${key} ${t.rosterId} label`);
      if (!near(times, [CUTS.strong, CUTS.contend, CUTS.vulnerable, CUTS.rebuild], half)) assert.equal(b.label.borderline, false, `${key} ${t.rosterId}`);
      if (b.label.borderline) assert.match(b.label.text, /^On the border between ".+" and ".+": the title chance/);
    }
  }
  // the rule on a synthetic desk: exactly at the strong-contender cut, and far from every cut
  const c = openLeague('sf-tep', { me: 9, params }), D = c.D, n = D.L.teams.length, at = (title) => ({ ...D, profile: (x) => (x === 9 ? { ...D.profile(x), title, titleNoise: 0.005 } : D.profile(x)) });
  assert.equal(borderOf(at(CUTS.strong / n), 9).label.borderline, true); assert.deepEqual(borderOf(at(CUTS.strong / n), 9).label.between.sort(), ['contender', 'strong contender']);
  assert.equal(borderOf(at(3.2 / n), 9).label.borderline, false); assert.equal(borderOf(at(MODE_CUTS.build / n), 9).mode.borderline, true);
});
test('advice that depends on a borderline mode says so, with the answer under the other mode', async () => {
  const { ctx, o } = await movesOf('sf-tep', 8);
  assert.ok(ctx.dir.border.mode.borderline, 'sf-tep 8 sits on the build / in-between line (0.50 times)');
  const x = o.items[0], a = x.answers; assert.ok(a.modeBorder && ['build', 'middle', 'contend'].includes(a.modeBorder.other));
  assert.ok(a.couldChange.some((l) => /border between/.test(l) && /This answer uses/.test(l)));
  const chosen = openLeague('sf-tep', { me: 8, params, scenario: 'build' }); assert.equal(chosen.dir.border.mode.borderline, false, 'a mode the owner chose is not borderline');
});

// ---- 6. next-year figures labelled
test('next year: when the desk counts 60% of a gain, both figures are shown and labelled; otherwise one figure', async () => {
  let both = 0;
  for (const [key, me] of [['sf-tep', 4], ['sf-tep', 10], ['sf-tep', 1]]) {
    const { o } = await movesOf(key, me);
    for (const x of o.items) {
      const full = x.numbers.nextYear, counted = x.numbers.nextYearCounted, line = x.answers.why.find((w) => w.startsWith('Next year:'));
      if (full > 0) { assert.ok(Math.abs(counted - 0.6 * full) < 1e-6); if (full > 2) { assert.match(line, /in full, of which your desk counts/); both++; } } else { assert.equal(counted, full); assert.doesNotMatch(line, /in full/); }
      assert.equal(x.evaluation.columns.accept.later, counted); assert.equal(x.evaluation.columns.accept.nextYear, full);
    }
  }
  assert.ok(both > 0, 'a positive next-year gain was checked');
});

// ---- 7. cost beyond one year
test('a card that trades picks for players states the second year from the engine\'s 24-month figures', async () => {
  const { ctx, o } = await movesOf('sf-tep', 1), x = o.items.find((i) => i.give.some((g) => /round/.test(g)) && i.get.some((g) => !/round/.test(g)));
  assert.ok(x, 'sf-tep 1 buys players with picks'); const sd = sidesOf(x.trade).get(1), D = ctx.D, r = (l) => l.reduce((s, a) => s + D.worth(a).engine.longTerm.price24, 0) / l.reduce((s, a) => s + D.worth(a).engine.longTerm.price12, 0);
  const b = beyondYear(ctx, x.trade); assert.ok(b.picksOut);
  assert.ok(Math.abs(b.picks - r(sd.gives.filter(isPick))) < 1e-9 && Math.abs(b.players - r(sd.gets.filter((a) => !isPick(a)))) < 1e-9);
  assert.ok(x.answers.givingUp.includes(b.text)); assert.match(b.text, /^Beyond next year: in the second year/);
});

// ---- 8. minor points
test('Moves cards name the partner\'s forced cuts; a hold is apart, "not a trade", and only with its own reason', async () => {
  const { o } = await movesOf('sf-tep', 4), x = o.items.find((i) => i.partnerCuts.length);
  assert.ok(x, 'a trade that forces the partner to cut'); assert.ok(x.answers.theyAgree.some((l) => l.includes(x.partnerCuts[0].name)));
  for (const [key, me] of [['sf-tep', 3], ['oneqb', 6], ['sf-tep', 1]]) {
    const { o: m } = await movesOf(key, me);
    assert.ok(m.items.every((i) => i.type === 'trade'));
    if (m.hold) { assert.equal(m.hold.notTrade, true); assert.match(m.hold.title, /^Not a trade: /); assert.ok(m.hold.tried > 0); assert.match(m.hold.answers.why[0], /found and checked; none passes both desks/); }
  }
  assert.ok((await movesOf('sf-tep', 3)).o.hold, 'sf-tep 3 has a hold with its own reason');
});
test('cardTable on a trade that is not on the screen reconciles too (cuts and pickups count in the next-year column)', async () => {
  const { ctx, o } = await movesOf('sf-tep', 4);
  for (const x of o.pool.slice(0, 8)) { const t = cardTable(ctx, x.trade), e = ctx.D.evaluate(x.trade)[ctx.me]; assert.ok(Math.abs(t.total.effect - e.longTerm.price12) < 1e-6); }
});

// ---- 9. who moves first (lead's check after the repair)
// A trade the partner would only make if they proposed it themselves (their desk, answering it as an offer, does not take it) must not be worded as "Propose to ...".
const ALL_TEAMS = [...Array.from({ length: 12 }, (_, i) => ['sf-tep', i + 1]), ...Array.from({ length: 10 }, (_, i) => ['oneqb', i + 1])];
test('who moves first: a card never tells you to propose a trade the partner would turn down as an offer; your own proposals come first', async () => {
  let theirs = 0, yours = 0;
  for (const [key, me] of ALL_TEAMS) {
    const { o } = await movesOf(key, me);
    let seenTheirs = false;
    for (const x of o.items) {
      assert.ok(x.firstMove === 'theirs' || x.firstMove === 'yours', 'every card says who moves first');
      assert.equal(x.firstMove, x.accept.via === 'they propose' ? 'theirs' : 'yours');
      if (x.firstMove === 'theirs') {
        theirs++; seenTheirs = true;
        assert.doesNotMatch(x.answers.do, /^Propose to /, `${key} ${me} -> ${x.partner}: told to propose what the partner would not take as an offer`);
        assert.match(x.answers.do, /^Do not count on a yes if you send this yourself/); assert.match(x.answers.theyAgree[0], /^Only if the offer comes from them/);
      } else {
        yours++; assert.ok(!seenTheirs, `${key} ${me}: a trade you can propose is listed after one only they can offer`);
        if (!x.counter) assert.match(x.answers.do, /^Propose to /);
      }
    }
  }
  assert.ok(theirs > 0 && yours > 0, 'both kinds were checked');
});
test('every shown trade says what happens beyond next year, also player for player', async () => {
  let plain = 0;
  for (const [key, me] of ALL_TEAMS) {
    const { ctx, o } = await movesOf(key, me);
    for (const x of o.items) {
      const b = beyondYear(ctx, x.trade); assert.ok(b && /^Beyond next year: in the second year/.test(b.text), `${key} ${me} -> ${x.partner}: no beyond-a-year sentence`);
      if (b.picks !== undefined) assert.equal(/keeps growing/.test(b.text), b.picks > b.players, `${key} ${me}: ${b.text}`);
      assert.ok(x.answers.givingUp.includes(b.text));
      if (!('picksOut' in b)) {
        plain++; const sd = sidesOf(x.trade).get(me), D = ctx.D, r = (l) => l.reduce((s, a) => s + D.worth(a).engine.longTerm.price24, 0) / l.reduce((s, a) => s + D.worth(a).engine.longTerm.price12, 0);
        assert.ok(Math.abs(b.out - r(sd.gives)) < 1e-9 && Math.abs(b.in - r(sd.gets)) < 1e-9, 'the two ratios are the engine\'s 24-month over 12-month figures');
        assert.match(b.text, b.in - b.out > 0.02 ? /looks better after the first year/ : b.out - b.in > 0.02 ? /looks worse after the first year/ : /changes little/);
      }
    }
  }
  assert.ok(plain > 0, 'a trade without the picks-against-players shape was checked');
});
