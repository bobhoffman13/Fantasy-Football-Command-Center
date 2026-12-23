/** Replays one draft readably.   node research/ffcc-2027/g-draft/show.mjs [--seat=5] [--seed=1] [--teams=12] [--sf] [--season=2023]
 *  Without --season: invented players (SYNTHETIC). With --season: a real preseason list from OUTSIDE the repository, and what the team scored afterwards. */
import { readFileSync } from 'node:fs';
import { advise, POS, suggestTrades } from './draft.mjs';
import { makeMock } from './mock.mjs';
import { engine, makeRoom, runDraft, STRATEGIES } from './simulate.mjs';

const a = Object.fromEntries(process.argv.slice(2).map((x) => { const [k, v] = x.replace(/^--/, '').split('='); return [k, v ?? true]; })), seat = +(a.seat || 5) - 1, seed = +(a.seed || 1), J = (u) => JSON.parse(readFileSync(new URL(u, import.meta.url))), room = J('params/room.json').managed, pc = (x) => (x == null ? '' : `${Math.round(100 * x)}%`);
const print = (no, s, j, c) => {
  if (s !== seat) return; const st = c.state(), r = c.round, x = advise({ ...st, picks: c.before, clock: no, mine: [no, ...st.mine.filter((m) => m > no)], rosters: new Map([...st.rosters].map(([t, l]) => [t, l.filter((p) => t !== seat || p.id !== c.board.ids[j])])) }, c.board, { room }); if (x.done) return;
  console.log(`\nRound ${r}, pick ${no} (next: ${x.nextPick ?? 'none'})   ${x.text}`); for (const k of x.candidates.slice(0, 4)) console.log(`   ${k.name.padEnd(24)} ${k.pos.padEnd(4)} ${k.score === 0 ? 'best choice        ' : `${k.score.toFixed(2)} points a week`} | still there next time ${pc(k.lasts)}${k.range ? ` (${pc(k.range[0])} to ${pc(k.range[1])})` : ''} | tier ${k.tier}`);
  console.log(`   waiting costs: ${Object.entries(x.waiting).filter(([p]) => p !== 'K' && p !== 'DEF').map(([p, w]) => `${p} ${w.cost.toFixed(1)}`).join(', ')} | took ${c.board.names[j]}`); };
const go = (o) => { const log = []; return runDraft({ ...o, watch: (no, s, j, c) => { c.before = log.slice(); print(no, s, j, c); log.push({ no, id: c.board.ids[j], pos: c.board.pos[j], owner: s, keeper: false }); } }); };
if (a.season) {
  const { FORMATS, scoreTeams, outcome } = await import('./season.mjs'), { setup } = await import('./replay.mjs'), cell = `${a.teams || 12}${a.sf ? 'sf' : 'one'}`, f = FORMATS[cell], { s, board, vor, nfl } = setup(+a.season, f, String(a.season)), o = { board, slots: f.slots, teams: f.teams, rounds: f.rounds, room: makeRoom({ teams: f.teams, seed, room, looseness: 0.8, board, nfl }), vor, engineRoom: room };
  const res = (d) => outcome(scoreTeams(s, d.rosters.map((r) => r.map((j) => board.src[j])), f), f.teams, s.usable, seat, { reg: s.reg, po: f.po }), e = res(go({ ...o, strategies: { [seat]: engine() } })), b = res(runDraft({ ...o, strategies: { [seat]: STRATEGIES.rule } }));
  console.log(`\nThis team scored ${e.points.toFixed(1)} points a week and won ${pc(e.allPlay)} of all possible matches; the same seat drafting by consensus plus the simple rule: ${b.points.toFixed(1)} and ${pc(b.allPlay)}. One draft proves nothing.`);
} else {
  const slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', ...(a.sf ? ['SUPER_FLEX'] : []), 'K', 'DEF'], m = makeMock({ seed, teams: +(a.teams || 12), slots, seat: seat + 1, curves: J('params/curves.json')['2026'], room, upTo: 0 }); console.log('SYNTHETIC: invented players and managers.');
  const d = go({ board: m.board, slots, teams: m.teams, rounds: m.rounds, room: makeRoom({ teams: m.teams, seed, room, board: m.board }), strategies: { [seat]: engine() }, engineRoom: room }); console.log(`\nTeam: ${d.rosters[seat].map((j) => `${m.board.names[j]} (${POS[m.board.pos[j]]})`).join(', ')}`);
}
