// node prototypes/pickups/run.mjs [trials] [sweeps]   prints the results tables (markdown). Synthetic data only.
import { GRID } from './scenarios.mjs';
import { runScenario, verdict } from './sim.mjs';

const trials = Number(process.argv[2] ?? 1200);
const f = (x) => (x >= 0 ? ' ' : '') + x.toFixed(2);
console.log('| Scenario | Rule 1 | Rule 1 (prod. drop) | Rule 2 | Always add | Rule 4 | Rule 3 | Ceiling | adds R1 / R3 | R2 differs from R1 | R3 - R1 +- se | Verdict |\n|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const s of GRID) {
  const r = runScenario(s.over, { trials, seed: s.id });
  const R = r.rules, d = r.diff;
  console.log(`| ${s.group}: ${s.title} | ${f(R.rule1.mean)} | ${f(R.rule1p.mean)} | ${f(R.rule2.mean)} | ${f(R.always.mean)} | ${f(R.rule4.mean)} | ${f(R.rule3.mean)} | ${f(R.ceiling.mean)} | ${(R.rule1.addRate * 100) | 0}% / ${(R.rule3.addRate * 100) | 0}% | ${(r.r2Differs * 100).toFixed(1)}% | ${f(d.r3_r1.mean)} +- ${d.r3_r1.se.toFixed(2)} | ${verdict(r)} |`);
}

if (process.argv[3] === 'sweeps') {
  const { FINAL_CONDITIONS, FINAL_T, sweepFinal, PROTECT_CONDITIONS, PROTECT_X, sweepProtect } = await import('./sweeps.mjs');
  const cell = (v, d) => `${f(v)} (${d.mean >= 0 ? '+' : ''}${d.mean.toFixed(2)} +- ${d.se.toFixed(2)})`;
  console.log(`\n(a) last counted week: value of "add if projected gain >= t"; in brackets the change from t = 1 (today's rule) +- paired se\n| Condition | ${FINAL_T.map((t) => 't=' + t).join(' | ')} |\n|---|${FINAL_T.map(() => '---').join('|')}|`);
  for (const [name, over] of FINAL_CONDITIONS) { const s = sweepFinal(over, { trials }); console.log(`| ${name} | ${FINAL_T.map((t) => cell(s.values[t], s.delta[t])).join(' | ')} |`); }
  console.log(`\n(b) keep a likely future starter unless gain >= X (X = 1: never protect); in brackets the change from X = 1 +- paired se\n| Condition | ${PROTECT_X.map((x) => 'X=' + x).join(' | ')} |\n|---|${PROTECT_X.map(() => '---').join('|')}|`);
  for (const [name, over] of PROTECT_CONDITIONS) { const s = sweepProtect(over, { trials }); console.log(`| ${name} | ${PROTECT_X.map((x) => cell(s.values[x], s.delta[x])).join(' | ')} |`); }
}
