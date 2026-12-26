// The pickup simulation (prototypes/pickups/sim.mjs): invariants and the direction of each scenario. Synthetic, invented numbers.
// Directions are conclusions of the synthetic world, not of real leagues; they fail if the model or a rule changes meaning.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runScenario, weekWeights, claimCost, BASE, mkRule1, mkRule2, mkRule4, material, rng, hashSeed, ASSUMPTIONS } from '../prototypes/pickups/sim.mjs';
import { GRID } from '../prototypes/pickups/scenarios.mjs';
import { sweepFinal, sweepProtect } from '../prototypes/pickups/sweeps.mjs';

const T = 1500;
const run = (id, trials = T) => { const s = GRID.find((g) => g.id === id); assert.ok(s, id); return runScenario(s.over, { trials, seed: id }); };

test('same seed, same numbers; a different seed moves them', () => {
  const a = run('base', 300), b = run('base', 300);
  assert.deepEqual(a.rules, b.rules);
  const c = runScenario(GRID[0].over, { trials: 300, seed: 'another' });
  assert.notEqual(c.rules.rule1.mean, a.rules.rule1.mean);
  assert.equal(hashSeed('x'), hashSeed('x'));
  const r = rng(5), r2 = rng(5);
  assert.equal(r(), r2());
});

test('the hindsight ceiling is never below any rule, in every scenario kind', () => {
  for (const id of ['base', 'final', 'eliminated-keeper', 'inj-noIR', 'handcuff', 'faab-25', 'contested']) {
    const r = run(id, 250);
    for (const k of ['rule1', 'rule2', 'rule3', 'rule3lite', 'rule4']) assert.ok(r.rules.ceiling.mean >= r.rules[k].mean - 1e-9, `${id} ${k}`);
  }
});

test('nothing counts and nothing is kept: every rule is worth exactly zero', () => {
  const r = run('eliminated', 300);
  for (const k of Object.keys(r.rules)) assert.equal(r.rules[k].mean, 0, k);
});

test('a claim that never wins changes nothing', () => {
  const r = runScenario({ ...BASE, id: 'p0', week: 8, winProb: 0 }, { trials: 200, seed: 'p0' });
  for (const k of Object.keys(r.rules)) assert.equal(Math.abs(r.rules[k].mean), 0, k);
});

test('week weights: regular 1, playoffs count more times the chance alive, eliminated 0, and the length is the weeks left', () => {
  const w = weekWeights({ ...BASE, week: 13 });
  assert.equal(w.length, 5);
  assert.deepEqual(w, [1, 1, 1, 1, 0.75]); // week 14 regular; 15, 16 -> 2 x .5 = 1; 17 -> 3 x .25
  assert.deepEqual(weekWeights({ ...BASE, week: 15, wReg: 0, pAlive15: 0, pAlive17: 0 }), [0, 0, 0]);
});

test('claim cost: grows with the bid, shrinks toward zero as counted weeks run out, zero for a free agent', () => {
  const faab = (bid, week, remaining = 100) => claimCost({ claim: { kind: 'faab', bid, budget: 100, remaining } }, weekWeights({ ...BASE, week }));
  assert.ok(faab(25, 6) > faab(5, 6));
  assert.ok(faab(25, 15) < faab(25, 6));
  assert.equal(faab(25, 17), 0);
  assert.ok(faab(12, 6, 20) > faab(12, 6, 100)); // the same bid out of a thin budget costs more
  assert.equal(claimCost({ claim: { kind: 'free' } }, weekWeights(BASE)), 0);
  assert.equal(claimCost({ claim: { kind: 'rolling', prio: 1 } }, weekWeights({ ...BASE, week: 17 })), 0);
});

test('the rules as functions: rule 2 lowers the bar only in the last counted week, rule 4 refuses flagged drops', () => {
  const i = { gainNow: 0.6, finalMeaningful: true, wMin: 9, dRank: 4 };
  assert.equal(mkRule1()(i), false);
  assert.equal(mkRule2()(i), true);
  assert.equal(mkRule2()({ ...i, finalMeaningful: false }), false);
  const likely = { gainNow: 2, finalMeaningful: false, wMin: 9, dRank: 8 };
  assert.equal(mkRule2()(likely), false); // a likely future starter, gain under 3: keep
  assert.equal(mkRule2()({ ...likely, gainNow: 3.5 }), true);
  const up = { gainNow: 0, freeClaim: true, weeksCounted: 6, aProj: 9, dProj: 5, dFlag: false };
  assert.equal(mkRule4()(up), true);
  assert.equal(mkRule4()({ ...up, dFlag: true }), false);
  assert.equal(mkRule4()({ ...up, freeClaim: false }), false);
});

test('the assumptions table labels every row ASSUMED or JUDGEMENT', () => {
  assert.ok(ASSUMPTIONS.length >= 12);
  for (const [, , tag] of ASSUMPTIONS) assert.ok(tag === 'ASSUMED' || tag === 'JUDGEMENT');
});

