// Trade Finder, Targets and buy-low / sell-high tips, through the app's real views. Values and names are synthetic.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defect } from '../defect.mjs';
import { app, appSource, setWorld, renderView, table, starts, withLv, homeCard, closeHome } from './world.mjs';

// A league where I choose everybody's value by hand: { mine: [[pos, lv], ...], theirs: [[team, pos, lv], ...] }; everyone else is filler worth 1 to 200.
export async function valued({ mine, theirs, market = null, over = {}, fill = true }) {
  const t = table(), rows = [], used = new Set(), at = (squad, pos) => { const id = squad.find((x) => t.players[x].position === pos && !used.has(x)); used.add(id); return id; }, ids = { mine: [], theirs: [] };
  for (const [pos, lv] of mine) { const id = at(t.squads[0], pos); ids.mine.push(id); rows.push([id, lv]); }
  for (const [team, pos, lv] of theirs) { const id = at(t.squads[team - 1], pos); ids.theirs.push(id); rows.push([id, lv]); }
  if (fill) t.squads.flat().filter((x) => !used.has(x)).forEach((id, i) => rows.push([id, 1 + (i * 37) % 200]));
  rows.sort((a, b) => b[1] - a[1]);
  const w = await setWorld({ players: t.players, rosters: t.squads.map((s) => ({ players: s, starters: starts(s) })), rankings: rows.map(([id, lv], i) => ({ rank: i + 1, name: t.nameOf(id), pos: t.players[id].position, team: 'KC', lifetimeValue: lv, lifetimeValueChange: 0 })), market: market && market(ids, Object.fromEntries(rows)), ...over });
  return { t, w, ids, name: (id) => t.nameOf(id) };
}
const finder = async (give = null) => { // tick exactly these players, then read the list
  const v = await renderView('tradefinder'); const boxes = v.host.querySelectorAll('.tf-check-row');
  if (give) for (const b of boxes) { const input = b.querySelector('input'), want = give.includes(b.querySelector('.tf-check-name').textContent); if (!!input.checked !== want) { input.checked = want; await input.dispatch('change'); } }
  const rows = v.host.querySelector('.tf-results').querySelectorAll('.player-row').map((r) => ({ name: r.querySelector('.pr-name').textContent, gain: r.querySelector('.tf-gain-num').textContent, label: r.querySelector('.tf-gain-label').textContent, tags: r.querySelector('.row-badges').textContent }));
  return { v, rows, count: v.host.querySelector('.tf-count')?.textContent || '', text: v.text() };
};
const targets = async (ids) => { const { setSettings } = await app('store.js'); setSettings({ interestPlayers: ids }); const v = await renderView('targets'); return { v, deals: v.host.querySelectorAll('.int-target').map((d) => d.textContent) }; };

defect('A2-26', 'the first "fair upgrade" is always the most lopsided one: 1 player worth 4,000 for one worth 5,990, with nothing about what the other manager loses', {
  run: async () => { const x = await valued({ mine: [['WR', 4000]], theirs: [[2, 'WR', 4300], [3, 'WR', 5000], [4, 'WR', 5990]] }); const f = await finder([x.name(x.ids.mine[0])]); return { f, names: x.ids.theirs.map(x.name) }; },
  now: ({ f, names }) => { assert.match(f.count, /3 fair upgrades/); assert.deepEqual(f.rows.map((r) => r.name), [names[2], names[1], names[0]]); assert.equal(f.rows[0].gain, '+1,990'); assert.doesNotMatch(f.text, /they lose|other (side|manager)|unlikely/i); },
  want: ({ f, names }) => assert.equal(f.rows[0].name, names[0], 'closest deal first, or a visible cost for the other side'),
});

