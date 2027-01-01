// The Trade lab's dynasty GM (js/lib/gm.js) on a real-shaped league: the recorded, invented 12-team superflex fixtures of the smoke test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTradeLab } from '../prototypes/trade/adapter.mjs';
import { createGm } from '../js/lib/gm.js';
import { createGmClient, Cancelled } from '../js/lib/gmclient.js';
import { LABELS } from '../prototypes/trade/d-trades/direction.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const F = (p) => read(`./smoke/fixtures/${p}`);
const params = Object.fromEntries(['ppg', 'aging', 'picks'].map((n) => [n, read(`../prototypes/trade/shared/params/${n}.json`)]));
const LID = F('leagues-2026.json')[0].league_id;
const fc = F('fantasycalc.json');
const consensus = new Map(fc.filter((x) => x.player?.sleeperId).map((x) => [String(x.player.sleeperId), { value: x.value }]));
const pickRows = fc.filter((x) => x.player?.position === 'PICK').map((x) => ({ name: x.player.name, value: x.value }));

function built({ traded = F(`league-${LID}/traded_picks.json`), state = { season_type: 'off' }, rankingLookup = null, league = {}, rosters = F(`league-${LID}/rosters.json`) } = {}) {
  return buildTradeLab({ league: { ...F('leagues-2026.json')[0], ...league }, leagueType: 'dynasty', rosters,
    usersById: Object.fromEntries(F(`league-${LID}/users.json`).map((u) => [u.user_id, u])), players: F('players.json'), consensus, rankingLookup, tradedPicks: traded, nflState: state, myUserId: F('user.json').user_id, curves: params.ppg });
}
const gmFor = (b, o = {}) => createGm({ built: b, params, pickRows, ...o });
const gmOf = (b, me, direction = null, sims = 60) => createGm({ built: { ...b, me, views: null }, params, pickRows, direction, sims });
// an offer by position in each side's assets (dearest first)
const offerOf = (gm, partner, give, get) => { const o = gm.offerOptions(), of = (id) => o.teams.find((t) => t.id === id).assets; return gm.offer({ partner, give: give.map((i) => of(o.me)[i].key), get: get.map((i) => of(partner)[i].key) }); };
const everything = async (gm) => { const team = gm.team(), moves = await gm.moves(); return { team, moves, targets: gm.targets(), options: gm.offerOptions() }; };

test('every trade shown is one the owner\'s own desk takes when it is offered back to it', { timeout: 120_000 }, async () => {
  let shown = 0;
  // an owner's order that disagrees with the market, both directions: the cases where the two searches and the verdict can differ
  const order = new Map([...consensus.keys()].reverse().map((id, i) => [id, { rank: i + 1 }]));
  for (const [b, direction] of [[built(), null], [built(), 'rebuilding'], [built(), 'strong contender'], [built({ rankingLookup: order }), null]]) {
    const gm = gmFor(b, { direction }), m = await gm.moves();
    assert.match(gm.team().roster, /^\d+ active \+ \d+ taxi \+ \d+ IR \(active limit \d+\)$/);
    assert.ok(m.items.length <= 3);
    if (!m.items.length) assert.ok(m.none?.reasons.length, 'no trade is explained');
    for (const x of m.items) {
      shown++;
      const back = await gm.offer({ partner: x.partner, give: x.giveKeys, get: x.getKeys });
      assert.ok(['take', 'ask'].includes(back.say), `${direction}: ${x.give} for ${x.get} is answered "${back.say}"`);
      assert.ok(['yours', 'theirs'].includes(x.firstMove) && x.titleText && Array.isArray(x.cuts) && Array.isArray(x.partnerCuts));
      const t = x.table; assert.ok(Math.abs(t.total.effect - x.nextYear) < 0.5, 'one scale: the rows add up to the headline');
    }
  }
  assert.ok(shown >= 1, 'the fixtures produce at least one trade, so the check above ran');
});

test('a stale own list: no trades, no verdicts, no targets; the team view still comes', async () => {
  const gm = gmFor(built(), { stale: true }), team = gm.team();
  assert.ok(team.direction.label && team.stale);
  const m = await gm.moves(); assert.equal(m.onHold, true); assert.equal(m.items, undefined);
  assert.equal(gm.targets().onHold, true);
  const o = gm.offerOptions(), r = await gm.offer({ partner: o.teams.find((t) => t.id !== o.me).id, give: [o.teams.find((t) => t.id === o.me).assets[0].key], get: [o.teams.find((t) => t.id !== o.me).assets[0].key] });
  assert.equal(r.onHold, true); assert.equal(r.say, undefined);
});

