// Hard scenarios: an offer that looks best at market prices but is not the best decision for the team that receives it.
// The OFFER is built here by a rule (who sends what, so that it is worth clearly more on the price list than what the owner sends). The ANSWER is never written
// here: it comes from the engine (analysis.evaluateOffer -> prototypes/trade answer.mjs). If the engine disagrees with the lesson we intended, the screen shows what it
// said and says so (`agrees: false`); nothing is bent to fit.
import * as desk from '../trade/d-trades/desk.mjs';
import { evaluateOffer, lineupOf, nameOf, playerName, teamView } from './analysis.mjs';
import { openLeague } from './invented.mjs';

const sum = (l, f = (x) => x) => l.reduce((s, x) => s + f(x), 0);
const price = (ctx, a) => ctx.D.worth(a).price;
const startersOf = (ctx, id = ctx.me) => lineupOf(ctx, id).starters.filter((s) => s.id).map((s) => s.id);
const picksOf = (ctx, id) => ctx.D.team.get(id).picks ?? [];

// Choose assets of `pool` (best price first) until their total is at least `target`, at most `most` pieces; the smallest set that gets there.
function reach(ctx, pool, target, most = 4) {
  const sorted = [...pool].sort((a, b) => price(ctx, b) - price(ctx, a)), top = sorted.slice(0, 14), v = (l) => sum(l, (x) => price(ctx, x)), best = [];
  // fewest pieces first, and among them the total closest above the target (not the dearest piece that happens to be enough)
  const walk = (start, chosen, size) => { if (chosen.length === size) { const t = v(chosen); if (t >= target && t <= target * 1.25) best.push(chosen); return; } for (let i = start; i < top.length; i++) walk(i + 1, [...chosen, top[i]], size); };
  for (let size = 1; size <= Math.min(most, 3); size++) { walk(0, [], size); if (best.length) return best.sort((a, b) => v(a) - v(b))[0]; }
  const chosen = []; for (const a of sorted) { if (chosen.length >= most) break; chosen.push(a); if (v(chosen) >= target) break; }
  return v(chosen) >= target ? chosen : null;
}
// Every distinct package of `pool` that reaches base * factor (several factors, and without the dearest one or two pieces), so a sender check has something to choose from.
function packages(ctx, pool, base, { factors = [1.3, 1.2, 1.1], most = 4, skips = 3 } = {}) {
  const out = [], seen = new Set(), ranked = [...pool].sort((a, b) => price(ctx, b) - price(ctx, a));
  for (const f of factors) for (let k = 0; k < skips; k++) { const c = reach(ctx, ranked.slice(k), base * f, most); if (c) { const key = c.map(desk.keyOf).sort().join('+'); if (!seen.has(key)) { seen.add(key); out.push(c); } } }
  return out;
}
const usableOf = (team) => team.players.filter((id) => !(team.taxi ?? []).includes(id) && !(team.reserve ?? []).includes(id));
// A candidate offer is only an example if the team that SENDS it would plausibly do so (the engine's own plausibility, level 2 or more) and does not give away its last starting quarterback.
async function firstSender(ctx, candidates, { tries = 16, want = 8, prefer = () => true } = {}) {
  let n = 0, rejected = 0; const ok = [];
  for (const c of candidates) { if (!c || n >= tries || ok.length >= want) break; n++; const ev = await evaluateOffer(ctx, c, { deep: false }); if (ev.say !== 'impossible' && ev.sender.ok) ok.push({ offer: c, evaluation: ev }); else rejected++; }
  const pick = ok.find((x) => prefer(x.evaluation)) ?? ok[0] ?? null; // the first plausible offer the engine answers as the lesson says; if there is none, the first plausible one
  return { offer: pick?.offer ?? null, evaluation: pick ? await evaluateOffer(ctx, pick.offer) : null, tried: n, rejected, plausible: ok.length, matching: ok.filter((x) => prefer(x.evaluation)).length };
}
const others = (ctx) => ctx.D.L.teams.filter((t) => t.rosterId !== ctx.me);

