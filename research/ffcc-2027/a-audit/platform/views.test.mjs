// Screens and start-up (js/main.js, js/views/*) in plain Node, on the pretend browser of a-audit/core/harness.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defect } from '../defect.mjs';

const heard = []; // what the app listens for: 'visibilitychange', 'hashchange', ...
globalThis.addEventListener = (type, fn) => heard.push([type, fn]);
const { app, setWorld, homePlan, renderView, launchApp, settle, advance, calls, extraRoutes, intervals, ME } = await import('../core/harness.mjs');
document.addEventListener = (type, fn) => heard.push([type, fn]);
document.visibilityState = 'visible';
const happens = async (type) => { for (const [t, fn] of [...heard]) if (t === type) await fn({}); await new Promise((r) => setTimeout(r, 40)); };

const person = (name, pos) => ({ full_name: `Syn ${name}`, first_name: 'Syn', last_name: name, position: pos, fantasy_positions: [pos], team: 'DET', active: true, status: 'Active', injury_status: null });
const people = () => ({ 1: person('Quarterone', 'QB'), 2: person('Quartertwo', 'QB'), 3: person('Runone', 'RB'), 4: person('Runtwo', 'RB'), 5: person('Runthree', 'RB'), 6: person('Wideone', 'WR'), 7: person('Widetwo', 'WR'), 8: person('Widethree', 'WR'), 9: person('Tightone', 'TE'), 20: person('Otherone', 'QB') });
const points = { 1: 25, 2: 10, 3: 18, 4: 16, 5: 12, 6: 17, 7: 15, 8: 11, 9: 9 };
const projections = (players, change = {}) => Object.entries({ ...points, ...change }).map(([id, proj]) => ({ name: players[id].full_name, pos: players[id].position, team: 'DET', proj }));
async function sunday(more = {}) {
  const players = people();
  const world = await setWorld({ players, rosters: [{ players: Object.keys(points), starters: ['1', '3', '4', '6', '7', '9', '5'] }, { players: ['20'], starters: ['20'] }], weekly: projections(players), rankings: Object.keys(points).map((id, i) => ({ rank: i + 1, name: players[id].full_name, pos: players[id].position, team: 'DET' })), ...more });
  return { players, ...world };
}

