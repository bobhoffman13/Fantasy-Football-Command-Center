// One redraft season with and without the product: twelve teams, 1QB, 14 skill players each, drafted by the experts' order of week 1.   node review/7/redraft.mjs 2023 1-20 [out.json]
// REAL players, dated lists, points; SYNTHETIC rosters and schedules. The league is closed: a man is free only if none of the twelve teams holds him. Everybody makes claims.
import { writeFileSync } from 'node:fs';
import { params } from '../../adapter/run.mjs';
import { rng, hashSeed } from '../../shared/js/prng.mjs';
import { weekly, FORMAT, season, table, ROS } from './lib.mjs';
const Y = Number(process.argv[2]), [a, z] = (process.argv[3] ?? '1-4').split('-').map(Number), out = process.argv[4] ?? `/tmp/rev7/red_${Y}.json`, F = FORMAT.one, QUOTA = { QB: 2, RB: 5, WR: 5, TE: 2 }, LAST = { QB: 12, RB: 30, WR: 36, TE: 12 }, BUSY = Number(process.env.BUSY ?? 0.5);
const wk = weekly(Y), pos = (i) => wk.players[i]?.pos, ppg = (p, k) => { const c = params.base.pos[p].ppgByPreseasonRank; return c[Math.min(c.length, Math.max(1, Math.round(k))) - 1] ?? 2; }, memo = new Map();
const keep = (i, w) => { const q = `${i}.${w}`; let v = memo.get(q); if (v === undefined) { let r = null; for (let k = w; k > Math.max(0, w - 3) && r === null; k--) r = wk.players[i].w[k]?.[ROS] ?? null; memo.set(q, v = r === null ? 0 : 20 + ppg(pos(i), r) - ppg(pos(i), LAST[pos(i)])); } return v; };
const pool = Object.keys(wk.players), rows = [], t0 = Date.now(), weeks = Y === 2026 ? 15 : 17;
for (let seed = a; seed <= (z ?? a); seed++) {
  const u = rng(hashSeed('redraft', Y, seed)), order = pool.filter((i) => keep(i, 1) > 0).map((i) => [i, keep(i, 1) + 2 * (u() - 0.5)]).sort((x, y) => y[1] - x[1]).map((x) => x[0]), R = Array.from({ length: 12 }, () => []), need = R.map(() => ({ ...QUOTA })), used = new Set();
  for (let r = 0; r < 14; r++) for (let k = 0; k < 12; k++) { const t = r % 2 ? 11 - k : k, i = order.find((x) => !used.has(x) && need[t][pos(x)] > 0); used.add(i); need[t][pos(i)]--; R[t].push(i); }
  for (let me = 0; me < 12; me++) { const rec = { y: Y, seed, me: me + 1, runs: {} }, go = (name, habit, o) => { const count = { known: 0, late: 0 }, moves = { claims: 0, sunday: 0 }, s = season({ rosters: R, pos, wk, weeks, F, me, habit, seed, busy: BUSY, keep, pool, size: 14, better: (x, y) => x > y + 0.5, count, moves, ...o }), t = table(s.pts, me, { seed }); rec.runs[name] = { wins: t.wins, playoffs: t.playoffs, title: t.title, title8: t.title8, points: t.points, absent: count, moves }; };
    go('frozen', 'typical', { mine: 0 }); go('frozen|pickup', 'typical', { mine: 0, pickup: true });
    go('typical', 'typical', { mine: 0.5, holes: false }); go('typical|noabsent', 'typicalNoAbsent', { mine: 0.5 }); go('typical|sunday', 'typicalSunday', { mine: 0.5 }); go('typical|pickup', 'typical', { mine: 0.5, pickup: true }); go('untouched', 'untouched', { mine: 0.5 }); go('typical>product', 'product', { mine: 0.5, pickup: true });
    go('serious', 'serious', { mine: 1 }); go('serious+holes', 'serious', { mine: 1, holes: true }); go('serious|pickup', 'serious', { mine: 1, pickup: true }); go('serious|looks', 'product', { mine: 1, holes: true }); go('product', 'product', { mine: 1, pickup: true });
    rows.push(rec); }
}
writeFileSync(out, JSON.stringify(rows)); console.log(Y, rows.length, 'team-seasons', ((Date.now() - t0) / 1000).toFixed(0), 's');
