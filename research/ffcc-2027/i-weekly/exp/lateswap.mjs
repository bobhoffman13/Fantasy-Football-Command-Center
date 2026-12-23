// REAL weeks: what are late swaps, the slot trick and caution with questionable players worth?   node exp/lateswap.mjs deal_sf | deal_1qb
import { bestLineup, assignSlots, seatings, rescue, availability, NOTICE, PLAYS } from '../weekly.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { read, players, ratioCi, save } from './lib.mjs';

const name = process.argv[2] || 'deal_sf', D = read(name), slots = D.slots, t0 = Date.now();
const pts = (seat) => seat.reduce((a, p) => a + (p ? p.pts : 0), 0), ids = (seat) => seat.map((p) => (p ? p.id : null));
/** Looks 90 minutes before every kickoff of the week and replaces what is known to be out by then. */
function look(team, seat, value, only) {
  let cur = ids(seat), swaps = 0;
  for (const k of [...new Set(team.map((p) => p.kickoff))].sort((a, b) => a - b)) {
    if (only !== undefined && k !== only) continue;
    const now = k - NOTICE, world = team.map((p) => (p.out && p.kickoff <= k ? { ...p, inactive: true } : p));
    if (!cur.some((id) => id != null && world.find((p) => p.id === id).inactive && world.find((p) => p.id === id).kickoff > now)) continue;
    const b = bestLineup({ players: world, slots, current: cur, now, value });
    const next = ids(b.starters.map((s) => s.player)); swaps += next.filter((x) => x != null && !cur.includes(x)).length; cur = next;
  }
  const by = new Map(team.map((p) => [p.id, p]));
  return { pts: pts(cur.map((id) => by.get(id))), swaps, cur };
}
const seat = (starters, seating) => { const left = starters.map((p, i) => [p, seating[i]]); return slots.map((s) => { const i = left.findIndex((x) => x[1] === s); return i < 0 ? null : left.splice(i, 1)[0][0]; }); };
const chance = (p) => availability(p).chance;
const KEYS = ['early', 'plain', 'worst', 'random', 'best', 'known', 'never', 'timesChance', 'withFallback', 'neverNoLook', 'timesChanceNoLook'];
const W = [], ev = { teamWeeks: 0, starts: 0, out: 0, outMain: 0, outLate: 0, outLateFilledPlain: 0, outLateFilledBest: 0, qStarts: 0, qOut: 0, slotsMatter: 0, slotsMatterPts: 0, noReplacement: 0, lateLost: 0, qBench: 0, qLate: 0, qLateNoCover: 0, qLateOut: 0 };
for (const w of D.weeks) {
  if (w.season === 2020) continue;              // no Sunday-morning snapshot
  const P = players(w), sum = Object.fromEntries(KEYS.map((k) => [k, 0]));
  let n = 0;
  for (const t of w.teams) {
    const team = t.map((i) => P[i]); if (team.length < slots.length) continue;
    n++; ev.teamWeeks++;
    const opt = optimalLineup(team, slots, (p) => p.proj), S = opt.starters.map((s) => s.player), st = S.filter(Boolean), base = pts(S);
    ev.starts += st.length; ev.qStarts += st.filter((p) => p.status).length;
    const outs = st.filter((p) => p.out);
    ev.out += outs.length; ev.outMain += outs.filter((p) => p.kickoff <= 0).length; ev.outLate += outs.filter((p) => p.kickoff > 0).length; ev.qOut += outs.filter((p) => p.status).length;
    for (const p of st) if (p.status && p.kickoff > 0) { ev.qLate++; if (p.out) ev.qLateOut++; if (!opt.bench.some((q) => q.kickoff >= p.kickoff - NOTICE && (p.pos === 'QB' || q.pos !== 'QB'))) ev.qLateNoCover++; }
    if (outs.length) {
      sum.early += look(team, S, undefined, 0).pts - base;
      const plain = look(team, S), smart = look(team, assignSlots(st, slots, { bench: opt.bench }));
      const all = seatings(st, slots), risk = (z) => st.reduce((a, p, k) => a + (1 - chance(p)) * rescue(k, z, st, slots, opt.bench), 0);
      let bad = all[0], br = Infinity, avg = 0, m = 0;
      if (outs.some((p) => p.kickoff > 0)) { for (const z of all) { const r = risk(z); if (r < br) { br = r; bad = z; } } for (let i = 0; i < all.length; i += Math.ceil(all.length / 24)) { avg += look(team, seat(st, all[i])).pts; m++; } } else { avg = plain.pts; m = 1; }
      sum.plain += plain.pts - base; sum.best += smart.pts - base; sum.worst += (outs.some((p) => p.kickoff > 0) ? look(team, seat(st, bad)).pts : plain.pts) - base; sum.random += avg / m - base;
      if (Math.abs(smart.pts - plain.pts) > 1e-9) { ev.slotsMatter++; ev.slotsMatterPts += smart.pts - plain.pts; }
      const late = outs.filter((p) => p.kickoff > 0); const holes = (c) => c.filter((x) => x == null).length - S.filter((x) => !x).length;   // slots left empty because nobody could still play
      ev.outLateFilledPlain += late.length - Math.min(late.length, holes(plain.cur)); ev.outLateFilledBest += late.length - Math.min(late.length, holes(smart.cur));
      sum.known += optimalLineup(team.filter((p) => !p.out), slots, (p) => p.proj).starters.reduce((a, s) => a + (s.player ? s.player.pts : 0), 0) - base;
    }
    if (team.some((p) => p.status)) {           // caution policies differ only when somebody is questionable
      const run = (value, again) => { const o = optimalLineup(team, slots, value); return again ? look(team, assignSlots(o.starters.map((s) => s.player).filter(Boolean), slots, { bench: o.bench })).pts : pts(o.starters.map((s) => s.player)); };
      const never = (p) => (p.status ? p.proj - 1000 : p.proj), times = (p) => p.proj * chance(p);
      const fall = (p) => { if (!p.status) return p.proj; const r = opt.bench.filter((q) => q !== p && !q.status && q.kickoff > p.kickoff - NOTICE && (p.pos === 'QB' ? q.pos === 'QB' || slots.includes('SUPER_FLEX') : q.pos !== 'QB')).reduce((a, q) => Math.max(a, q.proj), 0); return chance(p) * p.proj + (1 - chance(p)) * Math.min(r, p.proj); };
      const smart = outs.length ? look(team, assignSlots(st, slots, { bench: opt.bench })).pts : base;
      sum.never += run(never, true) - smart; sum.timesChance += run(times, true) - smart; sum.withFallback += run(fall, true) - smart;
      sum.neverNoLook += run(never, false) - base; sum.timesChanceNoLook += run(times, false) - base;
    }
  }
  W.push({ season: w.season, week: w.week, n, sum });
}
const ci = (k, minus) => ratioCi(W.map((x) => ({ season: x.season, week: x.week, n: x.n, s: x.sum[k] - (minus ? x.sum[minus] : 0) })));
const R = { lookBeforeEarlyGames: ci('early'), lookBeforeEveryWindow: ci('plain'), everyWindowBestSlots: ci('best'), slotsBestMinusPlain: ci('best', 'plain'), slotsBestMinusRandom: ci('best', 'random'), slotsBestMinusWorst: ci('best', 'worst'), allAbsencesKnown: ci('known'),
  questionable: { neverStartThem: ci('never'), projectionTimesChance: ci('timesChance'), chanceAndFallback: ci('withFallback'), neverStartThemIfYouNeverLookAgain: ci('neverNoLook'), timesChanceIfYouNeverLookAgain: ci('timesChanceNoLook') } };
