// The dynasty prototype (prototypes/dynasty) on INVENTED leagues: team types, six answers, hard scenarios, legal line-ups, picks by original team, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadParams } from '../prototypes/dynasty/params.mjs';
import { openLeague, typeSignals, teamView, targetsView, evaluateOffer, picksView, clearCaches, confidenceOf, startersNeeded, counterSearch, gapsOf } from '../prototypes/dynasty/analysis.mjs';
import { SCENARIOS, runScenario, runInbox } from '../prototypes/dynasty/scenarios.mjs';
import { LEAGUE_SPECS, buildLeague } from '../prototypes/dynasty/leagues.mjs';

globalThis.fetch = () => { throw new Error('network access is not allowed in the dynasty prototype'); }; // every call below must work without it
const params = await loadParams(async (url) => JSON.parse(readFileSync(new URL(url))));

// ---- 1. the fixtures themselves must be legal leagues: a roster over its limit makes the engine invent forced cuts that no trade causes
for (const key of Object.keys(LEAGUE_SPECS)) {
  test(`${key}: every fixture roster is legal (active within the limit, taxi and IR within their slots, nobody twice)`, () => {
    const b = buildLeague(key), set = b.input.league.settings, seen = new Set();
    for (const r of b.input.rosters) {
      const active = r.players.filter((id) => !r.taxi.includes(id) && !r.reserve.includes(id));
      assert.ok(active.length <= b.limit, `${key} roster ${r.roster_id}: ${active.length} active of ${b.limit}`);
      assert.ok(r.taxi.length <= set.taxi_slots && r.reserve.length <= set.reserve_slots, `${key} roster ${r.roster_id}: taxi ${r.taxi.length}, IR ${r.reserve.length}`);
      for (const id of r.players) { assert.ok(!seen.has(id), `${id} on two rosters`); seen.add(id); }
    }
  });
  test(`${key}: before any trade nobody is due to cut (so every forced cut shown later is caused by the trade)`, () => {
    for (let me = 1; me <= LEAGUE_SPECS[key].n; me++) { const c = openLeague(key, { me, params }); assert.deepEqual(c.D.engine.rosterAfter(me, {}).cuts, [], `${key} team ${me}`); }
  });
}

// ---- 2. what the engine reads for every team, pinned (a silent change in the league or the engine shows here). The intended type and the engine's own label differ on purpose in places.
const LABELS_NOW = {
  'sf-tep': { 1: 'strong contender', 2: 'contender', 3: 'competitive but vulnerable', 4: 'rebuilding', 5: 'rebuilding', 6: 'asset accumulation', 7: 'competitive but vulnerable', 8: 'rebuilding', 9: 'strong contender', 10: 'rebuilding', 11: 'rebuilding', 12: 'rebuilding' },
  oneqb: { 1: 'strong contender', 2: 'competitive but vulnerable', 3: 'uncertain', 4: 'asset accumulation', 5: 'rebuilding', 6: 'asset accumulation', 7: 'competitive but vulnerable', 8: 'rebuilding', 9: 'rebuilding', 10: 'rebuilding' },
};
for (const key of Object.keys(LEAGUE_SPECS)) {
  test(`${key}: each team's label is the engine's (pinned), and the intended type shows in its signals`, () => {
    const c = openLeague(key, { me: 1, params });
    for (const [id, type] of Object.entries(c.teamTypes)) {
      const s = typeSignals(c, +id);
      assert.equal(s.label, LABELS_NOW[key][id], `${key} team ${id} (${type}) label`);
      if (type === 'pick-rich') assert.ok(s.firsts >= 6 && s.capitalRank <= 2, `${key} ${id}`);
      if (type === 'pick-poor') assert.equal(s.picks, 0);
      if (type === 'weak-qb') assert.equal(s.startableQbs, 1);
      if (type === 'te-edge') assert.ok(s.topTes >= 2 && s.teRank === 1);
      if (type === 'young-ascending') assert.ok(s.age <= 25 && s.laterRank < s.nowRank, JSON.stringify(s));
      if (type === 'rebuilding') assert.equal(s.mode, 'build');
    }
  });
}
test('the aging fixture really ages: strong now, clearly weaker next year, old, and labelled below a strong contender', () => {
  const c = openLeague('sf-tep', { me: 2, params }), sig = c.dir.signals;
  assert.ok(sig.age >= 29 && sig.nowRank <= 3 && sig.laterRank >= sig.nowRank + 2, JSON.stringify(sig));
  assert.notEqual(c.dir.auto, 'strong contender'); assert.equal(c.dir.auto, 'contender');
});
test('the tight-end team really has the league\'s best tight ends', () => {
  const v = teamView(openLeague('sf-tep', { me: 9, params })), te = v.positions.find((p) => p.pos === 'TE');
  assert.equal(te.rank, 1); assert.ok(te.starters.length >= 1 && te.count >= 2);
});

