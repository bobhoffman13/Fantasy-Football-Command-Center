// Draft pick ownership, the draft board and the draft assistant, through the app's real Draft view.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defect } from '../defect.mjs';
import { app, appSource, setWorld, renderView, settle, calls, intervals, table, starts, withLv, homeCard, closeHome, ME } from './world.mjs';
import { rng } from '../../shared/js/prng.mjs';

const T = 12, SLOT = (rid) => ((rid + 4) % T) + 1; // draft slot of each roster: mine (roster 1) is slot 6
const order = Object.fromEntries(Array.from({ length: T }, (_, i) => [i === 0 ? ME : `u${i + 1}`, SLOT(i + 1)]));
const slotMap = Object.fromEntries(Array.from({ length: T }, (_, i) => [SLOT(i + 1), i + 1]));
const rookies = (n) => Array.from({ length: n }, (_, i) => ({ pos: ['RB', 'WR', 'WR', 'QB', 'TE'][i % 5], rank: 30 + i * 3, years_exp: 0, age: 21 }));
const draftObj = (o = {}) => ({ draft_id: 'd1', status: 'drafting', type: 'linear', season: '2027', draft_order: order, slot_to_roster_id: slotMap, ...o, settings: { teams: T, rounds: 4, reversal_round: 0, player_type: 1, ...(o.settings || {}) } });
const world = async (t, over = {}) => setWorld({ players: t.players, rosters: t.squads.map((s) => ({ players: s, starters: starts(s) })), rankings: withLv(t.rows), nfl: { season_type: 'off', display_week: 0, week: 0 }, draft: draftObj(), ...over });
const slotAt = (P, { snake, reversal = 0 }) => { const r = Math.floor((P - 1) / T) + 1, i = (P - 1) % T; let rev = snake && r % 2 === 0; if (snake && reversal && r >= reversal) rev = !rev; return rev ? T - i : i + 1; };
const markers = (v) => v.host.querySelectorAll('.draft-pick-marker').map((m) => m.textContent), line = (v) => v.host.querySelector('.draft-pickline')?.textContent || '';
const numbers = (v) => { const all = markers(v).map((x) => x.match(/#(\d+) overall/)?.[1]).filter(Boolean).map(Number); const first = line(v).match(/#(\d+) overall/); return [...new Set([...(first ? [Number(first[1])] : []), ...all])].sort((a, b) => a - b); };
const refresh = async (v) => { await v.host.querySelectorAll('.btn').find((b) => /Refresh/.test(b.textContent)).click(); await settle(v.host); };

test('[right] the board shows exactly the picks the owner holds: 60 random drafts with picks traded once, twice and back (linear and snake; 3, 4 and 5 rounds)', async () => {
  const r = rng(11); let twice = 0, back = 0, traded = 0;
  for (let k = 0; k < 60; k++) {
    const rounds = 3 + (k % 3), snake = k % 2 === 1, owner = new Map(), prev = new Map();
    for (let e = 0; e < 30; e++) { // trades in time order; about a third concern my own team
      const key = `${1 + Math.floor(r() * rounds)}:${r() < 0.4 ? 1 : 1 + Math.floor(r() * T)}`, from = owner.get(key) ?? Number(key.split(':')[1]);
      const to = r() < 0.3 ? 1 : r() < 0.2 ? Number(key.split(':')[1]) : 1 + Math.floor(r() * T); if (to === from) continue;
      if (owner.has(key)) twice++; prev.set(key, from); owner.set(key, to); if (to === Number(key.split(':')[1])) back++; traded++;
    }
    const rows = [...owner].map(([key, o]) => ({ season: '2027', round: Number(key.split(':')[0]), roster_id: Number(key.split(':')[1]), previous_owner_id: prev.get(key), owner_id: o }));
    const nextYear = rows.slice(0, 5).map((x) => ({ ...x, season: '2028', owner_id: 1 })); // other seasons must not leak in
    const half = k % 4 === 0; // sometimes Sleeper's draft list is empty and only the league list has the trades
    const t = table({ extra: rookies(70) });
    await world(t, { draft: draftObj({ type: snake ? 'snake' : 'linear', settings: { rounds } }), draftTraded: half ? [] : rows, leagueTraded: [...rows, ...nextYear] });
    const v = await renderView('draft');
    const mine = []; for (let P = 1; P <= T * rounds; P++) { const rd = Math.floor((P - 1) / T) + 1, rid = slotMap[slotAt(P, { snake })]; if ((owner.get(`${rd}:${rid}`) ?? rid) === 1) mine.push(P); }
    assert.deepEqual(numbers(v), mine, `world ${k}`); v.cleanup?.();
  }
  assert.ok(twice > 100 && back > 30 && traded > 800, `${traded} trades, ${twice} repeated, ${back} back to the original owner`);
});

defect('A2-25', 'a trade made during the draft never reaches an open board: it keeps saying "your pick, on the clock" for a pick the owner has traded away', {
  run: async () => {
    const t = table({ extra: rookies(70) }), traded = [], picks = [];
    for (let P = 1; P < 6; P++) picks.push({ pick_no: P, round: 1, draft_slot: P, roster_id: slotMap[P], picked_by: `u${slotMap[P]}`, player_id: t.free[P - 1] });
    await world(t, { draftTraded: traded, leagueTraded: traded, picks: () => picks });
    const v = await renderView('draft'), before = line(v);
    traded.push({ season: '2027', round: 1, roster_id: 1, previous_owner_id: 1, owner_id: 2 }); // I send pick 1.06 to roster 2 ...
    traded.push({ season: '2027', round: 1, roster_id: slotMap[9], previous_owner_id: slotMap[9], owner_id: 1 }); // ... and get 1.09
    const { advance } = await import('./world.mjs'); advance(10 * 60e3);
    await refresh(v); const after = line(v); v.cleanup?.(); return { before, after };
  },
  now: (r) => { assert.match(r.before, /#6 overall — on the clock/); assert.match(r.after, /#6 overall — on the clock/); },
  want: (r) => assert.match(r.after, /#9 overall/),
});

defect('A2-22', 'a board opened before the draft starts stays on "Not started", never refreshes itself and Refresh does not repair it', {
  run: async () => {
    const t = table({ extra: rookies(70) }); let status = 'pre_draft', picks = []; const n0 = intervals.length;
    await world(t, { draft: () => draftObj({ status }), drafts: [draftObj({ status })], picks: () => picks });
    const v = await renderView('draft'); const polls = intervals.length - n0;
    status = 'drafting'; picks = [1, 2, 3].map((P) => ({ pick_no: P, round: 1, draft_slot: P, roster_id: slotMap[P], picked_by: `u${slotMap[P]}`, player_id: t.free[P - 1] }));
    const { advance } = await import('./world.mjs'); advance(10 * 60e3); await refresh(v);
    const s = v.host.querySelector('.draft-status').textContent; v.cleanup?.(); return { s, polls, pollsAfter: intervals.length - n0 };
  },
  now: (r) => { assert.match(r.s, /Not started/); assert.match(r.s, /3 picks made/); assert.equal(r.pollsAfter, 0); },
  want: (r) => { assert.match(r.s, /Live/); assert.ok(r.pollsAfter > 0); },
});

defect('A2-23', 'after trading away his first-round pick the owner\'s roster still receives the player taken with it, and an autopicked player from an acquired pick is missing', {
  run: async () => {
    const t = table({ extra: rookies(70) }), qb = t.free[3], te = t.free[4]; // a rookie quarterback and tight end
    const traded = [{ season: '2027', round: 1, roster_id: 1, previous_owner_id: 1, owner_id: 2 }, { season: '2027', round: 1, roster_id: slotMap[7], previous_owner_id: slotMap[7], owner_id: 1 }];
    const picks = [{ pick_no: 6, round: 1, draft_slot: 6, roster_id: 2, picked_by: 'u2', player_id: qb }, { pick_no: 7, round: 1, draft_slot: 7, roster_id: 1, picked_by: '', player_id: te }]; // roster_id is always present in Sleeper's payload
    await world(t, { draftTraded: traded, leagueTraded: traded, picks }); const v = await renderView('draft');
    const chip = (pos) => Number(v.host.querySelectorAll('.draft-pos-chip').find((c) => c.querySelector('.dp-pos').textContent === pos).querySelector('.dp-count').textContent);
    const out = { QB: chip('QB'), TE: chip('TE') }; v.cleanup?.(); return out;
  },
  now: (r) => assert.deepEqual(r, { QB: 2, TE: 2 }), // I roster 1 QB and 2 TE before the draft; the quarterback went to roster 2, the tight end came to me
  want: (r) => assert.deepEqual(r, { QB: 1, TE: 3 }),
});

defect('A2-40', 'third-round reversal is ignored: from round 3 on every projected pick of a snake draft is in the wrong place', {
  run: async () => { const t = table({ extra: rookies(120) }); await world(t, { draft: draftObj({ type: 'snake', settings: { rounds: 6, reversal_round: 3 } }) }); const v = await renderView('draft'), got = numbers(v); v.cleanup?.(); const want = []; for (let P = 1; P <= 72; P++) if (slotAt(P, { snake: true, reversal: 3 }) === SLOT(1)) want.push(P); return { got, want }; },
  now: (r) => { assert.deepEqual(r.got, [6, 19, 30, 43, 54, 67]); assert.deepEqual(r.want, [6, 19, 31, 42, 55, 66]); },
  want: (r) => assert.deepEqual(r.got, r.want),
});

defect('A2-24', 'in a rookies-only draft the assistant recommends unrostered veterans, who cannot be drafted', {
  run: async () => { const t = table({ extra: [{ pos: 'RB', rank: 20, years_exp: 8, age: 30 }, { pos: 'QB', rank: 25, years_exp: 9, age: 33 }, ...rookies(40)] }); await world(t); const v = await renderView('draft'), recs = v.host.querySelectorAll('.draft-rec').map((r) => r.querySelector('.pr-name').textContent); v.cleanup?.(); return { recs, vets: t.free.slice(0, 2).map(t.nameOf) }; },
  now: (r) => assert.ok(r.vets.some((n) => r.recs.includes(n)), r.recs.join(', ')),
  want: (r) => assert.ok(!r.vets.some((n) => r.recs.includes(n)), r.recs.join(', ')),
});

defect('A2-43', 'on the clock the assistant gives the same advice whether the owner picks again next or 22 picks later, although it says it weighs who survives', {
  // Slot 12 of a snake: pick 12 is followed at once by pick 13. Slot 1: pick 13 would be 23 picks after pick 1 - same board, same roster.
  run: async () => {
    const { recommendDraftPicks } = await app('lib/draftstrategy.js');
    const available = table().rows.map((r) => ({ playerId: r.id, name: r.name, rank: r.rank, positions: [r.pos], pos: r.pos, team: r.team, lifetimeValue: null }));
    const base = { available, myCounts: {}, targets: { QB: 1, RB: 2.5, WR: 2.5, TE: 1 }, leagueDemand: { QB: 11, RB: 11, WR: 11, TE: 11 }, recentPositions: [], teamsCount: 12 };
    // draft.js always passes picksUntilNext = 0 on the clock (myPicks[0].before); the distance to the pick after that is never passed at all.
    const src = appSource('views/draft.js');
    return { top: recommendDraftPicks({ ...base, picksUntilNext: 0 }).map((x) => x.player.rank), u: recommendDraftPicks({ ...base, picksUntilNext: 0 }).map((x) => x.components.urgency), passes: /picksUntilNext: myPicks\[0\]\?\.before/.test(src), following: /myPicks\[1\]/.test(src) };
  },
  now: (r) => { assert.ok(r.passes && !r.following); assert.ok(r.u.every((x) => x <= 0.5), 'nobody is ever "likely gone" on the clock'); },
  want: (r) => assert.ok(r.following || !r.passes, 'the distance to the following pick has to reach the model'),
});

defect('A2-29', 'the plan calls paying "a future 1st" defensible for a team that has already traded every first: no page outside the draft board looks up who owns which pick', {
  run: async () => {
    const t = table(), traded = [2027, 2028, 2029].map((s) => ({ season: String(s), round: 1, roster_id: 1, previous_owner_id: 1, owner_id: 5 })); calls.length = 0;
    await setWorld({ players: t.players, rosters: t.squads.map((s, i) => ({ players: s, starters: starts(s), wins: 9 - i > 0 ? 9 - i : 0, losses: Math.min(9, i), fpts: 1200 - i })), rankings: withLv(t.rows), market: Object.fromEntries(withLv(t.rows).map((r) => [r.id, r.lifetimeValue])), leagueTraded: traded });
    const p = await homeCard(); await closeHome(p); for (const s of ['tradefinder', 'targets']) await renderView(s);
    return { guard: p.rows.map((r) => r.guardrail), asked: calls.filter((c) => /traded_picks/.test(c)).length };
  },
  now: (r) => { assert.ok(r.guard.some((g) => /Paying a future 1st is defensible/.test(g))); assert.equal(r.asked, 0); },
  want: (r) => assert.ok(!r.guard.some((g) => /Paying a future 1st is defensible/.test(g)), 'look the picks up, or do not mention them'),
});

defect('A2-50', 'in a startup draft the board takes trades of this year\'s ROOKIE picks for trades of startup picks: it hides the owner\'s own 1st and 2nd round picks and shows one he never had', {
  // A new dynasty league with a veteran startup and a separate rookie draft in the same season. The owner has sold his rookie 1st and 2nd and bought another rookie 1st.
  run: async () => {
    const t = table({ extra: rookies(70) }), rookieTrades = [{ season: '2027', round: 1, roster_id: 1, previous_owner_id: 1, owner_id: 4 }, { season: '2027', round: 2, roster_id: 1, previous_owner_id: 1, owner_id: 4 }, { season: '2027', round: 1, roster_id: 9, previous_owner_id: 9, owner_id: 1 }];
    await world(t, { rosters: t.squads.map(() => ({ players: [], starters: [] })), draft: draftObj({ type: 'snake', settings: { rounds: 20, player_type: 0 } }), draftTraded: [], leagueTraded: rookieTrades });
    const v = await renderView('draft'), n = numbers(v).slice(0, 4); v.cleanup?.(); return n;
  },
  now: (n) => assert.deepEqual(n, [SLOT(9), 30, 43, 54]),
  want: (n) => assert.deepEqual(n, [6, 19, 30, 43]),
});

test('[right] an all-player yearly draft in an existing dynasty league still shows the league\'s pick trades, even when the draft list has none', async () => {
  const t = table({ extra: rookies(70) }), trades = [{ season: '2027', round: 1, roster_id: 1, previous_owner_id: 1, owner_id: 4 }, { season: '2027', round: 2, roster_id: 1, previous_owner_id: 1, owner_id: 4 }, { season: '2027', round: 1, roster_id: 9, previous_owner_id: 9, owner_id: 1 }];
  await world(t, { league: { previous_league_id: 'last-year' }, rosters: t.squads.map(() => ({ players: [], starters: [] })), draft: draftObj({ type: 'snake', settings: { rounds: 20, player_type: 0 } }), draftTraded: [], leagueTraded: trades });
  const v = await renderView('draft'), n = numbers(v).slice(0, 4); v.cleanup?.();
  assert.deepEqual(n, [SLOT(9), 30, 43, 54]);
});

defect('A2-44', 'after the draft is finished the assistant still shows "Top 3 picks now"', {
  run: async () => {
    const t = table({ extra: rookies(70) }), picks = Array.from({ length: 48 }, (_, i) => ({ pick_no: i + 1, round: 1 + Math.floor(i / 12), draft_slot: (i % 12) + 1, roster_id: slotMap[(i % 12) + 1], picked_by: '', player_id: t.free[i] }));
    await world(t, { draft: draftObj({ status: 'complete' }), picks }); const v = await renderView('draft'), out = { recs: v.host.querySelectorAll('.draft-rec').length, title: /Top 3 picks now/.test(v.text()) }; v.cleanup?.(); return out;
  },
  now: (r) => { assert.equal(r.recs, 3); assert.equal(r.title, true); },
  want: (r) => assert.equal(r.recs, 0),
});
