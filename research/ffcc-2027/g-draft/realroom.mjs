/** Do simulated rooms give the same answer as REAL ones? Replays real best-ball drafts of August 2021 and 2022: the eleven other teams make the picks they really made, your seat
 *  drafts by one strategy at a time. A real team changes its pick only if your choice forces it to: its player is gone, or somebody whom the real owner of your seat had taken is
 *  still there (then the fitted choice model decides whether they take him). The same boards are then drafted in simulated rooms.
 *    node research/ffcc-2027/g-draft/realroom.mjs [--drafts=300]     -> results/realroom.json      (input: py/real_rooms_export.py)
 *  Two seasons say little about a strategy. The question here is whether the two kinds of rooms agree. */
import { readFileSync, writeFileSync } from 'node:fs';
import { makeBoard } from './draft.mjs';
import { ROOMS, VARIANTS } from './replay.mjs';
import { CURVES, FORMATS, leagueOf, loadSeason, outcome, scoreTeams } from './season.mjs';
import { DERIVED, makeRoom, MANAGERS, overReplacement, runDraft, STRATEGIES } from './simulate.mjs';

const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d, N = +opt('drafts', 300), KEY = opt('curves', ''), TMP = process.env.FFCC_DRAFT_TMP || '/tmp/g-draft', POSN = ['QB', 'RB', 'WR', 'TE'], key = (n) => n.toLowerCase().replace(/[^a-z ]/g, '').replace(/ (jr|sr|ii|iii|iv|v)$/, '').replace(/ /g, '');
const f = { ...FORMATS['12one'], slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX'], rounds: 14 }, names = opt('strategies', 'bpa|rule|need|app|vor|vona|earlyRb|zeroRb|lateQbTe|engine|engine d0').split('|'), get = (k) => STRATEGIES[k] || VARIANTS[k];
const plain = { plain: { weight: 1, s: 1, own: 0, need: 1 } }, KINDS = { 'real rooms': null, 'simulated, sharp': [ROOMS.sharp, 0.6, MANAGERS], 'simulated, main setting': [ROOMS.managed, 0.8, DERIVED] }, sum = {}, mix = {};
let known = 0, seen = 0, kept = 0, scripted = 0;
for (const year of [2021, 2022]) {
  const s = loadSeason(year), R = JSON.parse(readFileSync(`${TMP}/real/rooms_${year}.json`)), id = new Map(s.players.map((p, i) => [`${key(p.name)}${p.pos}`, i])), src = R.names.map((n, i) => id.get(`${key(n)}${POSN[R.pos[i]]}`) ?? -1);
  R.drafts.slice(0, N).forEach((d, k) => {
    const have = new Set(d.p), rows = [...d.p.map((p, i) => [d.a[i] > 0 ? d.a[i] : 215 + i / 1000, p]), ...R.mean.map((a, p) => [Math.max(a, 200), p]).filter((x) => !have.has(x[1]) && x[0] < 260)].sort((a, b) => a[0] - b[0]);
    const list = rows.map(([, p], r) => ({ id: String(p), name: R.names[p], pos: POSN[R.pos[p]], rank: r + 1 })), board = makeBoard(list, { league: leagueOf(f), curves: CURVES[KEY === 'loo' ? `loo${year}` : KEY || String(year)] }), seat = k % 12; board.src = board.ids.map((i) => src[+i]); board.spread = [...board.rank].map((r) => 0.1 * r); board.team = board.src.map((i) => (i < 0 ? null : s.players[i].team));
    const at = new Float64Array(board.n).fill(Infinity), pick = new Int32Array(217).fill(-1); d.p.forEach((p, i) => { const j = board.index.get(String(p)); at[j] = i + 1; pick[i + 1] = j; if (i < 168) { seen++; known += board.src[j] >= 0; } });
    const vor = overReplacement(board, f.slots, 12), nfl = [...new Set(board.team)].filter(Boolean);
    for (const [kind, z] of Object.entries(KINDS)) { if (KEY && z) continue;
      const room = makeRoom({ teams: 12, seed: 7000 + k, room: z ? z[0] : ROOMS.sharp, looseness: z ? z[1] : 1, mix: z ? z[2] : plain, board, nfl }); if (!z) room.script = { pick, at };
      for (const nm of names) { const q = runDraft({ board, slots: f.slots, teams: 12, rounds: 14, room, strategies: { [seat]: get(nm) }, vor, engineRoom: z ? z[0] : ROOMS.sharp }), o = outcome(scoreTeams(s, q.rosters.map((r) => r.map((j) => board.src[j]).filter((i) => i >= 0)), f), 12, s.usable, seat, { reg: s.reg, po: f.po, sims: 0 }); const mm = ((mix[kind] ??= {})[nm] ??= [0, 0, 0, 0]); for (const j of q.rosters[seat]) mm[board.pos[j]] += 1 / (2 * N); if (!z) for (const x of q.picks) if (x.owner !== seat) { scripted++; kept += board.index.get(x.id) === pick[x.no]; }
        ((((sum[kind] ??= {})[year] ??= {})[nm] ??= [])[k] = o.allPlay); }
    }
  });
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, out = { _meta: { label: 'REAL rooms and REAL seasons against simulated rooms, same boards', drafts: N, lineup: f.slots, rounds: 14, scoring: 'half PPR, weekly line-ups', matched: +(known / seen).toFixed(4), realPicksKept: +(kept / scripted).toFixed(3), unit: 'interval over drafts within the two seasons (1.96 standard errors): it compares rooms, it does not prove a strategy' }, rooms: {}, level: {}, positionsDrafted: Object.fromEntries(Object.entries(mix).map(([k, r]) => [k, Object.fromEntries(Object.entries(r).map(([n, v]) => [n, v.map((x) => +x.toFixed(1)).join('/')]))])) };
for (const [kind, ys] of Object.entries(sum)) { out.level[kind] = Object.fromEntries(Object.entries(ys).map(([y, r]) => [y, +mean(r.bpa).toFixed(4)])); out.rooms[kind] = Object.fromEntries(names.filter((n) => n !== 'bpa').map((n) => { const all = Object.values(ys).flatMap((r) => r[n].map((v, i) => v - r.bpa[i])), m = mean(all), se = Math.sqrt(mean(all.map((x) => (x - m) ** 2)) / all.length); return [n, { diff: +m.toFixed(4), plusMinus: +(1.96 * se).toFixed(4), ...Object.fromEntries(Object.entries(ys).map(([y, r]) => [y, +mean(r[n].map((v, i) => v - r.bpa[i])).toFixed(4)])) }]; })); }
writeFileSync(new URL(`results/realroom${KEY ? `_${KEY}` : ''}.json`, import.meta.url), JSON.stringify(out, null, 1)); console.log(JSON.stringify(out._meta), JSON.stringify(out.level));
console.log(JSON.stringify(out.positionsDrafted['real rooms'])); for (const n of names.slice(1)) console.log(n.padEnd(12), ...Object.entries(out.rooms).map(([k, r]) => `${k}: ${(100 * r[n].diff).toFixed(1)} +-${(100 * r[n].plusMinus).toFixed(1)} (${(100 * r[n][2021]).toFixed(1)}, ${(100 * r[n][2022]).toFixed(1)})`));