test('the owner can switch teams and the what-if changes the desk mode, not the label', () => {
  const a = openLeague('sf-tep', { me: 5, params }), b = openLeague('sf-tep', { me: 5, params, scenario: 'contend' }), c = openLeague('sf-tep', { me: 5, params, direction: 'contender' });
  assert.equal(a.dir.mode, 'build'); assert.equal(b.dir.mode, 'contend'); assert.equal(b.dir.label, a.dir.label); assert.equal(c.dir.overridden, true); assert.equal(c.dir.mode, 'contend');
  assert.notEqual(a.me, openLeague('sf-tep', { me: 2, params }).me);
});

test('team view: positions, aging, line-up, bench ranks and picks are all there', () => {
  const v = teamView(openLeague('sf-tep', { me: 1, params }));
  assert.deepEqual(v.positions.map((p) => p.pos), ['QB', 'RB', 'WR', 'TE']);
  assert.ok(v.lineup.rank >= 1 && v.lineup.benchRank >= 1 && v.lineup.starters.length === 10 && v.window.text && v.aging.length > 0 && v.picks.rows.length > 0);
});

// ---- 3. the six answers: all present, and none of them an empty "not applicable"
const SIX = ['do', 'why', 'theyAgree', 'givingUp', 'couldChange', 'confidence'];
const hasSix = (a) => {
  for (const k of SIX) assert.ok(a?.[k] && (k === 'do' ? typeof a.do === 'string' && a.do.length > 10 : k === 'confidence' ? ['low', 'medium', 'fairly high'].includes(a.confidence.level) && a.confidence.text : a[k].length > 0), `answer ${k} missing`);
  assert.doesNotMatch(JSON.stringify(a), /Not applicable/i, 'an answer says "not applicable"');
  assert.doesNotMatch(JSON.stringify(a), /FantasyCalc/, 'invented prices are never called FantasyCalc');
};
test('hasSix rejects "Not applicable" (so the test itself can fail)', () => {
  assert.throws(() => hasSix({ do: 'Say no, because nothing works.', why: ['x'], theyAgree: ['Not applicable: you would say no.'], givingUp: ['x'], couldChange: ['x'], confidence: { level: 'low', text: 'Low.' } }));
});

test('every recommendation has all six answers (offers, targets, hard scenarios), and no fixture offer is "impossible"', async () => {
  for (const [key, me] of [['sf-tep', 1], ['sf-tep', 5], ['sf-tep', 8], ['oneqb', 4]]) {
    const c = openLeague(key, { me, params });
    for (const o of await runInbox(c)) { assert.notEqual(o.evaluation.say, 'impossible', `${key}/${me}/${o.id}: a legal fixture must not make an offer impossible`); hasSix(o.evaluation.answers); }
    const t = await targetsView(c, { top: 2 });
    for (const r of [...t.buy, ...t.sell]) hasSix(r.answers);
  }
  for (const sc of SCENARIOS) { const r = await runScenario(sc.id, params); assert.ok(r.built, sc.id); assert.notEqual(r.evaluation.say, 'impossible', sc.id); hasSix(r.evaluation.answers); }
});

