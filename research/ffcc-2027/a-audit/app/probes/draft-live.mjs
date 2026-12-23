// The Draft tab during a real draft: status changes, polling, lost connection, trades, keepers.
import { writeFileSync } from 'node:fs';
import { buildWorld, leagueId, ME } from '../lib/world.mjs';
import * as H from '../lib/harness.mjs';

const out = {};
const LID = leagueId(4); // 10-team superflex redraft
const top = (page) => page.evaluate(() => ({ status: document.querySelector('.draft-status')?.innerText.replace(/\n+/g, ' | '), line: document.querySelector('.draft-pickline')?.innerText, marker: document.querySelector('.draft-pick-marker')?.innerText, rec: document.querySelector('.draft-rec-card')?.innerText.split('\n').slice(0, 5).join(' | ') || null, roster: document.querySelector('.view .card .section-sub')?.innerText }));

// A redraft world whose rosters are empty: the draft fills them.
function draftWorld({ status = 'pre_draft', type = 'snake', mySlot = 3, rounds = 16, settings = {} } = {}) {
  const w = buildWorld();
  const d = w.data[LID], n = d.rosters.length;
  for (const r of d.rosters) { r.players = []; r.starters = []; r.taxi = null; }
  const order = {}; let slot = 1;
  for (let i = 1; i < n; i++) { if (slot === mySlot) slot++; order[d.users[i].user_id] = slot++; }
  order[ME] = mySlot;
  const slotToRoster = Object.fromEntries(Object.entries(order).map(([u, s]) => [s, d.rosters.find((r) => r.owner_id === u).roster_id]));
  Object.assign(d.drafts[0], { status, type, settings: { teams: n, rounds, reversal_round: 0, ...settings }, draft_order: order, slot_to_roster_id: slotToRoster });
  const board = w.ordered.filter((p) => ['QB', 'RB', 'WR', 'TE'].includes(p.pos)).map((p) => w.idOf.get(p.id));
  const userOf = Object.fromEntries(d.rosters.map((r) => [r.roster_id, r.owner_id]));
  w.pick = (no, { rosterId, keeper = null, player } = {}) => {
    const round = Math.ceil(no / n), pos = ((no - 1) % n) + 1;
    const s = type === 'snake' && round % 2 === 0 ? n - pos + 1 : pos;
    const rid = rosterId ?? slotToRoster[s];
    return { draft_id: d.drafts[0].draft_id, pick_no: no, round, draft_slot: s, roster_id: rid, picked_by: userOf[rid], player_id: player || board[no - 1], is_keeper: keeper, metadata: {} };
  };
  w.slotToRoster = slotToRoster; w.d = d; w.n = n; w.board = board;
  return w;
}
const open = async (page) => { await page.evaluate(async (id) => (await import('/js/store.js')).setGlobalLeague(id), LID); await H.go(page, 'leagues/draft'); };
const picksCalls = (api, from) => api.log.slice(from).filter((x) => /\/picks$/.test(x.path)).length;

// A. The owner opens the tab before the draft starts and waits.
{
  const w = draftWorld({ status: 'pre_draft' });
  await H.withApp({ world: w, clock: '2026-08-30T22:55:00Z' }, async ({ page, api }) => {
    await open(page); out.A_before = await top(page);
    w.d.drafts[0].status = 'drafting'; w.d.picks = [1, 2].map((n) => w.pick(n));
    const m = api.log.length;
    for (let i = 0; i < 20; i++) { await page.clock.fastForward(15000); await page.waitForTimeout(40); } // 5 minutes
    out.A_picks_requests_in_5_min = picksCalls(api, m); out.A_after_5_min = await top(page);
    await page.getByRole('button', { name: '↻ Refresh' }).click(); await page.waitForTimeout(400);
    out.A_after_manual_refresh = await top(page);
    const m2 = api.log.length; for (let i = 0; i < 8; i++) { await page.clock.fastForward(15000); await page.waitForTimeout(40); }
    out.A_polls_after_manual_refresh = picksCalls(api, m2);
  });
}

