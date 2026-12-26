// Hard scenarios: an offer that looks best at market prices but is not the best decision for the team that receives it.
// The OFFER is built here by a rule (who sends what, so that it is worth clearly more on the price list than what the owner sends). The ANSWER is never written
// here: it comes from the engine (analysis.evaluateOffer -> prototypes/trade answer.mjs). If the engine disagrees with the lesson we intended, the screen shows what it
// said and says so (`agrees: false`); nothing is bent to fit.
import * as desk from '../trade/d-trades/desk.mjs';
import { openLeague, evaluateOffer, lineupOf, nameOf, playerName } from './analysis.mjs';

const sum = (l, f = (x) => x) => l.reduce((s, x) => s + f(x), 0);
const price = (ctx, a) => ctx.D.worth(a).price;
const startersOf = (ctx, id = ctx.me) => lineupOf(ctx, id).starters.filter((s) => s.id).map((s) => s.id);
const picksOf = (ctx, id) => ctx.D.team.get(id).picks ?? [];

// The same, trying a smaller surplus when the pool cannot reach the first one: the offer must still be worth clearly more than `base` (at least 10%) on the price list.
function reachMore(ctx, pool, base, { factors = [1.3, 1.2, 1.1], most = 4 } = {}) { for (const f of factors) { const c = reach(ctx, pool, base * f, most); if (c) return c; } return null; }

// Choose assets of `pool` (best price first) until their total is at least `target`, at most `most` pieces; the smallest set that gets there.
function reach(ctx, pool, target, most = 4) {
  const sorted = [...pool].sort((a, b) => price(ctx, b) - price(ctx, a)), chosen = [];
  for (const a of sorted) { if (chosen.length >= most) break; chosen.push(a); if (sum(chosen, (x) => price(ctx, x)) >= target) break; }
  return sum(chosen, (x) => price(ctx, x)) >= target ? chosen : null;
}