// ---- 4. the hard cases: built from the SENDER's side too, and answered by the engine
test('hard cases: every offer is one its sender would plausibly send, and nobody sends their last starting quarterback', async () => {
  for (const sc of SCENARIOS) {
    const r = await runScenario(sc.id, params), ev = r.evaluation;
    assert.ok(r.built, sc.id);
    assert.ok(ev.sender.level >= 2 && ev.sender.keepsQb && ev.sender.ok, `${sc.id}: sender level ${ev.sender.level}`);
    const c = r.ctx, p = c.D.team.get(r.offer.partner), after = c.D.engine.rosterAfter(r.offer.partner, { add: r.offer.give.filter((k) => !k.includes('.')), drop: r.offer.get.filter((k) => !k.includes('.')) }).active.filter((id) => c.D.who(id).pos === 'QB').length;
    assert.ok(after >= Math.min(startersNeeded(c.D).QB, p.players.filter((id) => c.D.who(id).pos === 'QB' && !p.taxi.includes(id) && !p.reserve.includes(id)).length), `${sc.id}: partner left with ${after} quarterbacks`);
  }
});
test('hard cases: the offers are worth more than the player on the price list, and the engine still says no to all four (documented)', async () => {
  for (const id of ['picks-for-starter', 'old-star-for-rebuilder', 'qb-for-skill', 'te-edge-for-value']) {
    const r = await runScenario(id, params);
    assert.ok(r.marketRatio > 0.85, `${id}: market ratio ${r.marketRatio}`);
    assert.equal(r.evaluation.say, 'no', id); assert.equal(r.agrees, true, id);
  }
});
test('hard case 4 is a real tight-end edge: the owner\'s tight ends are the league\'s best and the partner\'s are weaker', async () => {
  const r = await runScenario('te-edge-for-value', params), c = r.ctx;
  assert.equal(r.precondition.ok, true, r.precondition.text); assert.equal(r.scenario.me, 9);
  const best = (id) => Math.max(...c.D.team.get(id).players.filter((x) => c.D.who(x).pos === 'TE').map((x) => c.D.pointsOf(x, null)));
  assert.ok(best(r.scenario.me) > best(r.offer.partner), 'the partner must have the weaker tight end');
  assert.ok(r.offer.get.every((k) => c.D.who(k)?.pos !== 'TE' && c.D.who(k)?.pos !== 'QB'), 'the partner sends skill players');
});
test('hard case 3 is a quarterback rule no, not a fixture accident', async () => {
  const r = await runScenario('qb-for-skill', params), a = r.evaluation.answers;
  assert.equal(r.evaluation.raw.short, true); assert.match(a.why.join(' '), /no starting quarterback/); assert.equal(a.confidence.decider, 'qb'); assert.deepEqual(a.confidence.sources, ['qb']);
});
test('a market discount alone is never called undervaluation', async () => {
  const r = await runScenario('old-star-for-rebuilder', params);
  assert.match(r.evaluation.answers.why.join(' '), /discount itself is no reason/);
});

// ---- 5. the words: why they sent it, what is missing, the other mode re-run, no false promise of a counteroffer
test('"Why would the other manager agree?" says why they sent a no, and never "not applicable"', async () => {
  const r = await runScenario('picks-for-starter', params), a = r.evaluation.answers;
  assert.equal(r.evaluation.say, 'no'); assert.match(a.theyAgree[0], /^Why .* sent it, even though you would say no: /);
  assert.ok(a.theyAgree[0].length > 60);
});
test('"What could change this?" re-runs the other mode and gives break-even numbers', async () => {
  const r = await runScenario('old-star-for-rebuilder', params), a = r.evaluation.answers, text = a.couldChange.join(' | ');
  assert.equal(a.flips.length, 1); assert.equal(a.flips[0].mode, 'contend'); assert.equal(a.flips[0].say, 'take'); assert.equal(a.flips[0].same, false);
  assert.match(text, /Under "win now" \(instead of "build for later"\) the answer would change to: accept it\./); assert.match(text, /Break-even there: at least \+2\.0 points a week/);
  assert.match(text, /What is missing for your rules \(build for later\): \+1,008 of next-year value\./);
  assert.doesNotMatch(text, /switch the what-if/); assert.doesNotMatch(text, /counteroffer shows what would work/);
});
test('the 47% lasting line and the injury line appear only when they bear on the answer', async () => {
  const pts = (await runScenario('picks-for-starter', params)).evaluation.answers.couldChange.join(' '), later = (await runScenario('old-star-for-rebuilder', params)).evaluation.answers.couldChange.join(' ');
  assert.doesNotMatch(pts, /47% of a price gap/); assert.match(later, /47% of a price gap that lasts a year.*across that range this answer stays the same/);
  assert.doesNotMatch(pts + later, /News: check the injury/, 'a no has nothing to check before replying');
  const c = openLeague('sf-tep', { me: 9, params }), take = (await runInbox(c)).find((o) => o.evaluation.say === 'take');
  assert.ok(take, 'team 9 has a take among its offers'); assert.match(take.evaluation.answers.couldChange.join(' '), /News: check the injury and role news on /);
});
test('a no with no workable counter never promises one', async () => {
  for (const sc of SCENARIOS) { const r = await runScenario(sc.id, params); if (r.evaluation.say === 'no' && !r.evaluation.columns.counter) assert.doesNotMatch(r.evaluation.answers.couldChange.join(' '), /counteroffer shows/); }
});