// B. Live draft: good path, then lost connection, hung request, mid-draft trade, end of draft.
{
  const w = draftWorld({ status: 'drafting' });
  w.d.picks = [1, 2].map((n) => w.pick(n));
  await H.withApp({ world: w, clock: '2026-08-30T23:00:00Z' }, async ({ page, api, ctx }) => {
    await open(page); out.B_start = await top(page);
    w.d.picks.push(w.pick(3));
    await page.clock.fastForward(15000); await page.waitForTimeout(400);
    out.B_poll_picked_up = await top(page);
    // out-of-order array from the API
    w.d.picks = [w.pick(5), w.pick(1), w.pick(4), w.pick(3), w.pick(2)];
    await page.clock.fastForward(15000); await page.waitForTimeout(400);
    out.B_out_of_order = await top(page);
    // scroll position across a poll
    await page.evaluate(() => window.scrollTo(0, 1800)); const y0 = await page.evaluate(() => window.scrollY);
    await page.clock.fastForward(15000); await page.waitForTimeout(400);
    out.B_scroll_before_after_poll = [y0, await page.evaluate(() => window.scrollY)];
    await page.evaluate(() => window.scrollTo(0, 0));
    // a trade: roster 1 (me) sends the round-3 pick to roster 5
    const myR = w.d.rosters.find((r) => r.owner_id === ME).roster_id;
    w.d.draft_traded_picks = [{ season: '2026', round: 2, roster_id: myR, previous_owner_id: myR, owner_id: myR === 5 ? 6 : 5 }];
    for (let i = 0; i < 8; i++) { await page.clock.fastForward(15000); await page.waitForTimeout(40); }
    await page.getByRole('button', { name: '↻ Refresh' }).click(); await page.waitForTimeout(400);
    out.B_two_minutes_after_trade_and_refresh = await top(page);
    await H.go(page, 'leagues/lineup').catch(() => {}); await H.go(page, 'leagues/draft');
    out.B_after_leaving_and_returning = await top(page);
    // connection lost
    w.d.picks = Array.from({ length: 12 }, (_, i) => w.pick(i + 1));
    await ctx.setOffline(true);
    const m = api.log.length;
    for (let i = 0; i < 20; i++) { await page.clock.fastForward(15000); await page.waitForTimeout(30); }
    await page.getByRole('button', { name: '↻ Refresh' }).click(); await page.waitForTimeout(400);
    out.B_offline_5_min = { ...(await top(page)), toast: await page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.innerText)), requests: picksCalls(api, m) };
    await page.screenshot({ path: '/tmp/audit-app/draft-offline.png' });
    await ctx.setOffline(false);
    // one request hangs
    w.rules = [{ match: /\/picks$/, hang: true, times: 1 }];
    const m2 = api.log.length;
    for (let i = 0; i < 20; i++) { await page.clock.fastForward(15000); await page.waitForTimeout(30); }
    await page.getByRole('button', { name: '↻ Refresh' }).click(); await page.waitForTimeout(400);
    out.B_hung_request_blocks = { requests_in_5_min_after_hang: picksCalls(api, m2), ...(await top(page)) };
  });
}

// C. The draft ends while the tab is open; and a finished draft opened later.
{
  const w = draftWorld({ status: 'drafting', rounds: 2 });
  w.d.picks = Array.from({ length: 19 }, (_, i) => w.pick(i + 1));
  await H.withApp({ world: w, clock: '2026-08-30T23:00:00Z' }, async ({ page, api }) => {
    await open(page);
    w.d.picks.push(w.pick(20)); w.d.drafts[0].status = 'complete';
    const m = api.log.length;
    for (let i = 0; i < 40; i++) { await page.clock.fastForward(15000); await page.waitForTimeout(25); }
    out.C_ten_minutes_after_the_end = { ...(await top(page)), requests: picksCalls(api, m) };
    await page.clock.fastForward(61000); await H.go(page, 'home'); await H.go(page, 'leagues/draft');
    out.C_reopened = await top(page);
    await page.screenshot({ path: '/tmp/audit-app/draft-complete.png' });
  });
}

// D. Traded picks: whose players end up in "Your roster"?
{
  const w = draftWorld({ status: 'drafting', type: 'linear' });
  const myR = w.d.rosters.find((r) => r.owner_id === ME).roster_id, other = myR === 5 ? 6 : 5;
  // my round-1 pick (slot 3) was traded to `other`; I own `other`'s round-1 pick instead
  w.d.draft_traded_picks = [{ season: '2026', round: 1, roster_id: myR, previous_owner_id: myR, owner_id: other }];
  w.d.picks = [w.pick(1), w.pick(2), w.pick(3, { rosterId: other }), w.pick(4)];
  await H.withApp({ world: w }, async ({ page }) => {
    await open(page);
    out.D_traded_away_pick = { picks_i_made: w.d.picks.filter((p) => p.roster_id === myR).length, ...(await top(page)), chips: await page.evaluate(() => [...document.querySelectorAll('.draft-pos-chip')].map((c) => c.innerText.replace(/\n/g, ' ')).slice(0, 4)) };
  });
}

// E. Keepers already on the board, F. third-round reversal, G. auction.
{
  const w = draftWorld({ status: 'drafting' });
  w.d.picks = [w.pick(1), ...[41, 44, 47, 52, 55, 58].map((n) => w.pick(n, { keeper: true, player: w.board[n + 60] }))];
  await H.withApp({ world: w }, async ({ page }) => { await open(page); out.E_keepers_really_on_the_clock = 'pick 2 (slot 2); my slot is 3'; out.E_keepers = await top(page); });
}
{
  const w = draftWorld({ status: 'drafting', settings: { reversal_round: 3 }, mySlot: 1 });
  w.d.picks = Array.from({ length: 20 }, (_, i) => w.pick(i + 1));
  await H.withApp({ world: w }, async ({ page }) => { await open(page); out.F_reversal_truth = 'slot 1 picks last in round 3 (overall 30) when the third round is reversed'; out.F_reversal = await top(page); });
}
{
  const w = draftWorld({ status: 'drafting', type: 'auction' });
  w.d.picks = [w.pick(1), w.pick(2)];
  await H.withApp({ world: w }, async ({ page }) => { await open(page); out.G_auction = await top(page); });
}
{
  const w = draftWorld({ status: 'paused' }); w.d.picks = [w.pick(1)];
  await H.withApp({ world: w, clock: '2026-08-30T23:00:00Z' }, async ({ page, api }) => {
    await open(page); w.d.drafts[0].status = 'drafting'; const m = api.log.length;
    for (let i = 0; i < 4; i++) { w.d.picks.push(w.pick(i + 2)); await page.clock.fastForward(15000); await page.waitForTimeout(100); }
    out.H_paused_then_resumed = { ...(await top(page)), polls: picksCalls(api, m) };
  });
}
console.log(JSON.stringify(out, null, 1));
writeFileSync(new URL('../results/draft-live.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