export const SCENARIOS = [
  {
    id: 'picks-for-starter', league: 'sf-tep', me: 1, title: 'A contender is offered more value in picks, but loses a starter',
    setup: 'You are the strong contender. A team that holds many draft picks offers several of them for one of your best starters. On the price list the picks add up to clearly more than the player.',
    lesson: 'Picks do not score points. A contender that sells a starter for picks pays for the future with this season.',
    intended: ['no', 'change', 'ask'],
    *candidates(ctx) {
      const mine = startersOf(ctx).map((id) => ctx.D.who(id)).filter((p) => p && ['RB', 'WR'].includes(p.pos)).sort((a, b) => price(ctx, b.id) - price(ctx, a.id)); // the best RB or WR you start that the picks can pay for
      const teams = [...others(ctx)].filter((t) => (t.picks?.length ?? 0) >= 2).sort((a, b) => (b.picks?.length ?? 0) - (a.picks?.length ?? 0));
      for (const t of teams) for (const p of mine) for (const c of packages(ctx, picksOf(ctx, t.rosterId), price(ctx, p.id), { factors: [1.2, 1.1, 1.05], most: 3 })) yield { partner: t.rosterId, give: [p.id], get: c.map(desk.keyOf) };
    },
  },
  {
    id: 'old-star-for-rebuilder', league: 'sf-tep', me: 5, title: 'A rebuilding team is offered an old star at a market discount',
    setup: 'You are rebuilding. A team offers one of its oldest big names for far less than the price list says he costs. On paper it is a bargain.',
    lesson: 'A market discount alone is not a bargain: an old star keeps losing value every year, and a rebuilder gets no use from the points now.',
    intended: ['no', 'change'],
    *candidates(ctx) {
      const stars = others(ctx).flatMap((t) => usableOf(t).map((id) => ({ t, id, p: ctx.D.who(id) }))).filter((x) => x.p && (x.p.age ?? 0) >= 29 && ['WR', 'RB', 'TE'].includes(x.p.pos) && price(ctx, x.id) >= 2500).sort((a, b) => price(ctx, b.id) - price(ctx, a.id));
      const mine = ctx.D.team.get(ctx.me), young = mine.players.filter((id) => (ctx.D.who(id)?.age ?? 99) <= 24 && !mine.taxi.includes(id) && !mine.reserve.includes(id));
      for (const x of stars) for (const give of packages(ctx, [...picksOf(ctx, ctx.me), ...young], price(ctx, x.id), { factors: [0.78, 0.85, 0.92], most: 4 })) yield { partner: x.t.rosterId, give: give.map(desk.keyOf), get: [x.id] };
    },
  },
  {
    id: 'qb-for-skill', league: 'sf-tep', me: 8, title: 'A superflex team is offered a package without a quarterback',
    setup: 'You have exactly one startable quarterback. A team that needs one offers skill players and picks for him. The pieces add up to about as much as he does, or more, on the price list.',
    lesson: 'In superflex the quarterback is the scarcest starter. Selling your only one leaves a hole the package cannot fill.',
    intended: ['no', 'change', 'impossible'],
    *candidates(ctx) {
      const qb = ctx.D.team.get(ctx.me).players.map((id) => ctx.D.who(id)).filter((p) => p.pos === 'QB').sort((a, b) => price(ctx, b.id) - price(ctx, a.id))[0];
      const needy = others(ctx).map((t) => ({ t, qbs: t.players.filter((id) => ctx.D.who(id)?.pos === 'QB').map((id) => price(ctx, id)).sort((a, b) => b - a) })).sort((a, b) => (ctx.D.profile(a.t.rosterId).mode === 'build') - (ctx.D.profile(b.t.rosterId).mode === 'build') || (a.qbs[0] ?? 0) - (b.qbs[0] ?? 0)).map((x) => x.t); // teams that are still trying to win first, then the weakest quarterback
      for (const t of needy) for (const give of packages(ctx, [...usableOf(t).filter((id) => ['RB', 'WR'].includes(ctx.D.who(id)?.pos)), ...picksOf(ctx, t.rosterId)], price(ctx, qb.id), { factors: [1.05, 0.9, 0.8, 0.7], most: 3 })) yield { partner: t.rosterId, give: [qb.id], get: give.map(desk.keyOf) };
    },
  },
  {
    id: 'te-edge-for-value', league: 'sf-tep', me: 9, title: 'A team with a tight-end advantage is offered more value for it',
    setup: 'You own the two best tight ends in a league that pays extra for the position. A team with a weak tight end offers players worth clearly more on the price list for your best one.',
    lesson: 'Intended lesson: a scarce positional edge is worth more to you than its price. The engine decides whether it agrees, and what it says is shown as it came.',
    intended: ['no', 'change', 'ask'],
    *candidates(ctx) {
      const te = ctx.D.team.get(ctx.me).players.map((id) => ctx.D.who(id)).filter((p) => p.pos === 'TE').sort((a, b) => price(ctx, b.id) - price(ctx, a.id))[0];
      const weakest = others(ctx).map((t) => ({ t, te: Math.max(0, ...t.players.filter((id) => ctx.D.who(id)?.pos === 'TE').map((id) => ctx.D.pointsOf(id, null))) })).sort((a, b) => a.te - b.te).map((x) => x.t); // teams with the weakest tight end first
      for (const t of weakest) for (const give of packages(ctx, usableOf(t).filter((id) => ctx.D.who(id)?.pos !== 'TE' && ctx.D.who(id)?.pos !== 'QB'), price(ctx, te.id), { factors: [1.3, 1.2, 1.1], most: 3 })) yield { partner: t.rosterId, give: [te.id], get: give.map(desk.keyOf) };
    },
  },
];

