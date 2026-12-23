// Things that are right, and better than expected. These tests must keep passing when the defects are repaired.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { app, setWorld, renderView, table, starts, withLv, homeCard, closeHome } from './world.mjs';

const world = (t, over = {}) => ({ players: t.players, rosters: t.squads.map((s, i) => ({ players: s, starters: starts(s), wins: i % 3, losses: 2 - (i % 3), fpts: 900 - i })), rankings: withLv(t.rows), ...over });
const tips = async () => { const p = await homeCard(); await closeHome(p); return p.titles.filter((x) => /^(Buy low|Sell)/.test(x)); };

test('[right] buy and sell tips do not depend on the scale of either list: Lifetime Value x7 and public values /3 give the same tips', async () => {
  const t = table(), rows = withLv(t.rows), market = Object.fromEntries(rows.map((r, i) => [r.id, rows[(i * 7 + 3) % rows.length].lifetimeValue])); const out = [];
  for (const [a, b] of [[1, 1], [7, 1], [1, 1 / 3]]) { await setWorld(world(t, { rankings: rows.map((r) => ({ ...r, lifetimeValue: r.lifetimeValue * a })), market: Object.fromEntries(Object.entries(market).map(([k, v]) => [k, v * b])) })); out.push(await tips()); }
  assert.ok(out[0].length >= 2); assert.deepEqual(out[1], out[0]); assert.deepEqual(out[2], out[0]);
});

test('[right] without FantasyCalc nothing breaks and no buy or sell tip is invented; the Trade Finder says that public values are missing', async () => {
  const t = table({ teams: 10 }); t.squads.reverse(); await setWorld(world(t, { market: null })); assert.deepEqual(await tips(), []); // 10 teams: nothing cached for this format
  const v = await renderView('tradefinder'); assert.ok(v.host.querySelector('.tf-results').querySelectorAll('.player-row').length > 0); assert.match(v.text(), /consensus|public/i); assert.doesNotMatch(v.text(), /NaN|undefined|Infinity/);
});

test('[right] the alert script shown in the app is byte for byte the one in companion/', async () => {
  const { ALERT_SCRIPT } = await app('lib/alertconfig.js'); assert.equal(ALERT_SCRIPT.trim(), readFileSync(new URL('../../../../companion/ffcc-alerts.mjs', import.meta.url), 'utf8').trim());
});

test('[right] ownership questions without an answer stay unanswered: a league without a draft shows no pick, no advice and no error', async () => {
  const t = table(); await setWorld(world(t, { drafts: [] })); const v = await renderView('draft'); assert.doesNotMatch(v.text(), /Your next pick|on the clock|NaN|undefined/); assert.equal(v.host.querySelectorAll('.draft-rec').length, 0);
});
