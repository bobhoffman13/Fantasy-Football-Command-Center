// The Trade lab adapter and runner on INVENTED leagues (ids 9000000..., invented names): IR, taxi, offseason, picks, 1QB vs Superflex, failure paths.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTradeLab, picksFor, ppgAt } from '../prototypes/trade/adapter.mjs';
import { runTradeLab, loadLabParams, blockedReason, judgeOffer, pickNote } from '../js/lib/tradelab.js';
import { LABELS, teamDirection } from '../prototypes/trade/d-trades/direction.mjs';

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url)));
const curves = read('../prototypes/trade/shared/params/ppg.json');
const nodeFetch = async (url) => JSON.parse(readFileSync(new URL(url)));

const OWNER = '9000000000000001';
const BASE_POS = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX'];

// An invented dynasty league in the shape the app holds it: Sleeper rosters, users, players list, FantasyCalc map.
function invented({ teams = 6, sf = false, bench = 7, taxi = 2, ir = 1, status = 'in_season', settings = {}, season = '2027' } = {}) {
  const roster_positions = [...BASE_POS, ...(sf ? ['SUPER_FLEX'] : []), ...Array(bench).fill('BN')];
  const limit = roster_positions.length, per = limit + taxi + ir, counts = { QB: 40, RB: 70, WR: 90, TE: 30 }, players = {}, order = [];
  let n = 0;
  for (const [pos, c] of Object.entries(counts)) for (let i = 1; i <= c; i++) {
    const id = String(9000100 + n++);
    players[id] = { player_id: id, first_name: `Invented${pos}`, last_name: `Number${i}`, position: pos, fantasy_positions: [pos], team: 'XXX', age: 21 + (i % 12), years_exp: i % 7, injury_status: null, status: 'Active', active: true };
    order.push({ id, pos, v: Math.round(9800 * Math.exp(-0.045 * (i - 1)) * ({ QB: sf ? 1 : 0.6, RB: 0.95, WR: 1, TE: 0.7 })[pos]) });
  }
  players['9009990'] = { player_id: '9009990', first_name: 'Invented', last_name: 'Lineman', position: 'DL', fantasy_positions: ['DL'], team: 'XXX', age: 27, years_exp: 5, status: 'Active', active: true };
  order.sort((a, b) => b.v - a.v);
  const rosters = Array.from({ length: teams }, (_, i) => ({ roster_id: i + 1, owner_id: i === 0 ? OWNER : `90000000000001${String(i).padStart(2, '0')}`, players: [], taxi: [], reserve: [], settings: { wins: 5, losses: 3, ties: 0 } }));
  order.slice(0, teams * per).forEach((p, k) => { const r = Math.floor(k / teams), t = r % 2 ? teams - 1 - (k % teams) : k % teams; rosters[t].players.push(p.id); });
  for (const r of rosters) { // the last-drafted players go to taxi (rookies) and to injured reserve (marked IR)
    const tail = [...r.players].reverse();
    for (const id of tail.slice(0, taxi)) { r.taxi.push(id); players[id].years_exp = 0; }
    for (const id of tail.slice(taxi, taxi + ir)) { r.reserve.push(id); players[id].injury_status = 'IR'; }
  }
  const usersById = Object.fromEntries(rosters.map((r) => [r.owner_id, { user_id: r.owner_id, display_name: `Invented Manager ${r.roster_id}` }]));
  const consensus = new Map(order.map((p) => [p.id, { value: p.v, overallRank: null, positionRank: null }]));
  const league = { league_id: '9000000000000900', name: 'Invented Dynasty', season, status, total_rosters: teams, roster_positions,
    scoring_settings: { rec: 0.5, bonus_rec_te: 0 }, settings: { type: 2, taxi_slots: taxi, taxi_years: 1, reserve_slots: ir + 1, reserve_allow_out: 1, draft_rounds: 3, playoff_week_start: 15, ...settings } };
  const rankingLookup = new Map(order.slice().reverse().map((p, i) => [p.id, { rank: i + 1 }])); // the owner's order is the opposite of the market's
  return { league, leagueType: 'dynasty', rosters, usersById, players, consensus, rankingLookup, tradedPicks: [], nflState: { season_type: 'off', week: 0 }, myUserId: OWNER, curves, limit };
}