// Runs one scenario with the engine. Returns the offer, the engine's whole evaluation and whether it agrees with the lesson we intended.
// `precondition` says whether the fixture really is what the story claims (for the tight-end case: the owner's tight ends really are the league's best).
export async function runScenario(id, params, { sims } = {}) {
  const sc = SCENARIOS.find((s) => s.id === id); if (!sc) throw new Error(`Unknown scenario ${id}`);
  const ctx = openLeague(sc.league, { me: sc.me, params, ...(sims ? { sims } : {}) }), found = await firstSender(ctx, sc.candidates(ctx), { tries: 120, prefer: (ev) => sc.intended.includes(ev.say) });
  if (!found.offer) return { scenario: sc, ctx, built: false, tried: found.tried };
  const pick = found.offer, ev = found.evaluation, marketRatio = ev.say === 'impossible' ? null : ev.columns.accept.marketGet / Math.max(1, ev.columns.accept.marketGive);
  const te = teamView(ctx).positions.find((x) => x.pos === 'TE'), precondition = sc.id === 'te-edge-for-value' ? { ok: te.rank === 1, text: `Your tight ends rank ${te.rank} of ${te.of} in the league.` } : null;
  return { scenario: sc, ctx, built: true, offer: pick, evaluation: ev, marketRatio, highestMarket: marketRatio !== null && marketRatio > 1, agrees: sc.intended.includes(ev.say), precondition, tried: found.tried, rejected: found.rejected, plausible: found.plausible, matching: found.matching, names: { partner: nameOf(ctx, pick.partner), give: pick.give.map((k) => (k.includes('.') ? k : playerName(ctx, k))), get: pick.get.map((k) => (k.includes('.') ? k : playerName(ctx, k))) } };
}

