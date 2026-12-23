/** What a lost connection costs. Uses REAL best-ball drafts (August 2021 and 2022): at every pick of one seat the engine is asked twice, once with all picks and once without the
 *  last 3, 6, 11 or 22 picks of the others. The owner then takes the first name of the old list that he can still see on the draft board.
 *    node research/ffcc-2027/g-draft/offline.mjs [--drafts=50]      -> results/offline.json      (input: py/real_rooms_export.py) */
import { readFileSync, writeFileSync } from 'node:fs';
import { advise, makeBoard, readDraft } from './draft.mjs';
import { ROOMS } from './replay.mjs';
import { CURVES, leagueOf } from './season.mjs';

const N = +(process.argv.find((a) => a.startsWith('--drafts='))?.slice(9) || 50), TMP = process.env.FFCC_DRAFT_TMP || '/tmp/g-draft', POSN = ['QB', 'RB', 'WR', 'TE'], room = ROOMS.sharp, GAPS = [3, 6, 11, 22], T = 12, R = 14;
const f = { teams: T, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX'], rounds: R }, S = Object.fromEntries([...GAPS, 'list'].map((g) => [g, { n: 0, firstGone: 0, noneLeft: 0, same: 0, loss: 0 }]));
for (const year of [2021, 2022]) {
  const Q = JSON.parse(readFileSync(`${TMP}/real/rooms_${year}.json`));
  Q.drafts.slice(-N).forEach((d, k) => {
    const have = new Set(d.p), rows = [...d.p.map((p, i) => [d.a[i] > 0 ? d.a[i] : 215 + i / 1000, p]), ...Q.mean.map((a, p) => [Math.max(a, 200), p]).filter((x) => !have.has(x[1]) && x[0] < 260)].sort((a, b) => a[0] - b[0]), list = rows.map(([, p], r) => ({ id: String(p), name: `player ${p}`, pos: POSN[Q.pos[p]], rank: r + 1 }));
    const league = { ...leagueOf(f), settings: { type: 0 } }, board = makeBoard(list, { league, curves: CURVES[String(year)] }), seat = 1 + (k % T), players = Object.fromEntries(list.map((p) => [p.id, p])), slotOf = (no) => { const r = Math.floor((no - 1) / T), i = (no - 1) % T; return r % 2 ? T - i : i + 1; };
    const draft = { type: 'snake', status: 'drafting', settings: { teams: T, rounds: R }, slot_to_roster_id: Object.fromEntries(Array.from({ length: T }, (_, i) => [i + 1, i + 1])), draft_order: { me: seat } }, all = d.p.slice(0, T * R).map((p, i) => ({ pick_no: i + 1, round: 1 + Math.floor(i / T), draft_slot: slotOf(i + 1), roster_id: slotOf(i + 1), player_id: String(p), metadata: { position: POSN[Q.pos[p]] } }));
    const ask = (picks, top) => advise(readDraft({ draft, picks, league, players, me: { userId: 'me' } }), board, { room, top, learn: false }), add = (s, id, full, names, taken) => { s.n++; if (names) { s.firstGone += taken.has(names[0]); if (!id) { s.noneLeft++; return; } } const x = full.get(id); s.same += x === 0; s.loss -= x ?? -3; };
    for (const p of all) if (p.draft_slot === seat && p.pick_no > 24) {
      const no = p.pick_no, before = all.slice(0, no - 1), taken = new Set(before.map((x) => x.player_id)), full = new Map(ask(before, 500).candidates.map((c) => [c.id, c.score]));
      for (const g of GAPS) { const names = ask(before.filter((x) => x.pick_no < no - g || x.draft_slot === seat), 8).candidates.map((c) => c.id); add(S[g], names.find((i) => !taken.has(i)), full, names, taken); }
      add(S.list, list.find((x) => !taken.has(x.id) && full.has(x.id)).id, full);
    }
  });
}
const out = { _meta: { label: 'REAL picks of real drafts; the loss is measured with the engine\'s own values', drafts: 2 * N, rounds: '3 to 14', reading: 'loss = points a week given up against the advice with all picks known', typed: 'typing the missing names in brings back exactly the full advice (draft.test.mjs)' }, missingPicks: {} };
for (const [g, s] of Object.entries(S)) (g === 'list' ? out : out.missingPicks)[g === 'list' ? 'topOfTheListInstead' : g] = { n: s.n, ...(g === 'list' ? {} : { firstNameGone: +(s.firstGone / s.n).toFixed(3), wholeListGone: +(s.noneLeft / s.n).toFixed(4) }), sameChoice: +(s.same / (s.n - s.noneLeft)).toFixed(3), pointsAWeekLost: +(s.loss / (s.n - s.noneLeft)).toFixed(3) };
writeFileSync(new URL('results/offline.json', import.meta.url), JSON.stringify(out, null, 1)); console.log(JSON.stringify(out));
