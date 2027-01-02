// Home action plan: situations in which the plan is silent, wrong, illegal or out of date.
// Runs the app's real Home view on synthetic Sleeper-shaped worlds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defect } from '../defect.mjs';
import { app, setWorld, homeCard, closeHome, table, starts, withLv, person, advance, settle } from './world.mjs';

const plan = async () => { const p = await homeCard(); await closeHome(p); return p; };
const says = (p, name) => p.rows.some((r) => r.title.includes(name));
// Ranks that make my roster the best at every position, so nothing but the line-up is left to talk about.
const mineFirst = (t) => { const mine = new Set(t.squads[0]); return [...t.rows.filter((r) => mine.has(r.id)), ...t.rows.filter((r) => !mine.has(r.id))].map((r, i) => ({ ...r, rank: i + 1 })); };
const world = (t, over = {}) => ({ players: t.players, rosters: t.squads.map((s, i) => ({ players: s, starters: starts(s), wins: 5, losses: 4, fpts: 1200 - i })), rankings: withLv(mineFirst(t)), ...over });
const weeklyFor = (t, skip = []) => mineFirst(t).filter((r) => !skip.includes(r.id)).map((r) => ({ name: r.name, pos: r.pos, team: r.team, proj: Math.round((21 - r.rank * 0.12) * 10) / 10, rec: 3, opponent: 'BUF' }));

defect('A2-01', 'Home says the line-up is optimal while a starter is Out or on bye and a healthy back sits on the bench', {
  run: async () => {
    const out = {};
    { const t = table(), me = t.squads[0]; t.players[me[1]].injury_status = 'Out'; await setWorld(world(t)); out.outSeasonRanks = { p: await plan(), names: [t.nameOf(me[1]), t.nameOf(me[7])] }; }
    { const t = table(), me = t.squads[0]; t.players[me[1]].injury_status = 'Out'; await setWorld(world(t, { weekly: weeklyFor(t, [me[1]]) })); out.outWeeklyFile = { p: await plan(), names: [t.nameOf(me[1]), t.nameOf(me[7])] }; }
    // On bye: his NFL team (all of table() is KC) has no row in the file, so the file's rows are listed under another team.
    { const t = table(), me = t.squads[0]; await setWorld(world(t, { weekly: weeklyFor(t, [me[1]]).map((r) => ({ ...r, team: 'BUF' })) })); out.byeWeeklyFile = { p: await plan(), names: [t.nameOf(me[1]), t.nameOf(me[7])] }; }
    return out;
  },
  now: (r) => { for (const [k, { p }] of Object.entries(r)) { assert.equal(p.rows.length, 0, k); assert.match(p.planText, /That usually means your lineup is optimal/, k); } },
  want: (r) => { for (const [k, { p, names }] of Object.entries(r)) assert.ok(names.every((n) => says(p, n)), `${k}: expected "Start ${names[1]} over ${names[0]}"`); },
});

defect('A2-02', 'Home says the line-up is optimal while a starting slot is empty in Sleeper and the bench could fill it', {
  run: async () => { const t = table(), me = t.squads[0], w = world(t); w.rosters[0].starters = [me[0], '0', ...me.slice(2, 7)]; await setWorld(w); return { p: await plan(), bench: t.nameOf(me[1]) }; },
  now: ({ p }) => { assert.equal(p.rows.length, 0); assert.match(p.planText, /lineup is optimal/); },
  want: ({ p, bench }) => assert.ok(says(p, bench), 'expected the bench player for the empty slot'),
});

