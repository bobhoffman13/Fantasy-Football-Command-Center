// The Lineup tab, rendered by the real view. SYNTHETIC players, leagues and projections.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defect } from '../defect.mjs';
import { setWorld, renderView, person, personName, app, extraRoutes, ME } from './harness.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { rng } from '../../shared/js/prng.mjs';

const { optimizeLineup, pairLineupChanges } = await app('lib/lineup.js');
const { enrichPlayer } = await app('lib/players.js');
const P = {}; const mk = (id, i, pos, team) => { P[id] = person(id, personName(i), pos, { team }); };
mk('q1', 1, 'QB', 'BUF'); mk('q2', 2, 'QB', 'DAL'); mk('r1', 21, 'RB', 'BUF'); mk('r2', 22, 'RB', 'MIA'); mk('r3', 23, 'RB', 'NYJ');
mk('w1', 41, 'WR', 'BUF'); mk('w2', 42, 'WR', 'MIA'); mk('w3', 43, 'WR', 'DAL'); mk('w4', 45, 'WR', 'NYG'); mk('t1', 61, 'TE', 'DAL'); mk('t2', 62, 'TE', 'NYG'); mk('f1', 201, 'RB', 'LV'); mk('f2', 202, 'WR', 'LV');
for (let i = 0; i < 9; i++) mk(`o${i}`, 100 + i, ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'RB', 'WR', 'WR'][i], 'KC');
const n = (id) => P[id].full_name, opp = { players: Object.keys(P).filter((k) => k[0] === 'o') };
const rank = (ids, spelled = {}) => ids.map((id, i) => ({ rank: i + 1, name: spelled[id] || n(id), pos: P[id].position, team: P[id].team, lifetimeValue: 5000 - 100 * i }));
const wk = (o) => Object.entries(o).map(([id, proj]) => ({ name: n(id), pos: P[id].position, team: P[id].team, proj, opponent: 'CHI' }));
const all = ['q1', 'r1', 'r2', 'r3', 'w1', 'w2', 'w3', 'w4', 't1'], usual = ['q1', 'r1', 'r2', 'w1', 'w2', 't1', 'w3'];
const good = { q1: 20, r1: 15, r2: 13, r3: 6, w1: 14, w2: 12, w3: 9, w4: 8, t1: 9 };

// What the tab says: the START/SIT pairs, the warnings (orange boxes) and the whole text.
async function tab(world) {
  await setWorld({ players: P, rankings: rank(all), rosters: [{ players: all, starters: usual }, opp], ...world });
  const v = await renderView('lineupview'), names = (r) => r.querySelectorAll('.pr-name').map((x) => x.textContent);
  const rows = v.host.querySelectorAll('.swap-row').filter((r) => !r.className.includes('pickup-row'));
  return { text: v.text().replace(/\s+/g, ' '), warnings: v.host.querySelectorAll('.diag-warn').map((d) => d.textContent).join(' | '), swaps: rows.map((r) => ({ start: names(r)[0], sit: names(r)[1] ?? null, why: r.querySelector('.swap-why')?.textContent || '' })) };
}

defect('A1-03', 'superflex with a flex file but no quarterback file: "start" an 8-point receiver, "sit" the second quarterback', {
  run: () => { const { q1, ...noQb } = good; void q1; return tab({ league: { roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'BN', 'BN', 'BN'] }, rosters: [{ players: [...all, 'q2'], starters: [...usual, 'q2'] }, opp], rankings: rank(['q1', 'q2', ...all.slice(1)]), weekly: wk(noQb) }); },
  now: (t) => { assert.deepEqual(t.swaps.map((s) => [s.start, s.sit]), [[n('w4'), n('q2')]]); assert.equal(t.warnings, ''); },
  want: (t) => assert.match(t.warnings, new RegExp(n('q2'))),
});

defect('A1-02', 'a starter whose name is spelled differently in the ranking file is benched, and nothing on the page names him as unmatched', {
  run: () => tab({ rankings: rank(['q1', 'r1', 'w1', 'r2', 'w2', 'w3', 't1', 'w4', 'r3', 'f1', 'f2'], { r1: 'Somebody Elseworth' }) }),
  now: (t) => { assert.ok(t.swaps.some((s) => s.sit === n('r1')), JSON.stringify(t.swaps)); assert.match(t.text, /91% matched \(10 of 11\)/); assert.equal(t.warnings, ''); },
  want: (t) => assert.match(t.warnings, new RegExp(n('r1'))),
});

