// Pick prices in the Trade lab from FantasyCalc's own pick rows. Invented players, picks and league only.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { launch, phone, json, settle } from './audit/platform/harness.mjs';
import { marketPickValue, comparePicks } from '../js/lib/tradelab.js';
import * as valuation from '../prototypes/trade/c-picks/valuation.mjs';
import * as desk from '../prototypes/trade/d-trades/desk.mjs';
import * as picksMod from '../prototypes/trade/c-picks/picks.mjs';
import * as leagueMod from '../test/shared/js/league.mjs';
import { picks as pickParams } from '../prototypes/trade/b-valuation/params.mjs';

const mods = { desk, picksMod, leagueMod };
const P = { isDynasty: true, numQbs: 2, numTeams: 12, ppr: 0.5 };
const row = (id, value, extra = {}) => ({ player: { sleeperId: id, name: `Invented ${id}`, position: 'WR', ...extra }, value, overallRank: 1, positionRank: 1 });
const pickRow = (name, value) => ({ player: { sleeperId: null, name, position: 'PICK' }, value, overallRank: null, positionRank: null });

beforeEach(() => phone.wipe());

test('FantasyCalc pick rows are kept beside the players, not mixed in, and survive a restart without signal', async () => {
  const players = Array.from({ length: 30 }, (_, i) => row(String(9100 + i), 9000 - i * 250));
  phone.routes = [[/fantasycalc/, () => json([...players, pickRow('2027 1st (Early)', 5000), pickRow('2028 2nd', 1200), pickRow('not a pick', 900)])]];
  const map = await (await launch()('api/fantasycalc.js')).getConsensusValues(P);
  assert.equal(map.size, 30, 'only players are entries of the map');
  assert.ok([...map.keys()].every((k) => /^91\d\d$/.test(k)));
  assert.deepEqual(map.picks.map((p) => p.name), ['2027 1st (Early)', '2028 2nd', 'not a pick'], 'every PICK row is kept; the price reader skips names it cannot read');
  await settle();
  phone.routes = [[/./, () => { throw new Error('offline'); }]];
  const again = await (await launch()('api/fantasycalc.js')).getConsensusValues(P);
  assert.equal(again.size, 30); assert.equal(again.picks.length, 3, 'the phone copy keeps the pick rows');
});

test('an answer without pick rows gives an empty pick list', async () => {
  const players = Array.from({ length: 30 }, (_, i) => row(String(9100 + i), 9000 - i * 250));
  phone.routes = [[/fantasycalc/, () => json(players)]];
  const map = await (await launch()('api/fantasycalc.js')).getConsensusValues(P);
  assert.deepEqual(map.picks, []);
});

// A small invented dynasty league, built straight in the engine's shape.
function league({ sf = true, teams = 10 } = {}) {
  const lg = { league_id: '9000', season: '2026', status: 'complete', total_rosters: teams, roster_positions: ['QB', 'RB', 'WR', 'TE', 'FLEX', ...(sf ? ['SUPER_FLEX'] : []), 'BN', 'BN'],
    scoring_settings: { rec: 0.5 }, settings: { type: 2, draft_rounds: 3 } };
  const T = Array.from({ length: teams }, (_, i) => ({ rosterId: i + 1, strength: i, players: [], picks: [] }));
  const list = new Map(Array.from({ length: 200 }, (_, i) => [String(9100 + i), Math.round(9800 * Math.exp(-0.02 * i))]));
  return { L: { league: lg, teams: T, season: 2026, universe: { players: [] } }, list };
}
const ROWS = [['2027 1st (Early)', 5300], ['2027 1st (Mid)', 3500], ['2027 1st (Late)', 2800], ['2027 2nd', 1500], ['2028 1st', 2400], ['2029 1st', 2050]].map(([name, value]) => ({ name, value }));