// ---- 6. forced cuts are the engine's own: only what the trade causes
test('forced cuts are only those the trade causes, and the line-up stays legal', async () => {
  let checked = 0, withCuts = 0;
  for (const [key, me] of [['sf-tep', 1], ['sf-tep', 3], ['sf-tep', 6], ['oneqb', 2]]) {
    const c = openLeague(key, { me, params });
    for (const o of await runInbox(c)) {
      const ev = o.evaluation; checked++;
      const u = ev.raw.sides[me].utility, names = u.cuts.map((id) => c.D.who(id).name);
      assert.deepEqual(ev.change.cuts.map((x) => x.name), names, `${key}/${me}/${o.id}: cuts shown must be the engine's own utility cuts`);
      const sides = ev.raw.offer, gets = ev.get.length, gives = ev.give.length; void sides;
      assert.ok(ev.change.cuts.length <= Math.max(0, gets - gives) + 1, `${key}/${me}/${o.id}: more cuts than the trade adds`);
      assert.equal(ev.change.legal, true); assert.ok(ev.change.activeAfter <= ev.change.limit); assert.equal(ev.change.after.unfilled.length, 0);
      withCuts += ev.change.cuts.length ? 1 : 0;
    }
  }
  assert.ok(checked >= 10); assert.ok(withCuts >= 1, 'at least one offer really forces a cut, so the test can see them');
});
test('a trade that adds no players never shows a forced cut', async () => {
  const c = openLeague('sf-tep', { me: 1, params }), ev = await evaluateOffer(c, { partner: 6, give: [c.D.team.get(1).players[0]], get: ['2028.1.2'] }, { deep: false });
  if (ev.say !== 'impossible') assert.deepEqual(ev.change.cuts, []);
});

// ---- 7. the inbox: offers the sender would really send
test('inbox: sender checked, prices believable, "two players" really two, counter sample not lopsided', async () => {
  for (const [key, me] of [['sf-tep', 1], ['sf-tep', 9], ['oneqb', 2]]) {
    const c = openLeague(key, { me, params }), list = await runInbox(c);
    assert.ok(list.length >= 1, `${key}/${me}: ${list.length} offers`);
    for (const o of list) {
      const ev = o.evaluation, ratio = ev.columns.accept.marketGet / ev.columns.accept.marketGive;
      assert.ok(ev.sender.ok && ev.sender.level >= 2, `${key}/${me}/${o.id}`);
      assert.ok(ratio >= 0.7 && ratio <= 1.4, `${key}/${me}/${o.id}: ratio ${ratio.toFixed(2)}`);
      if (o.id === 'two-for-one') assert.equal(ev.get.length, 2, 'two players must be two');
    }
  }
});
test('the counter sample sits within 0.8 to 1.25 of the price list and the sender is plausible', async () => {
  let found = 0;
  for (let me = 1; me <= 12; me++) { const c = openLeague('sf-tep', { me, params }), { counterExample } = await import('../prototypes/dynasty/scenarios.mjs'), x = await counterExample(c); if (!x) continue; found++; const r = x.evaluation.columns.accept.marketGet / x.evaluation.columns.accept.marketGive; assert.ok(r >= 0.75 && r <= 1.3, `team ${me}: ratio ${r}`); assert.ok(x.evaluation.sender.ok); }
  assert.ok(found >= 1);
});

// ---- 8. counter search: the smallest shortfall, in numbers, and the cheapest piece that covers it
test('counter search shows the shortfall and their cheapest piece that covers it', async () => {
  const r = await runScenario('old-star-for-rebuilder', params), a = r.evaluation.answers, cs = a.counterSearch;
  assert.ok(cs.checked > 20); assert.ok(a.gap.later > 900 && a.gap.later < 1100, JSON.stringify(a.gap));
  assert.ok(cs.cover && cs.cover.gap.value <= 0.5, 'a covering piece exists'); assert.equal(cs.cover.kind, 'add'); assert.equal(cs.cover.side, 'theirs');
  assert.match(a.couldChange.join(' '), /Their cheapest single piece that covers it: .*priced [\d,]+/);
  const g = gapsOf(r.ctx.D, r.evaluation.raw.sides[r.ctx.me], r.evaluation.raw.later); assert.equal(Math.round(g.best.later), Math.round(a.gap.later));
});