// ---------------------------------------------------------------- an inbox for any team: offers other managers might send, built by rule, answered by the engine
// Five kinds, each built from the team's own situation. Every one is checked from the SENDER's side (plausibility 2 or more, never their last starting quarterback) and has to be
// within 0.7 to 1.4 times at market price, so an example is something a manager could really send. They are examples of what could arrive, not predictions.
const FAIR = [0.7, 1.4];
const pairs = (ctx, pool, base, [lo, hi]) => { const l = [...pool].sort((a, b) => price(ctx, b) - price(ctx, a)).slice(0, 14), out = []; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const v = price(ctx, l[i]) + price(ctx, l[j]); if (v >= base * lo && v <= base * hi) out.push([l[i], l[j]]); } return out.sort((x, y) => Math.abs(sum(x, (a) => price(ctx, a)) - base * 1.15) - Math.abs(sum(y, (a) => price(ctx, a)) - base * 1.15)); };
async function sender(ctx, cands, tries = 40) { // the first candidate whose sender is plausible, and whose price ratio is believable
  let n = 0;
  for (const c of cands) { if (n++ >= tries) break; const ev = await evaluateOffer(ctx, c, { deep: false }); if (ev.say === 'impossible' || !ev.sender.ok) continue; const r = ev.columns.accept.marketGet / Math.max(1, ev.columns.accept.marketGive); if (r >= FAIR[0] && r <= FAIR[1]) return { ...c, evaluation: await evaluateOffer(ctx, c) }; }
  return null;
}
export async function inboxOffers(ctx) {
  const { D, me } = ctx, t = D.team.get(me), others = D.L.teams.filter((x) => x.rosterId !== me), out = [], mine = startersOf(ctx);
  const starters = mine.map((id) => D.who(id)).filter(Boolean).sort((a, b) => price(ctx, b.id) - price(ctx, a.id));
  const add = (id, title, text, o) => { if (o && !out.some((x) => JSON.stringify([x.partner, x.give, x.get]) === JSON.stringify([o.partner, o.give, o.get]))) out.push({ id, title, text, ...o }); };
  const nm = (id) => nameOf(ctx, id), pn = (id) => playerName(ctx, id);
  // 1 picks for one of your starters, from the teams with the most picks
  const rich = [...others].sort((a, b) => (b.picks?.length ?? 0) - (a.picks?.length ?? 0)), cands1 = function* () { for (const p of starters.filter((x) => x.pos !== 'QB').slice(1, 4)) for (const r of rich) for (const c of packages(ctx, picksOf(ctx, r.rosterId), price(ctx, p.id), { factors: [1.2, 1.1, 1.0], most: 4 })) yield { partner: r.rosterId, give: [p.id], get: c.map(desk.keyOf) }; };
  const o1 = await sender(ctx, cands1()); if (o1) add('picks-for-player', 'Picks for one of your starters', `${nm(o1.partner)} offers draft picks for ${pn(o1.give[0])}.`, o1);
  // 2 their starter for your picks: the position where you are weakest
  const weakPos = ['RB', 'WR', 'TE'].map((pos) => ({ pos, pts: sum(mine.map((id) => D.who(id)).filter((p) => p?.pos === pos), (p) => D.pointsOf(p.id, null)) / Math.max(1, mine.filter((id) => D.who(id)?.pos === pos).length) })).sort((a, b) => a.pts - b.pts)[0].pos;
  const sellers = others.flatMap((o) => usableOf(o).map((id) => ({ o, p: D.who(id) }))).filter((x) => x.p?.pos === weakPos && price(ctx, x.p.id) > 1200).sort((a, b) => price(ctx, b.p.id) - price(ctx, a.p.id)), cands2 = function* () { for (const x of sellers) for (const c of packages(ctx, picksOf(ctx, me), price(ctx, x.p.id), { factors: [1.0, 0.9], most: 4 })) yield { partner: x.o.rosterId, give: c.map(desk.keyOf), get: [x.p.id] }; };
  const o2 = await sender(ctx, cands2()); if (o2) add('player-for-picks', `A ${weakPos} for your picks`, `${nm(o2.partner)} would sell ${pn(o2.get[0])} for picks.`, o2);
  // 3 two for one: a bench player of yours for two of theirs (exactly two)
  const bench = t.players.filter((id) => !(t.taxi ?? []).includes(id) && !(t.reserve ?? []).includes(id) && !mine.includes(id)).map((id) => D.who(id)).filter((p) => price(ctx, p.id) > 300).sort((a, b) => price(ctx, b.id) - price(ctx, a.id));
  const cands3 = function* () { for (const b of bench.slice(0, 3)) for (const o of others) for (const pr of pairs(ctx, usableOf(o), price(ctx, b.id), [1.0, 1.4])) yield { partner: o.rosterId, give: [b.id], get: pr.map(desk.keyOf) }; };
  const o3 = await sender(ctx, cands3()); if (o3) add('two-for-one', 'Two players for your bench player', `${nm(o3.partner)} offers ${pn(o3.get[0])} and ${pn(o3.get[1])} for ${pn(o3.give[0])}, who does not start for you.`, o3);
  // 4 an older star for your young starter, about even on the price list
  const youngs = starters.filter((p) => (p.age ?? 99) <= 25 && p.pos !== 'QB'), cands4 = function* () { for (const y of youngs) for (const x of others.flatMap((o) => usableOf(o).map((id) => ({ o, p: D.who(id) }))).filter((x) => (x.p?.age ?? 0) >= 28.5 && x.p.pos === y.pos && Math.abs(price(ctx, x.p.id) - price(ctx, y.id)) <= 0.35 * price(ctx, y.id)).sort((a, b) => price(ctx, b.p.id) - price(ctx, a.p.id))) yield { partner: x.o.rosterId, give: [y.id], get: [x.p.id] }; };
  const o4 = await sender(ctx, cands4()); if (o4) add('old-for-young', 'An older star for a young starter', `${nm(o4.partner)} offers ${pn(o4.get[0])} (${Math.floor(D.who(o4.get[0]).age)}) for ${pn(o4.give[0])} (${Math.floor(D.who(o4.give[0]).age)}).`, o4);
  // 5 a low offer: picks a little under the price list for one of your good starters, from the teams nearest to you in strength
  const near = [...others].sort((a, b) => Math.abs(a.strength - t.strength) - Math.abs(b.strength - t.strength)), cands5 = function* () { for (const p of starters.filter((x) => x.pos !== 'QB').slice(2, 5)) for (const nr of near) for (const c of packages(ctx, picksOf(ctx, nr.rosterId).filter((q) => q.round <= 2), price(ctx, p.id), { factors: [0.85, 0.8], most: 4 })) yield { partner: nr.rosterId, give: [p.id], get: c.map(desk.keyOf) }; };
  const o5 = await sender(ctx, cands5()); if (o5) add('lowball', 'A low offer for a good starter', `${nm(o5.partner)} offers picks, a little under the price list, for ${pn(o5.give[0])}.`, o5);
  return out;
}
// A search for one offer the engine would answer with a counteroffer ('ask' or 'change'): one of your starters for one of their best players, at similar prices.
// Most offers get a plain take or no; counters are rare. The sender must be plausible and the price within 0.8 to 1.25 times, so it is not a lopsided offer in disguise.
export async function counterExample(ctx) {
  const { D, me } = ctx, mine = lineupOf(ctx, me).starters.map((s) => s.id).filter(Boolean);
  for (const t of D.L.teams) {
    if (t.rosterId === me) continue;
    const theirs = usableOf(t).sort((a, b) => price(ctx, b) - price(ctx, a)).slice(0, 6);
    for (const g of mine) for (const h of theirs) {
      const pg = price(ctx, g), ph = price(ctx, h); if ((D.who(g).pos === 'QB') !== (D.who(h).pos === 'QB') || ph > pg * 1.25 || ph < pg * 0.8) continue;
      const ev = await evaluateOffer(ctx, { partner: t.rosterId, give: [g], get: [h] }, { deep: false });
      if ((ev.say === 'ask' || ev.say === 'change') && ev.sender.ok) return { id: 'counter-example', title: 'An offer the engine would counter', text: `${t.name} offers ${D.who(h).name} for ${D.who(g).name}.`, partner: t.rosterId, give: [g], get: [h], evaluation: await evaluateOffer(ctx, { partner: t.rosterId, give: [g], get: [h] }) };
    }
  }
  return null;
}
export async function runInbox(ctx) {
  const res = await inboxOffers(ctx);
  if (!res.some((r) => r.evaluation.say === 'ask' || r.evaluation.say === 'change')) { const c = await counterExample(ctx); if (c) res.push(c); }
  return res;
}
