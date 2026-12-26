// Season change, run through the real js/main.js, Home and Setup. SYNTHETIC leagues and people.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defect } from '../defect.mjs';
import { launchApp, app, ME, renderView, extraRoutes, settle } from './harness.mjs';

const store = await app('store.js');
const { mapRenewedLeagues } = await app('lib/rollover.js');
const lg = (id, name, season, prev = null) => ({ league_id: id, name, season, previous_league_id: prev, total_rosters: 12, roster_positions: ['QB', 'RB', 'BN'], settings: { type: 2 }, scoring_settings: {} });
const y26 = [lg('1', 'Granite Dynasty', '2026'), lg('2', 'Harbor Dynasty', '2026'), lg('3', 'Lantern Redraft', '2026')];
const y27 = [lg('11', 'Granite Dynasty', '2027', '1'), lg('12', 'Harbor Dynasty', '2027', '2'), lg('13', 'Lantern Redraft', '2027', '3')];
const feb = { season: '2026', season_type: 'off', league_season: '2027', league_create_season: '2027', display_week: 0, week: 0 };
const aug = { season: '2027', season_type: 'pre', league_season: '2027', league_create_season: '2027', display_week: 1, week: 1 };
const owner = { userId: ME, username: 'tester', season: '2026', leagueTypes: { 1: 'dynasty', 2: 'dynasty', 3: 'redraft' }, assignments: { 1: 'pd', 2: 'pd', 3: 'pr' }, thresholds: { 2: 40 }, tiebreakers: { 2: 'h2h' }, commishFlags: { 2: true }, divisionModes: {}, weeklyAssignments: {}, inheritedLeagues: [], globalLeagueId: '1' };
const start = () => store.setSettings(structuredClone(owner));
const settings = () => structuredClone(store.getState().settings);
const takeOffer = async (a) => { if (a.card()) await a.switchSeason(); };
const connectInSetup = async (season) => {
  extraRoutes.push([/\/user\/tester$/, { user_id: ME }]);
  const v = await renderView('setup');
  v.host.querySelector('.season-input').value = season;
  await v.host.querySelector('.btn-primary').click(); await settle(v.host);
};
const kept = (s) => ({ type: s.leagueTypes[12], ranking: s.assignments[12], threshold: s.thresholds[12], tiebreaker: s.tiebreakers[12], commish: s.commishFlags[12] });
const LOST = { type: undefined, ranking: undefined, threshold: undefined, tiebreaker: undefined, commish: undefined };
const KEPT = { type: 'dynasty', ranking: 'pd', threshold: 40, tiebreaker: 'h2h', commish: true };

defect('A1-01', 'leagues that are renewed after the first one lose their dynasty flag, ranking, alert limit and tiebreaker without a word', {
  run: async () => {
    start();
    const first = await launchApp({ seasons: { 2026: y26, 2027: [y27[0]] }, nfl: feb });
    const offer = first.cardText(); await takeOffer(first);
    const later = await launchApp({ seasons: { 2026: y26, 2027: y27 }, nfl: aug });
    const said = later.cardText(); await takeOffer(later);
    return { offer, said, s: settings() };
  },
  now: ({ offer, said, s }) => { assert.match(offer, /1 of your 3 leagues renewed/); assert.equal(said, null); assert.deepEqual(kept(s), LOST); assert.equal(s.leagueTypes[11], 'dynasty'); },
  want: ({ s }) => { assert.deepEqual(kept(s), KEPT); assert.equal(s.assignments[13], 'pr'); },
});

defect('A1-01', 'typing the new season in Setup carries nothing over, and the offer to do so never comes back', {
  run: async () => {
    start(); await launchApp({ seasons: { 2026: y26, 2027: y27 }, nfl: feb });
    await connectInSetup('2027');
    const next = await launchApp({ seasons: { 2026: y26, 2027: y27 }, nfl: feb });
    return { said: next.cardText(), s: settings() };
  },
  now: ({ said, s }) => { assert.equal(said, null); assert.equal(s.season, '2027'); assert.deepEqual(kept(s), LOST); },
  want: ({ s }) => assert.deepEqual(kept(s), KEPT),
});