export const SCENARIOS = [
  {
    id: 'picks-for-starter', league: 'sf-tep', me: 1, title: 'A contender is offered more value in picks, but loses a starter',
    setup: 'You are the strong contender. The team that holds the most draft picks offers several of them for one of your best starters. On the price list the picks add up to clearly more than the player.',
    lesson: 'Picks do not score points. A contender that sells a starter for picks pays for the future with this season.',
    intended: ['no', 'change', 'ask'],
    build(ctx) {
      const partner = [...ctx.D.L.teams].sort((a, b) => (b.picks?.length ?? 0) - (a.picks?.length ?? 0)).find((t) => t.rosterId !== ctx.me).rosterId;
      const mine = startersOf(ctx).map((id) => ctx.D.who(id)).filter((p) => p && ['RB', 'WR'].includes(p.pos)).sort((a, b) => price(ctx, b.id) - price(ctx, a.id)); // the best RB or WR you start that the picks can pay for
      for (const p of mine) { const picks = reachMore(ctx, picksOf(ctx, partner), price(ctx, p.id), { most: 5 }); if (picks) return { partner, give: [p.id], get: picks.map(desk.keyOf) }; }
      return null;
    },
  },
  {
    id: 'old-star-for-rebuilder', league: 'sf-tep', me: 5, title: 'A rebuilding team is offered an old star at a market discount',
    setup: 'You are rebuilding. A team offers its oldest big name for far less than the price list says he costs. On paper it is a bargain.',
    lesson: 'A market discount alone is not a bargain: an old star keeps losing value every year, and a rebuilder gets no use from the points now.',
    intended: ['no', 'change'],
    build(ctx) {
      let best = null;
      for (const t of ctx.D.L.teams) { if (t.rosterId === ctx.me) continue; for (const id of t.players) { const p = ctx.D.who(id); if (p && (p.age ?? 0) >= 29 && ['WR', 'RB', 'TE'].includes(p.pos) && price(ctx, id) >= 2500 && (!best || price(ctx, id) > best.price)) best = { partner: t.rosterId, id, price: price(ctx, id) }; } }
      if (!best) return null;
      const t = ctx.D.team.get(ctx.me), young = t.players.filter((id) => (ctx.D.who(id)?.age ?? 99) <= 24 && !t.taxi.includes(id) && !t.reserve.includes(id)), give = reach(ctx, [...picksOf(ctx, ctx.me), ...young], best.price * 0.55, 4);
      return give ? { partner: best.partner, give: give.map(desk.keyOf), get: [best.id] } : null;
    },
  },
  {
    id: 'qb-for-skill', league: 'sf-tep', me: 8, title: 'A superflex team is offered a package without a quarterback',
    setup: 'You have exactly one startable quarterback. A team that needs one offers two good skill players for him. The package is worth much more on the price list.',
    lesson: 'In superflex the quarterback is the scarcest starter. Selling your only one leaves a hole the package cannot fill.',
    intended: ['no', 'change', 'impossible'],
    build(ctx) {
      const qb = ctx.D.team.get(ctx.me).players.map((id) => ctx.D.who(id)).filter((p) => p.pos === 'QB').sort((a, b) => price(ctx, b.id) - price(ctx, a.id))[0];
      const need = [...ctx.D.L.teams].filter((t) => t.rosterId !== ctx.me).map((t) => ({ t, qbs: t.players.filter((id) => ctx.D.who(id)?.pos === 'QB').map((id) => price(ctx, id)).sort((a, b) => b - a) })).sort((a, b) => (a.qbs[0] ?? 0) - (b.qbs[0] ?? 0))[0].t;
      const skill = need.players.filter((id) => ['RB', 'WR'].includes(ctx.D.who(id)?.pos) && !(need.taxi ?? []).includes(id) && !(need.reserve ?? []).includes(id)), give = reachMore(ctx, skill, price(ctx, qb.id), { factors: [1.35, 1.2, 1.1], most: 3 });
      return give ? { partner: need.rosterId, give: [qb.id], get: give.map(desk.keyOf) } : null;
    },
  },
  {
    id: 'te-edge-for-value', league: 'sf-tep', me: 9, title: 'A team with a tight-end advantage is offered more value for it',
    setup: 'You own the two best tight ends in a league that pays extra for the position. A team with a weak tight end offers players worth clearly more on the price list for your best one.',
    lesson: 'Intended lesson: a scarce positional edge is worth more to you than its price. The engine decides whether it agrees, and what it says is shown as it came.',
    intended: ['no', 'change', 'ask'],
    build(ctx) {
      const te = ctx.D.team.get(ctx.me).players.map((id) => ctx.D.who(id)).filter((p) => p.pos === 'TE').sort((a, b) => price(ctx, b.id) - price(ctx, a.id))[0];
      const weakest = [...ctx.D.L.teams].filter((t) => t.rosterId !== ctx.me).map((t) => ({ t, te: Math.max(0, ...t.players.filter((id) => ctx.D.who(id)?.pos === 'TE').map((id) => ctx.D.pointsOf(id, null))) })).sort((a, b) => a.te - b.te).map((x) => x.t); // teams with the weakest tight end first
      for (const weak of weakest) {
        const give = reachMore(ctx, weak.players.filter((id) => !(weak.taxi ?? []).includes(id) && !(weak.reserve ?? []).includes(id) && ctx.D.who(id)?.pos !== 'TE'), price(ctx, te.id), { factors: [1.3, 1.2, 1.1], most: 3 });
        if (give) return { partner: weak.rosterId, give: [te.id], get: give.map(desk.keyOf) };
      }
      return null;
    },
  },
];