test('a priced pick costs what a player of the same FantasyCalc value costs in the lab', () => {
  const b = league(), m = marketPickValue(b, ROWS, pickParams, mods);
  assert.ok(m, 'rows that can be read give prices'); assert.equal(m.summary.rows, 6);
  const values = [...b.list.values()].sort((x, y) => y - x);
  for (const pick of [{ season: 2027, round: 1, origRosterId: 1 }, { season: 2027, round: 1, origRosterId: 10 }, { season: 2027, round: 2, origRosterId: 5 }, { season: 2028, round: 1, origRosterId: 3 }]) {
    const v = m.pickValue(pick); assert.equal(v.source, 'FantasyCalc'); assert.ok(v.market > 0);
    const i = values.findIndex((x) => x <= v.market); // the listed player at or just below the pick's FantasyCalc value
    assert.ok(v.price <= desk.rankToValue(i) + 1e-6 && v.price >= desk.rankToValue(i + 1) - 1e-6, `${pick.season} round ${pick.round}: price between its neighbours`);
  }
  const worst = m.pickValue({ season: 2027, round: 1, origRosterId: 1 }), best = m.pickValue({ season: 2027, round: 1, origRosterId: 10 });
  assert.ok(worst.price > best.price, 'the weakest team\'s first (an early pick) costs more than the strongest team\'s');
  assert.ok(m.pickValue({ season: 2027, round: 1, origRosterId: 5 }).price > m.pickValue({ season: 2028, round: 1, origRosterId: 5 }).price * 0.9, 'a first a year later is not priced above this year\'s by much');
});

test('a round FantasyCalc does not price keeps the lab\'s pick table, and growth keeps the table\'s shape', () => {
  const b = league(), m = marketPickValue(b, ROWS, pickParams, mods);
  const table = picksMod.createPicks({ params: pickParams, league: b.L.league, teams: b.L.teams, nextDraft: 2027 });
  const third = { season: 2027, round: 3, origRosterId: 4 };
  assert.deepEqual(m.pickValue(third), table.pickValue(third), 'no 3rd-round row: the table decides');
  const first = { season: 2028, round: 1, origRosterId: 4 }, v = m.pickValue(first), t = table.evaluate(first), tv = table.pickValue(first);
  const k = v.price / t.price; assert.ok(Math.abs(v.price12 - tv.price12 * k) < 1e-6 && Math.abs(v.price24 - tv.price24 * k) < 1e-6);
  assert.equal(m.summary.priced >= 1 && m.summary.fallback >= 1, true);
});

test('nothing to use gives null: no rows, unreadable rows, redraft, no listed players', () => {
  const b = league();
  assert.equal(marketPickValue(b, null, pickParams, mods), null);
  assert.equal(marketPickValue(b, [{ name: 'Invented Player', value: 3000 }], pickParams, mods), null);
  assert.equal(marketPickValue({ ...b, L: { ...b.L, league: { ...b.L.league, settings: { type: 0 } } } }, ROWS, pickParams, mods), null);
  assert.equal(marketPickValue({ ...b, list: new Map() }, ROWS, pickParams, mods), null);
});

test('1QB reads the same rows for its own format', () => {
  const b = league({ sf: false }), m = marketPickValue(b, ROWS, pickParams, mods);
  assert.equal(m.pickValue({ season: 2027, round: 1, origRosterId: 2 }).source, 'FantasyCalc');
});

// ---- consumer safety and bad rows (sprint 3, item 6): the pick rows must not change what any other screen reads
test('the players\' map reads the same with and without pick rows: size, keys, values, entries, copies', async () => {
  const players = Array.from({ length: 30 }, (_, i) => row(String(9100 + i), 9000 - i * 250));
  phone.routes = [[/fantasycalc/, () => json(players)]];
  const plain = await (await launch()('api/fantasycalc.js')).getConsensusValues(P);
  phone.wipe();
  phone.routes = [[/fantasycalc/, () => json([pickRow('2027 1st', 4000), ...players, pickRow('2027 1st', 4100), pickRow('2028 Pick 1.05', 3000)])]];
  const withPicks = await (await launch()('api/fantasycalc.js')).getConsensusValues(P);
  assert.equal(withPicks.size, plain.size);
  assert.deepEqual([...withPicks.entries()], [...plain.entries()], 'Trade Finder, Targets and the action plan iterate or get() the map: identical');
  assert.deepEqual(Object.keys(withPicks), [], 'picks is not an own enumerable property');
  assert.deepEqual(JSON.stringify([...withPicks]), JSON.stringify([...plain]));
  assert.equal(structuredClone(withPicks).picks, undefined, 'a copy of the map carries no picks');
  assert.equal(withPicks.get('2027 1st'), undefined);
});

