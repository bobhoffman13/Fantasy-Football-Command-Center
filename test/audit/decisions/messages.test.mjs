// Commissioner messages, dues and the transactions feed: only mistakes that would embarrass the owner or mislead him.
import assert from 'node:assert/strict';
import { defect } from '../defect.mjs';
import { app, setWorld, renderView, table, starts, withLv, extraRoutes } from './world.mjs';

const world = (t, over = {}) => ({ players: t.players, rosters: t.squads.map((s) => ({ players: s, starters: starts(s) })), rankings: withLv(t.rows), ...over });
const messages = async (tpl) => { const v = await renderView('commish', 'messages'); if (tpl) await v.host.querySelectorAll('.chip').find((c) => tpl.test(c.textContent)).click(); return { v, body: v.host.querySelector('textarea').value, chips: v.host.querySelectorAll('.chip').map((c) => c.textContent) }; };

defect('A2-39', 'after switching season or league set, the commissioner message still carries the old league\'s name and year, with a green "No unfilled placeholders"', {
  run: async () => {
    const t = table(); const a = await setWorld(world(t, { league: { name: 'Old League Name' }, nfl: { season: '2026' } })); a.store.updateMap('commishFlags', a.leagueId, true); const first = await messages();
    const b = await setWorld(world(t, { league: { name: 'New League Name' } })); b.store.updateMap('commishFlags', b.leagueId, true); const second = await messages(); return { first: first.body, second: second.body };
  },
  now: (r) => { assert.match(r.first, /Old League Name/); assert.match(r.second, /Old League Name/); assert.doesNotMatch(r.second, /New League Name/); },
  want: (r) => assert.match(r.second, /New League Name/),
});

defect('A2-48', 'messages written for the renewed 2027 league say 2026 as long as Sleeper\'s NFL calendar still shows the old season', {
  run: async () => { const t = table(); const w = await setWorld(world(t, { league: { name: 'Summit', season: '2027' }, nfl: { season: '2026', season_type: 'off', display_week: 0, week: 0 }, settings: { season: '2027' } })); w.store.updateMap('commishFlags', w.leagueId, true); const { MESSAGE_TEMPLATES } = await app('data/templates.js').catch(() => ({ MESSAGE_TEMPLATES: null })); const out = []; const m = await messages(); for (let i = 0; i < m.chips.length; i++) { const x = await messages(new RegExp(m.chips[i].replace(/[^\w ]/g, '.'))); if (/20\d\d/.test(x.v.host.querySelector('textarea').value)) out.push(x.v.host.querySelector('textarea').value.match(/20\d\d/)[0]); } void MESSAGE_TEMPLATES; return out; },
  now: (r) => { assert.ok(r.length >= 1); assert.ok(r.every((y) => y === '2026'), r.join()); },
  want: (r) => assert.ok(r.every((y) => y === '2027')),
});

defect('A2-49', 'the dues reminder reads "$0 per team is still outstanding" when no amount has been entered', {
  run: async () => { const t = table(); const w = await setWorld(world(t)); w.store.updateMap('commishFlags', w.leagueId, true); let copied = null; globalThis.isSecureContext = true; Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { copied = x; } } }); const v = await renderView('commish', 'dues'); await v.host.querySelectorAll('.btn').find((b) => /Copy dues reminder/.test(b.textContent)).click(); await new Promise((r) => setTimeout(r, 5)); return copied; },
  now: (r) => assert.match(r, /\$0 per team is still outstanding/),
  want: (r) => assert.ok(r == null || !/\$0/.test(r)),
});

defect('A2-38', 'the transactions feed shows failed waiver claims as pickups, lists every trade player as both gained and lost, and shows a pick-for-pick trade as "—"', {
  run: async () => {
    const t = table({ extra: [{ pos: 'RB', rank: 20 }] }), fa = t.free[0], [a, b] = [t.squads[1][1], t.squads[2][3]]; const w = await setWorld(world(t)); extraRoutes.length = 0;
    extraRoutes.push([/\/league\/\d+\/transactions\/\d+$/, [{ transaction_id: '1', type: 'waiver', status: 'failed', created: 3, adds: { [fa]: 2 }, drops: null, roster_ids: [2] }, { transaction_id: '2', type: 'trade', status: 'complete', created: 2, adds: { [a]: 3, [b]: 2 }, drops: { [a]: 2, [b]: 3 }, roster_ids: [2, 3] }, { transaction_id: '3', type: 'trade', status: 'complete', created: 1, adds: null, drops: null, draft_picks: [{ season: '2028', round: 1, roster_id: 4, previous_owner_id: 4, owner_id: 5 }], roster_ids: [4, 5] }]]);
    const { refreshActivityNow } = await app('activity.js'); await refreshActivityNow(); const v = await renderView('overview'); extraRoutes.length = 0; void w; return { rows: v.host.querySelectorAll('.activity-row').map((r) => r.textContent), fa: t.nameOf(fa), a: t.nameOf(a), b: t.nameOf(b) };
  },
  now: (r) => { assert.ok(r.rows[0].includes(`+ ${r.fa}`)); assert.doesNotMatch(r.rows[0], /fail/i); assert.ok(r.rows[1].includes(`+ ${r.a}, ${r.b}`) && r.rows[1].includes(`− ${r.a}, ${r.b}`)); assert.match(r.rows[2], /—$/); },
  want: (r) => { assert.ok(!r.rows.some((x) => x.includes(`+ ${r.fa}`) && !/fail/i.test(x))); assert.ok(!r.rows.some((x) => /—$/.test(x))); },
});
