import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readDraft, makeBoard, advise, adviseRookies, bars, forecast, gain, masksOf, scenarios, tradePicks, suggestTrades, POS } from './draft.mjs';
import { makeMock, makePlayers } from './mock.mjs';
import { STRATEGIES, engine } from './simulate.mjs';
import { createPicks } from '../c-picks/picks.mjs';
import { optimalLineup } from '../shared/js/lineup.mjs';
import { rng } from '../shared/js/prng.mjs';

const J = (u) => JSON.parse(readFileSync(new URL(u, import.meta.url))), curves = J('params/curves.json')['2026'], room = J('params/room.json').managed, SF = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'K', 'DEF'];
const mock = (o = {}) => makeMock({ curves, room, ...o }), read = (m, x = {}) => readDraft({ ...m, ...x }), ask = (m, x = {}, o = {}) => advise(read(m, x), m.board, { room, ...o }), pickOf = (m, id, no) => ({ pick_no: no, player_id: id, roster_id: null });

test('snake turns: first and last slot, linear, third round reversal', () => {
  const mine = (o) => read(mock({ upTo: 0, ...o })).mine.slice(0, 5);
  assert.deepEqual(mine({ seat: 1 }), [1, 24, 25, 48, 49]); assert.deepEqual(mine({ seat: 12 }), [12, 13, 36, 37, 60]); assert.deepEqual(mine({ seat: 1, type: 'linear' }), [1, 13, 25, 37, 49]);
  assert.deepEqual(mine({ seat: 1, reversal: 3 }), [1, 24, 36, 37, 60]); assert.deepEqual(mine({ seat: 12, reversal: 3 }), [12, 13, 25, 48, 49]);
});
test('at the turn nobody picks in between, so everybody else lasts', () => {
  const a = ask(mock({ seat: 12, upTo: 11 })); assert.equal(a.now, true); assert.equal(a.nextPick, 13); for (const c of a.candidates) assert.ok(Math.abs(c.lasts - 1) < 1e-9);
});
test('the forecast loses exactly one player per pick in between', () => {
  const m = mock({ upTo: 30, seat: 7 }), s = read(m), f = forecast(s, m.board, { room, at: [s.mine[0], s.mine[1]] }), gone = (S) => { let k = 0; for (let i = 0; i < m.board.n; i++) if (!s.taken.has(m.board.ids[i])) k += 1 - S[i]; return k; };
  assert.ok(Math.abs(gone(f.chance[0]) - (s.mine[0] - s.clock)) < 1e-6); assert.ok(Math.abs(gone(f.chance[1]) - (s.mine[1] - s.clock - 1)) < 1e-6);
});
test('the bar a new player has to clear equals the exact line-up solver', () => {
  const g = rng(5), sets = [['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'], SF, ['QB', 'RB', 'WR', 'WR', 'REC_FLEX', 'WRRB_FLEX', 'FLEX', 'SUPER_FLEX']];
  for (let t = 0; t < 90; t++) {
    const slots = sets[t % 3], floor = [8 + 6 * g(), 7, 7, 6, 8, 8].map((x) => x + g()), rows = Array.from({ length: Math.floor(g() * 14) }, () => ({ pos: Math.floor(g() * 6), x: Float64Array.from({ length: 47 }, () => (g() < 0.2 ? 0 : 4 + 16 * g())) })), b = bars(rows, masksOf(slots), floor), s = Math.floor(g() * 47);
    const pool = rows.map((q) => ({ pos: POS[q.pos], v: q.x[s] })).filter((q) => q.v > 0); for (let p = 0; p < 6; p++) for (const _ of slots) pool.push({ pos: POS[p], v: floor[p] }); const base = optimalLineup(pool, slots, (q) => q.v).total;
    for (let p = 0; p < 6; p++) { const x = 30 * g(), w = optimalLineup([...pool, { pos: POS[p], v: x }], slots, (q) => q.v).total; assert.ok(Math.abs(w - base - Math.max(0, x - b.bar[s * 6 + p])) < 1e-9); }
  }
});
test('a run on a position: fewer good ones left, waiting costs more', () => {
  const m = mock({ upTo: 24, seat: 4 }), rbs = m.board.byPos[1].map((j) => m.board.ids[j]).filter((id) => !m.picks.some((p) => p.player_id === id)), before = ask(m), extra = rbs.slice(0, 6).map((id, i) => pickOf(m, id, 25 + i)), wrs = m.board.byPos[2].map((j) => m.board.ids[j]).filter((id) => !m.picks.some((p) => p.player_id === id)).slice(0, 6).map((id, i) => pickOf(m, id, 25 + i));
  const a = ask(m, { picks: [...m.picks, ...extra] }), b = ask(m, { picks: [...m.picks, ...wrs] }); assert.ok(a.waiting.RB.now < b.waiting.RB.now); assert.ok(before.candidates.length && a.candidates.length);
});
test('reaches lower the measured sharpness of the room, exact list picks raise it', () => {
  const m = mock({ upTo: 0, seat: 12 }), by = (f) => Array.from({ length: 11 }, (_, i) => pickOf(m, m.board.ids[f(i)], i + 1)), wild = ask(m, { picks: by((i) => 12 + 9 * i) }), tame = ask(m, { picks: by((i) => i) });
  assert.ok(wild.room.sharpness < 0.8 && tame.room.sharpness > 1.1, `${wild.room.sharpness} ${tame.room.sharpness}`); assert.equal(wild.candidates[0].score, 0);
});
test('a star who falls is taken', () => {
  const m = mock({ upTo: 0, seat: 8 }), ids = m.board.ids.filter((id) => id !== 'RB1').slice(0, 19), a = ask(m, { picks: ids.map((id, i) => pickOf(m, id, i + 1)) }); assert.equal(a.pick, 32);
  const now = readDraft({ ...m, picks: ids.slice(0, 16).map((id, i) => pickOf(m, id, i + 1)) }); assert.equal(now.mine[0], 17); assert.equal(advise(now, m.board, { room }).candidates[0].id, 'RB1');
});
test('missing and tied ranks: always the same order, unranked players last', () => {
  const list = makePlayers({ seed: 3 }).map((p, i) => ({ ...p, rank: i % 9 === 4 ? null : Math.ceil(p.rank / 3) })), a = makeBoard(list, { curves }), b = makeBoard([...list].reverse(), { curves }); assert.deepEqual(a.ids, b.ids); assert.deepEqual([...a.mu], [...b.mu]); assert.equal(a.noRank, list.filter((p) => p.rank == null).length);
  const last = Math.max(...list.map((p) => p.rank || 0)); for (const p of list) if (p.rank == null) assert.ok(a.rank[a.index.get(p.id)] > last); assert.ok([...a.rank].every(Number.isFinite) && [...a.mu].every(Number.isFinite));
});
test('a drafted player who is missing from the database', () => {
  const m = mock({ upTo: 20, seat: 9 }), picks = m.picks.map((p, i) => (i === 3 ? { ...p, player_id: 'new-guy' } : i === 5 ? { ...p, player_id: 'ghost', metadata: {} } : p)), s = read(m, { picks }); assert.equal(s.picks[3].pos, POS.indexOf(m.picks[3].metadata.position)); assert.equal(s.picks[5].pos, -1);
  assert.ok(s.problems.some((x) => x.includes('unknown'))); assert.ok(advise(s, m.board, { room }).candidates.length);
});
test('traded picks and stale ownership: the owner of the pick counts, not the seat', () => {
  const m = mock({ upTo: 0, seat: 5 }), t = [{ season: '2027', round: 2, roster_id: 5, owner_id: 9 }, { season: '2027', round: 1, roster_id: 3, owner_id: 5 }, { season: '2026', round: 3, roster_id: 5, owner_id: 1 }]; assert.deepEqual(read(m, { tradedPicks: t }).mine.slice(0, 4), [3, 5, 29, 44]);
  const picks = m.allPicks.slice(0, 20).map((p) => (p.pick_no === 20 ? { ...p, roster_id: 9, picked_by: 'me' } : p)), s = read(m, { picks }); assert.equal((s.rosters.get(5) || []).length, 1); assert.equal(s.rosters.get(9).length, 3);
});
test('order of arrival, bursts and a lost connection do not matter', () => {
  const m = mock({ upTo: 47, seat: 2 }), mix = [...m.picks].sort((a, b) => ((a.pick_no * 7919) % 101) - ((b.pick_no * 7919) % 101)); assert.deepEqual(ask(m, { picks: mix }), ask(m));
  const late = read(m, { picks: m.allPicks.slice(0, 57) }); let step; for (let k = 47; k <= 57; k++) step = read(m, { picks: m.allPicks.slice(0, k) }); assert.deepEqual(advise(step, m.board, { room }), advise(late, m.board, { room }));
  const gap = read(m, { picks: m.picks.filter((p) => p.pick_no !== 40) }); assert.deepEqual(gap.missing, [40]); assert.equal(gap.clock, 48); assert.ok(gap.problems[0].includes('40'));
});
test('ten picks typed in while offline, then the real ones arrive', () => {
  const m = mock({ upTo: 30, seat: 2 }), typed = m.allPicks.slice(30, 40).map((p) => ({ player_id: p.player_id })), off = read(m, { manual: typed }); assert.equal(off.clock, 41);
  assert.deepEqual(advise(off, m.board, { room, learn: false }), advise(read(m, { picks: m.allPicks.slice(0, 40) }), m.board, { room, learn: false })); assert.equal(read(m, { picks: m.allPicks.slice(0, 44), manual: typed }).clock, 45);
  const wrong = read(m, { picks: m.allPicks.slice(0, 44), manual: [{ player_id: m.allPicks[60].player_id, pick_no: 35 }] }); assert.ok(!wrong.taken.has(m.allPicks[60].player_id));
});
test('an undone pick brings back the earlier advice exactly', () => { const m = mock({ upTo: 52, seat: 6 }), a = ask(m); ask(m, { picks: m.allPicks.slice(0, 53) }); assert.deepEqual(ask(m, { picks: m.allPicks.slice(0, 53).slice(0, -1) }), a); });
test('paused, finished, auction and unknown seat', () => {
  const m = mock({ upTo: 10, seat: 11 }); assert.ok(ask(m, { draft: { ...m.draft, status: 'paused' } }).candidates.length); assert.ok(ask(m, { draft: { ...m.draft, status: 'paused' } }).problems[0].includes('paused')); assert.equal(ask(m, { picks: m.allPicks }).done, true);
  assert.equal(ask(m, { draft: { ...m.draft, type: 'auction' } }).done, true); const s = read(m, { me: { userId: 'nobody' } }); assert.ok(s.problems[0].includes('which team')); assert.equal(advise(s, m.board, { room }).done, true);
});
test('keepers are gone, sit on their team and do not move the clock', () => {
  const m = mock({ upTo: 5, seat: 4 }), k = [{ pick_no: 45, player_id: 'WR2', roster_id: 4, is_keeper: true }, { pick_no: 60, player_id: 'QB1', roster_id: 12, is_keeper: true }], clean = m.picks.filter((p) => !['WR2', 'QB1'].includes(p.player_id)).map((p, i) => ({ ...p, pick_no: i + 1 })), s = read(m, { picks: [...clean, ...k] });
  assert.equal(s.clock, clean.length + 1); assert.ok(!s.mine.includes(45)); assert.ok(s.rosters.get(4).some((p) => p.id === 'WR2')); assert.ok(!advise(s, m.board, { room }).candidates.some((c) => c.id === 'WR2' || c.id === 'QB1'));
});
test('every seat ends with a legal line-up, one kicker, one defence; last rounds are used for them', () => {
  for (const [slots, bench] of [[undefined, 6], [SF, 6]]) for (const seat of [1, 6, 12]) {
    const o = { seed: 40 + seat, ...(slots ? { slots } : {}), bench }, m = mock({ ...o, strategies: { [seat - 1]: engine({ depth: 1 }) } }), mine = m.allPicks.filter((p) => p.roster_id === seat), pos = mine.map((p) => p.metadata.position), L = m.league.roster_positions.filter((s) => s !== 'BN');
    assert.equal(mine.length, m.rounds); assert.equal(optimalLineup(pos.map((x) => ({ pos: x, value: 1 })), L).unfilled.length, 0); assert.equal(pos.filter((x) => x === 'K').length, 1); assert.equal(pos.filter((x) => x === 'DEF').length, 1); assert.ok(pos.slice(0, -2).every((x) => x !== 'K' && x !== 'DEF'));
  }
});
test('filled positions stop being attractive; league rules move values the right way', () => {
  const m = mock({ upTo: 0, seat: 1 }), nd = (rows, slots = m.league.roster_positions.filter((s) => s !== 'BN')) => bars(rows, masksOf(slots), m.board.floor), x = (id) => { const j = m.board.index.get(id); return { pos: m.board.pos[j], x: scenarios(id, m.board.mu[j], m.board.sd[j], m.board.plays[j]) }; }, g = (b, id) => { const j = m.board.index.get(id); return gain(b.bar, m.board.pos[j], m.board.mu[j], m.board.sd[j], m.board.plays[j]); };
  assert.ok(g(nd([x('QB2')]), 'QB3') < 0.5 * g(nd([]), 'QB3')); assert.ok(g(nd([x('QB2')], SF), 'QB3') > 2 * g(nd([x('QB2')]), 'QB3'));
  const te = makeBoard(m.list, { league: { ...m.league, scoring_settings: { rec: 0.5, bonus_rec_te: 0.5 } }, curves }), i = te.index.get('TE1'); assert.ok(te.mu[i] > m.board.mu[m.board.index.get('TE1')] + 1); assert.equal(te.mu[te.index.get('WR1')], m.board.mu[m.board.index.get('WR1')]);
});
test('your own ranks change the value, not the forecast of the others', () => {
  const m = mock({ upTo: 14, seat: 4 }), liked = m.list.map((p) => ({ ...p, myRank: p.id === 'WR30' ? 1 : p.rank })), b = makeBoard(liked, { league: m.league, curves }), s = read(m), i = b.index.get('WR30'); assert.ok(b.mu[i] > m.board.mu[i] + 2);
  const f = forecast(s, b, { room, at: [s.mine[0]] }).chance[0], f0 = forecast(s, m.board, { room, at: [s.mine[0]] }).chance[0]; assert.deepEqual(f, f0); assert.ok(advise(s, b, { room }).candidates.some((c) => c.id === 'WR30'));
});
test('advice never changes its inputs and repeats exactly', () => { const m = mock({ upTo: 33, seat: 10 }), s = read(m), copy = structuredClone(s), b = structuredClone(m.board), a = advise(s, m.board, { room }); assert.deepEqual(advise(s, m.board, { room }), a); assert.deepEqual(s, copy); assert.deepEqual(m.board, b); });
test('pick trades: nothing for nothing, more is better, offers are fair for the other side', () => {
  const m = mock({ upTo: 26, seat: 8 }), s = read(m), t = tradePicks(s, m.board, { give: [s.mine[0]], get: [s.clock], room }); assert.ok(t.you > 0 && t.them < 0); assert.equal(tradePicks(s, m.board, { give: [s.clock], get: [s.mine[0]], room }).ok, false);
  for (const o of suggestTrades(s, m.board, { room, reach: 4 })) assert.ok(o.them >= 0 && o.you > 0);
});
test('rookie draft: uses the pick engine of workstream C, traded picks, wait when he lasts', () => {
  const params = J('../shared/params/picks.json'), league = { total_rosters: 12, roster_positions: SF, settings: { type: 2 } }, picks = createPicks({ params, league, nextDraft: '2027' }), rookies = Array.from({ length: 40 }, (_, i) => ({ id: `r${i + 1}`, name: `Rookie ${i + 1}`, pos: ['RB', 'WR', 'QB', 'TE'][i % 4], rank: i + 1, value: 9000 * Math.exp(-0.07 * i), nflPick: 4 * (i + 1) }));
  const draft = { type: 'linear', status: 'drafting', season: '2027', settings: { teams: 12, rounds: 4 }, slot_to_roster_id: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, i + 1])) }, state = readDraft({ draft, league, picks: rookies.slice(0, 3).map((r, i) => ({ pick_no: i + 1, player_id: r.id, roster_id: i + 1, metadata: { position: r.pos } })), tradedPicks: [{ season: '2027', round: 1, roster_id: 5, owner_id: 4 }], me: { rosterId: 4 } });
  assert.deepEqual(state.mine.slice(0, 3), [4, 5, 16]); const a = adviseRookies(state, rookies, picks); assert.equal(a.now, true); assert.equal(a.candidates[0].id, 'r4');
  const mine = rookies.map((r) => (r.id === 'r9' ? { ...r, value: 9000 * Math.exp(-0.07 * 2.9) } : r)), wait = adviseRookies(state, mine, picks); assert.equal(wait.candidates[0].id, 'r4', 'the ninth on everybody else\'s list is still there one pick later');
});
