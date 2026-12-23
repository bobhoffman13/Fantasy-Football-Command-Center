// Weekly engine: who cannot play, the best legal line-up, which slot each starter sits in, and what to do if one is scratched.
// Plain ES module, no dependencies outside this lab, runs in a browser and in Node.
//
// Player: { id, name, pos | positions, proj, status, practice, inactive, kickoff, list }
//   proj     points if he plays (null = no projection)      status    Sleeper's injury_status, or the official report
//   kickoff  start of his game in ms, null = no game (bye)   practice  'Full' | 'Limited' | 'DNP', last day of the week, if known
//   inactive true once the club has scratched him (90 minutes before kickoff)      news 'friday' (default) | 'sunday': see PLAYS
//   list     'reserve' | 'taxi' when he is not on the active roster (Sleeper does not let those start)
import { SLOT_ELIGIBILITY } from '../shared/js/league.mjs';
import { optimalLineup } from '../shared/js/lineup.mjs';
export { winProbability, maxWin, spreadOf, withPlayProbability } from './winprob.mjs';

const MIN = 60000;
export const NOTICE = 90 * MIN;                 // inactives are published 90 minutes before kickoff
const NEVER = new Set(['out', 'ir', 'pup', 'sus', 'na', 'cov', 'dnr', 'inactive', 'injured reserve', 'suspended']);
// Chance to play for a player worth starting (REAL, shared/params/weekly_dist.json availability.pPlay and pPlaySundayMorning).
// friday: judged on the final report. sunday: experts still rank him as a starter on Sunday morning.
export const PLAYS = {
  friday: { Full: 0.94, Limited: 0.76, DNP: 0.53, '': 0.75, healthy: 0.993 },
  sunday: { Full: 0.96, Limited: 0.84, DNP: 0.71, '': 0.84, healthy: 0.998 },
};

/** Can he start now? { ok, reason, chance }. chance = probability that he plays, given today's news. */
export function availability(p, now = -Infinity) {
  const st = String(p.status || '').toLowerCase();
  if (p.list === 'taxi') return { ok: false, reason: 'taxi squad', chance: 0 };
  if (p.list === 'reserve') return { ok: false, reason: 'reserve list', chance: 0 };
  if (p.kickoff == null) return { ok: false, reason: 'no game this week', chance: 0 };
  if (p.inactive) return { ok: false, reason: 'inactive', chance: 0 };
  if (NEVER.has(st)) return { ok: false, reason: p.status, chance: 0 };
  if (st === 'doubtful') return { ok: false, reason: 'doubtful, 1 in 100 plays', chance: 0.01 };
  if (p.kickoff <= now) return { ok: false, reason: 'game has started', chance: 1 };
  if (st === 'questionable') return { ok: true, reason: 'questionable', chance: PLAYS[p.news || 'friday'][p.practice || ''] ?? 0.75 };
  return { ok: true, reason: '', chance: PLAYS[p.news || 'friday'].healthy };
}

const eats = (slot, p) => { const ok = SLOT_ELIGIBILITY[slot] || [slot]; return (p.positions || [p.pos]).some((x) => ok.includes(x)); };

/**
 * Best legal line-up from now on. current: array of player ids (or null) aligned with slots. Starters whose game has begun stay
 * where they are; everybody else may move. value(p): what a start is worth, default the projection.
 * Players without a projection are used only to fill a slot nobody else can fill.
 */
export function bestLineup({ players, slots, current = [], now = -Infinity, value = (p) => p.proj }) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const seat = slots.map((_, i) => { const p = byId.get(current[i]); return p && p.kickoff != null && p.kickoff <= now ? p : null; });
  const locked = new Set(seat.filter(Boolean).map((p) => p.id));
  const open = slots.map((s, i) => i).filter((i) => !seat[i]);
  const pool = players.filter((p) => !locked.has(p.id) && availability(p, now).ok);
  const best = optimalLineup(pool, open.map((i) => slots[i]), (p) => value(p) ?? -1e6, { atLeast: -Infinity });
  const starters = best.starters.map((s) => s.player).filter(Boolean);
  const seats = assignSlots(starters, open.map((i) => slots[i]), { bench: best.bench });
  open.forEach((i, k) => { seat[i] = seats[k]; });
  return { starters: slots.map((slot, i) => ({ slot, player: seat[i], locked: !!(seat[i] && locked.has(seat[i].id)) })),
    bench: players.filter((p) => !seat.includes(p)), empty: slots.filter((_, i) => !seat[i]),
    total: seat.reduce((t, p) => t + (p ? value(p) ?? 0 : 0), 0) };
}

/** Every different way to seat these starters (slots with the same name are interchangeable). */
export function seatings(starters, slots, limit = 20000) {
  const kinds = [...new Set(slots)], room = kinds.map((k) => slots.filter((s) => s === k).length), out = [];
  const spare = slots.length - starters.length, pick = [];
  const rec = (k) => {
    if (out.length >= limit) return;
    if (k === starters.length) { out.push(pick.slice()); return; }
    for (let s = 0; s < kinds.length; s++) if (room[s] && eats(kinds[s], starters[k])) { room[s]--; pick.push(kinds[s]); rec(k + 1); pick.pop(); room[s]++; }
  };
  if (spare >= 0) rec(0);
  return out;
}