test('direction: today\'s rule loses points where the drop carries keeper value; the full model does not', () => {
  for (const id of ['eliminated-keeper', 'dyn-stash-25', 'dyn-final']) {
    const r = run(id);
    assert.ok(r.rules.rule1.mean < -1, `${id} rule 1 ${r.rules.rule1.mean}`);
    assert.ok(r.rules.rule3.mean > r.rules.rule1.mean + 1, id);
  }
});

test('direction: an injured star coming back is lost by today\'s rule when there is no IR slot, kept by the model', () => {
  const noIR = run('inj-noIR'), ir = run('inj-IR');
  assert.ok(noIR.rules.rule1.mean < -1);
  assert.ok(noIR.rules.rule3.mean > noIR.rules.rule1.mean + 1);
  assert.ok(ir.rules.rule1.mean > 0.5, 'with a free IR slot the drop is a spare and today\'s rule is fine');
});

test('direction: a handcuff and a player on his bye are invisible to today\'s rule', () => {
  const h = run('handcuff'), b = run('bye-add');
  assert.ok(h.rules.rule1.mean < 0.3 && h.rules.rule3.mean > 3);
  assert.ok(b.rules.rule1.mean < 0.3 && b.rules.rule3.mean > 2);
});

test('direction: a young add with keeper value is worth far more than the rule sees', () => {
  const r = run('dyn-add');
  assert.ok(material(r.diff.r3_r1) && r.diff.r3_r1.mean > 5);
});

test('direction: costs matter only while later weeks count (FAAB and rolling waivers)', () => {
  assert.ok(material(run('faab-25').diff.r3_r1));
  assert.ok(material(run('rolling-top').diff.r3_r1));
  for (const id of ['faab-final', 'rolling-final', 'final']) assert.ok(!material(run(id).diff.r3_r1), id);
});

test('direction: a claim that only helps from next week is not what today\'s rule thinks', () => {
  assert.ok(material(run('waiver-delay').diff.r3_r1));
});

test('direction: a free upgrade over a spare part is nearly always right; rule 4 captures it, rule 1 and 2 do not', () => {
  for (const id of ['base', 'league-8', 'league-14', 'bench-8', 'early', 'half-ppr', 'superflex']) {
    const r = run(id);
    assert.ok(r.rules.rule4.mean > r.rules.rule1.mean + 0.8, id);
    assert.ok(Math.abs(r.rules.rule3.mean - r.rules.rule4.mean) < 0.5, `${id}: rule 4 within half a point of the full model`);
  }
});

test('direction: the two adjustments alone are worth about nothing in the baseline (rule 2 is within noise of rule 1)', () => {
  const r = run('base');
  assert.ok(!material(r.diff.r2_r1));
});

test('direction: the benefit shrinks toward the end of the season', () => {
  const g = (id) => run(id, 800).rules.rule3.mean;
  assert.ok(g('early') > g('late') && g('late') > g('playoffs') && g('playoffs') > g('final'));
});

test('sweep (a): in the last counted week a half-point bar is not universal', () => {
  const dyn = sweepFinal({ week: 17, pAlive17: 1, drop: { mean: 5, keeper: 8 } }, { trials: 2000 });
  assert.ok(dyn.values[0.5] < -1, 'with keeper value on the drop, a half-point move loses');
  assert.ok(dyn.values[2] > dyn.values[0.5], 'a higher bar loses less there');
  const precise = sweepFinal({ week: 17, pAlive17: 1, projErr: 0.5 }, { trials: 2000 });
  assert.ok(precise.values[0.5] > precise.values[1.5] + 0.1, 'with precise projections the lower bar earns more');
  const noisy = sweepFinal({ week: 17, pAlive17: 1, projErr: 3 }, { trials: 2000 });
  assert.ok(Math.abs(noisy.values[0.5] - noisy.values[1]) < 0.1, 'with noisy projections the bar hardly matters');
  const waiver = sweepFinal({ week: 17, pAlive17: 1, waiverDelay: true }, { trials: 500 });
  assert.equal(waiver.values[0.5], 0);
});

test('sweep (b): protecting a likely starter helps only when the drop is starter-level or carries keeper value', () => {
  const spare = sweepProtect({ week: 8, drop: { mean: 4 } }, { trials: 2000 });
  assert.ok(spare.values[1] >= spare.values[3], 'spare part: never protect');
  const likely = sweepProtect({ week: 8, drop: { mean: 8.5 } }, { trials: 2000 });
  assert.ok(likely.values[1] > likely.values[3], 'a likely starter who is still beaten by the add: protecting costs points');
  const keeper = sweepProtect({ week: 8, drop: { mean: 8.5, keeper: 10 } }, { trials: 2000 });
  assert.ok(keeper.values[4] > keeper.values[1], 'with keeper value protecting helps');
});
