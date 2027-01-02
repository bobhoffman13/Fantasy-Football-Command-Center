// The shared advice against thousands of invented leagues: whatever the rosters, injuries and kick-offs look like, no answer may name a
// move Sleeper refuses, a drop that hurts, or a better lineup than can be reached. Checked with rules written down here, not with the
// module's own helpers.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { leagueAdvice, adviceContext } from '../js/lib/advice.js';
import { acrossLeagues } from '../js/lib/acrossleagues.js';
import { recommendActions } from '../js/lib/actionplan.js';
import { buildCutBoard } from '../js/lib/rosterrank.js';
import { costText } from '../js/lib/advicetext.js';
import { world, fits } from './helpers/worlds.mjs';
import { HOUR } from './helpers/games.mjs';

const N = Number(process.env.WORLDS) || 800; // WORLDS=20000 before a release
const RARE = [4004, 7365, 16788]; // broke a rule once, and only in a long run
const each = (opts, check) => { for (const seed of [...Array.from({ length: N }, (_, i) => i + 1), ...RARE.filter((x) => x > N)]) { const w = world(seed, opts); check(w, leagueAdvice(w), `league ${seed}`); } };
const starting = (w) => w.league.roster_positions.filter((s) => s !== 'BN');
const startsAt = (w, p) => { const g = (w.scores || []).find((x) => [x.metadata.home_team, x.metadata.away_team].includes(p.team)); return g ? g.start_time : null; };
const locked = (w, p) => !!w.scores && startsAt(w, p) != null && startsAt(w, p) <= w.now;
const parked = (w) => new Set([...w.myRoster.taxi, ...w.myRoster.reserve]);
const sum = (w, ids) => ids.reduce((n, id) => { const p = w.myPlayers.find((x) => x.playerId === id); return n + (p?.startable ? p.weekly?.proj ?? 0 : 0); }, 0);

// Makes the moves one by one, the way a person does in Sleeper, and refuses what Sleeper refuses.
function carryOut(w, line, steps, out, note, free = []) {
  const slots = starting(w), at = line.slice(), people = new Map([...w.myPlayers, ...free].map((p) => [p.playerId, p]));
  if (out) { assert.ok(at.includes(out.playerId), `${note}: who goes out is in the lineup`); at[at.indexOf(out.playerId)] = '0'; }
  for (const s of steps) {
    const p = people.get(s.player.playerId), from = at.indexOf(s.player.playerId);
    assert.equal(slots[s.index], s.to, `${note}: the slot is the one it names`);
    assert.ok(fits(s.to, p), `${note}: ${p.name} fits ${s.to}`);
    assert.ok(!at[s.index] || at[s.index] === '0', `${note}: ${s.to} is free when ${p.name} moves in`);
    assert.equal(from >= 0 ? slots[from] : null, s.from, `${note}: ${p.name} comes from where it says`);
    if (from >= 0) at[from] = '0';
    at[s.index] = p.playerId;
  }
  return at;
}

test('start and sit: every move can be made in the order given, nobody locked, out or parked comes in, and the week gets better', () => {
  each({}, (w, a, note) => {
    let line = starting(w).map((_, i) => w.myRoster.starters[i] || '0');
    for (const c of a.changes) {
      assert.ok(c.steps.length, `${note}: steps`);
      assert.ok(c.in.startable && !parked(w).has(c.in.playerId), `${note}: ${c.in.name} can play`);
      for (const p of [c.out, ...c.steps.map((s) => s.player)].filter(Boolean)) assert.ok(!locked(w, p), `${note}: ${p.name} can still be moved`);
      const before = sum(w, line);
      line = carryOut(w, line, c.steps, c.out, note);
      if (c.compare === 'points') assert.ok(sum(w, line) > before - 1e-9, `${note}: never fewer points`);
      if (c.clock.deadline) assert.equal(c.clock.deadline.getTime(), Math.min(...[c.out, ...c.steps.map((s) => s.player)].filter(Boolean).map((p) => startsAt(w, p)).filter((t) => t != null)), `${note}: the first kick-off of everybody who moves`);
      assert.ok(c.steps.length <= 3, `${note}: ${c.steps.length} moves`);
    }
    assert.deepEqual(a.lineup.map((x) => x.player?.playerId ?? '0'), line.map((id) => (w.myPlayers.some((p) => p.playerId === id) ? id : '0')), `${note}: the lineup shown is the one the moves give`);
    assert.equal(new Set(line.filter((id) => id !== '0')).size, line.filter((id) => id !== '0').length, `${note}: nobody twice`);
  });
});