defect('A2-04', 'an unfillable starting slot is pushed off the five-item plan by trade ideas', {
  // Superflex-style worry in small: no healthy tight end at all, plus two weak groups, two buy-lows and a rising sell-high.
  run: async () => {
    const t = table(), me = t.squads[0], rows = t.rows.map((r) => ({ ...r }));
    for (const id of me) if (t.players[id].position === 'TE') t.players[id].injury_status = 'Out';
    const market = Object.fromEntries(withLv(rows).map((r) => [r.id, r.lifetimeValue]));
    const mineByLv = withLv(rows).filter((r) => me.includes(r.id));
    market[mineByLv[3].id] = 9500; // the public loves my WR1: sell high, and he is rising
    const buy = t.squads[3].slice(1, 3); for (const id of buy) { market[id] = 5; t.players[id].age = 23; }
    const w = world(t, { rankings: withLv(rows), market, trend: { [mineByLv[3].id]: 400 } });
    w.rosters.forEach((r, i) => { r.wins = 5; r.losses = 4; r.fpts = 1200 - (i === 0 ? 5.5 : i); });
    await setWorld(w);
    return plan();
  },
  now: (p) => { assert.match(p.posture, /On the bubble/); assert.equal(p.rows.length, 5); assert.ok(!p.titles.some((x) => /empty TE slot/.test(x)), p.titles.join(' | ')); },
  want: (p) => assert.match(p.titles[0], /empty TE slot|Replace .+ at TE/),
});

defect('A2-05', 'a team tied on wins with the last playoff seed, five games before the playoffs, is told "This year is gone"', {
  run: async () => {
    const t = table(), w = world(t);
    // Seeds 1 to 6: 8-1, 7-2, 6-3, 5-4, 5-4, 5-4. I am 7th at 5-4, behind the sixth seed on points only.
    const wins = [5, 8, 7, 6, 5, 5, 5, 4, 3, 3, 2, 1]; w.rosters.forEach((r, i) => { r.wins = wins[i]; r.losses = 9 - wins[i]; r.fpts = i === 0 ? 1100 : 1200 - i; });
    await setWorld(w); return plan();
  },
  now: (p) => { assert.match(p.posture, /Rebuilding/); assert.match(p.posture, /7th of 12 and 3 games back this late\. This year is gone/); },
  want: (p) => assert.doesNotMatch(p.posture, /Rebuilding|This year is gone/),
});

defect('A2-07', 'without a Lifetime Value column every manager is told his quarterbacks and backs rank last in the league', {
  run: async () => {
    const t = table(); const res = [];
    for (const profile of ['rankings without Lifetime Value', 'no rankings at all']) {
      await setWorld(world(t, { isDynasty: false, profileType: 'redraft', rankings: profile[0] === 'r' ? mineFirst(t) : null })); // my players are the ten best in the league
      res.push(await plan());
    }
    return res;
  },
  now: (res) => { for (const p of res) { assert.match(p.titles[0], /^Upgrade at QB/); assert.match(p.titles[1], /^Upgrade at RB/); assert.match(p.rows[0].detail, /ranks 12th of 12 in this league by Lifetime Value \(0\)/); } },
  want: (res) => { for (const p of res) assert.ok(!p.titles.some((x) => x.startsWith('Upgrade at')), p.titles.join(' | ')); },
});

defect('A2-17', 'Home tells the owner to start a player who sits on the taxi squad or in an IR slot, which Sleeper refuses', {
  run: async () => {
    const res = [];
    for (const list of ['taxi', 'reserve']) {
      const t = table(), me = t.squads[0], w = world(t); w.rosters[0][list] = [me[1]]; w.rosters[0].starters = [me[0], me[2], me[7], ...me.slice(3, 7)];
      await setWorld(w); res.push({ p: await plan(), name: t.nameOf(me[1]) });
    }
    return res;
  },
  now: (res) => { for (const { p, name } of res) assert.ok(p.titles.some((x) => x.startsWith(`Start ${name} over`)), p.titles.join(' | ')); },
  want: (res) => { for (const { p, name } of res) assert.ok(!p.titles.some((x) => x.startsWith(`Start ${name}`)), p.titles.join(' | ')); },
});

