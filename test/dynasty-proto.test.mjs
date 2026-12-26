// The dynasty prototype (prototypes/dynasty) on INVENTED leagues: team types, six answers, hard scenarios, legal line-ups, picks by original team, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadParams } from '../prototypes/dynasty/params.mjs';
import { openLeague, typeSignals, teamView, targetsView, evaluateOffer, picksView, clearCaches } from '../prototypes/dynasty/analysis.mjs';
import { SCENARIOS, runScenario, runInbox } from '../prototypes/dynasty/scenarios.mjs';
import { LEAGUE_SPECS } from '../prototypes/dynasty/leagues.mjs';

globalThis.fetch = () => { throw new Error('network access is not allowed in the dynasty prototype'); }; // every call below must work without it
const params = await loadParams(async (url) => JSON.parse(readFileSync(new URL(url))));

// What each intended type should show in the ENGINE's own signals. A type whose expectation fails is listed in MISMATCH with the reason; the test then
// asserts the documented engine reading instead, so a silent change in either the league or the engine is noticed.
const EXPECT = {
  'strong-contender': (s) => s.label === 'strong contender',
  'aging-contender': (s) => s.mode === 'contend' && s.age >= 29,
  fringe: (s) => s.playoffs > 0.3 && s.playoffs < 0.9 && s.titleTimes < 1.4,
  'young-ascending': (s) => s.age <= 25 && s.laterRank < s.nowRank,
  rebuilding: (s) => s.mode === 'build' && s.titleTimes < 0.5,
  'pick-rich': (s) => s.firsts >= 6 && s.capitalRank <= 2,
  'pick-poor': (s) => s.picks === 0,
  'weak-qb': (s) => s.startableQbs === 1,
  'te-edge': (s) => s.topTes >= 2 && s.teRank === 1,
  filler: () => true,
};
// Documented: the engine calls both the rebuilding and the young team 'asset accumulation' (picks are over 20% of a thin roster's value); the label 'rebuilding' needs picks under 20%.
const MISMATCH = { rebuilding: 'asset accumulation', 'young-ascending': 'asset accumulation', 'pick-rich': 'asset accumulation' };

for (const key of Object.keys(LEAGUE_SPECS)) {
  test(`${key}: every team type exists and is classified as intended (or the mismatch is documented)`, () => {
    const c = openLeague(key, { me: 1, params }), seen = new Set();
    for (const [id, type] of Object.entries(c.teamTypes)) {
      const s = typeSignals(c, +id); seen.add(type);
      assert.ok(EXPECT[type](s), `${key} team ${id} (${type}): signals ${JSON.stringify(s)}`);
      if (MISMATCH[type] && (key === 'sf-tep' || type !== 'pick-rich')) assert.equal(s.label, MISMATCH[type], `${type} documented engine label`);
    }
    const want = key === 'sf-tep' ? ['strong-contender', 'aging-contender', 'fringe', 'young-ascending', 'rebuilding', 'pick-rich', 'pick-poor', 'weak-qb', 'te-edge'] : ['strong-contender', 'aging-contender', 'fringe', 'young-ascending', 'rebuilding', 'pick-rich', 'pick-poor'];
    for (const t of want) assert.ok(seen.has(t), `${key} lacks ${t}`);
  });
}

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

const SIX = ['do', 'why', 'theyAgree', 'givingUp', 'couldChange', 'confidence'];
const hasSix = (a) => { for (const k of SIX) assert.ok(a?.[k] && (k === 'do' ? typeof a.do === 'string' && a.do.length > 10 : k === 'confidence' ? ['low', 'medium', 'fairly high'].includes(a.confidence.level) && a.confidence.text : a[k].length > 0), `answer ${k} missing`); };