/** Points saved if starter k alone is scratched NOTICE before kickoff, for a given seating (array of slot names). */
export function rescue(k, seating, starters, slots, bench) {
  const t = starters[k].kickoff - NOTICE, free = starters.map((p, i) => i !== k && p.kickoff > t);
  const openSlots = seating.filter((_, i) => i === k || free[i]);
  const spare = slots.slice();                  // seats nobody uses stay open as well
  for (const s of seating) spare.splice(spare.indexOf(s), 1);
  const pool = [...starters.filter((_, i) => free[i]), ...bench.filter((p) => p.kickoff > t && p.proj != null && availability(p).ok)];
  return optimalLineup(pool, [...openSlots, ...spare], (p) => p.proj).total - starters.reduce((s, p, i) => s + (free[i] ? p.proj ?? 0 : 0), 0);
}

/**
 * Seats the chosen starters so that the most points can be rescued when one of them is scratched: in practice the latest kickoff
 * goes to the most flexible slot. Same points on the field, so it never costs anything. Returns players aligned with slots.
 */
export function assignSlots(starters, slots, { bench = [] } = {}) {
  const late = starters.map((p) => p.kickoff ?? 0), width = (s) => (SLOT_ELIGIBILITY[s] || [s]).length;
  let best = null, bs = -Infinity;
  const real = starters.filter((p) => p.kickoff != null).length === starters.length;
  const t0 = Math.min(...late), memo = new Map();
  for (const seating of seatings(starters, slots)) {
    let s = 0;
    if (real) for (let k = 0; k < starters.length; k++) {
      if (late[k] - NOTICE < t0) continue;      // nobody is locked yet when his status is known: every seating is equal
      const t = late[k] - NOTICE, key = k + '|' + seating.filter((_, i) => i === k || late[i] > t).sort().join();
      if (!memo.has(key)) memo.set(key, rescue(k, seating, starters, slots, bench));
      s += (1 - availability(starters[k]).chance) * memo.get(key);
    }
    for (let k = 0; k < starters.length; k++) s += 1e-9 * width(seating[k]) * (late[k] - t0) / MIN;    // tie: later kickoff, wider slot
    if (s > bs) { bs = s; best = seating; }
  }
  const left = starters.map((p, i) => [p, best ? best[i] : null]);
  return slots.map((slot) => { const i = left.findIndex((x) => x[1] === slot); return i < 0 ? null : left.splice(i, 1)[0][0]; });
}

/** Differences between the line-up set now and the best one, each with a reason. No cross-pairing: gain is for the whole change. */
export function changes({ players, slots, current, now = -Infinity, value }) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const best = bestLineup({ players, slots, current, now, ...(value ? { value } : {}) }), v = value || ((p) => p.proj);
  const ids = new Set(best.starters.map((s) => s.player?.id)), had = new Set(current);
  const worth = (p) => (p && (availability(p, now).ok || p.kickoff <= now) && !p.inactive ? v(p) ?? 0 : 0);
  return { best, start: best.starters.filter((s) => s.player && !had.has(s.player.id)).map((s) => s.player),
    sit: current.map((id) => byId.get(id)).filter((p) => p && !ids.has(p.id)).map((p) => ({ player: p, why: availability(p, now).reason || 'better option' })),
    gain: best.total - current.reduce((t, id) => t + worth(byId.get(id)), 0),
    mustFix: current.map((id, i) => ({ slot: slots[i], player: byId.get(id) || null })).filter((x) => !x.player || (!availability(x.player, now).ok && x.player.kickoff > now) || x.player.kickoff == null) };
}

/** What to do if a starter is scratched, prepared in advance: one line per starter at risk, with the time to look. */
export function scratchPlan({ players, slots, current, minRisk = 0.02 }) {
  const byId = new Map(players.map((p) => [p.id, p]));
  return current.map((id) => byId.get(id)).filter((p) => p && p.kickoff != null && 1 - availability(p).chance >= minRisk).map((p) => {
    const at = p.kickoff - NOTICE, world = players.map((q) => (q.id === p.id ? { ...q, inactive: true } : q));
    const c = changes({ players: world, slots, current, now: at });
    return { player: p, chance: availability(p).chance, look: at, start: c.start, points: c.gain };
  }).sort((a, b) => a.look - b.look);
}

/** The weekly job that pays most (REPORT.md): free players who would START for you this week, best first, each with the player to drop.
 *  seasonValue(p) = worth for the rest of the season, best measured above a usual starter of his position; keep = ids never to drop (dynasty stashes). */
export function pickups({ players, free, slots, current = [], now = -Infinity, value = (p) => p.proj, seasonValue = value, keep = [], limit = 3 }) {
  const args = { slots, current, now, value }, base = bestLineup({ players, ...args }), safe = new Set(keep), group = new Map(), out = [];
  for (const f of free.filter((p) => availability(p, now).ok && value(p) > 0).sort((a, b) => value(b) - value(a))) {   // the best few of each position are enough
    const k = [].concat(f.positions || f.pos).join(), n = group.get(k) || 0;
    if (n >= limit) continue;
    group.set(k, n + 1);
    const next = bestLineup({ players: [...players, f], ...args }), gain = next.total - base.total;
    if (!(gain > 1e-9)) continue;
    const ids = new Set(next.starters.map((s) => s.player?.id)), locked = (p) => p.kickoff != null && p.kickoff <= now;
    const drop = players.filter((p) => !ids.has(p.id) && !safe.has(p.id) && p.list !== 'reserve' && p.list !== 'taxi' && !locked(p)).sort((a, b) => (seasonValue(a) ?? 0) - (seasonValue(b) ?? 0))[0] || null;
    out.push({ add: f, drop, gain, benched: base.starters.map((s) => s.player).filter((p) => p && !ids.has(p.id)) });
  }
  return out.sort((a, b) => b.gain - a.gain).slice(0, limit);
}
