// Stress test of the pick slot forecast (prototypes/trade/c-picks/experiments/stress.mjs). SYNTHETIC worlds only, no real league.
// The findings asserted here are the ones STRESS.md reports; the tolerances are loose enough for honest rounding and tight enough that a change
// making B worse in a scenario, or its ranges narrower, fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run, SCENARIOS } from '../prototypes/trade/c-picks/experiments/stress.mjs';

const finite = (o) => Object.values(o).every((v) => (v && typeof v === 'object' ? finite(v) : typeof v !== 'number' || Number.isFinite(v)));

test('the stress script is deterministic: same seed, same summary; every scenario runs and gives finite numbers', () => {
  const a = run({ leagues: 30 }), b = run({ leagues: 30 });
  assert.deepEqual(a, b);
  assert.equal(a.length, SCENARIOS.length);
  assert.equal(new Set(SCENARIOS.map((s) => s.name)).size, SCENARIOS.length, 'scenario names are unique');
  for (const x of a) assert.ok(finite(x), `${x.name}: a number is not finite`);
  assert.notDeepEqual(run({ leagues: 30, seed: 1, only: [SCENARIOS[0].name] }), run({ leagues: 30, only: [SCENARIOS[0].name] }), 'the seed matters');
});

test('headline findings of STRESS.md hold (1,000 synthetic leagues per scenario)', () => {
  const res = run(), by = Object.fromEntries(res.map((x) => [x.name, x])), get = (name) => { assert.ok(by[name], `missing scenario ${name}`); return by[name]; };
  const rm = (x, k) => x.value[k].rmseShifted, held = (x) => x.rangeB.p80.realised - x.rangeB.p80.stated;

  // the calibration world reproduces simulate.mjs (RMSE with the shift removed: A 1,082, B 987 at week 0)
  const cal0 = get('calibration world, week 0');
  assert.ok(Math.abs(rm(cal0, 'A') - 1082) <= 15 && Math.abs(rm(cal0, 'B') - 987) <= 30, `calibration world: A ${rm(cal0, 'A')}, B ${rm(cal0, 'B')}`);
  assert.ok(rm(cal0, 'B') <= 0.94 * rm(cal0, 'A') && cal0.bBeatsA.shiftRemoved >= 0.8);
  for (const name of ['calibration world, week 0', 'calibration world, week 8']) assert.ok(Math.abs(held(get(name))) <= 0.03, `${name}: 80% range is calibrated`);

  // robust: B is never much worse than A (shift removed), and from week 4 on it beats A in at least 90% of seasons in every world
  for (const x of res) {
    assert.ok(rm(x, 'B') <= 1.04 * rm(x, 'A'), `${x.name}: B ${rm(x, 'B')} against A ${rm(x, 'A')}`);
    if (x.change.week >= 4 && !x.change.ahead) assert.ok(x.bBeatsA.shiftRemoved >= 0.9, `${x.name}: B beats A in ${x.bBeatsA.shiftRemoved}`);
  }

  // break points: B no better than A, and the shrunk methods C and D ahead of B
  const adv = get('preseason strength corr 0.2 with the season, week 0');
  assert.ok(rm(adv, 'B') >= rm(adv, 'A') && rm(adv, 'B') <= 1.04 * rm(adv, 'A'), `adversarial: B ${rm(adv, 'B')} against A ${rm(adv, 'A')}`);
  assert.ok(rm(adv, 'C') < rm(adv, 'B') && rm(adv, 'D') < rm(adv, 'B'));
  assert.ok(adv.bBeatsA.shiftRemoved >= 0.45 && adv.bBeatsA.shiftRemoved <= 0.65, `adversarial: B beats A in ${adv.bBeatsA.shiftRemoved}`);
  assert.ok(adv.slot.B.mae >= adv.slot.A.mae, 'adversarial: B\'s slot error is no better than the middle slot');
  const old = get('value underrates old contenders (bias -1 x age, age corr 0.5 with strength), week 0');
  assert.ok(rm(old, 'B') >= 0.97 * rm(old, 'A') && rm(old, 'D') < rm(old, 'B'), `correlated rating bias: B ${rm(old, 'B')}, D ${rm(old, 'D')}, A ${rm(old, 'A')}`);
  assert.ok(old.bBeatsA.shiftRemoved >= 0.55 && old.bBeatsA.shiftRemoved <= 0.8);
  const far = get('offseason, 2 ahead, fast turnover: year-to-year corr 0.35');
  assert.ok(Math.abs(rm(far, 'B') / rm(far, 'A') - 1) <= 0.02 && far.bBeatsA.shiftRemoved <= 0.65, `2 seasons ahead: B ${rm(far, 'B')}, A ${rm(far, 'A')}`);

  // ranges too narrow: an unknown order rule in season, the end of the regular season, and the adversarial world before week 1
  const narrow = ['lottery among non-playoff teams, equal odds, week 8', 'consolation bracket decides (winner picks first), week 8', 'calibration world, week 12', 'preseason strength corr 0.2 with the season, week 0'];
  for (const name of narrow) { const x = get(name); assert.ok(held(x) <= -0.05 && held(x) >= -0.15, `${name}: 80% range held ${x.rangeB.p80.realised} of ${x.rangeB.p80.stated}`); }

  // proposal S1 (r x 0.85): the 80% range holds within 6 points where B's did not, never too narrow by more than 6 points, at a value cost of at most 7%
  for (const name of narrow) { const s = get(name).safeguards.S1.p80; assert.ok(s.realised >= s.stated - 0.06, `${name}: S1 held ${s.realised} of ${s.stated}`); }
  for (const x of res) {
    const s = x.safeguards.S1;
    assert.ok(s.p80.realised >= s.p80.stated - 0.06, `${x.name}: S1 80% held ${s.p80.realised} of ${s.p80.stated}`);
    assert.ok(s.value.rmseShifted <= 1.07 * rm(x, 'B'), `${x.name}: S1 costs ${s.value.rmseShifted} against B ${rm(x, 'B')}`);
  }
  // S2 (also fall back to A from 2 seasons ahead) buys nothing: B is already about A there, and better when strength persists
  for (const name of ['offseason, 2 seasons ahead, year-to-year strength corr 0.65', 'offseason, 2 ahead, fast turnover: year-to-year corr 0.35']) {
    const x = get(name); assert.ok(x.safeguards.S2.value.rmseShifted >= rm(x, 'B') - 0.01 * rm(x, 'A'), `${name}: S2 ${x.safeguards.S2.value.rmseShifted} against B ${rm(x, 'B')}`);
  }
  assert.ok(rm(get('offseason, 2 seasons ahead, year-to-year strength corr 0.65'), 'B') < 0.99 * rm(get('offseason, 2 seasons ahead, year-to-year strength corr 0.65'), 'A'));
});
