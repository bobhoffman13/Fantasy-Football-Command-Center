// The draft order that follows from the REAL points of the twelve rosters (weeks 1 to 14, worst first) and what each rookie slot was really worth a year later. No names in the file.
// node review/2/finish.mjs 11,12 -> /tmp/rev2/finish.json, read by second_report.mjs
import { writeFileSync } from 'node:fs';
import { build, desk, world } from './league.mjs';
import { played } from './arrived.mjs';
const curve = (r) => 10000 * ((r + 12) / 13) ** -1.333, out = { slot: {}, worth: {} };
for (const y of [2021, 2022, 2023, 2024, 2025, 2026]) { const W = world(y); for (const seed of (process.argv[2] ?? '11,12').split(',').map(Number)) for (const stage of ['august', 'week9']) { const B = build(W, { seed, stage }), { D } = desk(B, { me: 1, sims: 20 }), pts = new Map(D.L.teams.map((t) => [t.rosterId, played({ ...B, stage: 'august' }, D.playable(t), 1, 14)])); out.slot[`${y}.${seed}.${stage}`] = Object.fromEntries([...pts.keys()].sort((a, b) => pts.get(a) - pts.get(b)).map((id, i) => [id, i])); if (W.dynasty.later) { const l = W.dynasty.later.filter((i) => B.P[i]), at = new Map(l.map((i, k) => [i, k + 1])), r = l.filter((i) => B.P[i].drafted === y + 1); out.worth[y] = r.length > 30 ? Array.from({ length: 48 }, (_, i) => curve(at.get(r[i]) ?? 400)) : null; } } }
writeFileSync('/tmp/rev2/finish.json', JSON.stringify(out)); console.log(Object.entries(out.worth).map(([y, l]) => `${y}: ${l ? [0, 2, 5, 8, 11, 18].map((i) => Math.round(l[i])).join(' ') : '-'}`).join(' | '));
