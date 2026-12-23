import test from 'node:test';
import assert from 'node:assert/strict';
import { availability, bestLineup, assignSlots, seatings, rescue, changes, scratchPlan, pickups, NOTICE } from './weekly.mjs';
import { maxWin, enumerateLineups, winProbability, normCdf, withPlayProbability, slotMasks, matcher } from './winprob.mjs';
import { SLOT_ELIGIBILITY } from '../shared/js/league.mjs';
import { rng } from '../shared/js/prng.mjs';

const H = 3600000, P = (id, pos, proj, o = {}) => ({ id, name: id, pos, proj, kickoff: 0, ...o });
const eats = (slot, p) => (SLOT_ELIGIBILITY[slot] || [slot]).includes(p.pos);
const LAYOUTS = [['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], ['QB', 'RB', 'WR', 'REC_FLEX', 'WRRB_FLEX', 'FLEX'], ['QB', 'RB', 'RB', 'WR', 'TE', 'FLEX'], ['WR', 'REC_FLEX', 'WRRB_FLEX', 'SUPER_FLEX']];
const POS = ['QB', 'RB', 'WR', 'TE'];
const pick = (u, xs) => xs[Math.floor(u() * xs.length)];
/** every legal way to seat players (null allowed), by brute force */
function brute(players, slots, score) {
  let best = -Infinity;
  const used = new Set(), seat = [];
  const rec = (i) => {
    if (i === slots.length) { best = Math.max(best, score(seat)); return; }
    seat.push(null); rec(i + 1); seat.pop();
    for (const p of players) if (!used.has(p) && eats(slots[i], p)) { used.add(p); seat.push(p); rec(i + 1); seat.pop(); used.delete(p); }
  };
  rec(0);
  return best;
}

test('who cannot play', () => {
  const no = (o, now) => assert.equal(availability(P('x', 'WR', 10, o), now).ok, false, JSON.stringify(o));
  for (const status of ['Out', 'IR', 'PUP', 'Sus', 'NA', 'COV', 'Doubtful', 'out', 'DOUBTFUL']) no({ status });
  no({ kickoff: null }); no({ inactive: true }); no({ list: 'taxi' }); no({ list: 'reserve' }); no({ kickoff: 5 }, 5);
  const q = availability(P('x', 'WR', 10, { status: 'Questionable', practice: 'DNP' }));
  assert.ok(q.ok && q.chance === 0.53);
  assert.equal(availability(P('x', 'WR', 10, { status: 'Questionable' })).chance, 0.75);
  assert.ok(availability(P('x', 'WR', 10)).ok);
});

test('best line-up equals brute force for mixed flex slots, with games already started', () => {
  const u = rng(3);
  for (let k = 0; k < 250; k++) {
    const slots = pick(u, LAYOUTS), players = Array.from({ length: 8 }, (_, i) => P(`p${i}`, pick(u, POS), Math.round(u() * 200) / 10, { kickoff: pick(u, [0, 3, 7, 30]) * H, status: u() < .15 ? 'Out' : '' }));
    const now = pick(u, [-1, 0, 3]) * H, current = slots.map(() => null), used = new Set();
    slots.forEach((s, i) => { const p = players.find((x) => !used.has(x) && eats(s, x) && x.status !== 'Out'); if (p && u() < .8) { current[i] = p.id; used.add(p); } });
    const b = bestLineup({ players, slots, current, now });
    const lock = current.map((id) => players.find((p) => p.id === id)).map((p) => (p && p.kickoff <= now ? p : null));
    const free = players.filter((p) => p.kickoff > now && p.status !== 'Out'), open = slots.filter((_, i) => !lock[i]);
    const want = brute(free, open, (seat) => seat.reduce((a, p) => a + (p ? p.proj : 0), 0)) + lock.reduce((a, p) => a + (p ? p.proj : 0), 0);
    assert.ok(Math.abs(b.total - want) < 1e-9, `${b.total} ${want}`);
    b.starters.forEach((s, i) => { if (s.player) assert.ok(eats(slots[i], s.player)); if (lock[i]) assert.equal(s.player, lock[i]); });
    assert.equal(new Set(b.starters.map((s) => s.player?.id).filter(Boolean)).size, b.starters.filter((s) => s.player).length);
  }
});

test('adversarial: overlapping flex slots, where filling slot by slot loses points', () => {
  // REC_FLEX takes WR/TE, WRRB_FLEX takes RB/WR. Taking the best WR for the first flex leaves the TE with no seat.
  const slots = ['REC_FLEX', 'WRRB_FLEX'], players = [P('wr', 'WR', 15), P('te', 'TE', 12), P('te2', 'TE', 1)];
  const b = bestLineup({ players, slots });
  assert.equal(b.total, 27); assert.deepEqual(b.empty, []);
});

test('a player without a projection fills an otherwise empty slot but never displaces anybody', () => {
  const b = bestLineup({ players: [P('k', 'K', null), P('a', 'RB', 9), P('b', 'RB', null)], slots: ['K', 'RB', 'FLEX'] });
  assert.deepEqual(b.starters.map((s) => s.player?.id), ['k', 'a', 'b']);
  assert.equal(b.total, 9);
});

test('slot choice: latest kickoff in the widest slot, and never worse than any other seating', () => {
  const slots = ['RB', 'WR', 'FLEX'], late = P('late', 'RB', 10, { kickoff: 7 * H, status: 'Questionable' }), early = P('early', 'RB', 14), wr = P('wr', 'WR', 11);
  const bench = [P('sub', 'WR', 8, { kickoff: 7 * H })];
  const s = assignSlots([late, early, wr], slots, { bench });
  assert.deepEqual(s.map((p) => p.id), ['early', 'wr', 'late']);
  const u = rng(8);
  let differ = 0;
  for (let k = 0; k < 300; k++) {                                       // exact against every seating AND every combination of absences
    const L = pick(u, LAYOUTS), all = Array.from({ length: L.length + 3 }, (_, i) => P(`p${i}`, pick(u, POS), 4 + Math.round(u() * 150) / 10, { kickoff: pick(u, [0, 0, 3.3, 7.3, 31]) * H, status: u() < .3 ? 'Questionable' : '' }));
    const set = bestLineup({ players: all, slots: L }).starters.map((x) => x.player);
    if (set.some((p) => !p)) continue;
    const rest = all.filter((p) => !set.includes(p)), worth = (z) => set.reduce((a, p, i) => a + (1 - availability(p).chance) * rescue(i, z, set, L, rest), 0);
    const mine = assignSlots(set, L, { bench: rest }), z = set.map((p) => L[mine.indexOf(p)]), values = seatings(set, L).map(worth);
    assert.ok(worth(z) >= Math.max(...values) - 1e-6);
    assert.ok(mine.every((p, i) => eats(L[i], p)));
    if (Math.max(...values) - Math.min(...values) > .05) differ++;
  }
  assert.ok(differ > 20, 'the test must contain cases where the seat matters');
});

test('changes name every starter who cannot play and never quote a cross-position gap', () => {
  const players = [P('qb', 'QB', 20), P('rb1', 'RB', 12, { status: 'Out' }), P('rb2', 'RB', 9), P('wr1', 'WR', 14, { kickoff: null }), P('wr2', 'WR', 7), P('wr3', 'WR', 6), P('te', 'TE', 5)];
  const slots = ['QB', 'RB', 'WR', 'FLEX'], c = changes({ players, slots, current: ['qb', 'rb1', 'wr1', null] });
  assert.deepEqual(c.mustFix.map((m) => m.player?.id ?? 'empty'), ['rb1', 'wr1', 'empty']);
  assert.deepEqual(new Set(c.start.map((p) => p.id)), new Set(['rb2', 'wr2', 'wr3']));
  assert.equal(c.gain, 22);                                             // 42 points now against 20: absent players count zero, not their projection
  assert.equal(changes({ players, slots, current: c.best.starters.map((s) => s.player.id) }).gain, 0);
});

test('scratch plan: time to look, and a substitute who can still play', () => {
  const players = [P('rb', 'RB', 15, { kickoff: 7 * H, status: 'Questionable' }), P('a', 'WR', 12), P('early', 'WR', 11), P('late', 'RB', 6, { kickoff: 7 * H })];
  const [p] = scratchPlan({ players, slots: ['WR', 'FLEX'], current: ['a', 'rb'] });
  assert.equal(p.look, 7 * H - NOTICE); assert.deepEqual(p.start.map((x) => x.id), ['late']); assert.equal(p.points, 6);
});

test('win probability: known values', () => {
  assert.ok(Math.abs(normCdf(1.959963985) - 0.975) < 1e-9 && Math.abs(normCdf(-8) - 6.22e-16) < 1e-17);
  const a = [{ pos: 'QB', mean: 20, sd: 3 }], b = [{ pos: 'QB', mean: 15, sd: 4 }];
  assert.ok(Math.abs(winProbability(a, b) - normCdf(1)) < 1e-12);
  assert.ok(Math.abs(winProbability(a, b) + winProbability(b, a) - 1) < 1e-12);
  assert.equal(winProbability([], [], { lead: 3 }), 1);
  const w = withPlayProbability(12, 6, .75);
  assert.ok(Math.abs(w.mean - 9) < 1e-12 && Math.abs(w.sd ** 2 - (.75 * 180 - 81)) < 1e-9);
});

test('win line-up: equals enumeration on small rosters, never worse than the plain one', () => {
  const u = rng(21);
  let exact = 0, n = 0, gap = 0;
  for (let k = 0; k < 400; k++) {
    const slots = pick(u, LAYOUTS), teams = ['A', 'B', 'C', 'D'], mk = (len) => Array.from({ length: len }, (_, i) => { const pos = pick(u, POS), mean = 3 + u() * 17, t = pick(u, [0, 1, 2, 3]); return { id: i, pos, mean, sd: 2 + u() * 10, team: teams[t], opp: teams[t ^ 1], depth: 1 + Math.floor(u() * 3) }; });
    const mine = mk(10), his = mk(5).map((p) => ({ ...p, mean: p.mean + (u() - .5) * 14 }));
    const r = maxWin(mine, slots, his), all = enumerateLineups(mine, slots);
    const best = Math.max(...all.map((s) => winProbability(s, his)));
    assert.ok(r.win.pWin >= r.plain.pWin - 1e-12); assert.ok(r.win.pWin <= best + 1e-9);
    const m = matcher(slotMasks(r.win.players, slots), slots.length); assert.ok(r.win.players.every((_, i) => m.add(i)));
    n++; if (best - r.win.pWin < 1e-9) exact++; gap = Math.max(gap, best - r.win.pWin);
  }
  assert.ok(exact / n > .98, `exact in ${exact} of ${n}`); assert.ok(gap < .01, `largest gap ${gap}`);
});

test('adversarial: made-up extremes where the two line-ups differ as folklore says', () => {
  const slots = ['QB', 'WR'], q = { id: 'q', pos: 'QB', mean: 18, sd: 7, team: 'A', opp: 'B', depth: 1 };
  const safe = { id: 's', pos: 'WR', mean: 10, sd: 2, team: 'C', opp: 'D', depth: 1 }, wild = { id: 'w', pos: 'WR', mean: 9.5, sd: 12, team: 'C', opp: 'D', depth: 2 }, mate = { id: 'm', pos: 'WR', mean: 9.8, sd: 7, team: 'A', opp: 'B', depth: 1 };
  const strong = [{ pos: 'QB', mean: 45, sd: 5 }], weak = [{ pos: 'QB', mean: 12, sd: 5 }];
  const id = (r) => r.win.players.map((p) => p.id).sort().join('');
  assert.equal(id(maxWin([q, safe, wild], slots, strong)), 'qw');       // big underdog takes the wild one, half a point worse
  assert.equal(id(maxWin([q, safe, wild], slots, weak)), 'qs');         // favourite keeps the safe one
  assert.equal(id(maxWin([q, { ...safe, sd: 7 }, mate], slots, strong)), 'mq');   // equal spread: the quarterback's own receiver
  assert.equal(id(maxWin([q, { ...wild, mean: 6 }, safe], slots, [{ pos: 'QB', mean: 30, sd: 5 }])), 'qs');   // four points are too much for a small deficit
});

test('Sunday pickup: same answer as trying every free player and every drop', () => {
  const u = rng(77);
  for (let k = 0; k < 150; k++) {
    const slots = pick(u, LAYOUTS), mk = (n, s, top) => Array.from({ length: n }, (_, i) => P(`${s}${i}`, pick(u, POS), Math.round(u() * top) / 10, { season: u() * 100, kickoff: pick(u, [0, 3, 7]) * H, status: u() < .15 ? 'Out' : '' }));
    const players = mk(9, 'm', 180), free = mk(12, 'f', 140), now = pick(u, [-1, 1]) * H, keep = [players[0].id];
    const total = (ps) => bestLineup({ players: ps, slots, now }).total, base = total(players), r = pickups({ players, free, slots, now, seasonValue: (p) => p.season, keep });
    const best = Math.max(0, ...free.filter((f) => f.kickoff > now && f.status !== 'Out').map((f) => total([...players, f]) - base));
    assert.ok(Math.abs((r[0]?.gain ?? 0) - best) < 1e-9);
    for (const x of r) {
      assert.ok(x.add.kickoff > now && x.add.status !== 'Out');
      if (!x.drop) continue;
      assert.ok(x.drop.id !== keep[0] && x.drop.kickoff > now);
      assert.ok(Math.abs(total([...players.filter((p) => p !== x.drop), x.add]) - base - x.gain) < 1e-9, 'the drop costs nothing this week');
    }
  }
});

test('Sunday pickup: nothing to do means an empty list, and a started free agent is no option', () => {
  const players = [P('a', 'QB', 20), P('b', 'RB', 10)], slots = ['QB', 'RB'];
  assert.deepEqual(pickups({ players, free: [P('x', 'RB', 9), P('y', 'QB', 3)], slots }), []);
  assert.deepEqual(pickups({ players, free: [P('x', 'RB', 19, { kickoff: -5 })], slots, now: 0 }), []);
  assert.equal(pickups({ players, free: [P('x', 'RB', 19)], slots })[0].drop.id, 'b');
});