test('traded picks that did not load are unknown: no pick is shown, counted or traded, and the screen says why', { timeout: 60_000 }, async () => {
  const b = built({ traded: null });
  assert.equal(b.picksKnown, false); assert.ok(b.L.teams.every((t) => t.picks.length === 0), 'never assumed to be every team\'s own');
  const { team, moves, options } = await everything(gmFor(b));
  assert.deepEqual(team.picks, { known: false, rows: [] });
  assert.ok(team.missing.some((m) => m.warn && /Traded picks could not be loaded/.test(m.text)));
  assert.doesNotMatch(team.direction.why.join(' '), /picks \d+%/);
  const assets = [...options.teams.flatMap((t) => t.assets.map((a) => a.label)), ...(moves.items ?? []).flatMap((x) => [...x.give, ...x.get])];
  assert.ok(assets.length && !assets.some((a) => /round/.test(a)), 'no pick anywhere');
  assert.equal(built({ traded: [] }).picksKnown, true, 'an empty list is a real answer');
});

test('what the data says about itself, in this league\'s words only', { timeout: 60_000 }, async () => {
  const all = await everything(gmFor(built({ state: { season_type: 'off' } }))), text = JSON.stringify(all);
  assert.doesNotMatch(text, /invented price|invented list|prototype's invented/i);
  const said = all.team.missing.map((m) => m.text).join(' ');
  assert.match(said, /Superflex/); assert.match(said, /Off-season/); assert.match(said, /projected/); assert.match(said, /\d+ of \d+ rostered players have a FantasyCalc price/);
  for (const r of all.options.teams.flatMap((t) => t.assets)) if (/round/.test(r.label)) assert.match(r.label, /projected/);
  const noRows = createGm({ built: built(), params, pickRows: null }).team();
  assert.ok(noRows.missing.some((m) => /no draft pick prices/.test(m.text)));
  const oneQb = gmFor(built({ league: { roster_positions: F('leagues-2026.json')[0].roster_positions.filter((p) => p !== 'SUPER_FLEX') } })).team();
  assert.ok(oneQb.missing.some((m) => /1QB/.test(m.text)));
  const closed = gmFor(built({ state: { season_type: 'regular', week: 15 } }));
  assert.match((await closed.moves()).blocked, /deadline/);
});

test('the client: without a worker it runs here, a worker that fails to start falls back, leaving cancels', { timeout: 60_000 }, async () => {
  const init = { built: built(), params, pickRows };
  const plain = createGmClient(init, { WorkerClass: null });
  assert.ok((await plain.call('team')).direction.label);
  let terminated = 0;
  class Broken { postMessage() { queueMicrotask(() => this.onerror?.({})); } terminate() { terminated++; } }
  const fallback = createGmClient(init, { WorkerClass: Broken });
  assert.ok((await fallback.call('team')).direction.label); assert.ok(terminated >= 1);
  const steps = [], leaving = createGmClient(init, { WorkerClass: null });
  await assert.rejects(leaving.call('moves', null, (s) => { steps.push(s); leaving.dispose(); }), Cancelled);
  assert.equal(steps.length, 1, 'nothing runs on after leaving');
  class Silent { postMessage() {} terminate() { terminated += 100; } }
  const gone = createGmClient(init, { WorkerClass: Silent }), pending = gone.call('team');
  gone.dispose(); await assert.rejects(pending, Cancelled); assert.ok(terminated >= 100);
});

test('from the league\'s play-offs on, and in the NFL\'s own, everything is about next season and says so', { timeout: 120_000 }, async () => {
  const settings = F('leagues-2026.json')[0].settings, start = Number(settings.playoff_week_start) || 15;
  for (const state of [{ season_type: 'regular', week: start + 1 }, { season_type: 'regular', week: 18 }, { season_type: 'post', week: 1 }, { season_type: 'post', week: 4 }]) {
    const b = built({ state }), name = JSON.stringify(state);
    assert.deepEqual([b.playoffs, b.offseason, b.inSeason], [true, true, false], name);
    const team = gmFor(b).team();
    assert.match(team.plan, /play-offs are under way, so everything here is about next season/, name); assert.equal(team.blocked, null);
  }
  const first = built({ state: { season_type: 'regular', week: start } });
  assert.deepEqual([first.playoffs, first.inSeason], [false, true], 'the engine still knows the first play-off week');
  assert.ok(gmFor(first).team().title);
  const b = built({ state: { season_type: 'post', week: 1 } }), all = await everything(gmFor(b));
  assert.doesNotMatch(JSON.stringify(all), /this season/); assert.match(all.team.playoffs, /%/, 'the playoff chance is a chance'); assert.equal(all.team.planning, true);
  assert.match(all.team.plan, new RegExp(`trade deadline was week ${settings.trade_deadline}`));
  const open = built({ state: { season_type: 'post', week: 1 }, league: { settings: { ...settings, trade_deadline: 99 } } });
  assert.match(gmFor(open).team().plan, /check whether your league still allows trades/);
  assert.equal(gmFor(built()).team().plan, null);
});

test('one answer per offer: the verdict and "what to do" never disagree', { timeout: 120_000 }, async () => {
  const gm = gmFor(built()), o = gm.offerOptions(), mine = o.teams.find((t) => t.id === o.me).assets, seen = new Map();
  const check = (r) => {
    const d = r.answers?.do ?? '';
    seen.set(r.decision, (seen.get(r.decision) ?? 0) + 1);
    if (r.decision === 'counter') { assert.ok(r.counter, 'a counter verdict names the counter'); assert.doesNotMatch(d, /^Say no/); }
    if (r.decision === 'accept') assert.match(d, /^Accept/);
    if (r.decision === 'reject' || r.decision === 'hold') assert.match(d, /^Say no/);
    assert.doesNotMatch(JSON.stringify(r), /\([^()]*\([^()]*\)\)\)|short by -/);
  };
  for (const t of o.teams.filter((x) => x.id !== o.me).slice(0, 5)) for (const [a, c] of [[0, 0], [2, 1], [1, 3], [4, 5], [6, 4], [3, 8]]) check(await gm.offer({ partner: t.id, give: [mine[a].key], get: [t.assets[c].key] }));
  assert.ok(seen.get('counter') && (seen.get('reject') || seen.get('hold')), JSON.stringify([...seen]));
});

