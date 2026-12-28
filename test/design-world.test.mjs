// The invented world shared by the design prototypes: regenerated, recomputed and checked. Owner's rule: every displayed calculation must be reproducible.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { run } from '../prototypes/design-world/build.mjs';
import { FORMULAS } from '../prototypes/design-world/formulas.mjs';
import { SOURCE } from '../prototypes/design-world/source.mjs';
import { resolveRef, pointer } from '../prototypes/design-world/calc.mjs';
import { optimalLineup } from './shared/js/lineup.mjs';

const dir = new URL('../prototypes/design-world/', import.meta.url);
const FROZEN_SHA256 = '4c33ea175da7ead7102955f5af6ee2cf7a6b5a57b83d2af7def7f94009f97389';
const file = readFileSync(new URL('world.v2.json', dir), 'utf8'), world = JSON.parse(file);
const calcFile = JSON.parse(readFileSync(new URL('world.v2.calcs.json', dir), 'utf8'));
const byId = new Map(calcFile.calcs.map((c) => [c.id, c]));
const T = { timeout: 180000 };

test('world.v2.json has the frozen hash and fits in an inline prototype', () => {
  assert.equal(createHash('sha256').update(file).digest('hex'), FROZEN_SHA256);
  assert.ok(file.length < 150000, `${file.length} bytes`);
});

test('regenerating gives byte-identical files', T, async () => {
  const a = await run(), b = await run();
  assert.equal(a.text, file); assert.equal(b.text, file);
  assert.equal(a.calcDoc, readFileSync(new URL('world.v2.calcs.json', dir), 'utf8'));
});

test('every calc entry recomputes to its stored result', T, async () => {
  assert.ok(calcFile.calcs.length > 100);
  for (const c of calcFile.calcs) {
    assert.ok(FORMULAS[c.formula], `unknown formula ${c.formula}`);
    const again = JSON.parse(JSON.stringify(await FORMULAS[c.formula].run(JSON.parse(JSON.stringify(c.inputs)), {})));
    assert.deepEqual(again, c.result, `${c.id} ${c.formula}`);
    for (const [ptr, ref] of Object.entries(c.refs)) assert.deepEqual(pointer(c.inputs, ptr), resolveRef(ref, byId) , `${c.id} input ${ptr} ${ref}`);
  }
});

test('every tracked value equals its source or calc result, and no number is untracked', () => {
  const leaves = calcFile.leaves, covered = (ptr) => { for (let p = ptr; ; p = p.slice(0, p.lastIndexOf('/'))) { if (p in leaves) return true; if (p === '') return false; } };
  for (const [ptr, ref] of Object.entries(leaves)) assert.deepEqual(pointer(world, ptr), resolveRef(ref, byId), `${ptr} ${ref}`);
  const bad = [];
  const walk = (x, ptr) => {
    if (covered(ptr)) return;
    if (Array.isArray(x)) x.forEach((y, i) => walk(y, `${ptr}/${i}`));
    else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) walk(y, `${ptr}/${k.replace(/~/g, '~0').replace(/\//g, '~1')}`);
    else if (typeof x === 'number') bad.push(`${ptr}=${x}`);
    else if (typeof x === 'string' && /\s/.test(x) && /\d/.test(x)) bad.push(`${ptr}="${x}"`);
  };
  walk(world, '');
  assert.deepEqual(bad.slice(0, 10), []);
});

test('rosters are legal and standings add up', () => {
  for (const k of ['L1', 'L2', 'L3']) {
    const lg = SOURCE.leagues[k], seen = new Set(), size = lg.starters.length + lg.bench;
    for (const col of [0, 1]) assert.equal(lg.teams.reduce((s, t) => s + t.w[col], 0), lg.games[col] * lg.n / 2, `${k} wins column ${col}`);
    for (const t of lg.teams) {
      assert.equal(t.roster.length, size, `${k} ${t.name} roster size`);
      for (const id of t.roster) { assert.ok(!seen.has(id), `${id} twice`); seen.add(id); assert.ok(world.players[id], `${id} missing from the world`); }
      const l = optimalLineup(t.roster.map((id) => ({ id, pos: SOURCE.players[id].pos, pts: SOURCE.players[id].proj })), lg.starters, (p) => p.pts, { atLeast: 0.01 });
      assert.equal(l.starters.filter((s) => !s.player).length, 0, `${k} ${t.name} cannot fill its starters`);
    }
    assert.equal(world.leagues[k].teams.length, lg.n);
  }
  for (const k of ['L4', 'L5']) {
    const lg = SOURCE.leagues[k];
    assert.equal(lg.teams.reduce((s, t) => s + t.w, 0), lg.games[0] * lg.n / 2);
    assert.equal(new Set(lg.roster).size, lg.roster.length);
    const set = Object.values(lg.setLineup).flat(); assert.equal(new Set(set).size, set.length);
    for (const id of set) assert.ok(lg.roster.includes(id));
  }
});

