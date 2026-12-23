/** Rookie drafts on REAL classes: 12 teams, 4 rounds, straight order. The room leaves the consensus as real rookie rooms do (workstream C's spread); the score is the
 *  consensus dynasty value of the drafted players one and two years later. Unit: the class (5 to 7).   node research/ffcc-2027/g-draft/rookie.mjs -> results/rookies.json */
import { readFileSync, writeFileSync } from 'node:fs';
import { adviseRookies } from './draft.mjs';
import { tInterval } from './replay.mjs';
import { createPicks } from '../c-picks/picks.mjs';
import { hashSeed, normal, rng } from '../shared/js/prng.mjs';

const DATA = JSON.parse(readFileSync(`${process.env.FFCC_DRAFT_TMP || '/tmp/g-draft'}/data/rookies.json`)), params = JSON.parse(readFileSync(new URL('../shared/params/picks.json', import.meta.url))), T = 12, R = 4, ROOMS = 30;
const t4 = (g) => { const z = normal(g); let c = 0; for (let i = 0; i < 4; i++) c += normal(g) ** 2; return z / Math.sqrt(c / 4); };
const order = [null, ...Array.from({ length: T * R }, (_, i) => ({ no: i + 1, round: 1 + Math.floor(i / T), slot: 1 + (i % T), from: i % T, owner: i % T }))];
const S = {
  'consensus, best available': (left) => left[0],
  'engine': (left, c) => c.ask({}), 'engine without the NFL draft check': (left, c) => c.ask({ edge: 0 }),
  'a hole first (one fixed position), then best available': (left, c) => (c.k === 0 ? left.find((p) => p.pos === c.hole) : null) || left[0], 'position by position (a different one every round)': (left, c) => left.find((p) => p.pos === ['RB', 'WR', 'QB', 'TE'][(c.k + c.room) % 4]) || left[0],
  'NFL draft order': (left) => [...left].sort((a, b) => (a.nflPick ?? 300) - (b.nflPick ?? 300))[0],
};
const out = { _meta: { label: 'REAL classes and later values, simulated rooms', teams: T, rounds: R, rooms: ROOMS, unit: 'class', caution: 'the NFL draft check was found on these same classes, so its gain here is not independent evidence' }, formats: {} };
for (const fmt of ['sf', 'oneqb']) {
  const league = { total_rosters: T, roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', ...(fmt === 'sf' ? ['SUPER_FLEX'] : [])], settings: { type: 2 } }, picks = createPicks({ params, league, nextDraft: '2027' }), ref = params.availability.experts[fmt === 'sf' ? 'superflex' : 'oneQb'] ?? Object.values(params.availability.experts)[0], res = {}; let same = 0, asked = 0;
  for (const { cls, players } of DATA.filter((d) => d.fmt === fmt)) for (let room = 0; room < ROOMS; room++) {
    const g = rng(hashSeed('rookie', fmt, cls, room)), queue = players.map((p) => { const l = Math.log(p.rank); return [l + ref[3] + Math.exp(ref[0] + ref[1] * l + ref[2] * l * l) * t4(g), p]; }).sort((a, b) => a[0] - b[0]).map((x) => x[1]), hole = ['RB', 'WR', 'QB', 'TE'][room % 4];
    for (let seat = 0; seat < T; seat++) for (const [name, pick] of Object.entries(S)) {
      const gone = new Set(), taken = new Map(), log = []; let v1 = 0, v2 = 0, k = 0;
      for (let no = 1; no <= T * R; no++) {
        const left = players.filter((p) => !gone.has(p.id)); if (!left.length) break; let p;
        if (order[no].owner !== seat) p = queue.find((q) => !gone.has(q.id)); else { const c = { k, hole, room, ask: (o) => { const st = { ok: true, clock: no, mine: order.slice(no).filter((x) => x.owner === seat).map((x) => x.no), taken, problems: [] }, a = adviseRookies(st, players, picks, o); return left.find((q) => q.id === a.candidates[0].id); } }; p = pick(left, c); if (name.startsWith('engine without')) { asked++; same += p === left[0]; } v1 += p.v1 ?? 0; v2 += p.v2 ?? 0; k++; }
        gone.add(p.id); taken.set(p.id, no); log.push(p.id);
      }
      const r = ((res[name] ??= {})[cls] ??= { v1: 0, v2: 0, n: 0 }); r.v1 += v1; r.v2 += v2; r.n++;
    }
  }
  const base = res['consensus, best available'], rel = (r, h) => Object.keys(r).filter((c) => base[c][h] > 0 && (h === 'v1' ? +c <= 2025 : +c <= 2024)).map((c) => [c, r[c][h] / base[c][h] - 1]);
  out.formats[fmt] = { sameAsTopOfListWithoutCheck: +(same / asked).toFixed(3), strategies: Object.fromEntries(Object.entries(res).map(([k, r]) => [k, Object.fromEntries(['v1', 'v2'].map((h) => { const x = rel(r, h), i = tInterval(x.map((y) => y[1])); return [h === 'v1' ? 'afterOneYear' : 'afterTwoYears', { mean: +i.mean.toFixed(4), interval: [+i.lo.toFixed(4), +i.hi.toFixed(4)], classesBetter: i.better, classes: i.n, byClass: Object.fromEntries(x.map(([c, y]) => [c, +y.toFixed(3)])) }]; }))])) };
}
writeFileSync(new URL('results/rookies.json', import.meta.url), JSON.stringify(out, null, 1));
for (const [f, o] of Object.entries(out.formats)) { console.log(f, 'without the check the engine takes the top of the list in', o.sameAsTopOfListWithoutCheck); for (const [k, r] of Object.entries(o.strategies)) console.log(' ', k.padEnd(56), ...Object.entries(r).map(([h, x]) => `${h} ${(100 * x.mean).toFixed(1)}% (${(100 * x.interval[0]).toFixed(1)} to ${(100 * x.interval[1]).toFixed(1)}) ${x.classesBetter}/${x.classes}`)); }
