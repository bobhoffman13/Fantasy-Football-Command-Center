// EXPERIMENT, not used by the app. Threshold sweeps for the two adjustments the owner asked about. Synthetic data only.
import { runScenario, mkRule1, mkRule2 } from './sim.mjs';

export const FINAL_T = [0, 0.25, 0.5, 1, 1.5, 2];
export const PROTECT_X = [1, 2, 3, 4, 5, 8];

// (a) the threshold in the last week that still counts: value of "add if projected gain >= t" for each t, per condition.
export const FINAL_CONDITIONS = [
  ['Championship week, free agent, normal noise', { week: 17, pAlive17: 1 }],
  ['  noisier projections (error 3)', { week: 17, pAlive17: 1, projErr: 3 }],
  ['  very noisy (error 5) and 12 candidates', { week: 17, pAlive17: 1, projErr: 5, nCand: 12 }],
  ['  precise projections (error 0.5)', { week: 17, pAlive17: 1, projErr: 0.5 }],
  ['  14-team league (thin pool), noisy (error 3)', { week: 17, pAlive17: 1, leagueSize: 14, projErr: 3 }],
  ['  FAAB $25: cost is 0 (nothing left to spend on)', { week: 17, pAlive17: 1, claim: { kind: 'faab', bid: 25, budget: 100, remaining: 100 } }],
  ['  dynasty: the drop carries 8 keeper points', { week: 17, pAlive17: 1, drop: { mean: 5, keeper: 8 } }],
  ['  dynasty: the drop carries 2 keeper points', { week: 17, pAlive17: 1, drop: { mean: 5, keeper: 2 } }],
  ['  the player is on waivers (claim helps only from next week)', { week: 17, pAlive17: 1, waiverDelay: true }], // the gain is exactly 0 here, not a loss
  ['  the claim is won only 50% of the time', { week: 17, pAlive17: 1, winProb: 0.5 }],
  ['Last counted week is week 16 (out if you lose), free agent', { week: 16, pAlive15: 1, pAlive17: 0, wPlayoff: 3 }],
];
export function sweepFinal(over, o = {}) {
  const rules = Object.fromEntries(FINAL_T.map((t) => [`t${t}`, mkRule1(t)]));
  const r = runScenario({ ...over, id: JSON.stringify(over) }, { trials: o.trials ?? 4000, rules, ref: 't1' });
  // delta = value minus the t = 1 value (today's rule), with its paired standard error
  return { values: Object.fromEntries(FINAL_T.map((t) => [t, r.rules[`t${t}`].mean])), delta: Object.fromEntries(FINAL_T.map((t) => [t, r.vsRef[`t${t}`]])), r };
}

// (b) protect a likely future starter unless the gain is at least X (X = 1 means never protect = today's rule).
// D is forced with a given true mean so that "likely future starter" can be varied directly.
export const PROTECT_CONDITIONS = [
  ['Spare part (mean 4), mid-season', { week: 8, drop: { mean: 4 } }],
  ['Bench depth player (mean 7), mid-season', { week: 8, drop: { mean: 7 } }],
  ['Likely starter (mean 8.5), mid-season', { week: 8, drop: { mean: 8.5 } }],
  ['Starter-level (mean 10), mid-season', { week: 8, drop: { mean: 10 } }],
  ['Likely starter (8.5), early season (week 3)', { week: 3, drop: { mean: 8.5 } }],
  ['Likely starter (8.5), week 12', { week: 12, drop: { mean: 8.5 } }],
  ['Likely starter (8.5), playoffs alive (week 15)', { week: 15, pAlive15: 1, pAlive17: 0.5, drop: { mean: 8.5 } }],
  ['Likely starter (8.5), 8-team league (rich pool)', { week: 8, leagueSize: 8, drop: { mean: 8.5 } }],
  ['Likely starter (8.5), 14-team league (barren pool)', { week: 8, leagueSize: 14, drop: { mean: 8.5 } }],
  ['Likely starter (8.5), shallow bench (2)', { week: 8, bench: 2, drop: { mean: 8.5 } }],
  ['Likely starter (8.5), dynasty: +10 keeper points', { week: 8, drop: { mean: 8.5, keeper: 10 } }],
  ['Likely starter (8.5), FAAB $25 claim', { week: 8, drop: { mean: 8.5 }, claim: { kind: 'faab', bid: 25, budget: 100, remaining: 100 } }],
];
export function sweepProtect(over, o = {}) {
  const rules = Object.fromEntries(PROTECT_X.map((x) => [`x${x}`, x === 1 ? mkRule1() : mkRule2({ protectBelow: x })]));
  const r = runScenario({ ...over, id: JSON.stringify(over) }, { trials: o.trials ?? 4000, rules, ref: 'x1' });
  return { values: Object.fromEntries(PROTECT_X.map((x) => [x, r.rules[`x${x}`].mean])), delta: Object.fromEntries(PROTECT_X.map((x) => [x, r.vsRef[`x${x}`]])), r };
}
