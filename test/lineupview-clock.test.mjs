// The Lineup tab against kick-offs, rendered by the real view with the audit harness (invented players and games).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setWorld, renderView, person, personName, extraRoutes } from './audit/core/harness.mjs';
import { game } from './helpers/games.mjs';

const P = {}; const mk = (id, i, pos, team) => { P[id] = person(id, personName(i), pos, { team }); };
mk('q1', 1, 'QB', 'BUF'); mk('rL', 21, 'RB', 'DEN'); mk('rX', 22, 'RB', 'DAL'); mk('rB', 23, 'RB', 'SEA'); mk('w1', 41, 'WR', 'DAL');
mk('fLocked', 201, 'RB', 'LV'); mk('fOpen', 202, 'RB', 'MIA'); mk('fWr', 203, 'WR', 'NYJ');
for (let i = 0; i < 6; i++) mk(`o${i}`, 100 + i, 'WR', 'KC');
const n = (id) => P[id].full_name;
const opp = { players: Object.keys(P).filter((k) => k[0] === 'o') };
// Ten spots between two players: a gap under 5 is no reason for a pickup.
const rank = (ids) => ids.map((id, i) => ({ rank: 10 * i + 1, name: n(id), pos: P[id].position, team: P[id].team, lifetimeValue: 5000 - 100 * i }));

// Invented games for the harness week (2027 week 10). `started`: teams whose game kicked off an hour ago.
function games(started, finished = []) {
  const now = Date.now(), HOUR = 3600e3, pair = [['BUF', 'NE'], ['DEN', 'KC'], ['DAL', 'PHI'], ['SEA', 'SF'], ['LV', 'LAC'], ['MIA', 'NYJ'], ['GB', 'CHI'], ['LAR', 'ARI']];
  return pair.map(([h, a]) => {
    const done = finished.includes(h), live = started.includes(h);
    return game(h, a, { at: done || live ? now - HOUR : now + 5 * HOUR, status: done ? 'complete' : live ? 'in_game' : 'pre_game', over: done, started: done || live, live, wk: 10, season: '2027' });
  });
}

async function tab({ starters, players, ids, locked, finished, scores }) {
  await setWorld({ players: P, rankings: rank(ids), rosters: [{ players, starters }, opp], league: { roster_positions: ['QB', 'RB', 'FLEX', 'BN', 'BN'] } });
  extraRoutes.length = 0;
  extraRoutes.push([/api\.sleeper\.com\/scores\/nfl\/regular\/2027\/10$/, scores === undefined ? games(locked, finished) : scores?.()]);
  const v = await renderView('lineupview');
  return {
    text: v.text().replace(/\s+/g, ' '),
    slots: v.host.querySelectorAll('.slot-row').map((r) => r.textContent.replace(/\s+/g, ' ')),
    pickup: (v.host.querySelectorAll('.card').find((c) => /Pickup upgrades/.test(c.textContent))?.textContent || '').replace(/\s+/g, ' '),
  };
}

test('a locked starter in FLEX stays there: the unlocked bench RB goes into the RB slot, not the other way round', async () => {
  const ids = ['q1', 'rL', 'rB', 'rX', 'w1'];
  const common = { starters: ['q1', 'rX', 'rL'], players: ['q1', 'rL', 'rX', 'rB'], ids };
  const free = await tab({ ...common, locked: [] });
  assert.match(free.slots[2], new RegExp(n('rL')), 'without locks too: nobody moves who does not have to');
  assert.match(free.slots[1], new RegExp(n('rB')));
  const t = await tab({ ...common, locked: ['DEN'] });
  assert.match(t.slots[2], new RegExp(n('rL')), 'rL stays in FLEX');
  assert.match(t.slots[1], new RegExp(n('rB')), 'rB takes the RB slot');
  assert.match(t.text, /Locked/);
});

test('the pickup card never adds a player whose game has started, and does not bump or drop a locked one', async () => {
  const ids = ['q1', 'fLocked', 'fOpen', 'rL', 'rX', 'w1'];
  const t = await tab({ starters: ['q1', 'rL', 'rX'], players: ['q1', 'rL', 'rX', 'w1'], ids, locked: ['DEN', 'LV'] });
  assert.doesNotMatch(t.pickup, new RegExp(n('fLocked')), 'his game has started');
  assert.doesNotMatch(t.pickup, new RegExp(`bumping ${n('rL')}`), 'a locked starter cannot be bumped');
  assert.match(t.pickup, new RegExp(n('fOpen')), 'the unlocked free agent is still offered');
  assert.doesNotMatch(t.pickup, new RegExp(`Drop candidate: ${n('rL')}`));
});

test('without kick-off data the pickup card warns once, and nothing else changes', async () => {
  const ids = ['q1', 'fOpen', 'rL', 'rX', 'w1'];
  const t = await tab({ starters: ['q1', 'rL', 'rX'], players: ['q1', 'rL', 'rX', 'w1'], ids, scores: null });
  assert.match(t.pickup, /Kick-off times unavailable: check Sleeper before changing/);
  assert.match(t.pickup, new RegExp(n('fOpen')));
});

test('a free agent whose kick-off is unknown (his game is not in the list) is offered with the warning', async () => {
  const ids = ['q1', 'fOpen', 'rL', 'rX', 'w1'];
  const scores = () => games([]).filter( // made after setWorld, which moves the clock
    (g) => g.metadata.home_team !== 'MIA'); // 7 games: too few to call a missing team a bye
  const t = await tab({ starters: ['q1', 'rL', 'rX'], players: ['q1', 'rL', 'rX', 'w1'], ids, scores });
  assert.match(t.pickup, new RegExp(n('fOpen')));
  assert.match(t.pickup, new RegExp(`No game found for ${n('fOpen')} this week \\(bye\\?\\): check Sleeper before changing`));
});