defect('A1-01', 'if last season\'s leagues fail to load once at launch, Home offers "3 new leagues to set up" and drops every setting', {
  run: async () => {
    start(); const a = await launchApp({ seasons: { 2026: y26, 2027: y27 }, nfl: feb, down: ['2026'] });
    const offer = a.cardText(); await takeOffer(a);
    await takeOffer(await launchApp({ seasons: { 2026: y26, 2027: y27 }, nfl: feb })); // an app that offers nothing while leagues are missing asks again here
    return { offer, s: settings() };
  },
  now: ({ offer, s }) => { assert.match(offer, /3 new leagues to set up/); assert.deepEqual(kept(s), LOST); },
  want: ({ s }) => assert.deepEqual(kept(s), KEPT),
});

defect('A1-13', 'the season card says alerts "come along", but push alerts keep watching last season\'s league until the alert file is exported again', {
  run: async () => {
    start(); const { buildAlertConfig } = await app('lib/alertconfig.js');
    const a = await launchApp({ seasons: { 2026: y26, 2027: y27 }, nfl: feb }), ids = () => buildAlertConfig().leagues.map((l) => l.leagueId);
    const exported = ids(), offer = a.cardText(); await takeOffer(a);
    return { exported, needed: ids(), told: `${offer} ${a.host.textContent}` };
  },
  now: ({ exported, needed, told }) => { assert.deepEqual(exported, ['2']); assert.deepEqual(needed, ['12']); assert.match(told, /alerts, playoff options\) come along/); assert.doesNotMatch(told, /export/i); },
  want: ({ told }) => assert.match(told, /export/i),
});

test('[right] all leagues renewed at once: one tap keeps every setting, and last season stays intact', async () => {
  start(); const a = await launchApp({ seasons: { 2026: y26, 2027: y27 }, nfl: feb });
  assert.match(a.cardText(), /3 of your 3 leagues renewed/); await a.switchSeason();
  const s = settings(); assert.deepEqual(kept(s), KEPT); assert.equal(s.leagueTypes[13], 'redraft'); assert.equal(s.globalLeagueId, '11');
  assert.equal(s.leagueTypes[2], 'dynasty'); // nothing deleted: going back works
});

test('[right] the way out today: set Setup back to the old season, start again, and take the offer once more', async () => {
  start(); await takeOffer(await launchApp({ seasons: { 2026: y26, 2027: [y27[0]] }, nfl: feb }));
  await launchApp({ seasons: { 2026: y26, 2027: y27 }, nfl: feb }); await connectInSetup('2026');
  const a = await launchApp({ seasons: { 2026: y26, 2027: y27 }, nfl: feb }); assert.match(a.cardText(), /3 of your 3/); await a.switchSeason();
  assert.deepEqual(kept(settings()), KEPT);
});

test('[right] nothing renewed yet: no card, no change; leagues are matched by id, never by name', async () => {
  start(); const a = await launchApp({ seasons: { 2026: y26, 2027: [] }, nfl: feb });
  assert.equal(a.cardText(), null); assert.equal(settings().season, '2026'); assert.deepEqual(a.leagues(), y26.map((l) => l.name));
  assert.deepEqual(mapRenewedLeagues([lg('1', 'Same', '2026'), lg('2', 'Same', '2026')], [lg('12', 'Same', '2027', '2'), lg('11', 'Same', '2027', '1')]), { 1: '11', 2: '12' });
});

test('[right] a setting the owner clears in the new season is not brought back at the next launch', async () => {
  start(); await takeOffer(await launchApp({ seasons: { 2026: y26, 2027: y27 }, nfl: feb }));
  store.updateMap('thresholds', '12', undefined);
  await launchApp({ seasons: { 2026: y26, 2027: y27 }, nfl: aug });
  assert.equal(settings().thresholds[12], undefined);
});