test('1QB and Superflex: same people, different format, and each league keeps its own slots', () => {
  const one = buildTradeLab(invented({ sf: false })), sf = buildTradeLab(invented({ sf: true }));
  assert.ok(one.ok && sf.ok);
  assert.equal(one.summary.format, '1QB'); assert.equal(sf.summary.format, 'Superflex');
  assert.ok(sf.L.league.roster_positions.includes('SUPER_FLEX') && !one.L.league.roster_positions.includes('SUPER_FLEX'));
  assert.equal(sf.L.league.roster_positions.length, one.L.league.roster_positions.length + 1);
  for (const b of [one, sf]) for (const p of b.L.universe.players) assert.deepEqual(p.market, { oneQb: p.market.oneQb, superflex: p.market.oneQb }, 'the league format decides which price counts, so both keys carry the one list');
  const qb = (b) => b.L.universe.players.find((p) => p.id === '9000100');
  assert.equal(qb(one).pos, 'QB'); assert.ok(qb(one).ppg > 20, 'the best quarterback scores like one');
  assert.equal(one.me, 1); assert.equal(one.L.teams.length, 6);
});

test('IR and taxi: lists kept apart, only rostered players, injured-reserve wins over taxi, the DL is left out and said so', () => {
  const inp = invented({ taxi: 2, ir: 1 }), r0 = inp.rosters[0], ir = r0.reserve[0], taxi = r0.taxi[0];
  r0.taxi.push(ir, 'not-on-roster'); r0.reserve.push('9999999');
  inp.rosters[1].players.push('9009990');
  const b = buildTradeLab(inp), t = b.L.teams[0];
  assert.deepEqual(t.reserve, [ir]); assert.ok(t.taxi.includes(taxi) && !t.taxi.includes(ir) && !t.taxi.includes('not-on-roster'));
  assert.ok(t.players.includes(ir) && t.players.includes(taxi), 'taxi and IR players are still on the roster');
  assert.ok(!b.L.teams[1].players.includes('9009990')); assert.match(b.notes.join(' '), /1 rostered player at positions the lab does not value/);
  const p = b.L.universe.byId.get(ir); assert.equal(p.injury_status, 'IR'); assert.equal(p.status, undefined, 'the roster status of Sleeper must not look like an injury mark');
  assert.equal(b.L.universe.byId.get(taxi).exp, 0);
});

test('offseason flag follows the season state; a missed trade deadline blocks the search', () => {
  assert.equal(buildTradeLab(invented()).offseason, true); assert.equal(buildTradeLab(invented()).inSeason, false);
  const live = buildTradeLab({ ...invented({ settings: { trade_deadline: 12 } }), nflState: { season_type: 'regular', week: 14 } });
  assert.equal(live.offseason, false); assert.equal(live.inSeason, true); assert.equal(live.week, 14);
  assert.match(blockedReason(live), /deadline of this league was week 12/);
  assert.equal(blockedReason(buildTradeLab(invented({ settings: { trade_deadline: 12 } }))), null, 'in the offseason the deadline does not apply');
  assert.match(blockedReason(buildTradeLab(invented({ settings: { disable_trades: 1 } }))), /switched off/);
  assert.equal(buildTradeLab({ ...invented(), nflState: null }).inSeason, false);
});

