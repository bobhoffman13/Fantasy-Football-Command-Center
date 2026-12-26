// The weekly games getter: any failure is "no data" (null) or the older answer, never an error into Home.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { getWeekGames, clearMemCache } from '../js/api/sleeper.js';
import { week } from './helpers/games.mjs';

const REQ = { type: 'regular', season: '2026', week: 10 };
const realFetch = globalThis.fetch;
const realNow = Date.now;
test.afterEach(() => { globalThis.fetch = realFetch; Date.now = realNow; clearMemCache(); });

const answer = (body, ok = true, status = 200) => async () => ({ ok, status, json: async () => body });

test('asks api.sleeper.com for the week and returns the games with their age', async () => {
  let url;
  globalThis.fetch = async (u) => { url = String(u); return answer(week())(); };
  const r = await getWeekGames(REQ);
  assert.equal(url, 'https://api.sleeper.com/scores/nfl/regular/2026/10');
  assert.equal(r.games.length, 14);
  assert.ok(Math.abs(Date.now() - r.fetchedAt) < 5000);
});

test('failures give null, not an exception: 5xx, network error, wrong shape, empty list, bad request', async () => {
  for (const f of [answer(null, false, 503), async () => { throw new TypeError('Failed to fetch'); }, answer({ games: [] }), answer([]), answer('x')]) {
    clearMemCache(); globalThis.fetch = f;
    assert.equal(await getWeekGames(REQ), null);
  }
  assert.equal(await getWeekGames({}), null);
  assert.equal(await getWeekGames(), null);
});

test('cached for two minutes, then asked again; a failed refresh keeps the old answer and its age', async () => {
  let n = 0, t = 1_000_000;
  Date.now = () => t;
  globalThis.fetch = async () => { n++; return answer(week())(); };
  const first = await getWeekGames(REQ);
  t += 60_000; await getWeekGames(REQ);
  assert.equal(n, 1);
  t += 3 * 60_000;
  globalThis.fetch = async () => { n++; return answer(null, false, 500)(); };
  const old = await getWeekGames(REQ);
  assert.equal(n, 2);
  assert.equal(old.fetchedAt, first.fetchedAt, 'the old answer, with its real age, so the clock can judge it');
});

test('a list for another week, season or season type is no answer', async () => {
  for (const wrong of [week().map((g) => ({ ...g, week: 15 })), week().map((g) => ({ ...g, season: '2025' })), week().map((g) => ({ ...g, season_type: 'post' })),
    week().map(({ week: _w, ...g }) => g), [...week(), { ...week()[0], week: 17 }]]) {
    clearMemCache(); globalThis.fetch = answer(wrong);
    assert.equal(await getWeekGames(REQ), null);
  }
});