defect('A3-30', 'Home "Refresh" says "Updated 0s ago" with "live" injuries, but asks for no player news; the app does not know that a starter was ruled out', {
  run: async () => {
    const { players } = await sunday();
    const { host } = await homePlan();
    players[3].injury_status = 'Out'; // 90 minutes before kickoff
    advance(4 * 3600e3); calls.length = 0;
    await host.querySelector('.plan-refresh').click(); await settle(host);
    return { asked: calls.filter((u) => /players\/nfl/.test(u)).length, says: /Updated \d+s ago/.test(host.textContent), live: /live NFL data \(injuries/.test(host.textContent), noticed: (await (await app('api/sleeper.js')).getPlayers())[3].injury_status === 'Out' };
  },
  now: (r) => assert.deepEqual(r, { asked: 0, says: true, live: true, noticed: false }),
  want: (r) => { assert.equal(r.asked, 1); assert.equal(r.noticed, true); },
});

defect('A3-32', 'new weekly rankings arrive: the open plan promises to rebuild itself and does not', {
  run: async () => {
    const { players, store } = await sunday();
    const { host } = await homePlan();
    const promise = /Rebuilds automatically when your rankings change/.test(host.textContent);
    await store.addWeeklyFile(store.getWeeklySets()[0].id, { label: 'ALL', week: 10, rows: projections(players, { 1: 2, 2: 30 }) });
    await settle(host);
    const advice = () => host.querySelectorAll('.plan-title').map((t) => t.textContent).filter((t) => /Quartertwo/.test(t)).length;
    const atOnce = advice();
    await host.querySelector('.plan-refresh').click(); await settle(host);
    return { promise, atOnce, afterRefresh: advice() };
  },
  now: (r) => assert.deepEqual(r, { promise: true, atOnce: 0, afterRefresh: 1 }),
  want: (r) => assert.equal(r.atOnce, 1),
});

defect('A3-38', 'Setup shows a league as Dynasty (guessed from its name) while the rest of the app treats it as redraft', {
  run: async () => {
    const { leagueId } = await sunday({ league: { name: 'Synthetic Dynasty League' }, setLeagueType: false });
    const setup = (await renderView('setup')).host.querySelectorAll('.segmented').map((s) => s.querySelectorAll('.seg').find((b) => b.classList.contains('active'))?.textContent).find((t) => /Dynasty|Redraft/.test(t || ''));
    const home = (await renderView('home')).host.querySelector('.lc-tags').textContent;
    return { setup, home, stored: (await app('store.js')).getState().settings.leagueTypes[leagueId] };
  },
  now: (r) => assert.deepEqual(r, { setup: 'Dynasty', home: 'redraft', stored: undefined }),
  want: (r) => assert.equal(r.home, r.setup.toLowerCase()),
});

const account = (over = {}) => ({ seasons: { 2027: [{ league_id: '900000000000000900', name: 'Synthetic One', season: '2027', settings: {}, roster_positions: [], scoring_settings: {} }] }, nfl: { season: '2027', season_type: 'regular', display_week: 10 }, ...over });
async function open(options) {
  const store = await app('store.js');
  await store.clearAllData(); store.setSettings({ userId: ME, username: 'tester', season: '2027' });
  return launchApp(account(options));
}

defect('A3-31', 'kept open into the next week, the app stays in the old week', {
  run: async () => {
    const nfl = { season: '2027', season_type: 'regular', display_week: 10 };
    const { store } = await open({ nfl });
    nfl.display_week = 11; advance(4 * 86400e3);
    await happens('visibilitychange'); await happens('hashchange');
    return store.getState().session.nflState.display_week;
  },
  now: (w) => assert.equal(w, 10),
  want: (w) => assert.equal(w, 11),
});

defect('A3-33', 'Sleeper does not answer at start: the app shows 0 leagues, no error and no way to retry', {
  run: async () => { const { host, leagues } = await open({ down: ['2027'] }); return { leagues: leagues().length, told: /error|retry|again|could not|failed/i.test(host.textContent) }; },
  now: (r) => assert.deepEqual(r, { leagues: 0, told: false }),
  want: (r) => assert.ok(r.told),
});

defect('A3-34', 'slow or silent network at start: an empty screen, not even "Loading"', {
  run: async () => (await open({ nfl: () => new Promise(() => {}) })).host.textContent.trim(),
  now: (t) => assert.equal(t, ''),
  want: (t) => assert.notEqual(t, ''),
});

defect('A3-40', 'a new screen opens at the scroll position of the last one', {
  run: async () => {
    let moved = 0; globalThis.scrollTo = () => { moved++; }; globalThis.scrollX = 0; globalThis.scrollY = 1500;
    await open(); moved = 0;
    location.hash = '#/setup'; await happens('hashchange');
    return moved;
  },
  now: (n) => assert.equal(n, 0),
  want: (n) => assert.ok(n > 0),
});

const theDraft = (status) => ({ draft_id: '900000000000000901', status, type: 'linear', season: '2027', settings: { teams: 2, rounds: 4 }, draft_order: { [ME]: 1, u2: 2 }, start_time: 0 });
async function draftRoom(status) {
  const d = theDraft(status), picks = [];
  extraRoutes.length = 0;
  await sunday({ drafts: [d], draft: d, picks: () => picks });
  intervals.length = 0;
  const view = await renderView('draft');
  return { d, picks, view, polls: () => intervals.filter((i) => i.ms === 15000) };
}
defect('A3-39', 'draft room opened before the start never goes live', {
  run: async () => { const r = await draftRoom('pre_draft'); r.d.status = 'drafting'; advance(10 * 60e3); return { polls: r.polls().length, says: /Not started/.test(r.view.text()) }; },
  now: (r) => assert.deepEqual(r, { polls: 0, says: true }),
  want: (r) => assert.ok(r.polls > 0),
});
defect('A3-39', 'draft room without a connection keeps saying "Live — auto-refreshing"', {
  run: async () => {
    const { view, polls } = await draftRoom('drafting');
    extraRoutes.push([/\/draft\/\w+\/picks$/, () => { throw new TypeError('Failed to fetch'); }]);
    for (let i = 0; i < 8; i++) { advance(15e3); await polls()[0].fn(); await new Promise((r) => setTimeout(r, 5)); } // two minutes
    return view.text();
  },
  now: (t) => { assert.match(t, /Live — auto-refreshing/); assert.doesNotMatch(t, /connection|not updated|ago/i); },
  want: (t) => assert.match(t, /connection|not updated|ago/i),
});

defect('A3-53', 'after restoring a backup on a new phone, Setup says the rankings are up to date although automatic rankings are off (no token)', {
  run: async () => {
    const { store } = await sunday();
    globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {}, clear() {} }; // a new phone: no token
    const auto = { repo: 'someone/some-data', applied: {}, lastCheck: Date.now(), lastResult: { at: Date.now(), applied: [], message: 'Rankings already up to date' } };
    await store.importBackup({ ...store.exportBackup(), settings: { ...store.getState().settings, autoRankings: auto } });
    const { syncRankings } = await app('rankingsync.js');
    const card = (await renderView('setup')).host.querySelectorAll('.card').find((c) => /Automatic rankings/.test(c.textContent)).textContent;
    return { really: (await syncRankings({ force: true })).message, shown: /Rankings already up to date/.test(card), warned: /not set up|token (is )?missing|paste (the|your) token/i.test(card) };
  },
  now: (r) => assert.deepEqual(r, { really: 'Automatic rankings are not set up.', shown: true, warned: false }),
  want: (r) => assert.ok(r.warned && !r.shown),
});

defect('A3-45', 'form fields in Setup have no name a screen reader could say', {
  run: async () => {
    await sunday();
    const { host } = await renderView('setup');
    const fields = ['input', 'select', 'textarea'].flatMap((t) => host.querySelectorAll(t)).filter((f) => f.type !== 'file' && f.attributes.type !== 'file');
    const inLabel = (f) => { for (let n = f.parentNode; n; n = n.parentNode) if (n.tagName === 'LABEL') return true; return false; };
    return { fields: fields.length, unnamed: fields.filter((f) => !inLabel(f) && !f.attributes['aria-label'] && !f.attributes['aria-labelledby'] && !f.attributes.id && !f.id).length };
  },
  now: (r) => assert.ok(r.unnamed >= 5, JSON.stringify(r)),
  want: (r) => assert.equal(r.unnamed, 0),
});

test('[right] a league type chosen by the owner is the same everywhere', async () => {
  await sunday({ isDynasty: true });
  assert.match((await renderView('home')).host.querySelector('.lc-tags').textContent, /dynasty/);
});

test('[right] a running draft is followed: a new pick appears with the next check', async () => {
  const { picks, view, polls } = await draftRoom('drafting');
  assert.equal(polls().length, 1);
  picks.push({ player_id: '2', picked_by: 'u2', draft_slot: 2, pick_no: 1, round: 1 });
  await polls()[0].fn(); await new Promise((r) => setTimeout(r, 20));
  assert.match(view.text(), /1 picks made/);
});