test('with this week’s file nothing better is left on the bench', () => {
  each({ weekly: 'current' }, (w, a, note) => {
    if (a.held.noComparison) return; // somebody has no projection: nobody can say what is better
    const slots = starting(w), line = a.lineup.map((x) => x.player), bench = w.myPlayers.filter((p) => !line.some((x) => x?.playerId === p.playerId));
    slots.forEach((slot, i) => {
      const held = line[i];
      if (held && locked(w, held)) return;
      const worth = held?.startable ? held.weekly?.proj ?? 0 : 0;
      if (held?.startable && !held.weekly) return; // no projection: not his to judge here
      for (const p of bench) {
        if (!p.startable || parked(w).has(p.playerId) || locked(w, p) || !fits(slot, p)) continue;
        assert.ok((p.weekly?.proj ?? 0) <= worth + 1e-9, `${note}: ${p.name} (${p.weekly?.proj}) sits behind ${held?.name ?? 'an empty slot'} (${worth}) at ${slot}`);
      }
    });
  });
});

test('pickups: free, fit, still to play and worth a point; who goes does not start, is not locked and leaves no position short', () => {
  each({}, (w, a, note) => {
    const active = w.myPlayers.filter((p) => !parked(w).has(p.playerId)), starts = new Set(a.lineup.filter((x) => x.player?.startable).map((x) => x.player.playerId));
    const acquires = a.ifOut.map((j) => j.acquire && { ...j.acquire, out: null }).filter(Boolean);
    // Asked for together: as many as there are places, and nobody goes twice, not even counted over positions.
    const together = [...a.adds, ...acquires], goes = together.map((u) => u.drop?.playerId).filter(Boolean);
    if (a.pickups.length && (!w.isDynasty || a.pickups[0].insist || !a.pickups[0].out)) assert.equal(a.adds[0], a.pickups[0], note);
    assert.equal(new Set(goes).size, goes.length, `${note}: nobody is dropped twice`);
    assert.equal(new Set(together.map((u) => u.player.playerId)).size, together.length, `${note}: nobody is added twice`);
    assert.ok(together.filter((u) => u.room === 'open').length <= Math.max(0, w.league.roster_positions.length - active.length), `${note}: a free place is promised once`);
    for (const pos of ['QB', 'RB', 'WR', 'TE']) {
      const need = starting(w).filter((s) => s === pos).length, had = active.filter((p) => p.positions[0] === pos).length;
      assert.ok([...active.filter((p) => !goes.includes(p.playerId)), ...together.map((u) => u.player)].filter((p) => p.positions[0] === pos).length >= Math.min(need, had), `${note}: enough at ${pos} after all of it`);
    }
    for (const u of [...a.pickups, ...acquires]) {
      assert.ok(w.freeAgents.some((p) => p.playerId === u.player.playerId) && u.player.startable && !locked(w, u.player), `${note}: ${u.player.name} can be had and still plays`);
      if (u.compare === 'points') assert.ok(u.gain >= 1, `${note}: worth a point`);
      if (!together.slice(1).some((x) => x.player === u.player)) assert.equal(u.room === 'open', active.length < w.league.roster_positions.length, `${note}: room`); // alone; together with others the free place may be somebody else's
      if (!u.drop) continue;
      assert.ok(!parked(w).has(u.drop.playerId) && !locked(w, u.drop), `${note}: ${u.drop.name} can be dropped`);
      assert.ok([u.out, u.sits].some((p) => p?.playerId === u.drop.playerId) || !starts.has(u.drop.playerId), `${note}: ${u.drop.name} does not start`);
      assert.ok(!w.oldRankings || u.drop.rank == null, `${note}: nobody is named from an old list`);
      const left = [...active.filter((p) => p.playerId !== u.drop.playerId), u.player];
      for (const pos of ['QB', 'RB', 'WR', 'TE']) {
        const need = starting(w).filter((s) => s === pos).length, had = active.filter((p) => p.positions[0] === pos).length;
        assert.ok(left.filter((p) => p.positions[0] === pos).length >= Math.min(need, had), `${note}: enough at ${pos}`);
      }
    }
    for (const j of a.ifOut) if (j.acquire) assert.notEqual(j.acquire.room, 'locked', `${note}: nobody has to go who cannot`);
  });
});