defect('A2-15', 'the plan keeps last week\'s start/sit advice after new weekly projections arrive, although it says it rebuilds by itself', {
  run: async () => {
    const t = table(), me = t.squads[0], [rb2, rb3] = [me[2], me[7]];
    const file = (hot) => weeklyFor(t).map((r) => (r.name === t.nameOf(hot) ? { ...r, proj: 25 } : r.name === t.nameOf(hot === rb3 ? rb2 : rb3) ? { ...r, proj: 5 } : r));
    const { store } = await setWorld(world(t, { weekly: file(rb3) }));
    const p = await homeCard(), before = p.titles.join(' | '); // "Start RB3 over RB2"
    const set = store.getWeeklySets()[0];
    await store.addWeeklyFile(set.id, { label: set.files[0].label, rows: file(rb2), week: 10 }); // Sunday's file: the other way round
    await settle(p.host);
    const title = () => p.host.querySelectorAll('.plan-title').map((x) => x.textContent).join(' | ');
    const after = title(), claim = p.host.querySelector('.plan-freshness').textContent;
    await closeHome(p);
    return { before, after, claim, wrong: `Start ${t.nameOf(rb3)} over ${t.nameOf(rb2)}` };
  },
  now: (r) => { assert.ok(r.before.includes(r.wrong)); assert.ok(r.after.includes(r.wrong), 'still the old advice'); assert.match(r.claim, /Rebuilds automatically when your rankings change/); },
  want: (r) => assert.ok(!r.after.includes(r.wrong), 'the advice must follow the new file'),
});

defect('A2-16', 'Home gives start/sit advice from a file for another week without any warning', {
  run: async () => { const t = table(), me = t.squads[0], rows = weeklyFor(t).map((r) => (r.name === t.nameOf(me[7]) ? { ...r, proj: 25 } : r)); await setWorld(world(t, { weekly: rows, weeklyWeek: 9 })); return plan(); },
  now: (p) => { assert.match(p.titles[0], /^Start /); assert.doesNotMatch(p.planText, /⚠.*[Ww]eek|not this week|out of date|old/); },
  want: (p) => assert.ok(!p.titles.some((x) => x.startsWith('Start ')) || /⚠.*[Ww]eek/.test(p.planText)),
});

defect('A2-30', 'the Refresh button says "Updated just now" and "live NFL data" but keeps injuries up to a day old', {
  run: async () => {
    const t = table(), me = t.squads[0]; await setWorld(world(t));
    const p = await homeCard();
    advance(6 * 3600e3); // Saturday evening -> Sunday morning
    t.players[me[1]].injury_status = 'Out'; // Sleeper now lists my first back as Out
    t.players[t.squads[1][1]].injury_status = 'Out';
    const { getPlayers } = await app('api/sleeper.js');
    await p.host.querySelector('.plan-refresh').click(); await settle(p.host);
    const text = p.host.querySelector('.plan-footer').textContent, seen = (await getPlayers())[me[1]].injury_status;
    await closeHome(p); return { text, seen };
  },
  now: (r) => { assert.match(r.text, /Updated (just now|0|a moment)/i); assert.match(r.text, /live NFL data \(injuries/); assert.equal(r.seen, null, 'the app still thinks he is healthy'); },
  want: (r) => assert.equal(r.seen, 'Out'),
});

defect('A2-12', 'a star whose name is not in the rankings file is treated as the worst player alive: "add a waiver receiver instead"', {
  run: async () => {
    const t = table({ extra: [{ pos: 'WR', rank: 240 }] }), star = t.squads[0][3];
    const rows = mineFirst(t).filter((r) => r.id !== star); // spelled differently in the file, so no match
    rows.push({ ...t.rows.find((r) => r.id === t.free[0]) });
    await setWorld(world(t, { rankings: withLv(rows) }));
    return { p: await plan(), star: t.nameOf(star), fa: t.nameOf(t.free[0]) };
  },
  now: ({ p, fa }) => { assert.equal(p.titles[0], `Add ${fa} (WR)`); assert.match(p.rows[0].detail, /99\d{3} spots better than your weakest starting WR/); },
  want: ({ p, fa }) => assert.ok(!says(p, fa), p.titles.join(' | ')),
});

defect('A2-31', 'a free agent on injured reserve is recommended as a "Win now" pickup', {
  run: async () => {
    const t = table({ extra: [{ pos: 'RB', rank: 2, injury_status: 'IR' }] });
    await setWorld(world(t, { isDynasty: false, rankings: withLv(t.rows) }));
    return { p: await plan(), fa: t.nameOf(t.free[0]) };
  },
  now: ({ p, fa }) => { const row = p.rows.find((r) => r.title === `Add ${fa} (RB)`); assert.ok(row, p.titles.join(' | ')); assert.match(row.detail, /Available right now/); assert.ok(row.why.some((w) => /listed IR/.test(w))); },
  want: ({ p, fa }) => assert.ok(!says(p, fa)),
});

defect('A2-41', '"Move him to IR" never appears, because Sleeper lists IR slots in settings.reserve_slots and not among the roster positions', {
  run: async () => {
    const t = table(), me = t.squads[0]; t.players[me[7]].injury_status = 'IR'; // hurt back on the bench, two IR slots free
    await setWorld(world(t)); const real = await plan();
    await setWorld(world(t, { league: { roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'BN', 'BN', 'BN', 'IR'] } })); // a shape Sleeper does not send
    return { real, never: await plan(), name: t.nameOf(me[7]) };
  },
  now: ({ real, never, name }) => { assert.ok(!says(real, name)); assert.ok(never.titles.includes(`Move ${name} to IR`)); },
  want: ({ real, name }) => assert.ok(real.titles.includes(`Move ${name} to IR`)),
});