test('the v1 errata are gone', () => {
  const t1 = world.demos.incomingTrades.t1, t2 = world.demos.incomingTrades.t2;
  assert.equal(t1.evaluation.say, 'no');
  assert.ok(t1.paperSwap.delta < -3 && t1.paperSwap.delta > -7, 'a plain swap loses points (v1 claimed +1.1)');
  assert.ok(t1.evaluation.accept.points < 0, 'the engine also loses points');
  assert.ok(t1.evaluation.accept.title < t1.evaluation.accept.titleBefore, 'title chance falls (v1 claimed +1.5)');
  assert.ok(t2.packages.A.grossIncoming > t2.packages.B.grossIncoming, 'A is the bigger package by gross incoming');
  assert.ok(t2.netMarketB > t2.netMarketA && t2.netMarketB > 0 && t2.netMarketA < 0, 'B is the better net market deal');
  assert.ok(!/\+1\.1 starting/.test(file));
  const l3 = world.demos.draftCapital.L3['offseason-quiet'] ?? world.demos.draftCapital.L3['draft-night'];
  assert.ok(l3.picks.every((p) => p.holder === 1));
  for (const lg of ['L1', 'L2', 'L3']) assert.ok(SOURCE.leagues[lg].teams.every((t) => t.roster.length === SOURCE.leagues[lg].starters.length + SOURCE.leagues[lg].bench), 'complete rival rosters');
  const rows = SOURCE.leagues.L3.tradedPicks; assert.ok(rows.every((r) => r[2] >= 1 && r[2] <= 10 && r[3] >= 1 && r[3] <= 10), 'no pick from a team of another league');
});

test('both clock states and all ten demonstrations carry data', () => {
  assert.ok(world.meta.clockStates['sunday-urgent'] && world.meta.clockStates['offseason-quiet']);
  const d = world.demos;
  for (const c of ['sunday-urgent', 'offseason-quiet']) assert.equal(d.home[c].length, 5, `home ${c}`);
  assert.deepEqual(Object.keys(d.assessments), ['clock', 'ref']);
  for (const k of ['L1', 'L2', 'L3']) assert.equal(Object.keys(world.assessments[k]).length, world.leagues[k].teams.length);
  const labels = new Set(Object.values(world.assessments).flatMap((l) => Object.values(l).map((a) => a.label)));
  assert.ok(labels.size >= 5, `${[...labels]}`);
  for (const k of ['L1', 'L2', 'L3']) assert.ok(d.quietDay[k].targets.buy.length > 0);
  assert.deepEqual(d.urgentSunday.order.order.sort(), ['L1-mills', 'L4-wren', 'L5-wren']);
  assert.ok(d.urgentSunday.decisions.L1.playChance > 0 && d.urgentSunday.decisions.L1.playChance < 1);
  const statuses = new Set(Object.values(d.draftCapital).flatMap((c) => Object.values(c).flatMap((x) => x.picks.map((p) => p.status))));
  for (const s of ['confirmed', 'configured', 'projected', 'unknown']) assert.ok(statuses.has(s), `slot status ${s}`);
  for (const p of d.draftCapital.L1['offseason-quiet'].picks) assert.ok('A' in p && 'B' in p && 'C' in p && 'D' in p && 'ceiling' in p && 'floor' in p && 'orig' in p);
  assert.ok(d.incomingTrades.t1 && d.incomingTrades.t2 && d.incomingTrades.t3);
  assert.ok(d.counteroffer.proposal && d.counteroffer.search);
  assert.ok(d.playerIntelligence.kessler.market > 0 && d.playerIntelligence.kessler.futureValue > 0 && d.playerIntelligence.kessler.valueForYou > 0);
  assert.ok(d.liveDraft.board.rows.length === SOURCE.prospects.length && d.liveDraft.board.ifGone.length === 3);
  assert.ok(d.scenarioComparison.plans.winNow && d.scenarioComparison.plans.build);
});

test('every recommendation answers the six questions', () => {
  const six = ['do', 'why', 'theyAgree', 'givingUp', 'couldChange', 'confidence'], d = world.demos;
  const recs = [d.incomingTrades.t1.answers, d.incomingTrades.t2.answers, d.incomingTrades.t3.answers, d.counteroffer.answers, d.playerIntelligence.kessler.answers, d.liveDraft.answers, ...Object.values(d.urgentSunday.decisions).map((x) => x.answers), ...Object.values(d.quietDay).map((x) => x.answers)];
  assert.ok(recs.length >= 12);
  for (const r of recs) { for (const k of six) assert.ok(r[k] !== undefined && r[k] !== '', `missing ${k}`); assert.ok(['low', 'medium', 'high', 'fairly high'].includes(r.confidence.level), r.confidence.level); }
});

test('the world is invented: no real league, team or manager names', () => {
  const real = /\b(NFL|Patriots|Chiefs|Cowboys|Packers|Steelers|Eagles|49ers|Ravens|Bills|Dolphins|Jets|Giants|Bears|Lions|Broncos|Raiders|Seahawks|Mahomes|Sleeper|FantasyCalc)\b/;
  assert.ok(!real.test(file), file.match(real)?.[0]);
});
