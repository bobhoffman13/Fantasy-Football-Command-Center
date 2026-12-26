// node prototypes/pickups/run.mjs [trials]   prints the results tables (markdown). Synthetic data only.
import { GRID } from './scenarios.mjs';
import { runScenario, verdict, mkRule1, mkRule2, rule3 } from './sim.mjs';

const trials = Number(process.argv[2] ?? 1200);
const f = (x) => (x >= 0 ? ' ' : '') + x.toFixed(2);
console.log('| Scenario | Rule 1 | Rule 2 | Rule 4 | Rule 3 lite | Rule 3 | Ceiling | r3-r1 (se) | Verdict |\n|---|---|---|---|---|---|---|---|---|');
for (const s of GRID) {
  const t0 = Date.now();
  const r = runScenario(s.over, { trials, seed: s.id });
  const R = r.rules, d = r.diff;
  console.log(`| ${s.group}: ${s.title} | ${f(R.rule1.mean)} (sd ${R.rule1.sd.toFixed(1)}, adds ${(R.rule1.addRate * 100) | 0}%) | ${f(R.rule2.mean)} | ${f(R.rule4.mean)} | ${f(R.rule3lite.mean)} | ${f(R.rule3.mean)} (adds ${(R.rule3.addRate * 100) | 0}%) | ${f(R.ceiling.mean)} | ${f(d.r3_r1.mean)} (${d.r3_r1.se.toFixed(2)}) | ${verdict(r)} |`);
  if (process.env.TIME) console.error(s.id, Date.now() - t0, 'ms');
}

if (process.argv[3] === 'sweeps') {
  const { FINAL_CONDITIONS, FINAL_T, sweepFinal, PROTECT_CONDITIONS, PROTECT_X, sweepProtect } = await import('./sweeps.mjs');
  console.log(`\n(a) last counted week: value of "add if projected gain >= t"\n| Condition | ${FINAL_T.map((t) => 't=' + t).join(' | ')} | best t |\n|---|${FINAL_T.map(() => '---').join('|')}|---|`);
  for (const [name, over] of FINAL_CONDITIONS) { const s = sweepFinal(over, { trials }); console.log(`| ${name} | ${FINAL_T.map((t) => f(s.values[t])).join(' | ')} | ${s.best} |`); }
  console.log(`\n(b) protect a likely future starter unless gain >= X (X=1: never protect)\n| Condition | ${PROTECT_X.map((x) => 'X=' + x).join(' | ')} | best X |\n|---|${PROTECT_X.map(() => '---').join('|')}|---|`);
  for (const [name, over] of PROTECT_CONDITIONS) { const s = sweepProtect(over, { trials }); console.log(`| ${name} | ${PROTECT_X.map((x) => f(s.values[x])).join(' | ')} | ${s.best} |`); }
}
