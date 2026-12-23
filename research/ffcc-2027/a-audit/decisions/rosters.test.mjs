// Add / drop advice, free agents, waivers and the alert export, through the app's real views.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defect } from '../defect.mjs';
import { app, appSource, setWorld, renderView, table, starts, withLv, lvOf, homeCard, closeHome, ME } from './world.mjs';
import { rng } from '../../shared/js/prng.mjs';

const moves = async () => { const v = await renderView('rosterrank'); return v.host.querySelectorAll('.swap-row').map((r) => { const n = r.querySelectorAll('.pr-name').map((x) => x.textContent); return { add: n[0], drop: n[1] || null, why: r.querySelector('.swap-why')?.textContent || '' }; }); };
const world = (t, over = {}) => ({ players: t.players, rosters: t.squads.map((s) => ({ players: s, starters: starts(s) })), rankings: withLv(t.rows), ...over });

defect('A2-11', 'a star whose name does not match the rankings file is the first player both cut lists tell the owner to drop', {
  run: async () => {
    const t = table({ extra: [{ pos: 'RB', rank: 20 }] }), star = t.squads[0][3]; // my first receiver
    const w = world(t, { rankings: withLv(t.rows.filter((r) => r.id !== star)) }); w.rosters[0].starters = [t.squads[0][0], t.squads[0][1], t.squads[0][2], t.squads[0][4], t.squads[0][6], t.squads[0][5], t.squads[0][8]];
    await setWorld(w); const rr = await moves(); const v = await renderView('lineupview'); return { rr, star: t.nameOf(star), pickup: v.host.querySelectorAll('.pickup-drop').map((x) => x.textContent) };
  },
  now: (r) => { assert.equal(r.rr[0].drop, r.star); assert.ok(r.pickup[0].includes(`Drop candidate: ${r.star}`), r.pickup[0]); },
  want: (r) => { assert.ok(!r.rr.some((m) => m.drop === r.star)); assert.ok(!r.pickup.some((x) => x.includes(r.star))); },
});

defect('A2-13', 'in Superflex the cut list drops the second quarterback for a backup receiver and leaves the Superflex slot without one', {
  run: async () => {
    const shape = ['QB', 'RB', 'WR', 'RB', 'WR', 'TE', 'WR', 'RB', 'WR', 'QB'], t = table({ shape, extra: [{ pos: 'WR', rank: 70 }] }), league = { roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'SUPER_FLEX', 'BN', 'BN', 'BN'] };
    await setWorld(world(t, { league })); return { rr: await moves(), qb2: t.nameOf(t.squads[0][9]) };
  },
  now: (r) => assert.equal(r.rr[0].drop, r.qb2),
  want: (r) => assert.ok(!r.rr.some((m) => m.drop === r.qb2)),
});

defect('A2-14', 'Roster Rank says DROP about a player the Lineup tab and Home want to start this week', {
  run: async () => {
    const t = table({ extra: [{ pos: 'WR', rank: 40, age: 22 }, { pos: 'WR', rank: 41, age: 22 }] }), vet = t.squads[0][8]; // old receiver, long-term rank 97, but this week's best projection
    const weekly = t.rows.map((r) => ({ name: r.name, pos: r.pos, team: 'KC', proj: r.id === vet ? 19 : Math.round((15 - r.rank * 0.08) * 10) / 10, rec: 3, opponent: 'BUF' }));
    await setWorld(world(t, { weekly })); const rr = await moves(); const p = await homeCard(); await closeHome(p); return { rr, plan: p.titles, vet: t.nameOf(vet) };
  },
  now: (r) => { assert.ok(r.plan.some((x) => x.startsWith(`Start ${r.vet} over`)), r.plan.join(' | ')); assert.ok(r.rr.some((m) => m.drop === r.vet)); },
  want: (r) => assert.ok(!r.rr.some((m) => m.drop === r.vet && !/start/i.test(m.why))),
});

defect('A2-09', 'before the rookie draft Roster Rank proposes up to ten cuts of rostered players for rookies who are still to be drafted', {
  run: async () => {
    const t = table({ extra: Array.from({ length: 14 }, (_, i) => ({ pos: ['RB', 'WR'][i % 2], rank: 12 + i * 4, years_exp: 0, age: 21 })) });
    await setWorld(world(t, { league: { status: 'pre_draft' }, nfl: { season_type: 'off', display_week: 0, week: 0 }, draft: { draft_id: 'rk', status: 'pre_draft', type: 'linear', season: '2027', settings: { teams: 12, rounds: 4, player_type: 1 } } }));
    const rr = await moves(); const v = await renderView('freeagents'); const lv = Object.fromEntries(t.rows.map((r) => [t.nameOf(r.id), lvOf(r.rank)]));
    return { rr, lost: rr.reduce((s, m) => s + (m.drop ? lv[m.drop] : 0), 0), listed: v.host.querySelectorAll('.pr-name').length, warn: /draft/i.test(v.text()) };
  },
  now: (r) => { assert.ok(r.rr.length >= 6, `${r.rr.length} moves`); assert.ok(r.rr.every((m) => m.drop)); assert.ok(r.lost > 8000); assert.equal(r.listed, 14); assert.equal(r.warn, false); },
  want: (r) => assert.equal(r.rr.length, 0),
});