test('pickups: every way into the lineup can be followed in Sleeper, also one after the other, before the first kick-off of everybody it touches', () => {
  let replaced = 0, shifted = 0;
  each({}, (w, a, note) => {
    const line = a.lineup.map((x) => x.player?.playerId ?? '0'), at = (p) => startsAt(w, p);
    const due = (u) => Math.min(...[u.player, u.out, u.sits, u.drop, ...u.steps.map((s) => s.player)].filter(Boolean).map(at).filter((t) => t != null && t > w.now));
    const check = (u, from) => {
      const next = carryOut(w, from, u.steps, u.sits, `${note} ${u.player.name}`, w.freeAgents), left = from.filter((id) => id !== '0' && !next.includes(id));
      assert.ok(next.includes(u.player.playerId), `${note}: ${u.player.name} starts`);
      assert.deepEqual(left, u.sits ? [u.sits.playerId] : [], `${note}: who leaves the lineup for ${u.player.name} is named`);
      if (u.out) assert.equal(u.out, u.sits, `${note}: and is the one he is compared with`);
      for (const s of u.steps) assert.ok(!locked(w, s.player), `${note}: ${s.player.name} can still be moved`);
      if (u.sits) { assert.ok(!locked(w, u.sits), `${note}: ${u.sits.name} can still be taken out`); if (!u.out) replaced++; }
      if (u.steps.length > 1) shifted++;
      if (w.scores) assert.equal(u.clock.deadline?.getTime() ?? Infinity, due(u), `${note}: the first kick-off of everybody ${u.player.name} touches`);
      return next;
    };
    for (const u of a.pickups) if (!a.adds.slice(1).includes(u)) check(u, line);
    a.adds.reduce((from, u) => check(u, from), line);
  });
  assert.ok(replaced > N / 4 && shifted > N / 4, `the leagues really test this (${replaced}, ${shifted})`);
});

test('a slot nobody can fill: named with the one who holds it in Sleeper, his kick-off counts, and whoever fills it plays there', () => {
  let held = 0, filled = 0;
  each({}, (w, a, note) => {
    const line = a.lineup.map((x) => x.player?.playerId ?? '0'), slots = starting(w);
    assert.equal(new Set(a.holes.map((h) => h.at)).size, a.holes.length, `${note}: each slot once`);
    assert.equal(new Set(a.holes.map((h) => h.key)).size, a.holes.length, `${note}: each with its own key`);
    for (const h of a.holes) {
      assert.equal(slots[h.at], h.slot, note);
      const holder = w.myPlayers.find((p) => p.playerId === line[h.at]);
      if (holder && !holder.startable) { held++; assert.equal(h.player, a.lineup[h.at].player, `${note}: ${holder.name} is named`); }
      if (h.player) assert.ok(!locked(w, h.player), `${note}: ${h.player.name} can still be taken out`);
      if (h.player && w.scores && startsAt(w, h.player) != null) assert.equal(h.clock.deadline?.getTime(), startsAt(w, h.player), note);
      const u = a.adds.find((x) => x.hole === h.key);
      if (u) { filled++; assert.equal(u.steps[0].index, h.at, `${note}: ${u.player.name} closes this slot`); if (h.player && u.clock.deadline && startsAt(w, h.player) != null) assert.ok(u.clock.deadline.getTime() <= startsAt(w, h.player), note); }
    }
  });
  assert.ok(held > N / 10 && filled > N / 10, `the leagues really test this (${held}, ${filled})`);
});

test('nobody is urged to pay a price nobody named: who goes is ranked, the new one is not, or he is ranked lower', () => {
  let priced = 0;
  each({}, (w, a, note) => {
    for (const u of [...a.pickups, ...a.ifOut.map((j) => j.acquire).filter(Boolean)]) {
      if (u.room !== 'drop') { if (w.isDynasty) assert.ok(!u.insist || u.room === 'open', note); continue; }
      const worse = u.drop.rank != null && (u.player.rank == null || u.player.rank - u.drop.rank >= 5);
      if (!worse) continue;
      priced++;
      assert.match(costText(u, u.player) ?? '', new RegExp(`${u.drop.name} .*${u.player.name}`), `${note}: ${u.drop.name} (${u.drop.rank}) for ${u.player.name} (${u.player.rank}) has a price`);
      assert.ok(!(w.isDynasty && u.insist), `${note}: and nobody insists in a dynasty league`);
    }
  });
  assert.ok(priced > N / 4, `the leagues really test this (${priced})`);
});