defect('A1-05', 'the page promises "bye-week players are never started", but Sleeper sends no byes, so without a weekly file a player on bye is a suggested starter', {
  run: async () => {
    const t = await tab({}); const setup = (await renderView('setup')).text();
    const e = enrichPlayer('r1', P, null, { display_week: 10 }, 'warn');
    return { starts: t.text.split('Suggested starters')[1].split('Bench')[0].includes(n('r1')), knowsBye: e.byeWeek != null, promised: /bye-week players are never started/.test(setup), told: /bye/i.test(t.text) };
  },
  now: (r) => assert.deepEqual(r, { starts: true, knowsBye: false, promised: true, told: false }),
  want: (r) => assert.ok(r.knowsBye || (!r.promised && r.told)),
});

defect('A1-06', 'START/SIT pairs contradict themselves when a change goes through the flex slot: "start 6.6, sit 19.0, -12.4 more projected points"', {
  run: () => tab({ rosters: [{ players: ['q1', 'r1', 'r2', 'r3', 'w1', 'w2', 'w3', 't1', 't2'], starters: ['q1', 'r1', 'r2', 'w1', 'w2', 't1', 'r3'] }, opp], rankings: rank([...all, 't2']), weekly: wk({ q1: 20, r1: 25, r2: 22, r3: 19, w1: 14, w2: 5, w3: 6.6, t1: 21, t2: 20 }) }),
  now: (t) => { const s = t.swaps.find((x) => x.start === n('w3')); assert.equal(s.sit, n('r3')); assert.match(s.why, /^-12\.4 more projected points/); },
  want: (t) => { assert.equal(t.swaps.find((x) => x.start === n('w3')).sit, n('w2')); assert.equal(t.swaps.find((x) => x.start === n('t2')).sit, n('r3')); assert.ok(t.swaps.every((s) => !s.why.startsWith('-'))); },
});

defect('A1-07', 'without any ranking the tab still orders changes: "START X (NR), SIT Y (NR)"', {
  run: () => tab({ rankings: null, rosters: [{ players: all, starters: ['q1', 'r1', 'r3', 'w1', 'w2', 't1', 'w4'] }, opp] }),
  now: (t) => { assert.ok(t.swaps.length > 0); assert.match(t.text, /No rankings loaded for this league/); assert.match(t.text, /START.*NR.*SIT.*NR/); },
  want: (t) => assert.equal(t.swaps.length, 0),
});

defect('A1-08', 'two players with the same projection: the tab asks for a swap worth "0.0 more projected points"', {
  run: () => tab({ rosters: [{ players: all, starters: ['q1', 'r1', 'r2', 'w1', 'w2', 't1', 'w4'] }, opp], weekly: wk({ ...good, w3: 8, w4: 8, r3: 8 }) }),
  now: (t) => assert.ok(t.swaps.some((s) => /^0\.0 more projected points/.test(s.why)), JSON.stringify(t.swaps)),
  want: (t) => { assert.equal(t.swaps.length, 0); assert.match(t.text, /already matches these rankings/); },
});

defect('A1-09', 'TE premium is added when the weekly set is the app default, and silently dropped when the same set is picked for the league by name', {
  run: async () => { const one = async (explicit) => { const t = await tab({ league: { scoring_settings: { rec: 0.5, bonus_rec_te: 1 } }, rosters: [{ players: [...all, 't2'], starters: usual }, opp], rankings: rank([...all, 't2']), weekly: wk({ ...good, t1: 9, t2: 8, w3: 9.5, w4: 9.2 }), assignWeeklyExplicitly: explicit }); return { premium: /TE premium: \+1 per TE reception/.test(t.text), starts: t.swaps.map((s) => s.start) }; }; return { asDefault: await one(false), byName: await one(true) }; },
  now: ({ asDefault, byName }) => { assert.equal(asDefault.premium, true); assert.deepEqual(asDefault.starts, [n('t2')]); assert.equal(byName.premium, false); assert.deepEqual(byName.starts, []); },
  want: ({ asDefault, byName }) => assert.deepEqual(byName, asDefault),
});