defect('A2-46', 'a difference of one rank deep down the list is presented as an add/drop move', {
  run: async () => { const t = table({ extra: [{ pos: 'WR', rank: 120, age: 26 }] }); const rows = t.rows.map((r) => (r.rank === 120 && r.id !== t.free[0] ? { ...r, rank: 121 } : r)); await setWorld(world(t, { rankings: withLv(rows) })); return moves(); },
  now: (rr) => { assert.equal(rr.length, 1); assert.match(rr[0].why, /Ranked 1 spot higher/); },
  want: (rr) => assert.equal(rr.length, 0),
});

defect('A2-35', 'leagues without a bidding budget still show "FAAB: $100 of $100 left", because Sleeper fills in waiver_budget for every league', {
  run: async () => { const t = table(), out = []; for (const waiver_type of [0, 1, 2]) { await setWorld(world(t, { league: { settings: { waiver_type, waiver_budget: 100 } } })); out.push(/FAAB: \$100 of \$100 left/.test((await renderView('freeagents')).text())); } return out; },
  now: (r) => assert.deepEqual(r, [true, true, true]),
  want: (r) => assert.deepEqual(r, [false, false, true]),
});

defect('A2-36', '"Fill your empty K slot - Find a free agent" leads to a page that never lists a kicker when the rankings leave kickers out', {
  run: async () => {
    const t = table({ extra: [{ pos: 'K' }, { pos: 'K' }] }), league = { roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'BN', 'BN'] };
    await setWorld(world(t, { league })); const p = await homeCard(), row = p.rows.find((r) => /empty K slot/.test(r.title)); await closeHome(p);
    const v = await renderView('freeagents'), sel = v.host.querySelectorAll('select').at(-1); sel.value = 'K'; await sel.dispatch('change'); const text = v.text(); sel.value = 'ALL'; await sel.dispatch('change'); return { cta: row?.cta, text };
  },
  now: (r) => { assert.equal(r.cta, 'Find a free agent'); assert.match(r.text, /No matching free agents/); },
  want: (r) => assert.doesNotMatch(r.text, /No matching free agents/),
});

defect('A2-37', 'an alert config exported before the player database has loaded contains no rankings, so the owner would never be alerted, and nothing says so', {
  run: async () => {
    const t = table({ extra: [{ pos: 'RB', rank: 20 }] }), { store, leagueId } = await setWorld(world(t)); store.updateMap('thresholds', leagueId, 100);
    const { buildAlertConfig } = await app('lib/alertconfig.js'); const full = Object.keys(buildAlertConfig().leagues[0].rankings).length;
    // The first seconds after launch: the same function, but the player database is not there yet.
    const src = appSource('lib/alertconfig.js'); const cold = new Function('getState', 'resolveRankingForLeague', 'getCachedPlayersSync', 'buildRankingLookup', `${src.slice(src.indexOf('export function buildAlertConfig'), src.indexOf('export const ALERT_SCRIPT') > 0 ? src.indexOf('export const ALERT_SCRIPT') : undefined).replace('export function', 'return function')}`)(store.getState, store.resolveRankingForLeague, () => null, () => { throw new Error('not reached'); });
    const cfg = cold(); return { full, cold: Object.keys(cfg.leagues[0].rankings).length, threshold: cfg.leagues[0].threshold, warns: /players|loaded/i.test(JSON.stringify(Object.keys(cfg))) };
  },
  now: (r) => { assert.ok(r.full > 100); assert.equal(r.cold, 0); assert.equal(r.threshold, 100); assert.equal(r.warns, false); },
  want: (r) => assert.ok(r.cold > 0 || r.warns),
});

defect('A2-47', 'a co-owner of a team is told that no roster exists for his account on every page', {
  run: async () => { const t = table(), w = await setWorld(world(t)); w.rosters[0].owner_id = 'partner'; w.rosters[0].co_owners = [ME]; (await app('api/sleeper.js')).clearMemCache(); const p = await homeCard(); await closeHome(p); return [p.planText, (await renderView('rosterrank')).text(), (await renderView('tradefinder')).text()]; },
  now: (r) => { for (const x of r) assert.match(x, /No (team|roster) found/); },
  want: (r) => { for (const x of r) assert.doesNotMatch(x, /No (team|roster) found/); },
});

