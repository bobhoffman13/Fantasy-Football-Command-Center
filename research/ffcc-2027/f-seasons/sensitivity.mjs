// Reruns all strategies under other plausible assumptions. mode "one": each assumption at the low and the high end of its range. mode "draw": all of them drawn at random.
// Usage: node sensitivity.mjs <one|draw> <first set> <sets> [worlds]. Writes one JSON per set to /tmp/f-seasons/sets.
import { writeFileSync, mkdirSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
import { model } from './params.mjs'; import { World } from './world.mjs'; import { League } from './league.mjs'; import { ASSUMED } from './model.mjs'; import { NAMES } from './policies.mjs'; import { rng, hashSeed } from '../shared/js/prng.mjs'; import { runWorld, START, YEARS, NF, STARTS } from './strategies.mjs';
const ranged = Object.entries(ASSUMED).filter(([, a]) => a.range), at = (k, a, x) => { const v = a.range[0] + x * (a.range[1] - a.range[0]); return Array.isArray(a.value) ? a.value.map((z) => (k === 'youngVol' ? 1 + (z - 1) * (v < 1 ? 0.5 : 1.5) : z * v)) : v; };
export const ONE = ranged.flatMap(([k, a]) => [[`${k} low`, { [k]: at(k, a, 0) }], [`${k} high`, { [k]: at(k, a, 1) }]]);
export const draw = (i) => { const r = rng(hashSeed('assumptions', i)); return [`draw ${i}`, Object.fromEntries(ranged.map(([k, a]) => [k, at(k, a, r())]))]; };
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , mode = 'one', first = 0, sets = 1, n = 60] = process.argv, dir = '/tmp/f-seasons/sets'; mkdirSync(dir, { recursive: true });
  for (let i = +first; i < +first + +sets; i++) { const s = mode === 'one' ? ONE[i] : mode === 'base' ? [`base ${i}`, {}] : draw(i); if (!s) break; const M = model(s[1]), W = new World(M, START + YEARS), base = new League(M, W), L = new League(M, W), sum = new Float64Array(21 * NF), sq = new Float64Array(21), off = mode === 'base' ? 5000 + i * n : 3000;
    for (let w = 0; w < +n; w++) { const o = runWorld(M, W, base, L, off + w, {}); for (let j = 0; j < o.length; j++) sum[j] += o[j] / n; for (let q = 0; q < 21; q++) { let a = 0, b = 0; for (let y = 0; y < YEARS; y++) { a += o[q * NF + y]; b += o[(q - q % 7) * NF + y]; } sq[q] += (a - b) ** 2 / n; } }
    const T = Object.fromEntries(STARTS.map((st, a) => [st, Object.fromEntries(NAMES.map((nm, p) => { const o = (a * 7 + p) * NF; return [nm, { title: Array.from(sum.subarray(o, o + 5)), playoffs: Array.from(sum.subarray(o + 10, o + 15)), assets3: sum[o + 25], assets5: sum[o + 26], seDiff5: Math.sqrt(sq[a * 7 + p] / n) }]; }))])); writeFileSync(`${dir}/${mode}_${i}.json`, JSON.stringify({ name: s[0], over: s[1], worlds: +n, T })); }
  console.log(mode, first, sets);
}