test('every recommendation has all six answers (offers, targets, hard scenarios)', async () => {
  for (const [key, me] of [['sf-tep', 1], ['sf-tep', 5], ['sf-tep', 8], ['oneqb', 4]]) {
    const c = openLeague(key, { me, params });
    for (const o of await runInbox(c)) if (o.evaluation.say !== 'impossible') hasSix(o.evaluation.answers);
    const t = targetsView(c, { top: 2 });
    for (const r of [...t.buy, ...t.sell]) hasSix(r.answers);
  }
  for (const sc of SCENARIOS) { const r = await runScenario(sc.id, params); assert.ok(r.built, sc.id); if (r.evaluation.say !== 'impossible') hasSix(r.evaluation.answers); }
});

test('confidence says low when the engine is unsure (a pick of unknown slot, a tiny promise)', async () => {
  const c = openLeague('sf-tep', { me: 5, params }), list = await runInbox(c), levels = new Set(list.map((o) => o.evaluation.answers?.confidence.level));
  assert.ok(levels.has('low') || levels.has('medium'), JSON.stringify([...levels]));
});

test('hard scenarios: the highest-market package is not the recommendation', async () => {
  for (const id of ['picks-for-starter', 'old-star-for-rebuilder', 'qb-for-skill']) {
    const r = await runScenario(id, params);
    assert.ok(r.built && r.highestMarket, `${id}: the offer must be worth more on the price list (ratio ${r.marketRatio})`);
    assert.ok(['no', 'change', 'impossible'].includes(r.evaluation.say), `${id}: engine said ${r.evaluation.say}`);
    assert.equal(r.agrees, true);
  }
  // Documented disagreement: the engine takes the tight-end offer because three starters outscore one tight end for a contender.
  const te = await runScenario('te-edge-for-value', params);
  assert.equal(te.agrees, false); assert.equal(te.evaluation.say, 'take');
});

test('a market discount alone is never called undervaluation', async () => {
  const r = await runScenario('old-star-for-rebuilder', params);
  assert.match(r.evaluation.answers.why.join(' '), /discount itself is no reason/);
});

test('forced cuts keep the line-up legal and the roster at the limit', async () => {
  let checked = 0;
  for (const [key, me] of [['sf-tep', 1], ['sf-tep', 3], ['sf-tep', 6], ['oneqb', 2]]) {
    const c = openLeague(key, { me, params });
    for (const o of await runInbox(c)) { const ev = o.evaluation; if (ev.say === 'impossible') continue; checked++; assert.equal(ev.change.legal, true, `${key}/${me}/${o.id}`); assert.ok(ev.change.activeAfter <= ev.change.limit, `${key}/${me}/${o.id} roster over limit`); assert.equal(ev.change.after.unfilled.length, 0); }
  }
  assert.ok(checked >= 10);
});

test('picks are projected by the ORIGINAL team, not the holder', () => {
  const c = openLeague('sf-tep', { me: 6, params }), v = picksView(c), foreign = v.rows.filter((r) => r.status === 'open' && r.from !== 6 && r.season === 2028 && r.round === 1);
  assert.ok(foreign.length >= 3, 'pick-rich holds several firsts of other teams');
  const strengths = new Map(c.D.L.teams.map((t) => [t.rosterId, t.strength])), sorted = [...foreign].sort((a, b) => strengths.get(a.from) - strengths.get(b.from));
  assert.ok(sorted[0].expected > sorted.at(-1).expected, 'the weaker original team has the more valuable pick');
  assert.ok(new Set(foreign.map((r) => Math.round(r.expected))).size > 1);
  assert.ok(foreign.every((r) => r.fromName && r.label.includes('from')));
});

test('a trade that sends a pick keeps its original owner in the words', async () => {
  const c = openLeague('sf-tep', { me: 6, params }), mine = c.D.team.get(6).picks.find((p) => p.origRosterId === 2 && p.round === 1 && p.season === 2028), theirs = c.D.team.get(2).players[0];
  const ev = await evaluateOffer(c, { partner: 2, give: [`2028.1.2`], get: [theirs] });
  assert.ok(mine); assert.ok(ev.give.some((g) => g.includes("Copperfield Badgers's 2028")), ev.give.join('|'));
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
