// Screens on a season list that is too old (the PC last checked 9 days ago): no advice by rank or value.
// The real views with the audit harness; invented players.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setWorld, renderView, person, personName } from './audit/core/harness.mjs';

const DAY = 864e5, P = {};
const mk = (id, i, pos) => { P[id] = person(id, personName(i), pos, { team: 'BUF' }); };
mk('q1', 1, 'QB'); mk('a', 21, 'WR'); mk('b', 22, 'WR'); mk('t', 41, 'TE'); mk('f', 42, 'WR');
for (let i = 0; i < 4; i++) mk(`o${i}`, 100 + i, 'WR');
const n = (id) => P[id].full_name;
const order = ['o0', 'o1', 'a', 't', 'o2', 'b', 'q1', 'o3', 'f'];
const rankings = order.map((id, i) => ({ rank: i + 1, name: n(id), pos: P[id].position, team: P[id].team, lifetimeValue: 5000 - 100 * i }));

async function show(view, { ageDays, hurt = null, world = {} }) {
  const players = structuredClone(P);
  if (hurt) players[hurt].injury_status = 'Out';
  const { store } = await setWorld({
    players, rankings, league: { roster_positions: ['QB', 'WR', 'BN', 'BN'] },
    rosters: [{ players: ['q1', 'a', 'b', 't'], starters: ['q1', 'b'] }, { players: ['o0', 'o1', 'o2', 'o3'] }], ...world,
  });
  const at = Date.now() - ageDays * DAY, iso = new Date(at).toISOString(), path = 'dynasty/superflex-tep.csv', id = store.getState().profiles.at(-1).id;
  await store.updateProfile(id, { uploadedAt: at });
  store.setSettings({ autoRankings: {
    dynastyProfileId: id, applied: { [path]: 'x' }, info: { [path]: { uploadedAt: at } },
    manifest: { readAt: iso, files: { [path]: { kind: 'dynasty', sha256: 'x', savedAt: iso, rows: 8 } }, checks: { [path]: { checkedAt: iso, provider: 'Example' } } },
  } });
  if (view === 'targets') store.addTarget('o0');
  return (await renderView(view)).text().replace(/\s+/g, ' ');
}

test('Lineup: with an old season list nobody is benched for a rank, a starter who cannot play is still named', async () => {
  const fresh = await show('lineupview', { ageDays: 1 });
  assert.match(fresh, new RegExp(`Changes to make.*${n('a')}`));
  assert.doesNotMatch(fresh, /Start and sit advice by rank is on hold/);
  const old = await show('lineupview', { ageDays: 9 });
  assert.match(old, /Changes to make0.*Start and sit advice by rank is on hold/);
  assert.match(old, new RegExp(`Your lineup.*as set in Sleeper.*WR${n('b')}`)); assert.doesNotMatch(old, /Suggested starters/);
  const hurt = await show('lineupview', { ageDays: 9, hurt: 'b' });
  assert.match(hurt, new RegExp(`Changes to make1.*${n('a')}`));
});

test('Trade Finder: an old list gives no upgrades and no sell-high', async () => {
  const fresh = await show('tradefinder', { ageDays: 1 });
  assert.doesNotMatch(fresh, /too old to act on/); assert.match(fresh, new RegExp(n('o0')));
  const old = await show('tradefinder', { ageDays: 9 });
  assert.match(old, /Trade advice is not shown/);
  assert.match(old, /Sell-high advice is not shown/);
  assert.doesNotMatch(old, new RegExp(n('o0')), 'no player of another team is offered');
});

test('Targets: an old list suggests no offer, the target itself stays', async () => {
  const fresh = await show('targets', { ageDays: 1 });
  assert.match(fresh, /Offer: |No clean match/);
  const old = await show('targets', { ageDays: 9 });
  assert.match(old, new RegExp(n('o0')));
  assert.match(old, /No offer is suggested/);
  assert.doesNotMatch(old, /Offer: |No clean match|Buy-low/);
});

test('a current weekly file still finds pickups; whom to drop is not taken from the old season list', async () => {
  const weekly = [['q1', 20], ['b', 5], ['a', 4], ['t', 3], ['f', 15]].map(([id, proj]) => ({ name: n(id), pos: P[id].position, team: 'BUF', proj }));
  const extra = { weekly, isDynasty: false, profileType: 'redraft' };
  const fresh = await show('lineupview', { ageDays: 1, world: extra });
  assert.match(fresh, new RegExp(`${n('f')}.*Drop candidate`));
  const old = await show('lineupview', { ageDays: 9, world: extra });
  assert.match(old, new RegExp(`Pickup upgrades.*${n('f')}`)); assert.match(old, /No drop is named/); assert.doesNotMatch(old, /drop candidate/i);
});

test('Draft: an old list names no pick', async () => {
  const draft = { draft_id: 'd1', status: 'drafting', type: 'snake', settings: { rounds: 3, teams: 2 }, draft_order: { me: 1 }, slot_to_roster_id: { 1: 1, 2: 2 } };
  assert.match(await show('draft', { ageDays: 1, world: { draft } }), /Draft assistant.*Top/);
  const old = await show('draft', { ageDays: 9, world: { draft } });
  assert.match(old, /Pick advice is not shown/); assert.doesNotMatch(old, /Top \d+ picks now/);
});