test('a PICK row that carries an id is still a pick, never a player', async () => {
  const players = Array.from({ length: 30 }, (_, i) => row(String(9100 + i), 9000 - i * 250));
  phone.routes = [[/fantasycalc/, () => json([...players, { player: { sleeperId: '999001', name: '2027 1st', position: 'PICK' }, value: 4000 }])]];
  const map = await (await launch()('api/fantasycalc.js')).getConsensusValues(P);
  assert.equal(map.has('999001'), false); assert.deepEqual(map.picks.map((p) => p.name), ['2027 1st']);
});

test('bad pick rows are skipped: missing or odd names, zero, negative, text or missing values, slots the league lacks', () => {
  const bad = [{ name: null, value: 3000 }, { value: 3000 }, { name: 42, value: 3000 }, { name: '2027 1st', value: 0 }, { name: '2027 1st', value: -5 }, { name: '2027 1st', value: '3000' }, { name: '2027 1st' },
    { name: '2027 Pick 1.13', value: 3000 }, { name: '2027 Pick 1.00', value: 3000 }, { name: '2027 0th', value: 3000 }, { name: '1999 1st', value: 3000 }, { name: '2027 1st (Very Early)', value: 3000 }, { name: 'Round 1', value: 3000 }];
  const p = picksMod.pricesFromNames(bad, { source: 'x', format: 'superflex', n: 12 });
  assert.equal(p.used, 0);
  assert.equal(marketPickValue(league({ teams: 12 }), bad, pickParams, mods), null, 'nothing readable: the table decides, as before');
});

test('the same pick twice: the first row counts, the repeat is not used', () => {
  const rows = [{ name: '2027 1st', value: 4000 }, { name: '2027 1st', value: 9000 }, { name: '2027 Pick 1.03', value: 5000 }, { name: '2027 Pick 1.03', value: 100 }];
  const p = picksMod.pricesFromNames(rows, { source: 'x', format: 'superflex', n: 12 });
  assert.equal(p.used, 2);
  assert.equal(p.price({ format: 'superflex', season: 2027, round: 1, slots: [{ inRound: 3, overall: 3, p: 1 }], n: 12, years: 0 }), 5000);
  assert.equal(p.price({ format: 'superflex', season: 2027, round: 1, slots: [{ inRound: 7, overall: 7, p: 1 }], n: 12, years: 0 }), 4000);
});

test('a known slot is priced as that slot; a future pick without a slot is priced over the spread of slots it can still become', () => {
  const rows = [{ name: '2027 1st (Early)', value: 6000 }, { name: '2027 1st (Mid)', value: 3500 }, { name: '2027 1st (Late)', value: 2500 }];
  const p = picksMod.pricesFromNames(rows, { source: 'x', format: 'superflex', n: 12 });
  const at = (inRound) => p.price({ format: 'superflex', season: 2027, round: 1, slots: [{ inRound, overall: inRound, p: 1 }], n: 12, years: 0 });
  assert.equal(at(2), 6000); assert.equal(at(6), 3500); assert.equal(at(11), 2500);
  const even = Array.from({ length: 12 }, (_, i) => ({ inRound: i + 1, overall: i + 1, p: 1 / 12 })), v = p.price({ format: 'superflex', season: 2027, round: 1, slots: even, n: 12, years: 0 });
  assert.ok(Math.abs(v - (6000 + 3500 + 2500) / 3) < 1e-6, 'unknown slot: a weighted mix, never the Early price');
  const b = league({ teams: 12 }), board = picksMod.createPicks({ params: pickParams, league: b.L.league, teams: b.L.teams, nextDraft: 2027 });
  assert.equal(board.slotsOf({ season: 2027, round: 1, origRosterId: 3, slot: 4 }).length, 1, 'a pick with a slot has one outcome');
  assert.ok(board.slotsOf({ season: 2027, round: 1, origRosterId: 3 }).length === 12, 'a generic first is not a known slot');
  const txt = board.evaluate({ season: 2028, round: 1, origRosterId: 3 }).text; assert.match(txt, /most likely around 1\.\d\d/);
});

