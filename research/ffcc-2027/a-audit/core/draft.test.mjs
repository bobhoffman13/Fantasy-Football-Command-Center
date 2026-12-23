// Draft room: pick ownership, order, and the draft assistant, through the real Draft view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setWorld, renderView, settle, person, personName, intervals, ME } from './harness.mjs';
import { recommendDraftPicks, starterTargets } from '../../../../js/lib/draftstrategy.js';
import { rng } from '../../shared/js/prng.mjs';

const todo = { todo: true };
const N = 12, CYCLE = ['RB', 'WR', 'WR', 'RB', 'QB', 'WR', 'RB', 'TE'];
const LEAGUE = { roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF', 'BN', 'BN', 'BN', 'BN', 'BN', 'BN'], draft_id: 'd1' };
const players = {}, rankings = [];
for (let i = 0; i < 220; i++) { const id = String(1000 + i), pos = CYCLE[i % 8]; players[id] = person(id, personName(i), pos); rankings.push({ rank: i + 1, name: personName(i), pos, team: 'KC', lifetimeValue: null, lifetimeValueChange: null }); }
const rosters = Array.from({ length: N }, () => ({ players: [], starters: [] }));

// Order of slots, written from the rules: snake turns every round; third-round reversal repeats round 2's order in round 3.
const slotAt = (P, type, reversal = 0) => { const round = Math.ceil(P / N), k = (P - 1) % N; let back = type === 'snake' && round % 2 === 0; if (type === 'snake' && reversal && round >= reversal) back = !back; return back ? N - k : k + 1; };
const order = (type, reversal, me) => ({ draft_id: 'd1', status: 'drafting', type, season: '2027', draft_order: Object.fromEntries(Array.from({ length: N }, (_, i) => [i + 1 === me ? ME : `x${i + 1}`, i + 1])),
  slot_to_roster_id: Object.fromEntries(Array.from({ length: N }, (_, i) => [i + 1, i + 1 === me ? 1 : i + 1 <= me ? i + 2 : i + 1])), settings: { teams: N, rounds: 15, reversal_round: reversal, player_type: 0 } });
const made = (count, d) => Array.from({ length: count }, (_, i) => { const P = i + 1, slot = slotAt(P, d.type, d.settings.reversal_round), r = d.slot_to_roster_id[slot]; return { pick_no: P, round: Math.ceil(P / N), draft_slot: slot, roster_id: r, picked_by: r === 1 ? ME : `u${r}`, player_id: String(1000 + i), is_keeper: null }; });
async function room({ type = 'snake', reversal = 0, me = 1, count = 0, edit = (p) => p, traded = [], status = 'drafting', settings = {}, rows = rankings, own = rosters } = {}) {
  const d = order(type, reversal, me); d.status = status; Object.assign(d.settings, settings);
  await setWorld({ players, rankings: rows, rosters: own, isDynasty: false, league: LEAGUE, draft: d, picks: edit(made(count, d)), draftTraded: traded });
  const v = await renderView('draft');
  return { v, d, line: v.host.querySelector('.draft-pickline')?.textContent || '', recs: v.host.querySelectorAll('.draft-rec').map((r) => ({ rank: Number(r.querySelector('.badge').textContent.slice(1)), why: r.querySelector('.draft-rec-why').textContent })),
    chips: Object.fromEntries(v.host.querySelectorAll('.draft-pos-chip').map((c) => [c.querySelector('.dp-pos').textContent, Number(c.querySelector('.dp-count').textContent)])),
    markers: v.host.querySelectorAll('.dpm-label').map((m) => Number(m.textContent.match(/#(\d+)/)?.[1] || 0)) };
}

// --- CORE-15 --------------------------------------------------------------------------------------
test('DEFECT CORE-15 on the clock, the assistant does not know how long you wait for your next pick', async () => {
  const turn = await room({ type: 'snake', me: 12, count: 11 });   // pick 12, then 13: nobody in between
  const long = await room({ type: 'linear', me: 12, count: 11 });  // pick 12, then 24: eleven players go first
  assert.match(turn.line, /on the clock/); assert.match(long.line, /on the clock/);
  assert.deepEqual(turn.recs, long.recs, 'same picks, same reasons');
  assert.ok(long.recs.every((r) => !/likely gone/.test(r.why)));
});
test('DEFECT CORE-15 while you wait, its "top 3 picks now" are players who will be gone', async () => {
  const x = await room({ me: 1, count: 1 }); // 22 players go before my next pick
  assert.match(x.line, /~22 off the board first/);
  assert.deepEqual(x.recs.map((r) => r.rank), [3, 2, 5]);
  assert.ok(x.recs.every((r) => /likely gone by your next pick/.test(r.why)), 'and it counts that in their favour');
});
test('CORE-15 expected: on the clock, urgency looks at the pick after this one; while waiting, only players likely to last are listed', todo, async () => {
  const long = await room({ type: 'linear', me: 12, count: 11 });
  assert.ok(long.recs.some((r) => /likely gone/.test(r.why)));
  assert.ok((await room({ me: 1, count: 1 })).recs.every((r) => r.rank > 15));
});

// --- CORE-16 --------------------------------------------------------------------------------------
const lastRound = () => {
  const targets = starterTargets(LEAGUE.roster_positions), skill = ['WR', 'RB', 'QB', 'WR', 'RB', 'TE', 'WR'], pos = (i) => (i >= 11 && i % 5 === 1 ? 'K' : skill[i % 7]);
  const available = Array.from({ length: 30 }, (_, i) => ({ playerId: `p${i}`, name: `p${i}`, rank: 165 + i, positions: [pos(i)], pos: pos(i), lifetimeValue: null }));
  return recommendDraftPicks({ available, targets, myCounts: { QB: 2, RB: 5, WR: 5, TE: 1, K: 0, DEF: 1 }, leagueDemand: { K: 2 }, recentPositions: ['K', 'DEF', 'WR', 'K'], picksUntilNext: 0, teamsCount: 12 });
};
test('DEFECT CORE-16 last round, no kicker yet, the best one eleven places down the board: three more bench players are recommended', () => {
  assert.ok(!lastRound().some((r) => r.player.pos === 'K'), lastRound().map((r) => r.player.pos).join());
});
test('CORE-16 expected: once the picks left equal the empty starting slots, only those positions are recommended', todo, () => {
  assert.equal(lastRound()[0].player.pos, 'K');
});
test('DEFECT CORE-16 starting demand: a defensive flex counts as RB/WR, a receiver flex as half a running back, and tight ends get no share of FLEX', () => {
  assert.deepEqual(starterTargets(['RB', 'WR', 'TE', 'IDP_FLEX']), { QB: 0, RB: 1.5, WR: 1.5, TE: 1, K: 0, DEF: 0 });
  assert.deepEqual(starterTargets(['RB', 'WR', 'TE', 'REC_FLEX']), { QB: 0, RB: 1.5, WR: 1.5, TE: 1, K: 0, DEF: 0 });
});

// --- CORE-17 --------------------------------------------------------------------------------------
// I traded away my round 2 pick (made by roster 5) and bought roster 7's round 3 pick (auto-picked: picked_by is empty).
const trades = [{ round: 2, roster_id: 1, owner_id: 5, previous_owner_id: 1, season: '2027' }, { round: 3, roster_id: 7, owner_id: 1, previous_owner_id: 7, season: '2027' }];
const afterTrades = (ps) => ps.map((p) => (p.round === 2 && p.draft_slot === 1 ? { ...p, roster_id: 5, picked_by: 'u5' } : p.round === 3 && p.draft_slot === 7 ? { ...p, roster_id: 1, picked_by: '' } : p));
test('DEFECT CORE-17 traded picks: the player another team took with my old pick is on my roster, the one I got is not', async () => {
  const x = await room({ count: 36, edit: afterTrades, traded: trades });
  assert.deepEqual([x.chips.RB, x.chips.TE], [2, 1]); // really three running backs and no tight end
});
test('CORE-17 expected: a pick belongs to the roster in pick.roster_id', todo, async () => {
  const x = await room({ count: 36, edit: afterTrades, traded: trades });
  assert.deepEqual([x.chips.RB, x.chips.TE], [3, 0]);
});

// --- CORE-18 --------------------------------------------------------------------------------------
test('DEFECT CORE-18 third-round reversal is ignored: "on the clock" eleven picks early', async () => {
  const x = await room({ reversal: 3, count: 24 });
  assert.match(x.line, /Round 3, #25 overall — on the clock/);
  assert.equal(Array.from({ length: 24 }, (_, i) => 25 + i).find((P) => slotAt(P, 'snake', 3) === 1), 36);
});
test('CORE-18 expected: draft.settings.reversal_round is honoured', todo, async () => {
  assert.match((await room({ reversal: 3, count: 24 })).line, /Round 3, #36 overall/);
});

// --- CORE-31 --------------------------------------------------------------------------------------
test('DEFECT CORE-31 a rookies-only draft recommends veterans, and a room opened before the start never goes live', async () => {
  for (const p of Object.values(players)) p.years_exp = 5; // nobody here is a rookie
  const x = await room({ type: 'linear', settings: { player_type: 1, rounds: 4 } });
  assert.equal(x.recs.length, 3);
  const before = intervals.length;
  await room({ status: 'pre_draft' });
  assert.equal(intervals.length, before, 'no refresh is scheduled');
  await room({ status: 'drafting' });
  assert.equal(intervals.length, before + 1);
});
test('CORE-31 expected: player_type 1 lists rookies only; a draft that has not started is polled too', todo, async () => {
  assert.equal((await room({ type: 'linear', settings: { player_type: 1, rounds: 4 } })).recs.length, 0);
});

// --- what is right --------------------------------------------------------------------------------
test('VERIFIED CORRECT: my upcoming picks in snake and linear drafts, with random traded picks, equal an independent list', async () => {
  const r = rng(31);
  for (const type of ['snake', 'linear']) for (let k = 0; k < 8; k++) {
    const me = 1 + Math.floor(r() * N), count = Math.floor(r() * 40), d = order(type, 0, me), traded = [], owner = {};
    for (let i = 0; i < 25; i++) { const round = 1 + Math.floor(r() * 15), from = 1 + Math.floor(r() * N), to = r() < 0.4 ? 1 : 1 + Math.floor(r() * N); owner[`${round}:${from}`] = to; traded.push({ round, roster_id: from, owner_id: to, previous_owner_id: from, season: '2027' }); }
    const want = [];
    for (let P = count + 1; P <= 180; P++) { const base = d.slot_to_roster_id[slotAt(P, type)], round = Math.ceil(P / N); if ((owner[`${round}:${base}`] ?? base) === 1) want.push(P); }
    const x = await room({ type, me, count, traded });
    assert.match(x.line, new RegExp(`#${want[0]} overall`));
    if (want.length > 1) assert.match(x.line, new RegExp(`${want.length} of your picks remaining`));
    const shown = x.markers.filter(Boolean);
    assert.deepEqual(shown, want.filter((P) => P !== count + 1).slice(0, shown.length));
  }
});
test('VERIFIED CORRECT: rostered and drafted players leave the board at once; an auction gets no pick projection', async () => {
  const own = rosters.map((t, i) => ({ ...t, players: i === 3 ? ['1000'] : [] }));
  const x = await room({ own, count: 0, edit: () => [{ pick_no: 1, round: 1, draft_slot: 1, roster_id: 1, picked_by: ME, player_id: '1001' }] });
  assert.ok(!x.v.text().includes(`${personName(0)}KC`) && !x.v.host.querySelectorAll('.pr-name').some((n) => [personName(0), personName(1)].includes(n.textContent)));
  assert.equal((await room({ type: 'auction' })).line, '');
  void settle;
});