// Runs one scenario with the engine. Returns the offer, the engine's whole evaluation and whether it agrees with the lesson we intended.
export async function runScenario(id, params, { sims } = {}) {
  const sc = SCENARIOS.find((s) => s.id === id); if (!sc) throw new Error(`Unknown scenario ${id}`);
  const ctx = openLeague(sc.league, { me: sc.me, params, ...(sims ? { sims } : {}) }), pick = sc.build(ctx);
  if (!pick) return { scenario: sc, ctx, built: false };
  const ev = await evaluateOffer(ctx, pick), marketRatio = ev.say === 'impossible' ? null : ev.columns.accept.marketGet / Math.max(1, ev.columns.accept.marketGive);
  return { scenario: sc, ctx, built: true, offer: pick, evaluation: ev, marketRatio, highestMarket: marketRatio !== null && marketRatio > 1, agrees: sc.intended.includes(ev.say), names: { partner: nameOf(ctx, pick.partner), give: pick.give.map((k) => (k.includes('.') ? k : playerName(ctx, k))), get: pick.get.map((k) => (k.includes('.') ? k : playerName(ctx, k))) } };
}

// ---------------------------------------------------------------- an inbox for any team: offers other managers might send, built by rule, answered by the engine
// Four kinds, each built from the team's own situation (strongest and weakest position, spare players, picks). They are examples of what could arrive, not predictions.
export function inboxOffers(ctx) {
  const { D, me } = ctx, t = D.team.get(me), others = D.L.teams.filter((x) => x.rosterId !== me), out = [];
  const usable = (team, id) => !(team.taxi ?? []).includes(id) && !(team.reserve ?? []).includes(id);
  const starters = startersOf(ctx).map((id) => D.who(id)).filter(Boolean).sort((a, b) => price(ctx, b.id) - price(ctx, a.id));
  const add = (id, title, text, o) => { if (o && !out.some((x) => JSON.stringify([x.partner, x.give, x.get]) === JSON.stringify([o.partner, o.give, o.get]))) out.push({ id, title, text, ...o }); };
  // 1 picks for your second-best starter, from the team with the most picks
  const rich = [...others].sort((a, b) => (b.picks?.length ?? 0) - (a.picks?.length ?? 0))[0], second = starters.filter((p) => p.pos !== 'QB')[1] ?? starters[1];
  if (rich && second) { const c = reachMore(ctx, picksOf(ctx, rich.rosterId), price(ctx, second.id), { factors: [1.2, 1.1, 1.0], most: 4 }); add('picks-for-player', 'Picks for one of your starters', `${rich.name} offers draft picks for ${second.name}.`, c && { partner: rich.rosterId, give: [second.id], get: c.map(desk.keyOf) }); }
  // 2 their starter for your picks: the position where you are weakest
  const weakPos = ['RB', 'WR', 'TE'].map((pos) => ({ pos, pts: sum(startersOf(ctx).map((id) => D.who(id)).filter((p) => p?.pos === pos), (p) => D.pointsOf(p.id, null)) / Math.max(1, startersOf(ctx).filter((id) => D.who(id)?.pos === pos).length) })).sort((a, b) => a.pts - b.pts)[0].pos;
  const seller = [...others].map((o) => ({ o, best: o.players.filter((id) => usable(o, id) && D.who(id)?.pos === weakPos).map((id) => D.who(id)).sort((a, b) => price(ctx, b.id) - price(ctx, a.id))[1] })).filter((x) => x.best && price(ctx, x.best.id) > 1200).sort((a, b) => price(ctx, a.best.id) - price(ctx, b.best.id)).at(-1);
  if (seller) { const c = reachMore(ctx, picksOf(ctx, me), price(ctx, seller.best.id), { factors: [1.0, 0.9], most: 4 }); add('player-for-picks', `A ${weakPos} for your picks`, `${seller.o.name} would sell ${seller.best.name} for picks.`, c && { partner: seller.o.rosterId, give: c.map(desk.keyOf), get: [seller.best.id] }); }
  // 3 two for one: a surplus player of yours for two of theirs
  const bench = t.players.filter((id) => usable(t, id) && !startersOf(ctx).includes(id)).map((id) => D.who(id)).sort((a, b) => price(ctx, b.id) - price(ctx, a.id))[0];
  if (bench) { const partner = [...others].sort((a, b) => (b.players.length) - (a.players.length))[0], two = reachMore(ctx, partner.players.filter((id) => usable(partner, id)), price(ctx, bench.id), { factors: [1.2, 1.1], most: 2 }); add('two-for-one', 'Two players for your bench player', `${partner.name} offers two players for ${bench.name}, who does not start for you.`, two && { partner: partner.rosterId, give: [bench.id], get: two.map(desk.keyOf) }); }
  // 4 an older star for your young starter: even on the price list
  const young = starters.filter((p) => (p.age ?? 99) <= 25 && p.pos !== 'QB')[0], oldStar = young && others.flatMap((o) => o.players.filter((id) => usable(o, id)).map((id) => ({ o, p: D.who(id) }))).filter((x) => (x.p?.age ?? 0) >= 29 && x.p.pos === young.pos && Math.abs(price(ctx, x.p.id) - price(ctx, young.id)) <= 0.35 * price(ctx, young.id)).sort((a, b) => price(ctx, b.p.id) - price(ctx, a.p.id))[0];
  if (oldStar) add('old-for-young', 'An older star for a young starter', `${oldStar.o.name} offers ${oldStar.p.name} (${Math.floor(oldStar.p.age)}) for ${young.name} (${Math.floor(young.age)}).`, { partner: oldStar.o.rosterId, give: [young.id], get: [oldStar.p.id] });
  // 5 a low offer: their picks (a little under the price list) for one of your good starters, from the team that is nearest to you in strength
  const near = [...others].sort((a, b) => Math.abs(a.strength - t.strength) - Math.abs(b.strength - t.strength))[0], third = starters.filter((p) => p.pos !== 'QB')[2] ?? starters.at(-1);
  if (near && third) { const c = reachMore(ctx, picksOf(ctx, near.rosterId).filter((p) => p.round <= 2), price(ctx, third.id), { factors: [0.85], most: 4 }); add('lowball', 'A low offer for a good starter', `${near.name} offers picks, a little under the price list, for ${third.name}.`, c && { partner: near.rosterId, give: [third.id], get: c.map(desk.keyOf) }); }
  return out;
}
// A search for one offer the engine would answer with a counteroffer ('ask' or 'change'): one of your starters for one of their best players, at similar prices.
// Most offers get a plain take or no; counters are rare. Returns null when none exists for this team.
export async function counterExample(ctx) {
  const { D, me } = ctx, mine = lineupOf(ctx, me).starters.map((s) => s.id).filter(Boolean);
  for (const t of D.L.teams) {
    if (t.rosterId === me) continue;
    const theirs = t.players.filter((id) => !t.taxi.includes(id) && !t.reserve.includes(id)).sort((a, b) => price(ctx, b) - price(ctx, a)).slice(0, 6);
    for (const g of mine) for (const h of theirs) {
      const pg = price(ctx, g), ph = price(ctx, h); if ((D.who(g).pos === 'QB') !== (D.who(h).pos === 'QB') || ph > pg * 1.5 || ph < pg * 0.5) continue;
      const ev = await evaluateOffer(ctx, { partner: t.rosterId, give: [g], get: [h] });
      if (ev.say === 'ask' || ev.say === 'change') return { id: 'counter-example', title: 'An offer the engine would counter', text: `${t.name} offers ${D.who(h).name} for ${D.who(g).name}.`, partner: t.rosterId, give: [g], get: [h], evaluation: ev };
    }
  }
  return null;
}
export async function runInbox(ctx) {
  const list = inboxOffers(ctx), res = [];
  for (const o of list) res.push({ ...o, evaluation: await evaluateOffer(ctx, o) });
  if (!res.some((r) => r.evaluation.say === 'ask' || r.evaluation.say === 'change')) { const c = await counterExample(ctx); if (c) res.push(c); }
  return res;
}
