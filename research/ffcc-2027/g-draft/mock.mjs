/** SYNTHETIC draft in the shape Sleeper sends it: invented players, teams and managers. For tests, the speed check and the demo. */
import { makeBoard, POS } from './draft.mjs';
import { runDraft, makeRoom, overReplacement } from './simulate.mjs';
import { rng, normal } from '../shared/js/prng.mjs';

const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'], KIND = { QB: ['Passer', 40], RB: ['Runner', 84], WR: ['Catcher', 100], TE: ['Tight', 40], K: ['Kicker', 24], DEF: ['Defence', 24] };
const place = { QB: (r) => 12 + 7.4 * r ** 1.05, RB: (r) => 1.9 * r ** 1.09, WR: (r) => 2.2 * r ** 1.04, TE: (r) => 14 + 11.5 * r, K: (r) => 145 + 4.5 * r, DEF: (r) => 118 + 6 * r };

export function makePlayers({ seed = 1, sf = false } = {}) {
  const g = rng(seed), all = []; for (const [p, [word, n]] of Object.entries(KIND)) for (let r = 1; r <= n; r++) all.push({ id: `${p}${r}`, name: `${word} ${r}`, pos: p, posRank: Math.max(1, r + normal(g) * 0.12 * r), team: `T${1 + Math.floor(g() * 32)}`, bye: 5 + Math.floor(g() * 10), at: place[p](r) * (p === 'QB' && sf ? 0.32 : 1) * (1 + 0.05 * normal(g)) });
  all.sort((a, b) => a.at - b.at).forEach((p, i) => { p.rank = i + 1; delete p.at; }); return all;
}
/** upTo: how many picks have been made. Everything a caller of readDraft() needs. */
export function makeMock({ seed = 1, teams = 12, slots = SLOTS, bench = 6, seat = 5, upTo = null, type = 'snake', reversal = 0, curves, room, scoring = { rec: 0.5 }, strategies = {} } = {}) {
  const players = makePlayers({ seed, sf: slots.includes('SUPER_FLEX') }), league = { total_rosters: teams, roster_positions: [...slots, ...Array(bench).fill('BN')], scoring_settings: scoring, settings: { type: 0 } }, rounds = slots.length + bench, board = makeBoard(players, { league, curves });
  board.team = board.ids.map((id) => players.find((p) => p.id === id).team); const d = runDraft({ board, slots, teams, rounds, bench, room: makeRoom({ teams, seed, room, board, nfl: ['T1', 'T2', 'T3'] }), strategies, engineRoom: room, vor: overReplacement(board, slots, teams) });
  const draft = { type, status: 'drafting', season: '2027', settings: { teams, rounds, reversal_round: reversal }, slot_to_roster_id: Object.fromEntries(Array.from({ length: teams }, (_, i) => [i + 1, i + 1])), draft_order: { me: seat } };
  const picks = d.picks.map((p) => ({ pick_no: p.no, round: Math.ceil(p.no / teams), draft_slot: p.owner + 1, roster_id: p.owner + 1, player_id: p.id, is_keeper: null, metadata: { position: POS[p.pos], first_name: 'Invented', last_name: p.id } }));
  return { draft, league, players: Object.fromEntries(players.map((p) => [p.id, p])), list: players, board, picks: upTo == null ? picks : picks.slice(0, upTo), allPicks: picks, me: { userId: 'me' }, rounds, teams };
}