test('a counter found by the search: nothing under "Why, and how sure" says no to it', { timeout: 120_000 }, async () => {
  const b = built(); let found = 0;
  for (const [me, direction] of [[1, 'rebuilding'], [2, 'rebuilding'], [3, null], [3, 'rebuilding']]) {
    const gm = gmOf(b, me, direction);
    for (const t of gm.offerOptions().teams.filter((x) => x.id !== me).slice(0, 7)) {
      const r = await offerOf(gm, t.id, [4], [7]);
      if (!r.counter?.fromSearch) continue;
      found++;
      assert.equal(r.decision, 'counter');
      assert.match(r.answers.do, /^Do not accept it as it is\. Send a counteroffer: /);
      assert.match(r.lines[0], /^Not like this\. /);
      assert.doesNotMatch(JSON.stringify([r.lines, r.answers]), /Say no|say no|No version one or two pieces away|even though you would say no/);
    }
  }
  assert.ok(found >= 1, 'the fixtures have an offer whose counter comes from the search');
});

test('every counter shown, judged again as its own offer, is one your desk takes', { timeout: 300_000 }, async () => {
  const b = built(); const shown = { search: 0, engine: 0 };
  for (const me of [1, 2, 3]) for (const direction of [null, 'rebuilding']) {
    const gm = gmOf(b, me, direction);
    for (const t of gm.offerOptions().teams.filter((x) => x.id !== me).slice(0, 6)) for (const [give, get] of [[[0], [1]], [[1], [0]], [[3], [2, 9]], [[0], [3, 4]], [[2, 5], [0]], [[4], [7]], [[6], [2]], [[12], [5]]]) {
      const r = await offerOf(gm, t.id, give, get);
      if (!r.counter) continue;
      shown[r.counter.fromSearch ? 'search' : 'engine']++;
      const back = await gm.offer({ partner: t.id, give: r.counter.giveKeys, get: r.counter.getKeys });
      assert.ok(['take', 'ask'].includes(back.say), `team ${me} ${direction}, offer ${give} for ${get} from ${t.id}: the counter is answered "${back.say}"`);
    }
  }
  assert.ok(shown.search >= 1 && shown.engine >= 1, JSON.stringify(shown));
});