test('conflicting ownership in Sleeper\'s traded picks: every pick is held by exactly one team', async () => {
  const { picksFor } = await import('../prototypes/trade/adapter.mjs');
  const ids = [1, 2, 3, 4], lg = { season: '2026', status: 'in_season', settings: { draft_rounds: 2 } };
  const out = picksFor({ league: lg, teamIds: ids, tradedPicks: [
    { season: '2027', round: 1, roster_id: 1, owner_id: 2 }, { season: '2027', round: 1, roster_id: 1, owner_id: 3 }, // the same pick listed twice
    { season: '2027', round: 1, roster_id: 9, owner_id: 2 }, { season: '2027', round: 2, roster_id: 2, owner_id: 9 }, // unknown teams
    { season: 'x', round: 1, roster_id: 1, owner_id: 2 }, { season: '2027', round: 'first', roster_id: 1, owner_id: 2 }] });
  const all = [...out.values()].flat(), keys = all.map((p) => `${p.season}.${p.round}.${p.origRosterId}`);
  assert.equal(new Set(keys).size, keys.length, 'no pick twice'); assert.equal(all.length, 3 * 2 * 4, 'none lost');
  assert.equal(out.get(3).filter((p) => p.season === 2027 && p.round === 1 && p.origRosterId === 1).length, 1, 'the later entry wins');
  assert.equal(out.get(2).some((p) => p.origRosterId === 1 && p.season === 2027 && p.round === 1), false);
  assert.ok(all.every((p) => ids.includes(p.ownerRosterId)), 'no pick goes to a team outside the league');
});

// ---- sprint 4: the four pick values side by side (valuation.mjs), for your own picks only
test('your picks are valued four ways; a pick you hold from another team follows that team, not you', () => {
  const b = league({ teams: 12 }); b.me = 12; b.inSeason = false;
  b.L.teams[11].picks = [{ season: 2027, round: 1, origRosterId: 12 }, { season: 2027, round: 1, origRosterId: 1 }, { season: 2028, round: 1, origRosterId: 12 }, { season: 2026, round: 1, origRosterId: 12, used: true }];
  const out = comparePicks(b, ROWS, pickParams, { picksMod, leagueMod, valuation }, { mode: 'contend' });
  assert.equal(out.rows.length, 3, 'a used pick is not listed');
  const [mine, fromWeakest] = out.rows.filter((r) => r.key.startsWith('2027.1.'));
  assert.equal(mine.key, '2027.1.12'); assert.match(fromWeakest.label, /from Invented|from team 1/);
  assert.ok(fromWeakest.v.methods.B > mine.v.methods.B, 'the weakest team\'s first, held by the strongest team, is projected early');
  const y28 = out.rows.find((r) => r.key === '2028.1.12');
  assert.equal(y28.v.methods.A, 2400, 'a season with its own row is used as it is'); assert.match(y28.text, /generic .* projected .* blend .* market-consistent .* pay at most .* sell for at least/i);
  assert.equal(mine.v.methods.A, null, 'these rows have Early / Mid / Late for 2027 but no plain 2027 1st: no generic is invented'); assert.match(mine.text, /no generic row/);
  for (const r of out.rows) assert.ok(r.v.ceiling.value <= r.v.utility.value && r.v.utility.value <= r.v.floor.value);
  const swapped = { ...b, L: { ...b.L, teams: [...b.L.teams].reverse() } }, again = comparePicks(swapped, ROWS, pickParams, { picksMod, leagueMod, valuation }, { mode: 'contend' });
  assert.deepEqual(again.rows.map((r) => r.v.methods), out.rows.map((r) => r.v.methods), 'the order of the team list changes nothing');
  assert.equal(comparePicks(b, null, pickParams, { picksMod, leagueMod, valuation }), null);
});