test('picks: the next three drafts, a finished draft left out, traded picks move, bad rows ignored', () => {
  const ids = [1, 2, 3], l = (status, season = '2027') => ({ season, status, settings: { draft_rounds: 2 } });
  const open = picksFor({ league: l('pre_draft'), teamIds: ids, tradedPicks: [] }), done = picksFor({ league: l('in_season'), teamIds: ids, tradedPicks: [] });
  assert.deepEqual([...new Set(open.get(1).map((p) => p.season))], [2027, 2028, 2029]); assert.deepEqual([...new Set(done.get(1).map((p) => p.season))], [2028, 2029, 2030]);
  assert.equal(open.get(1).length, 6);
  const moved = picksFor({ league: l('in_season'), teamIds: ids, tradedPicks: [{ season: '2028', round: 1, roster_id: 1, owner_id: 2 }, { season: '2028', round: 9, roster_id: 1, owner_id: 2 }, { season: '2020', round: 1, roster_id: 1, owner_id: 2 }, { season: '2028', round: 1, roster_id: 7, owner_id: 2 }] });
  assert.equal(moved.get(1).length, 5); assert.ok(moved.get(2).some((p) => p.season === 2028 && p.round === 1 && p.origRosterId === 1 && p.ownerRosterId === 2));
  assert.equal(new Set([...moved.values()].flat().map((p) => `${p.season}.${p.round}.${p.origRosterId}`)).size, 18, 'every pick has exactly one owner');
});

test('the adapter says no, with a reason, when the data is not there', () => {
  const ok = invented();
  assert.match(buildTradeLab({ ...ok, leagueType: 'redraft' }).reason, /dynasty/);
  assert.match(buildTradeLab({ ...ok, consensus: null }).reason, /FantasyCalc/); assert.match(buildTradeLab({ ...ok, consensus: new Map() }).reason, /FantasyCalc/);
  assert.match(buildTradeLab({ ...ok, myUserId: 'someone else' }).reason, /roster of yours/);
  assert.match(buildTradeLab({ ...ok, rosters: [] }).reason, /rosters/); assert.match(buildTradeLab({ ...ok, league: null }).reason, /league/);
  const few = buildTradeLab({ ...ok, rankingLookup: new Map([['9000100', { rank: 1 }]]) }); assert.equal(few.views, null); assert.match(few.notes.join(' '), /too few/);
});

test('the owner\'s order becomes prices on the market scale and leaves the market list alone', () => {
  const inp = invented(), b = buildTradeLab(inp), v = b.views.value, ids = Object.keys(v);
  assert.ok(ids.length > 100);
  // the owner ranks the cheapest players first (the opposite of the market): his number one must carry the top price of the group, his last the lowest
  const byOwner = [...ids].sort((x, y) => inp.rankingLookup.get(x).rank - inp.rankingLookup.get(y).rank);
  assert.equal(v[byOwner[0]], Math.max(...Object.values(v))); assert.equal(v[byOwner.at(-1)], Math.min(...Object.values(v)));
  assert.ok(byOwner.every((id, i) => !i || v[byOwner[i - 1]] >= v[id]), 'his order is kept');
  assert.equal(new Set(Object.values(v)).size, ids.length, 'the same prices as the market group, handed out in his order');
  assert.equal(b.list.get('9000100'), inp.consensus.get('9000100').value, 'a quarterback has no TE bump'); assert.equal(b.raw.get('9000100'), inp.consensus.get('9000100').value, 'the market list itself is untouched');
});

test('TE premium bumps TE prices the way the Trade Finder does; the market line keeps the original number', () => {
  const inp = invented(); inp.league.scoring_settings.bonus_rec_te = 0.5;
  const b = buildTradeLab(inp), te = Object.values(inp.players).find((p) => p.position === 'TE').player_id, wr = Object.values(inp.players).find((p) => p.position === 'WR').player_id;
  assert.ok(Math.abs(b.list.get(te) / b.raw.get(te) - 1.2) < 1e-9); assert.equal(b.list.get(wr), b.raw.get(wr));
});

test('points per game fall with rank on every position and never leave a floor', () => {
  for (const pos of ['QB', 'RB', 'WR', 'TE']) { let last = Infinity; for (let r = 1; r <= 200; r += 3) { const x = ppgAt(curves, pos, r); assert.ok(x <= last + 1e-9 && x >= 0.8); last = x; } }
  assert.equal(ppgAt(curves, 'K', 5), 8);
});

