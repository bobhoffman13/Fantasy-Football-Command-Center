// Loads the leagues written by py/w0_leagues.py (outside the repository) and small statistics helpers.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { MIN } from './weekly-engine.mjs';

export const WORK = process.env.FFCC_IWEEKLY || '/tmp/i-weekly';
export const DIST = JSON.parse(readFileSync(new URL('../shared/params/weekly_dist.json', import.meta.url)));
export const POS = ['QB', 'RB', 'WR', 'TE'];
const STATUS = [null, 'Questionable', 'Doubtful', 'Out'];
const STARTABLE = [24, 36, 54, 18];

export function loadLeagues() {
  const meta = JSON.parse(readFileSync(`${WORK}/leagues.json`)), buf = readFileSync(`${WORK}/leagues.bin`);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  let o = 0; const col = {};
  for (const k of meta.f32) { col[k] = new Float32Array(ab, o, meta.rows); o += 4 * meta.rows; }
  for (const k of meta.i32) { col[k] = new Int32Array(ab, o, meta.rows); o += 4 * meta.rows; }
  for (const s of Object.values(meta.shapes)) {
    s.head = new Int32Array(ab, o, 4 * s.teamWeeks); o += 16 * s.teamWeeks;
    s.roster = new Int32Array(ab, o, meta.rosterMax * s.teamWeeks); o += 4 * meta.rosterMax * s.teamWeeks;
  }
  return { ...meta, col };
}

// Player object for the engine from one table row, in the scoring of this league shape.
export function player(D, i, tep) {
  const c = D.col, te = c.pos[i] === 3 ? tep : 0;
  return { id: i, pos: POS[c.pos[i]], team: c.team[i], opp: c.opp[i], depth: c.depth[i], proj: c.proj[i] + te * c.projrec[i], projT: Number.isNaN(c.projT[i]) ? null : c.projT[i] + te * c.projrecT[i],
    actual: c.played[i] ? c.pts[i] + te * c.rec[i] : 0, played: !!c.played[i], early: !!c.early[i], kickoff: c.kick[i] * MIN, main: c.main[i] * MIN, status: STATUS[c.status[i]], startable: c.rank[i] <= STARTABLE[c.pos[i]] };
}

// Iterates league-weeks: calls fn({season, week, league, rosters: [[row, ...] x 12]}).
export function eachLeagueWeek(D, shape, fn, { leagues = Infinity } = {}) {
  const S = D.shapes[shape], R = D.rosterMax;
  for (let k = 0; k < S.teamWeeks; k += S.teams) {
    const [season, week, league] = S.head.subarray(4 * k, 4 * k + 3);
    if (league >= leagues) continue;
    const rosters = Array.from({ length: S.teams }, (_, t) => { const a = S.roster.subarray((k + t) * R, (k + t + 1) * R); const e = a.indexOf(-1); return Array.from(e < 0 ? a : a.subarray(0, e)); });
    fn({ season, week, league, rosters });
  }
}

// ---------------------------------------------------------------- statistics
const T975 = [0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145];
export const t975 = (df) => T975[df] ?? 1.96;
// Pooled ratio sum(a)/sum(b) with a delete-one-season jackknife t interval. acc: Map season -> [a, b].
export function ratioCI(acc, scale = 1) {
  const e = [...acc.values()].filter((x) => x[1] > 0), n = e.length, A = e.reduce((s, x) => s + x[0], 0), B = e.reduce((s, x) => s + x[1], 0);
  if (!B) return { mean: null, lo: null, hi: null, seasons: 0, n: 0 };
  const est = A / B, jk = e.map((x) => (A - x[0]) / (B - x[1])), mj = jk.reduce((a, b) => a + b, 0) / n;
  const h = n > 1 ? t975(n - 1) * Math.sqrt((n - 1) / n * jk.reduce((s, x) => s + (x - mj) ** 2, 0)) : null;
  return { mean: est * scale, lo: h == null ? null : (est - h) * scale, hi: h == null ? null : (est + h) * scale, seasons: n, n: B };
}
export const add = (map, key, a, b = 1) => { const x = map.get(key) || [0, 0]; x[0] += a; x[1] += b; map.set(key, x); };
const round = (o, k) => (Array.isArray(o) ? o.map((x) => round(x, k)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([a, b]) => [a, round(b, k)])) : typeof o === 'number' && !Number.isInteger(o) ? Number(o.toFixed(k)) : o);
export function save(name, obj, k = 4) {
  mkdirSync(new URL('./results/', import.meta.url), { recursive: true });
  writeFileSync(new URL(`./results/${name}.json`, import.meta.url), JSON.stringify(round(obj, k), null, 1) + '\n');
  console.log('wrote results/' + name + '.json');
}