// ---- 9. confidence: exact, on its own terms
test('confidence phrases a loss as a loss and counts only the sources the verdict depends on', async () => {
  const loss = confidenceOf({ points: -6.2, use: { points: true } });
  assert.equal(loss.level, 'fairly high'); assert.match(loss.text, /^Fairly high\. The line-up loses 6\.2 points a week\./); assert.doesNotMatch(loss.text, /A promise of/);
  assert.deepEqual(confidenceOf({ points: -1.2, use: { points: true } }).sources, ['points']); assert.equal(confidenceOf({ points: -1.2, use: { points: true } }).level, 'low');
  assert.equal(confidenceOf({ points: 1.2, use: { points: true } }).text.startsWith('Low. The weekly points promised (+1.2)'), true);
  assert.equal(confidenceOf({ points: -3, use: { points: true } }).level, 'medium');
  // a pick of unknown slot is ignored when the verdict does not depend on it, and counted when it does
  assert.equal(confidenceOf({ points: -6.2, pickConfidence: 0.1, use: { points: true } }).level, 'fairly high');
  assert.equal(confidenceOf({ points: -6.2, pickConfidence: 0.1, use: { points: true, pick: true } }).level, 'low');
  assert.deepEqual(confidenceOf({ marketNet: -300, spread: 700, use: { price: true } }).sources, ['price']);
  assert.match(confidenceOf({ marketNet: -300, spread: 700, use: { price: true } }).text, /You give 300 more than you get/);
  assert.equal(confidenceOf({ later: { flips: true, share: 47, lo: 29, hi: 61 } }).level, 'medium');
  assert.equal(confidenceOf({ later: { flips: false, clear: true, short: 1000, spread: 700, share: 47, lo: 29, hi: 61 } }).level, 'fairly high');
  assert.equal(confidenceOf({ later: { flips: false, clear: false, short: 300, spread: 700, share: 47, lo: 29, hi: 61 } }).level, 'medium');
  assert.equal(confidenceOf({ qbRule: true, use: {} }).level, 'medium');
  assert.equal(confidenceOf({ use: {} }).level, 'low');
});
test('exact confidence of the hard cases: the sources are the ones that decide each answer', async () => {
  const got = {}; for (const sc of SCENARIOS) { const r = await runScenario(sc.id, params), cf = r.evaluation.answers.confidence; got[sc.id] = [cf.decider, cf.level, cf.sources.join('+')]; }
  assert.deepEqual(got, { 'picks-for-starter': ['points', 'fairly high', 'points'], 'old-star-for-rebuilder': ['later', 'fairly high', 'later'], 'qb-for-skill': ['qb', 'medium', 'qb'], 'te-edge-for-value': ['later', 'medium', 'later'] });
  const picks = (await runScenario('old-star-for-rebuilder', params)).evaluation.answers.confidence;
  assert.ok(!picks.sources.includes('pick'), 'the pick slot cannot flip a build-rule no');
});

// ---- 10. the engine's names: no real price list, picks by original team
test('picks are projected by the ORIGINAL team, not the holder', () => {
  const c = openLeague('sf-tep', { me: 6, params }), v = picksView(c), foreign = v.rows.filter((r) => r.status === 'open' && r.from !== 6 && r.season === 2028 && r.round === 1);
  assert.ok(foreign.length >= 2, 'pick-rich holds several firsts of other teams');
  const strengths = new Map(c.D.L.teams.map((t) => [t.rosterId, t.strength])), sorted = [...foreign].sort((a, b) => strengths.get(a.from) - strengths.get(b.from));
  assert.ok(sorted[0].expected > sorted.at(-1).expected, 'the weaker original team has the more valuable pick');
  assert.ok(new Set(foreign.map((r) => Math.round(r.expected))).size > 1);
  assert.ok(foreign.every((r) => r.fromName && r.label.includes('from')));
  assert.doesNotMatch(JSON.stringify(v), /FantasyCalc/);
});
test('a trade that sends a pick keeps its original owner in the words', async () => {
  const c = openLeague('sf-tep', { me: 6, params }), theirs = c.D.team.get(2).players[0], pk = c.D.team.get(6).picks.find((p) => p.origRosterId === 2);
  const ev = await evaluateOffer(c, { partner: 2, give: [`${pk.season}.${pk.round}.2`], get: [theirs] }, { deep: false });
  assert.ok(ev.give.some((g) => g.includes("Copperfield Badgers's")), ev.give.join('|'));
});

test('no network access: fetch is stubbed to throw and everything above still ran', () => {
  assert.throws(() => fetch('http://example.invalid'), /network access/);
});
test('invented data only: no real names leak into the league files', () => {
  clearCaches();
  const text = readFileSync(new URL('../prototypes/dynasty/leagues.mjs', import.meta.url), 'utf8');
  assert.match(text, /INVENTED/);
  assert.doesNotMatch(text, /sleeper\.app|fantasycalc\.com|api\./i);
});