test('end to end on an invented Superflex league: ideas with both sides, forced moves by name, market line, roster summary', async () => {
  const inp = invented({ teams: 8, sf: true, taxi: 3, ir: 1 }), b = buildTradeLab(inp), params = await loadLabParams(nodeFetch), steps = [];
  const out = await runTradeLab(b, { params, sims: 120, onProgress: (s) => steps.push(s) });
  assert.equal(out.cancelled, false); assert.equal(out.blocked, null);
  const me = b.L.teams[0]; assert.equal(out.roster.text, `${me.players.length - me.taxi.length - me.reserve.length} active + 3 taxi + 1 IR`);
  assert.ok(steps.length >= 8 && steps.at(-1).done === steps.at(-1).total, 'progress is reported until the end');
  assert.ok(out.proposals.length > 0, 'the engine finds something on a plain league');
  const names = new Set(Object.values(inp.players).map((p) => `${p.first_name} ${p.last_name}`));
  for (const p of out.proposals) {
    assert.ok(p.give.length && p.get.length && p.partner);
    assert.match(p.you, /^You: [+-][\d.]+ points a week, next-year value [+-][\d,]+/); assert.match(p.them, /points a week, next-year value/);
    assert.match(p.market, /^FantasyCalc values: you send/);
    for (const t of [...p.give, ...p.get]) assert.ok(t.includes('pick') || [...names].some((n) => t.startsWith(n)), `named: ${t}`);
    for (const f of p.forced) assert.match(f, /must cut|taxi squad|injured reserve/);
  }
  assert.ok(out.ms < 30000);
});

test('a blocked league returns the reason, a summary and no ideas without searching', async () => {
  const b = buildTradeLab({ ...invented({ settings: { trade_deadline: 5 } }), nflState: { season_type: 'regular', week: 9 } });
  const out = await runTradeLab(b, { params: await loadLabParams(nodeFetch), sims: 60 });
  assert.match(out.blocked, /deadline/); assert.deepEqual(out.proposals, []); assert.equal(out.candidates, 0); assert.match(out.roster.text, /active \+ \d taxi \+ \d IR/);
});

test('leaving the screen stops the search', async () => {
  const b = buildTradeLab(invented()), out = await runTradeLab(b, { params: await loadLabParams(nodeFetch), sims: 60, cancelled: () => true });
  assert.deepEqual(out, { cancelled: true });
});

// ---- team direction and answering an offer (sprint 3)
test('team direction: a label for every team, each label maps to a desk mode, the owner can override, and the override changes the desk', async () => {
  const b = buildTradeLab(invented({ sf: true, teams: 8 })), params = await loadLabParams(nodeFetch);
  const out = await runTradeLab(b, { params, sims: 60, show: 2 });
  assert.ok(LABELS[out.direction.label], 'a known label'); assert.equal(out.direction.overridden, false);
  assert.ok(out.direction.why.length >= 2 && out.direction.effects.length === 2);
  for (const id of b.L.teams.map((t) => t.rosterId)) { const d = teamDirection(out.desk, id); assert.ok(LABELS[d.label]); assert.ok(['contend', 'middle', 'build'].includes(d.mode)); }
  for (const [label, { mode }] of Object.entries(LABELS)) if (mode) assert.ok(['contend', 'middle', 'build'].includes(mode), label);
  const build = await runTradeLab(b, { params, sims: 60, show: 2, direction: 'rebuilding' }), win = await runTradeLab(b, { params, sims: 60, show: 2, direction: 'strong contender' });
  assert.equal(build.direction.overridden || build.direction.auto === 'rebuilding', true);
  assert.equal(build.desk.profile(b.me).mode, 'build'); assert.equal(win.desk.profile(b.me).mode, 'contend');
  assert.notDeepEqual(build.direction.effects, win.direction.effects, 'the words say what changes');
  const odd = await runTradeLab(b, { params, sims: 60, show: 2, direction: 'not a label' }); assert.equal(odd.direction.label, odd.direction.auto, 'an unknown override is ignored');
});