defect('A2-33', 'three snoozes of a kicker hole, weeks apart, silence every later hole at that slot for the rest of the season', {
  run: async () => {
    const t = table({ shape: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'WR', 'K', 'RB', 'WR'] }), me = t.squads[0], league = { roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'BN', 'BN'] };
    const w = world(t, { league }); w.rosters.forEach((r) => { r.starters = r.players.slice(0, 8); }); t.players[me[7]].injury_status = 'Out';
    await setWorld(w);
    const seen = [];
    for (let k = 0; k < 4; k++) { // the same slot in four different weeks
      const p = await homeCard(), row = p.host.querySelectorAll('.plan-action').find((r) => /empty K slot|Replace .+ at K/.test(r.textContent));
      seen.push(!!row);
      if (row && k < 3) await row.querySelector('.plan-x').click();
      await closeHome(p); advance(14 * 86400e3);
    }
    return seen;
  },
  now: (seen) => assert.deepEqual(seen, [true, true, true, false]),
  want: (seen) => assert.deepEqual(seen, [true, true, true, true]),
});

defect('A2-34', 'the plan keeps proposing trades after the league\'s trade deadline', {
  run: async () => { const t = table(); await setWorld(world(t, { isDynasty: false, rankings: withLv(t.rows), league: { settings: { trade_deadline: 9 } }, nfl: { display_week: 13, week: 13 } })); return plan(); },
  now: (p) => { assert.ok(p.rows.some((r) => /^(Upgrade at|Buy low|Sell)/.test(r.title) && r.cta === 'Open trade finder'), p.titles.join(' | ')); assert.doesNotMatch(p.planText, /deadline/i); },
  want: (p) => assert.ok(!p.rows.some((r) => r.cta === 'Open trade finder') || /deadline/i.test(p.planText)),
});

defect('A2-42', 'in the NFL playoffs a last-place dynasty team is "still alive" and gets start/sit advice for a season that is over', {
  run: async () => {
    const t = table(), me = t.squads[0], w = world(t, { league: { status: 'complete' }, nfl: { season_type: 'post', display_week: 2, week: 2 } });
    w.rosters.forEach((r, i) => { r.wins = i === 0 ? 2 : 6 + (i % 5); r.losses = 14 - r.wins; r.fpts = i === 0 ? 900 : 1500 - i; }); w.rosters[0].starters = [me[0], me[2], me[7], ...me.slice(3, 7)];
    await setWorld(w); return plan();
  },
  now: (p) => { assert.match(p.posture, /12th of 12\. Still alive/); assert.ok(p.titles.some((x) => x.startsWith('Start ')), p.titles.join(' | ')); },
  want: (p) => { assert.doesNotMatch(p.posture, /Still alive/); assert.ok(!p.titles.some((x) => x.startsWith('Start '))); },
});