const per14 = 14 / ev.teamWeeks;
save(`lateswap_${name}`, { _meta: { label: 'REAL players, kickoffs, inactives and points; SYNTHETIC rosters dealt from dated consensus', baseline: 'Sunday-morning expert order, never touched again', units: 'points per team and week', seasons: '2021 to 2026 week 15', questionableBaseline: 'start by projection, look before every window; the two "never look again" rows: same without looking', chance: PLAYS.sunday }, points: R,
  per14Weeks: { startersOut: ev.out * per14, ofThemQuestionable: ev.qOut / ev.out, inLateGames: ev.outLate * per14, lateZeroRescuedPlainSlots: ev.outLateFilledPlain * per14, lateZeroRescuedBestSlots: ev.outLateFilledBest * per14, weeksWhereSlotsChangedTheScore: ev.slotsMatter * per14, pointsThen: ev.slotsMatterPts / Math.max(1, ev.slotsMatter),
    questionableStarts: ev.qStarts * per14, questionableLateStarts: ev.qLate * per14, lateQuestionableWithoutCover: ev.qLateNoCover / ev.qLate, lateQuestionableWhoSat: ev.qLateOut / ev.qLate }, teamWeeks: ev.teamWeeks });
const f = (c) => `${c.mean.toFixed(3)} [${c.lo.toFixed(3)}, ${c.hi.toFixed(3)}] ${c.positiveSeasons}/${c.seasons}`;
console.log(name, ev.teamWeeks, ((Date.now() - t0) / 1000).toFixed(0) + 's', JSON.stringify(Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, +(v * per14).toFixed(3)]))));
for (const [k, v] of Object.entries(R)) if (v.mean != null) console.log(' ', k.padEnd(26), f(v)); else for (const [a, b] of Object.entries(v)) console.log('   ', a.padEnd(36), f(b));
