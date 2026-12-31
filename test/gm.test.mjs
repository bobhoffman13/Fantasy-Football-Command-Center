// The Trade lab's dynasty GM (js/lib/gm.js) on a real-shaped league: the recorded, invented 12-team superflex fixtures of the smoke test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTradeLab } from '../prototypes/trade/adapter.mjs';
import { createGm } from '../js/lib/gm.js';
import { createGmClient, Cancelled } from '../js/lib/gmclient.js';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const F = (p) => read(`./smoke/fixtures/${p}`);
const params = Object.fromEntries(['ppg', 'aging', 'picks'].map((n) => [n, read(`../prototypes/trade/shared/params/${n}.json`)]));
const LID = F('leagues-2026.json')[0].league_id;
const fc = F('fantasycalc.json');
const consensus = new Map(fc.filter((x) => x.player?.sleeperId).map((x) => [String(x.player.sleeperId), { value: x.value }]));
const pickRows = fc.filter((x) => x.player?.position === 'PICK').map((x) => ({ name: x.player.name, value: x.value }));

function built({ traded = F(`league-${LID}/traded_picks.json`), state = { season_type: 'off' }, rankingLookup = null, league = {} } = {}) {
  return buildTradeLab({ league: { ...F('leagues-2026.json')[0], ...league }, leagueType: 'dynasty', rosters: F(`league-${LID}/rosters.json`),
    usersById: Object.fromEntries(F(`league-${LID}/users.json`).map((u) => [u.user_id, u])), players: F('players.json'), consensus, rankingLookup, tradedPicks: traded, nflState: state, myUserId: F('user.json').user_id, curves: params.ppg });
}
const gmFor = (b, o = {}) => createGm({ built: b, params, pickRows, ...o });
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
