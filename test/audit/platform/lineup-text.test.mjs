// The words the Lineup screen uses when a change is caused by an injury.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defect } from '../defect.mjs';

globalThis.addEventListener = () => {};
const { setWorld, renderView } = await import('../core/harness.mjs');
const person = (last, position, injury_status = null) => ({ full_name: `Syn ${last}`, first_name: 'Syn', last_name: last, position, fantasy_positions: [position], team: 'DET', active: true, status: 'Active', injury_status });

defect('A3-55', 'a starter is benched because he is Out, and the Lineup calls it "-7.0 more projected points"', {
  run: async () => {
    const players = { 1: person('Quarterone', 'QB'), 3: person('Runone', 'RB', 'Out'), 4: person('Runtwo', 'RB'), 5: person('Runthree', 'RB'), 6: person('Wideone', 'WR'), 7: person('Widetwo', 'WR'), 8: person('Widethree', 'WR'), 9: person('Tightone', 'TE'), 20: person('Otherone', 'QB') };
    const points = { 1: 25, 3: 18, 4: 16, 5: 12, 6: 17, 7: 15, 8: 11, 9: 9 };
    await setWorld({ players, rosters: [{ players: Object.keys(points), starters: ['1', '3', '4', '6', '7', '9', '5'] }, { players: ['20'], starters: ['20'] }], weekly: Object.entries(points).map(([id, proj]) => ({ name: players[id].full_name, pos: players[id].position, team: 'DET', proj })), rankings: Object.keys(points).map((id, i) => ({ rank: i + 1, name: players[id].full_name, pos: players[id].position, team: 'DET' })) });
    return (await renderView('leagues', 'lineup')).text();
  },
  now: (t) => assert.match(t, /[-\u2212]\d+(\.\d+)? more projected points/),
  want: (t) => { assert.doesNotMatch(t, /[-\u2212]\d+(\.\d+)? more projected points/); assert.match(t, /\bout\b/i); },
});

test('[right] a Questionable starter sat by the risk setting is said to be able to play, not "cannot play"', async () => {
  const players = { 1: person('Quarterone', 'QB'), 3: person('Runone', 'RB', 'Questionable'), 4: person('Runtwo', 'RB'), 5: person('Runthree', 'RB'), 6: person('Wideone', 'WR'), 7: person('Widetwo', 'WR'), 8: person('Widethree', 'WR'), 9: person('Tightone', 'TE'), 20: person('Otherone', 'QB') };
  const points = { 1: 25, 3: 18, 4: 16, 5: 12, 6: 17, 7: 15, 8: 11, 9: 9 };
  await setWorld({ settings: { riskMode: 'sit' }, players, rosters: [{ players: Object.keys(points), starters: ['1', '3', '4', '6', '7', '9', '5'] }, { players: ['20'], starters: ['20'] }], weekly: Object.entries(points).map(([id, proj]) => ({ name: players[id].full_name, pos: players[id].position, team: 'DET', proj })), rankings: Object.keys(points).map((id, i) => ({ rank: i + 1, name: players[id].full_name, pos: players[id].position, team: 'DET' })) });
  const text = (await renderView('leagues', 'lineup')).text();
  assert.match(text, /Questionable and can play: your risk setting sits/);
  assert.doesNotMatch(text, /cannot play this week \(Questionable/);
});