test('the confidence text and "What is missing" quote the same next-year shortfall', { timeout: 60_000 }, async () => {
  const b = built(); let seen = 0;
  for (const [me, partner, give, get] of [[1, 12, [5], [9]], [2, 4, [2, 5], [0]], [2, 8, [2, 5], [0]], [2, 10, [1], [0]]]) {
    const r = await offerOf(gmOf(b, me), partner, give, get);
    const said = r.answers.confidence.match(/(?:it is short by |but the gap \()([\d,]+)/), missing = r.answers.couldChange.join(' ').match(/What is missing[^:]*: \+([\d,]+) of next-year/);
    if (!said || !missing) continue;
    seen++; assert.equal(said[1], missing[1], `team ${me} from ${partner}`);
  }
  assert.ok(seen >= 2, `${seen}`);
});

test('the roster is counted once, with players on injured reserve and on the taxi squad', () => {
  const rosters = F(`league-${LID}/rosters.json`).map((r) => ({ ...r, reserve: [r.players.at(-1)], taxi: [r.players.at(-2)] }));
  const settings = { ...F('leagues-2026.json')[0].settings, reserve_slots: 2, taxi_slots: 2 }, slots = F('leagues-2026.json')[0].roster_positions;
  const b = built({ rosters, league: { settings, roster_positions: slots.slice(0, -3) } });
  for (const t of b.L.teams) { const v = gmOf(b, t.rosterId).team();
    assert.deepEqual([v.lineup.ir, v.lineup.taxi], [1, 1]);
    assert.equal(v.lineup.active + v.lineup.taxi + v.lineup.ir, t.players.length);
    const back = v.lineup.active + 1 - v.lineup.limit;
    assert.ok(back > 1); assert.match(v.rosterNote, new RegExp(`^When your player on injured reserve comes back, ${back} players have to go\\.`)); }
});

test('too many active players and nobody on injured reserve: the note says by how many you are over', () => {
  const rosters = F(`league-${LID}/rosters.json`).map((r) => ({ ...r, reserve: null })), slots = F('leagues-2026.json')[0].roster_positions;
  const size = gmFor(built({ rosters })).team().lineup.active;
  for (const [over, text] of [[3, 'Your roster is 3 players over the limit.'], [1, 'Your roster is 1 player over the limit.']]) {
    const t = gmFor(built({ rosters, league: { roster_positions: slots.slice(0, size - over) } })).team();
    assert.ok(t.rosterNote.startsWith(text), t.rosterNote); assert.doesNotMatch(t.rosterNote, /injured reserve/);
  }
});

test('draft capital reads "lacking" only with fewer picks than average; closed trading heads the targets', () => {
  const b = built(); let low = 0;
  for (const t of b.L.teams) { const v = gmOf(b, t.rosterId).team();
    if (v.picks.held >= v.picks.average) assert.notEqual(v.picks.state, 'lacking', `team ${t.rosterId}: ${v.picks.held} picks, ranked ${v.picks.rank}`);
    if (v.picks.rank === v.picks.of && v.picks.held >= v.picks.average) low++;
  }
  assert.ok(low >= 1, 'a team ranked last while holding its share of picks');
  assert.equal(gmFor(b).targets().blocked, null);
  const closed = gmFor(built({ state: { season_type: 'regular', week: 14 } })).targets(); assert.match(closed.blocked, /deadline/); assert.ok(closed.buy);
  const off = gmFor(built({ league: { settings: { ...F('leagues-2026.json')[0].settings, disable_trades: 1 } } })).targets(); assert.equal(off.onHold, true); assert.match(off.text, /switched off/);
});

test('a league without play-offs is never told the play-offs are under way', () => {
  const settings = { ...F('leagues-2026.json')[0].settings, playoff_week_start: 0, trade_deadline: 99 };
  for (const week of [14, 16, 18]) {
    const t = gmFor(built({ state: { season_type: 'regular', week }, league: { settings } })).team();
    assert.doesNotMatch(JSON.stringify(t), /play-offs are under way/i, `week ${week}`);
    if (week > 15) assert.match(t.plan, /^This season is past the last week the lab can read, so everything here is about next season\./); else assert.equal(t.plan, null);
  }
});

test('choosing the lab\'s own label holds the desk to that label', () => {
  const b = built();
  for (const t of b.L.teams) { const own = { ...b, me: t.rosterId, views: null }, auto = createGm({ built: own, params, pickRows, sims: 60 }).team().direction;
    if (auto.label === 'uncertain') continue;
    const chosen = createGm({ built: own, params, pickRows, sims: 60, direction: auto.label }).team().direction;
    assert.equal(chosen.mode, LABELS[auto.label].mode); if (chosen.mode !== auto.mode) { assert.equal(chosen.overridden, true); } }
});