test('no screen names somebody to drop whom the lineup still needs: not Home for next year, not Roster Rank for the list', () => {
  let plans = 0, cuts = 0;
  each({}, (w, a, note) => {
    const byName = new Map(w.myPlayers.map((p) => [p.name, p])), starts = new Set([...a.startIds]);
    for (const x of recommendActions({ ...w, planSize: 100 }).actions) {
      const drop = byName.get((x.detail.match(/Drop: ([^\s.,]+)/) || [])[1]);
      if (!drop) continue;
      plans++;
      const u = a.pickups.find((p) => p.player.playerId === x.adds);
      assert.ok(!starts.has(drop.playerId) || u?.sits?.playerId === drop.playerId, `${note}: ${x.title}: ${drop.name} starts this week`);
    }
    const board = buildCutBoard({ roster: w.myPlayers, freeAgents: w.freeAgents, rosterPositions: w.league.roster_positions, keepIds: parked(w), startIds: a.startIds, lockedIds: a.lockedIds, standBy: a.standBy });
    for (const s of board.swaps) {
      if (!s.drop) continue;
      assert.ok(!starts.has(s.drop.playerId), `${note}: ${s.drop.name} starts`);
      if (a.standBy.has(s.drop.playerId)) { cuts++; assert.equal(s.standsFor, a.standBy.get(s.drop.playerId), `${note}: said that he stands by`); }
      assert.ok(!board.bubbleIds.has(s.drop.playerId));
    }
    for (const id of a.standBy.keys()) assert.ok(!board.bubbleIds.has(id), `${note}: a stand-by is no first name to drop`);
  });
  assert.ok(plans > N / 4 && cuts > 0, `the leagues really test this (${plans}, ${cuts})`);
});

test('if out: the stand-by still waits when the news comes, fits by the moves given, and one man never covers two', () => {
  let covered = 0, needed = 0, helped = 0;
  each({ clock: 'on' }, (w, a, note) => {
    const line = a.lineup.map((x) => x.player?.playerId ?? '0'), used = new Map();
    for (const j of a.ifOut) {
      assert.ok(j.player.questionable && j.player.startable && line.includes(j.player.playerId), `${note}: about a questionable starter`);
      assert.ok(!locked(w, j.player), `${note}: whose game has not started`);
      if (j.newsDue != null) assert.equal(j.newsDue, startsAt(w, j.player) - 1.5 * HOUR);
      const late = (p) => { const k = startsAt(w, p); return k == null || k > Math.max(j.newsDue ?? 0, w.now); };
      if (j.in && !j.alsoFor) {
        covered++;
        assert.ok(j.in.startable && !line.includes(j.in.playerId) && !parked(w).has(j.in.playerId), `${note}: from the bench`);
        for (const s of j.steps) assert.ok(late(s.player), `${note}: ${s.player.name} can still be moved when the news comes`);
        carryOut(w, line, j.steps, j.player, note);
        assert.ok(!used.has(j.in.playerId), `${note}: ${j.in.name} already covers ${used.get(j.in.playerId)}`); used.set(j.in.playerId, j.player.name);
      }
      if (j.alsoFor) { assert.equal(used.get(j.in.playerId), j.alsoFor.name); assert.notEqual(j.both?.playerId, j.in.playerId); }
      if (j.helped) { const o = a.ifOut.find((x) => x.player === j.alsoFor); helped++; assert.equal(o.acquire.player, j.helped); assert.notEqual(j.in.playerId, j.helped.playerId); assert.ok(!j.acquire && !j.both, note); }
      if (j.both) for (const s of j.bothSteps) assert.ok(late(s.player) && s.player.playerId !== j.player.playerId && s.player.playerId !== j.alsoFor.playerId, note);
      if (j.acquire) { needed++; const k = startsAt(w, j.player); if (k != null) assert.ok(j.acquire.clock.deadline.getTime() <= k, `${note}: added before the slot locks`); assert.ok(late(j.acquire.player), `${note}: the free player waits too`); carryOut(w, line, j.acquire.steps, j.player, note, w.freeAgents); }
    }
  });
  assert.ok(covered > N / 5 && needed > N / 15 && helped > 0, `the leagues really test this (${covered}, ${needed}, ${helped})`);
});