test('judging an offer: an answer, the three kinds of value apart, and no answer for impossible input', async () => {
  const b = buildTradeLab(invented({ sf: true, teams: 8 })), out = await runTradeLab(b, { params: await loadLabParams(nodeFetch), sims: 60, show: 2 });
  const D = out.desk, mine = D.team.get(b.me).players, partner = b.L.teams.find((t) => t.rosterId !== b.me).rosterId, theirs = D.team.get(partner).players;
  const byPrice = (l) => [...l].sort((x, y) => D.worth(y).price - D.worth(x).price);
  const j = await judgeOffer(out, b, { partner, give: [byPrice(mine)[3]], get: [byPrice(theirs)[2]] });
  assert.ok(['take', 'ask', 'change', 'no', 'impossible'].includes(j.say)); assert.ok(j.lines.length >= 1);
  if (j.say !== 'impossible') {
    assert.match(j.values.market.text, /^A\. Market today/); assert.match(j.values.nextYear.text, /^B\. Next year/); assert.match(j.values.yours.text, /^C\. For your team/);
    assert.ok(Math.abs(j.values.market.net - (j.values.market.get - j.values.market.give)) < 1e-6);
  }
  const gift = await judgeOffer(out, b, { partner, give: [byPrice(mine)[8]], get: [byPrice(theirs)[0]] }); // they offer their best for a mid-roster piece of yours
  assert.ok(["take", "ask"].includes(gift.say), `a clear gift is worth taking (${gift.say}: ${gift.lines.join(" | ")})`);
  assert.equal((await judgeOffer(out, b, { partner, give: [], get: [theirs[0]] })).say, 'impossible');
  assert.equal((await judgeOffer(out, b, { partner, give: ['no-such-player'], get: [theirs[0]] })).say, 'impossible');
  assert.equal((await judgeOffer(out, b, { partner: b.me, give: [mine[0]], get: [mine[1]] })).say, 'impossible');
  const pick = D.team.get(partner).picks?.[0]; if (pick) { const p = await judgeOffer(out, b, { partner, give: [byPrice(mine)[5]], get: [`${pick.season}.${pick.round}.${pick.origRosterId}`] }); assert.ok(p.lines.length >= 1, 'a pick can be asked for by its key'); }
});

// ---- review fixes (code review of cc07001)
test('team strength: the record decides after 3 games, the roster value before; unknown picks follow it, not the roster id', async () => {
  const f = invented({ sf: true, teams: 8 });
  f.rosters.forEach((r, i) => { r.settings = { wins: i, losses: 10 - i, ties: 0 }; }); // roster 8 has the best record, roster 1 the worst
  const b = buildTradeLab(f), byId = new Map(b.L.teams.map((t) => [t.rosterId, t]));
  for (let id = 2; id <= 8; id++) assert.ok(byId.get(id).strength > byId.get(id - 1).strength, `roster ${id} stronger than ${id - 1}`);
  const out = await runTradeLab(b, { params: await loadLabParams(nodeFetch), sims: 60, show: 1 }), D = out.desk;
  const first = (id) => D.team.get(id).picks.find((p) => p.round === 1 && p.origRosterId === id && Number(p.season) > Number(b.L.league.season));
  const worst = first(1), best = first(8);
  assert.ok(worst && best, 'both first-round picks exist'); assert.ok(D.worth(worst).price > D.worth(best).price, `the worst team's 1st is worth more (${D.worth(worst).price} vs ${D.worth(best).price})`);
  const g = invented({ sf: true, teams: 8 }); g.rosters.forEach((r) => { r.settings = { wins: 0, losses: 0, ties: 0 }; });
  const pre = buildTradeLab(g); assert.ok(pre.L.teams.every((t) => t.strength > 0 && t.strength <= 1), 'before 3 games only the roster value counts');
});