defect('A2-32', 'one plan says "Upgrade at RB" and "Sell" the best running back, and names the same player twice', {
  run: async () => {
    const t = table(), me = t.squads[0], rows = t.rows.map((r) => ({ ...r })), rb1 = me[1];
    const market = Object.fromEntries(withLv(rows).map((r) => [r.id, r.lifetimeValue])); market[rb1] = 9500; t.players[rb1].age = 28;
    await setWorld(world(t, { rankings: withLv(rows, { [rb1]: 120 }), market, trend: { [rb1]: 300 } }));
    return { p: await plan(), rb1: t.nameOf(rb1) };
  },
  now: ({ p, rb1 }) => { assert.ok(p.titles.includes('Upgrade at RB')); assert.ok(p.titles.includes(`Sell ${rb1} while the market is high`)); assert.ok(p.titles.includes(`Move ${rb1} before the age cliff`), p.titles.join(' | ')); },
  want: ({ p, rb1 }) => { assert.ok(p.titles.filter((x) => x.includes(rb1)).length <= 1); assert.ok(!(p.titles.includes('Upgrade at RB') && says(p, rb1))); },
});

defect('A2-10', 'before the rookie draft, Home tells every dynasty owner to add the top rookies as free agents', {
  run: async () => {
    const t = table({ extra: [{ pos: 'RB', rank: 6, years_exp: 0, age: 21, team: null }, { pos: 'WR', rank: 9, years_exp: 0, age: 21, team: null }] });
    await setWorld(world(t, { rankings: withLv(t.rows), nfl: { season_type: 'off', display_week: 0, week: 0 }, league: { status: 'pre_draft' }, draft: { draft_id: 'rk', status: 'pre_draft', type: 'linear', season: '2027', settings: { teams: 12, rounds: 4, player_type: 1 } } }));
    return { p: await plan(), names: t.free.map(t.nameOf) };
  },
  now: ({ p, names }) => { for (const n of names) { const r = p.rows.find((x) => x.title.startsWith(`Add ${n}`)); assert.ok(r, p.titles.join(' | ')); assert.match(r.detail, /Available right now/); } },
  want: ({ p, names }) => { for (const n of names) assert.ok(!says(p, n)); },
});
void person;

defect('A2-03', 'for a team "on the bubble" every buy-low idea is listed above every line-up change: a swap worth 9 points this week stands below two bench players the public rates low', {
  run: async () => {
    const t = table(), rows = withLv(t.rows), me = t.squads[0], market = Object.fromEntries(rows.map((r) => [r.id, r.lifetimeValue])), deep = rows.filter((r) => r.rank > 108 && !me.includes(r.id)).slice(0, 2);
    for (const r of deep) { market[r.id] = 5; t.players[r.id].age = 26; }
    const sit = me[2], start = me[7]; // running backs: the starter is projected for 4 points, the bench back for 13
    const weekly = t.rows.map((r) => ({ name: r.name, pos: r.pos, team: 'KC', proj: r.id === sit ? 4 : r.id === start ? 13 : t.players[r.id].position === 'RB' ? 12 : 9, rec: 3, opponent: 'BUF' }));
    const w = world(t, { rankings: rows, market, weekly }); w.rosters.forEach((r, i) => { r.wins = 5; r.losses = 4; r.fpts = 1200 - (i === 0 ? 5.5 : i); });
    await setWorld(w); const p = await plan(); return { p, swap: `Start ${t.nameOf(start)} over ${t.nameOf(sit)}`, value: Math.max(...deep.map((r) => r.lifetimeValue)) };
  },
  now: ({ p, swap, value }) => { assert.match(p.posture, /On the bubble/); const at = p.titles.indexOf(swap); assert.ok(at >= 2, p.titles.join(' | ')); assert.ok(p.titles.slice(0, at).filter((x) => /^Buy low/.test(x)).length === 2); assert.ok(value < 1800); },
  want: ({ p, swap }) => assert.equal(p.titles[0], swap),
});