defect('A1-10', 'a weekly file for the wrong week goes unmentioned: on Tuesdays (Sleeper still shows last week) and when the file has no week column', {
  run: async () => ({ tuesday: (await tab({ weekly: wk(good), weeklyWeek: 15, nfl: { week: 16, display_week: 15 } })).warnings, noWeek: (await tab({ weekly: wk(good), weeklyWeek: null })).warnings, wednesday: (await tab({ weekly: wk(good), weeklyWeek: 15, nfl: { week: 16, display_week: 16 } })).warnings }),
  now: (r) => { assert.equal(r.tuesday, ''); assert.equal(r.noWeek, ''); assert.match(r.wednesday, /for week 15, but it's week 16/); },
  want: (r) => { assert.match(r.tuesday, /week 15.*week 16/); assert.match(r.noWeek, /which week/); },
});

defect('A1-11', 'FLEX plus REC_FLEX: the slot-by-slot method leaves the better lineup on the bench', {
  run: () => { const slots = ['WR', 'FLEX', 'REC_FLEX'], pool = [['a', 'WR', 15], ['b', 'WR', 12], ['c', 'RB', 10], ['d', 'WR', 6]].map(([playerId, pos, v]) => ({ playerId, positions: [pos], startable: true, v })); return { app: optimizeLineup(pool, slots, { rankOf: (p) => -p.v }).starters.reduce((s, x) => s + x.player.v, 0), best: optimalLineup(pool, slots, (p) => p.v).total }; },
  now: (r) => assert.deepEqual(r, { app: 33, best: 37 }),
  want: (r) => assert.equal(r.app, r.best),
});

defect('A1-17', 'a co-manager of a team gets "No roster found": only the first owner is looked up', {
  run: async () => {
    const w = await setWorld({ players: P, rankings: rank(all), rosters: [{ players: all, starters: usual, owner: 'u99' }, opp] });
    extraRoutes.push([/\/league\/\d+\/rosters$/, w.rosters.map((r, i) => ({ ...r, co_owners: i ? null : [ME] }))]);
    const v = await renderView('lineupview'); extraRoutes.length = 0; return v.text();
  },
  now: (t) => assert.match(t, /No roster found for your account/),
  want: (t) => assert.match(t, /Suggested starters/),
});

test('[right] fixed slots, FLEX, SUPER_FLEX, two QB slots and IDP: the slot-by-slot lineup equals an exact solver on 6,000 random rosters', () => {
  const r = rng(7), MIX = [['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'], ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX'], ['QB', 'QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'], ['QB', 'RB', 'WR', 'TE', 'FLEX', 'DL', 'LB', 'DB', 'IDP_FLEX']];
  // The shared solver does not know IDP_FLEX; that slot takes the best defender left over, which can be written down directly.
  const exact = (pool, slots) => { if (!slots.includes('IDP_FLEX')) return optimalLineup(pool, slots, (p) => p.v); const def = (p) => ['DL', 'LB', 'DB'].includes(p.positions[0]), off = optimalLineup(pool.filter((p) => !def(p)), slots.filter((s) => !['DL', 'LB', 'DB', 'IDP_FLEX'].includes(s)), (p) => p.v); let total = off.total, holes = off.unfilled.length; const rest = []; for (const s of ['DL', 'LB', 'DB']) { const c = pool.filter((p) => p.positions[0] === s).sort((a, b) => b.v - a.v); if (c.length) total += c[0].v; else holes++; rest.push(...c.slice(1)); } rest.sort((a, b) => b.v - a.v); if (rest.length) total += rest[0].v; else holes++; return { total, unfilled: Array(holes) }; };
  for (const slots of MIX) for (let i = 0; i < 1500; i++) {
    const pool = Array.from({ length: 10 + Math.floor(r() * 12) }, (_, k) => ({ playerId: k, positions: [['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB'][Math.floor(r() * 11)]], startable: true, v: Math.round(r() * 200) / 10 + 0.1 }));
    const a = optimizeLineup(pool, slots, { rankOf: (p) => -p.v }), b = exact(pool, slots);
    assert.ok(Math.abs(a.starters.reduce((s, x) => s + (x.player?.v || 0), 0) - b.total) < 1e-9); assert.equal(a.unfilled.length, b.unfilled.length);
  }
});

test('[right] taxi, IR, Out and Doubtful players are never suggested; an unknown slot is reported, not ignored', async () => {
  const world = { rosters: [{ players: all, starters: ['q1', 'r2', 'r3', 'w2', 'w3', 't1', 'w4'], taxi: ['w1'], reserve: ['r1'] }, opp], league: { roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'XFLEX', 'BN', 'BN'] } };
  P.r2.injury_status = 'Doubtful'; const t = await tab(world); P.r2.injury_status = null;
  const starters = t.text.split('Suggested starters')[1].split('Bench')[0];
  for (const id of ['w1', 'r1', 'r2']) assert.ok(!starters.includes(n(id)), n(id));
  assert.match(t.warnings, /could not be filled.*XFLEX/);
});

test('[right] with this week\'s file, players without a projection sort last but still fill their own slot', async () => {
  const t = await tab({ weekly: wk({ ...good, t1: undefined }).filter((r) => r.proj != null) });
  assert.ok(t.text.split('Suggested starters')[1].split('Bench')[0].includes(n('t1')));
  assert.match(t.text, new RegExp(`No projection: ${n('t1')}`)); // named, although in a neutral box
});

test('[right] pairs inside one position are already correct', () => {
  const p = (playerId, pos) => ({ playerId, positions: [pos] });
  assert.deepEqual(pairLineupChanges([p('a', 'RB'), p('b', 'WR')], [p('c', 'WR'), p('d', 'RB')]).map((x) => [x.inP.playerId, x.outP.playerId]), [['a', 'd'], ['b', 'c']]);
});
