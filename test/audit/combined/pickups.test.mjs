// pickups.patch while the app runs: who gets into the list of free players on Home. Every player and league is invented.
// Runs against a copy with the patch: prove.mjs --pickups sets FFCC_APP=<copy>/js. Without the patch the tests are skipped.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { app, setWorld, homePlan } = await import('../core/harness.mjs'), skip = (await app('lib/actionplan.js')).PICKUP_MIN_GAIN ? false : 'needs pickups.patch';
const person = (name, pos) => ({ full_name: `Syn ${name}`, first_name: 'Syn', last_name: name, position: pos, fantasy_positions: [pos], team: 'DET', active: true, status: 'Active', injury_status: null });
const mine = { 1: 25, 3: 18, 4: 16, 5: 12, 6: 17, 7: 15, 8: 11, 9: 9 };
async function sunday({ points = 21, listed = false, isDynasty = false, out = null } = {}) {
  const players = { 1: person('Quarterone', 'QB'), 3: person('Runone', 'RB'), 4: person('Runtwo', 'RB'), 5: person('Runthree', 'RB'), 6: person('Wideone', 'WR'), 7: person('Widetwo', 'WR'), 8: person('Widethree', 'WR'), 9: person('Tightone', 'TE'), 20: person('Otherone', 'QB'), 31: { ...person('Freeone', 'RB'), injury_status: out } };
  const row = ([id, proj]) => ({ name: players[id].full_name, pos: players[id].position, team: 'DET', proj }), own = Object.entries(mine).map(row), free = row([31, points]);
  await setWorld({ players, rosters: [{ players: Object.keys(mine), starters: ['1', '3', '4', '6', '7', '9', '5'] }, { players: ['20'], starters: ['20'] }], weekly: [...own, free], rankings: [...own, ...(listed ? [free] : [])].map((r, i) => ({ ...r, rank: i + 1 })), isDynasty });
  const { host } = await homePlan(); return host.querySelectorAll('.plan-action').map((x) => x.textContent).filter((t) => /Freeone/.test(t));
}

test('a free player who is in the file of the week, but not in the season list, is named on Home', { skip }, async () => {
  const [line, ...more] = await sunday(); assert.equal(more.length, 0); assert.match(line, /Add Syn Freeone \(RB\)/); assert.match(line, /Would start for you this week instead of Syn \w+: about \d+ points more/);
});
// Until phase 1 Home left a dynasty league's weekly pickups to the Lineup tab, so the two screens disagreed. Now: worth a claim, or not named.
test('in a dynasty league only when he is worth a claim: three points or more', { skip }, async () => {
  assert.equal((await sunday({ isDynasty: true })).length, 1); assert.deepEqual(await sunday({ isDynasty: true, points: 14 }), []);
});
test('not when he is out, not for less than a point', { skip }, async () => {
  assert.deepEqual(await sunday({ out: 'Out' }), []); assert.deepEqual(await sunday({ points: 12.4 }), []);
});