// Found by the rehearsal with untidy leagues (combined/states.mjs), after the reviews.
const between = async (over, nfl = { season_type: 'off', week: 0, display_week: 1 }) => {
  const t = table(), w = world(t), plain = { ...w, nfl, ...over(w) };
  await setWorld(plain);
  const p = await homeCard(), out = { line: p.host.querySelector('.lc-stats')?.textContent ?? '', plan: p.planText };
  await closeHome(p);
  return out;
};
const played = (w) => w.rosters.map((r, i) => ({ ...r, wins: 9 - (i % 9), losses: 5 + (i % 9), fpts: 1700 - 20 * i }));
defect('A2-57', 'before the first game Home shows a rank and a play-off place for a 0-0 record', {
  run: () => between(() => ({})),
  now: (r) => assert.match(r.line, /^0-0.*(In playoff spot|Outside)$/),
  want: (r) => assert.equal(r.line, 'No games yet'),
});
defect('A2-58', 'for an empty roster Home says that the lineup is optimal', {
  run: () => between((w) => ({ isDynasty: false, rosters: w.rosters.map(() => ({ players: [], starters: [] })) })),
  now: (r) => assert.match(r.plan, /your lineup is optimal/),
  want: (r) => { assert.doesNotMatch(r.plan, /optimal/); assert.match(r.plan, /Your roster is still empty/); },
});
defect('A2-59', 'after the season Home still shows a play-off place, and the plan says "no results yet" next to a full record', {
  run: () => between((w) => ({ rosters: played(w), league: { status: 'complete' } })),
  now: (r) => { assert.match(r.line, /^9-5.*In playoff spot$/); assert.match(r.plan, /no results yet/); },
  want: (r) => { assert.match(r.line, /^9-5.*Season over$/); assert.match(r.plan, /between two seasons/); },
});

defect('A2-18', '"Win now" pickups are judged by long-term rank: Home wants a free agent projected for 1 point instead of a starter projected for 18', {
  run: async () => {
    const t = table({ extra: [{ pos: 'RB', rank: 8, age: 26 }] }), rb = t.squads[0][2]; const rows = t.rows.map((r) => (r.id === rb ? { ...r, rank: 118.5 } : r)).sort((a, b) => a.rank - b.rank).map((r, i) => ({ ...r, rank: i + 1 }));
    const weekly = rows.map((r) => ({ name: r.name, pos: r.pos, team: 'KC', proj: r.id === rb ? 18 : r.id === t.free[0] ? 1 : Math.round((15 - r.rank * 0.08) * 10) / 10, rec: 3, opponent: 'BUF' }));
    await setWorld(world(t, { rankings: withLv(rows), weekly })); const p = await homeCard(), card = p.host.querySelectorAll('.plan-action').find((r) => r.textContent.includes(`Add ${t.nameOf(t.free[0])}`)); const pill = card?.querySelector('.pill')?.textContent, detail = card?.querySelector('.plan-detail')?.textContent; await closeHome(p); return { pill, detail };
  },
  now: (r) => { assert.equal(r.pill, 'Win now'); assert.match(r.detail, /spots better than your weakest starting RB/); },
  want: (r) => assert.notEqual(r.pill, 'Win now'),
});

test('[right] cut list invariants on 300 random rosters: never taxi or IR, never an unrankable K/DEF, never the last player at a position with its own slot, never a worse player for a better one', async () => {
  const { buildCutBoard } = await app('lib/rosterrank.js'); const r = rng(3), POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'], slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF', 'BN', 'BN', 'BN', 'BN', 'BN'];
  let n = 0;
  for (let k = 0; k < 300; k++) {
    const mk = (i, rank) => ({ playerId: `${k}-${i}`, name: `P${i}`, positions: [POS[Math.floor(r() * 6)]], rank }); const roster = Array.from({ length: 16 }, (_, i) => mk(i, r() < 0.1 ? null : 1 + Math.floor(r() * 300))), freeAgents = Array.from({ length: 30 }, (_, i) => mk(100 + i, 1 + Math.floor(r() * 300)));
    const keepIds = new Set(roster.slice(0, 2).map((p) => p.playerId)), b = buildCutBoard({ roster, freeAgents, rosterPositions: slots, keepIds }); const left = roster.filter((p) => !keepIds.has(p.playerId)), before = {}; for (const p of left) before[p.positions[0]] = (before[p.positions[0]] || 0) + 1;
    const after = { ...before };
    for (const s of b.swaps) { after[s.add.positions[0]] = (after[s.add.positions[0]] || 0) + 1; if (!s.drop) continue; n++; after[s.drop.positions[0]]--; assert.ok(!keepIds.has(s.drop.playerId)); assert.ok(!(s.drop.rank == null && ['K', 'DEF'].includes(s.drop.positions[0]))); assert.ok(s.drop.rank == null || s.drop.rank > s.add.rank); }
    for (const pos of POS) assert.ok(after[pos] >= Math.min(before[pos] || 0, slots.filter((x) => x === pos).length) || !(before[pos] > 0), `${pos} ${before[pos]} -> ${after[pos]}`);
  }
  assert.ok(n > 1000, `${n} swaps checked`);
});