test('the lab\'s own label never changes the desk: without an override every team keeps the desk\'s own mode', async () => {
  const b = buildTradeLab(invented({ sf: true, teams: 10 })), out = await runTradeLab(b, { params: await loadLabParams(nodeFetch), sims: 60, show: 1 });
  for (const t of b.L.teams) { const d = teamDirection(out.desk, t.rosterId); assert.equal(d.overridden, false); assert.equal(d.mode, out.desk.profile(t.rosterId).mode, `roster ${t.rosterId}: ${d.auto}`); }
  const same = teamDirection(out.desk, b.me, { override: out.direction.auto }); assert.equal(same.overridden, false, 'choosing the lab\'s own label is no override');
});

test('judging an offer: B shows the same next-year figure as the answer lines, and A claims no package discount', async () => {
  const b = buildTradeLab(invented({ sf: true, teams: 8 })), out = await runTradeLab(b, { params: await loadLabParams(nodeFetch), sims: 60, show: 1 });
  const D = out.desk, partner = b.L.teams.find((t) => t.rosterId !== b.me).rosterId, byPrice = (l) => [...l].sort((x, y) => D.worth(y).price - D.worth(x).price);
  const mine = byPrice(D.team.get(b.me).players), theirs = byPrice(D.team.get(partner).players);
  for (const [g, t] of [[3, 2], [8, 0], [0, 6]]) {
    const j = await judgeOffer(out, b, { partner, give: [mine[g]], get: [theirs[t]] }); if (j.say === 'impossible') continue;
    assert.equal(j.values.nextYear.net, j.raw.later, 'B is the discounted figure the lines use');
    assert.doesNotMatch(j.values.market.text, /package discount/);
    if (j.notes.length) assert.ok(j.values.market.net > 0.05 * j.values.market.give && j.values.nextYear.net <= 0);
  }
});

test('the pick note says what the run used, not whether rows arrived', () => {
  assert.match(pickNote(null), /pick table/);
  assert.match(pickNote({ rows: 30, priced: 0, fallback: 12 }), /none matched/);
  assert.match(pickNote({ rows: 30, priced: 20, fallback: 4 }), /^20 picks are priced from FantasyCalc.*4 that it does not price/);
});

test('buy and sell targets: A, B and C apart, a buy never on price alone, a contender keeps its starters', async () => {
  const { buySell } = await import('../prototypes/trade/d-trades/targets.mjs');
  const b = buildTradeLab(invented({ sf: true, teams: 8 })), params = await loadLabParams(nodeFetch);
  for (const direction of [null, 'strong contender', 'rebuilding']) {
    const out = await runTradeLab(b, { params, sims: 60, show: 1, direction }), T = buySell(out.desk);
    if (process.env.SHOW_TARGETS) console.log(direction, T.mode, JSON.stringify({ sell: T.sell.map((r) => [r.name, Math.round(r.A), r.keeps.toFixed(2), r.view.toFixed(2), r.C.toFixed(1)]), buy: T.buy.map((r) => [r.name, r.team, Math.round(r.A), r.keeps.toFixed(2), r.view.toFixed(2), r.C.toFixed(1)]) }));
    const mine = new Set(out.desk.team.get(b.me).players.map(String));
    for (const r of T.sell) { assert.ok(mine.has(r.id)); assert.ok(r.why.length >= 1); assert.ok(r.keeps < T.cuts.fade || r.view <= -T.cuts.view, 'a sell has a reason in B or your view'); }
    for (const r of T.buy) { assert.ok(!mine.has(r.id)); assert.ok(r.why.length >= 1); assert.ok(r.keeps > T.cuts.rise || r.view >= T.cuts.view || (T.mode === 'contend' && r.C >= T.cuts.starter), 'a buy is never on price alone'); }
    if (T.mode === 'build') for (const r of T.buy) assert.ok(r.keeps >= T.cuts.fade, 'a rebuilding team is not sent after a fading player');
    for (const r of T.buy) if (r.keeps < T.cuts.fade) assert.ok(r.why.some((w) => /^B against/.test(w)), 'a fading buy says so');
    if (T.mode === 'contend') for (const r of T.sell) assert.ok(r.C < T.cuts.starter || (r.keeps < T.cuts.fade && r.view <= -T.cuts.view), 'a contender keeps its starters');
    assert.match(T.note, /never added/);
  }
});
