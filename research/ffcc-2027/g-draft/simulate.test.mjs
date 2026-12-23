import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeMock } from './mock.mjs';
import { STRATEGIES, MANAGERS, makeRoom, runDraft, overReplacement } from './simulate.mjs';
import { optimalLineup } from '../shared/js/lineup.mjs';

const J = (u) => JSON.parse(readFileSync(new URL(u, import.meta.url))), curves = J('params/curves.json')['2026'], room = J('params/room.json').managed;
test('every manager type and every strategy fills a legal line-up, nobody is drafted twice', () => {
  const m = makeMock({ curves, room, seed: 2 }), slots = m.league.roster_positions.filter((s) => s !== 'BN'), vor = overReplacement(m.board, slots, 12);
  for (const type of Object.keys(MANAGERS)) {
    const r = makeRoom({ teams: 12, seed: 9, room, board: m.board, nfl: ['T1'], mix: { [type]: MANAGERS[type] } }), d = runDraft({ board: m.board, slots, teams: 12, rounds: 15, room: r, vor }); assert.equal(new Set(d.rosters.flat()).size, 180, type);
    for (const t of d.rosters) assert.equal(optimalLineup(t.map((i) => ({ pos: ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'][m.board.pos[i]], value: 1 })), slots).unfilled.length, 0, type);
  }
  for (const [k, s] of Object.entries(STRATEGIES)) { const d = runDraft({ board: m.board, slots, teams: 12, rounds: 15, room: makeRoom({ teams: 12, seed: 4, room, board: m.board }), strategies: { 3: s }, vor }), n = [0, 0, 0, 0, 0, 0]; for (const i of d.rosters[3]) n[m.board.pos[i]]++; assert.equal(n[4], 1, k); assert.equal(n[5], 1, k); assert.ok(n[0] >= 1 && n[3] >= 1 && n[1] >= 2 && n[2] >= 2, k); }
});
test('same seed, same draft; another strategy meets the same managers', () => {
  const m = makeMock({ curves, room, seed: 2 }), slots = m.league.roster_positions.filter((s) => s !== 'BN'), vor = overReplacement(m.board, slots, 12), r = () => makeRoom({ teams: 12, seed: 4, room, board: m.board }), go = (s) => runDraft({ board: m.board, slots, teams: 12, rounds: 15, room: r(), strategies: { 11: s }, vor });
  assert.deepEqual(go(STRATEGIES.rule), go(STRATEGIES.rule)); assert.deepEqual(go(STRATEGIES.rule).picks.slice(0, 11), go(STRATEGIES.zeroRb).picks.slice(0, 11));
});
test('the reaching manager strays further from the list than the one who follows it', () => {
  const m = makeMock({ curves, room, seed: 2 }), slots = m.league.roster_positions.filter((s) => s !== 'BN'), stray = (type) => { let s = 0; for (let k = 0; k < 6; k++) { const d = runDraft({ board: m.board, slots, teams: 12, rounds: 15, room: makeRoom({ teams: 12, seed: k, room, board: m.board, mix: { [type]: MANAGERS[type] } }) }); d.picks.slice(0, 100).forEach((p) => { s += Math.abs(m.board.rank[m.board.index.get(p.id)] - p.no); }); } return s; }; assert.ok(stray('reach') > 1.4 * stray('adp'));
});
