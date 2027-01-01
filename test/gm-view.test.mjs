// The real Trade lab screen on invented players (audit harness; no worker here, so the GM runs on this thread).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setWorld, renderView, person, personName } from './audit/core/harness.mjs';

const DAY = 864e5, players = {}, ids = [];
let n = 0;
for (const [pos, count] of [['QB', 12], ['RB', 20], ['WR', 24], ['TE', 8]]) for (let i = 0; i < count; i++) { const id = `p${n}`; players[id] = person(id, personName(n++), pos, { team: 'BUF', age: 22 + (i % 9) }); ids.push(id); }
const market = Object.fromEntries(ids.map((id, i) => [id, 6000 - ((i * 37) % ids.length) * 90]));
const rankings = ids.map((id, i) => ({ rank: i + 1, name: players[id].full_name, pos: players[id].position, team: 'BUF', lifetimeValue: 5000 - 40 * i }));
const rosters = Array.from({ length: 6 }, (_, r) => ({ players: ids.filter((_, i) => i % 6 === r) }));

async function lab({ ageDays, ...world }) {
  const { store } = await setWorld({ players, rankings, market, rosters, nfl: { season_type: 'off', week: 0, display_week: 0 }, ...world });
  const at = Date.now() - ageDays * DAY, iso = new Date(at).toISOString(), path = 'dynasty/superflex-tep.csv', id = store.getState().profiles.at(-1).id;
  await store.updateProfile(id, { uploadedAt: at });
  store.setSettings({ autoRankings: {
    dynastyProfileId: id, applied: { [path]: 'x' }, info: { [path]: { uploadedAt: at } },
    manifest: { readAt: iso, files: { [path]: { kind: 'dynasty', sha256: 'x', savedAt: iso, rows: ids.length } }, checks: { [path]: { checkedAt: iso, provider: 'Example' } } },
  } });
  const v = await renderView('tradelab');
  for (let i = 0; i < 2000 && /Searching your trades|Looking |Asking |Checking |Working out|Reading /.test(v.text()); i++) await new Promise((r) => setTimeout(r, 10));
  return v;
}
// the lab's own parameter files
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, o) => (String(url).startsWith('file:') ? { ok: true, status: 200, json: async () => JSON.parse(readFileSync(new URL(url))) } : realFetch(url, o));

test('a current list: the team, then moves (or why none), offers and targets', { timeout: 60_000 }, async () => {
  const v = await lab({ ageDays: 1 }), text = v.text();
  assert.match(text, /Your direction/); assert.match(text, /Who moves first|None found, because:/); assert.match(text, /Judge this offer/); assert.match(text, /Think about selling/);
  assert.doesNotMatch(text, /too old to act on|invented price/);
  v.cleanup();
});

test('a stale list drives no advice: moves, offers and targets wait and name the list', { timeout: 60_000 }, async () => {
  const v = await lab({ ageDays: 9 }), text = v.text();
  assert.match(text, /Your direction/);
  assert.match(text, /Trade advice is not shown: “Ranks \d+” is too old/); assert.match(text, /A verdict on an offer is not shown/); assert.match(text, /Target advice is not shown/);
  assert.doesNotMatch(text, /Who moves first|Judge this offer|Think about selling|None found, because:/);
  v.cleanup();
});

test('trading blocked: the Offers tab still carries the cautions about the data', { timeout: 60_000 }, async () => {
  const v = await lab({ ageDays: 1, league: { settings: { disable_trades: 1 } } });
  const offers = v.host.querySelector('.tl-panel-offers').textContent;
  assert.match(offers, /Trading is switched off/); assert.match(offers, /no draft pick prices/);
  v.cleanup();
});