defect('A2-19', 'five bench players add up to a superstar: 5 x 1,600 "buys" a 9,000 player as +1,000 net value, with four roster spots the other team does not have', {
  run: async () => { const x = await valued({ mine: [['WR', 1600], ['WR', 1590], ['RB', 1610], ['RB', 1620], ['TE', 1580]], theirs: [[2, 'RB', 9000]] }); const f = await finder(x.ids.mine.map(x.name)); return { f, star: x.name(x.ids.theirs[0]) }; },
  now: ({ f, star }) => { assert.equal(f.rows[0].name, star); assert.equal(f.rows[0].gain, '+1,000'); assert.equal(f.rows[0].label, 'net value'); assert.doesNotMatch(f.text, /roster spot|cut|drop/i); },
  want: ({ f, star }) => assert.ok(!f.rows.some((r) => r.name === star && r.label === 'net value')),
});

defect('A2-20', 'in Superflex the finder offers to trade the owner\'s only two quarterbacks for a receiver and does not mention that two starting slots would be empty', {
  run: async () => {
    const shape = ['QB', 'QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'WR', 'RB', 'WR'], t = table({ shape }), league = { roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'SUPER_FLEX', 'BN', 'BN', 'BN'] };
    const lv = (id) => (id === t.squads[0][0] ? 5000 : id === t.squads[0][1] ? 4000 : id === t.squads[1][4] ? 9500 : 50 + Number(id) % 97);
    const rows = t.rows.map((r) => ({ ...r, lifetimeValue: lv(r.id), lifetimeValueChange: 0 })).sort((a, b) => b.lifetimeValue - a.lifetimeValue).map((r, i) => ({ ...r, rank: i + 1 }));
    await setWorld({ players: t.players, rosters: t.squads.map((s) => ({ players: s, starters: starts(s) })), rankings: rows, league });
    const f = await finder([t.nameOf(t.squads[0][0]), t.nameOf(t.squads[0][1])]); return { f, wr: t.nameOf(t.squads[1][4]) };
  },
  now: ({ f, wr }) => { assert.equal(f.rows[0].name, wr); assert.equal(f.rows[0].gain, '+500'); assert.doesNotMatch(f.text, /quarterback|lineup|starting|slot/i); },
  want: ({ f }) => assert.match(f.text, /quarterback|QB (slot|left)|lineup|starting/i),
});

defect('A2-27', 'the top buy-low and sell-high tips are deep-bench players worth almost nothing, while a real gap on a star is not shown', {
  // The market is my own list with small random swaps far down the list (what two honest rankings always differ on) and ONE real gap: a star I rate 5th and the public 14th.
  run: async () => {
    const t = table(), rows = withLv(t.rows), star = t.squads[4][0], market = Object.fromEntries(rows.map((r) => [r.id, r.lifetimeValue]));
    const deep = rows.filter((r) => r.rank > 85); deep.forEach((r, i) => { market[r.id] = lvAt(rows, deep[(i * 11) % deep.length].rank); }); market[star] = lvAt(rows, 14) + 1; t.players[star].age = 27;
    await setWorld({ players: t.players, rosters: t.squads.map((s, i) => ({ players: s, starters: starts(s), wins: 5, losses: 4, fpts: 1200 - i })), rankings: rows, market });
    const p = await homeCard(); await closeHome(p); const buys = p.rows.filter((r) => /^Buy low/.test(r.title)); const f = await renderView('targets');
    return { buys, star: t.nameOf(star), rec: f.host.querySelectorAll('.rec-filter').length ? f.host.querySelectorAll('.target-row').slice(0, 5).map((r) => r.textContent) : [], gap: lvAt(rows, 5) - lvAt(rows, 14) };
  },
  now: ({ buys, star, rec }) => { assert.equal(buys.length, 2); assert.ok(!buys.some((b) => b.title.includes(star))); for (const b of buys) assert.ok(Number(b.detail.match(/LV ([\d,]+)/)[1].replace(',', '')) < 2700, b.detail); assert.ok(!rec.some((x) => x.includes(star))); },
  want: ({ buys, star }) => assert.ok(buys[0].title.includes(star)),
});
const lvAt = (rows, rank) => rows.find((r) => r.rank === rank).lifetimeValue;

defect('A2-45', 'targets on two teams without a manager are merged into one impossible "bundle from Unknown"', {
  run: async () => { const x = await valued({ mine: [['WR', 5000], ['RB', 3000]], theirs: [[7, 'WR', 4000], [8, 'RB', 3900]], over: {} }); x.w.rosters[6].owner_id = null; x.w.rosters[7].owner_id = null; const { clearMemCache } = await app('api/sleeper.js'); clearMemCache(); return targets(x.ids.theirs); },
  now: ({ deals }) => { assert.equal(deals.length, 1); assert.match(deals[0], /Bundle from Unknown — get 2/); },
  want: ({ deals }) => { assert.equal(deals.length, 2); assert.ok(!deals.some((d) => /Bundle/.test(d))); },
});

defect('A2-28', 'Targets offers the same player to three managers at once and, in Superflex, offers the only starting quarterback without a word', {
  run: async () => { const x = await valued({ mine: [['QB', 4000], ['WR', 900]], theirs: [[2, 'WR', 3900], [3, 'RB', 3950], [4, 'WR', 3800]] }); return { ...(await targets(x.ids.theirs)), qb: x.name(x.ids.mine[0]) }; },
  now: ({ deals, qb }) => { assert.equal(deals.length, 3); assert.ok(deals.every((d) => d.includes(`Offer: ${qb}`)), deals.join(' || ')); assert.ok(!deals.some((d) => /only|alternative|either|quarterback/i.test(d))); },
  want: ({ deals }) => assert.ok(deals.some((d) => /only|alternative|either|quarterback/i.test(d))),
});

defect('A2-08', 'in a redraft league the Trade Finder, "Upgrade at" and buy/sell tips run on Lifetime Value, a dynasty number: it calls a 21-year-old backup for this season\'s best back an upgrade', {
  run: async () => {
    const t = table(), old = t.squads[0][1], kid = t.squads[5][7]; t.players[old].age = 30; t.players[kid].age = 21; t.players[kid].depth_chart_order = 2;
    const rows = withLv(t.rows).map((r) => (r.id === old ? { ...r, lifetimeValue: 2000 } : r.id === kid ? { ...r, lifetimeValue: 2900 } : r)); // season rank says 24 against 91
    await setWorld({ isDynasty: false, profileType: 'redraft', players: t.players, rosters: t.squads.map((s) => ({ players: s, starters: starts(s) })), rankings: rows }); const f = await finder([t.nameOf(old)]); return { f, kid: t.nameOf(kid) };
  },
  now: ({ f, kid }) => { const r = f.rows.find((x) => x.name === kid); assert.equal(r.gain, '+900'); assert.equal(r.label, 'net value'); assert.doesNotMatch(f.text, /dynasty value|redraft league/i); },
  want: ({ f, kid }) => assert.ok(!f.rows.some((x) => x.name === kid) || /dynasty value|redraft league/i.test(f.text)),
});

test('[right] the package search returns the true cheapest fair offer: 400 random rosters against brute force', async () => {
  const src = appSource('views/targets.js');
  const body = src.slice(src.indexOf('function suggestPackageForValue'), src.indexOf('function debounce'));
  const suggest = new Function('isForSale', 'OFFER_MIN', 'OFFER_MAX', `${body}; return suggestPackageForValue;`)(() => false, 0.95, 1.35);
  const { rng } = await import('../../shared/js/prng.mjs'); const r = rng(5);
  for (let k = 0; k < 400; k++) {
    const pool = Array.from({ length: 8 + Math.floor(r() * 10) }, (_, i) => ({ playerId: String(i), lifetimeValue: Math.round(9000 * Math.exp(-3 * r())) })), goal = Math.round(9000 * Math.exp(-2 * r())), max = 1 + (k % 4);
    let best = null; for (let m = 1; m < 1 << pool.length; m++) { let n = 0, s = 0; for (let i = 0; i < pool.length; i++) if (m >> i & 1) { n++; s += pool[i].lifetimeValue; } if (n > max || s < goal * 0.95 || s > goal * 1.35) continue; if (!best || n < best.n || (n === best.n && s < best.s)) best = { n, s }; }
    const got = suggest(goal, pool, max); assert.equal(got?.total ?? null, best?.s ?? null); assert.equal(got?.players.length ?? null, best?.n ?? null);
  }
});