test('a lineup that follows the advice gets no further advice: done is done', () => {
  each({}, (w, a, note) => {
    if (!a.changes.length) return;
    const again = leagueAdvice({ ...w, myRoster: { ...w.myRoster, starters: a.lineup.map((x) => x.player?.playerId ?? '0') } });
    assert.deepEqual(again.changes.map((c) => c.key), [], note);
  });
});

test('what was fine an hour ago is never repeated once the game has started', () => {
  each({ clock: 'on' }, (w, a, note) => {
    const due = [...a.changes, ...a.pickups].map((c) => c.clock.deadline?.getTime()).filter(Boolean);
    if (!due.length) return;
    const now = Math.min(...due), later = leagueAdvice({ ...w, now, scoresAt: now }); // the very minute of the first kick-off
    for (const c of [...later.changes, ...later.pickups]) assert.ok(!c.clock.deadline || c.clock.deadline.getTime() > now, `${note}: ${c.key}`);
  });
});

test('Home says the same: every lineup, pickup and if-out line of the plan is one of these answers', () => {
  each({}, (w, a, note) => {
    const keys = new Set([...a.changes, ...a.holes, ...a.pickups, ...a.ifOut].map((x) => x.key));
    for (const x of recommendActions(w).actions) {
      if (/^(lineup|slot|ifout):/.test(x.key)) assert.ok(keys.has(x.key), `${note}: ${x.key}`);
      assert.doesNotMatch(`${x.title} ${x.detail} ${(x.why || []).join(' ')}`, /undefined|null|NaN|Infinity|\[object/, `${note}: ${x.title} ${x.detail}`);
      if (a.byPoints && x.category === 'lineup' && /^lineup:/.test(x.key)) { const c = a.changes.find((y) => y.key === x.key); if (c.steps.length > 1) assert.match(x.detail, new RegExp(`${c.steps.length} moves in Sleeper`), note); }
    }
  });
});

test('Home names a free player once, nobody has to go for two of them, and a free place is promised once', () => {
  each({}, (w, a, note) => {
    for (const planSize of [5, 100]) {
      const { actions } = recommendActions({ ...w, planSize });
      const adds = actions.filter((x) => x.adds).map((x) => ({ who: x.adds, drop: (x.detail.match(/Drop: ([^\s.,]+)/) || [])[1], open: /You have a free spot/.test(x.detail) }));
      assert.equal(new Set(adds.map((x) => x.who)).size, adds.length, `${note}: one line for each free player`);
      const go = adds.map((x) => x.drop).filter(Boolean);
      assert.equal(new Set(go).size, go.length, `${note}: ${go.join(', ')} go once each`);
      const held = w.myPlayers.filter((p) => !parked(w).has(p.playerId)).length;
      assert.ok(adds.filter((x) => x.open).length <= Math.max(0, w.league.roster_positions.length - held), `${note}: free places`);
    }
    for (const j of a.ifOut) { // as a pickup and as cover: the same man goes
      const u = j.acquire && a.pickups.find((x) => x.player.playerId === j.acquire.player.playerId);
      if (u) assert.deepEqual([u.room, u.drop?.playerId], [j.acquire.room, j.acquire.drop?.playerId], note);
    }
  });
});

test('the card "This week, all leagues": in a league nobody is added twice, nobody goes twice, and nobody it starts goes for somebody else', () => {
  each({}, (w, a, note) => {
    const rows = acrossLeagues([{ id: 'a', name: 'A', view: adviceContext(w), advice: a }]).groups.flatMap((g) => g.rows);
    const adds = rows.map((r) => ({ add: r.job, hole: r.fill, ifOut: r.job.acquire }[r.type])).filter(Boolean);
    for (const list of [adds.map((x) => x.player.playerId), adds.map((x) => x.drop?.playerId).filter(Boolean)]) assert.equal(new Set(list).size, list.length, note);
    const starts = new Set(rows.filter((r) => r.type === 'change').map((r) => r.job.in.playerId));
    for (const x of adds) assert.ok(!x.drop || !starts.has(x.drop.playerId) || x.drop.playerId === x.out?.playerId, `${note}: ${x.drop?.name}`);
  });
});
