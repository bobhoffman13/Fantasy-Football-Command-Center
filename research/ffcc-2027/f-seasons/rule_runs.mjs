// The same team state again and again with different futures: what would a simulation made for exactly this team recommend, and does that beat a simple rule?
// Usage: node rule_runs.mjs <first league> <leagues> [futures]. Raw parts to /tmp/f-seasons/parts.
import { writeFileSync, mkdirSync } from 'node:fs'; import { model } from './params.mjs'; import { World } from './world.mjs'; import { League } from './league.mjs'; import { runWorld, START, YEARS, NF } from './strategies.mjs';
const [, , first = 0, n = 5, B = 10] = process.argv, M = model(), W = new World(M, START + YEARS), base = new League(M, W), L = new League(M, W), all = new Float32Array(+n * +B * 21 * NF), t0 = performance.now();
for (let s = 0; s < +n; s++) for (let b = 0; b < +B; b++) all.set(runWorld(M, W, base, L, 400000 + +first + s, {}, undefined, undefined, b), (s * +B + b) * 21 * NF);
mkdirSync('/tmp/f-seasons/parts', { recursive: true }); writeFileSync(`/tmp/f-seasons/parts/r${B}_${first}_${n}.bin`, all); console.log('rule runs', first, n, `${((performance.now() - t0) / n / B).toFixed(0)} ms per future`);