defect('A2-56', 'Home does not report a slot whose only players are on bye: no tight end has a projection, nobody else can play there, and the plan says nothing', {
  run: async () => {
    // Both of my tight ends are on bye: their NFL team (every player of table() is on KC) has no row in this week's file.
    // The file's rows are therefore listed under another team; names still match.
    const t = table(), me = t.squads[0];
    const weekly = t.rows.filter((r) => !(me.includes(r.id) && r.pos === 'TE')).map((r) => ({ name: r.name, pos: r.pos, team: 'BUF', proj: Math.round((15 - r.rank * 0.08) * 10) / 10, rec: 3, opponent: 'BUF' }));
    await setWorld(world(t, { weekly })); return plan();
  },
  now: (p) => assert.ok(!p.titles.some((x) => /TE slot/.test(x)), p.titles.join(' | ')),
  want: (p) => assert.match(p.titles.join(' | '), /empty TE slot|Replace .+ at TE/),
});

// Lead's addition after the code review of 2026-12-26: missing from the file is not the same as on bye.
test('[review] a healthy starter missing from the file while his team is in it: "check him", never an empty slot and never a must', async () => {
  const t = table(), me = t.squads[0];
  const te = t.rows.filter((r) => me.includes(r.id) && r.pos === 'TE');
  const weekly = t.rows.filter((r) => !te.some((x) => x.id === r.id)).map((r) => ({ name: r.name, pos: r.pos, team: r.team, proj: Math.round((15 - r.rank * 0.08) * 10) / 10, rec: 3, opponent: 'BUF' }));
  await setWorld(world(t, { weekly }));
  const p = await plan(), titles = p.titles.join(' | ');
  assert.doesNotMatch(titles, /empty TE slot|Replace .+ at TE/);
  if (te.every((x) => t.rows.some((r) => r.team === x.team && r.id !== x.id))) assert.match(titles, /Check .*: no projection this week/);
});

test('[review] team names are compared as the same team: a file with JAC knows a JAX player is not on bye', async () => {
  const { recommendActions } = await app('lib/actionplan.js');
  const P = (id, pos, rank, extra = {}) => ({ playerId: id, name: id, positions: [pos], rank, startable: true, questionable: false, team: 'JAX', ...extra });
  const wr1 = P('wr1', 'WR', 5), wr2 = P('wr2', 'WR', 60, { weekly: { proj: 6, rank: 80, pos: 'WR' } }), other = P('o1', 'WR', 9, { weekly: { proj: 14, rank: 10, pos: 'WR' } });
  for (const fileTeam of ['JAC', 'JAX']) {
    const weekly = { week: 5, byPlayerId: new Map([['wr2', { ...wr2.weekly, team: fileTeam }], ['o1', { ...other.weekly, team: fileTeam }]]) };
    const res = recommendActions({ league: { roster_positions: ['WR', 'BN'], settings: {} }, myRoster: { starters: ['wr1'] }, myPlayers: [wr1, wr2], opponentPlayers: [other],
      nflState: { season_type: 'regular', display_week: 5, week: 5 }, weekly, standings: [], myOwnerId: 'me' });
    const item = res.actions.find((a) => /wr1/.test(a.title));
    assert.ok(item, `${fileTeam}: ${res.actions.map((a) => a.title).join(' | ')}`);
    assert.equal(item.must, false, fileTeam);
    assert.match(item.title, /^Check wr1: no projection this week/, fileTeam);
  }
});
