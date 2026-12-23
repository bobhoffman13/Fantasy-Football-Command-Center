// The sample trade: found, checked and negotiated by the trade desk (d-trades/), from the invented rosters. One verdict for all three designs.
//   node k-ux/shared/trade.mjs        prints what the desk says about it
import { deskFor } from '../../d-trades/node.mjs';
import { findTrades, refine, negotiate, describe, describeDeal } from '../../d-trades/trades.mjs';
import { isPick } from '../../d-trades/desk.mjs';
import { startingSlots, leaguePpg } from '../../shared/js/league.mjs';
import { WEEK, r1 } from './world.mjs';

const nth = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`, best = (l, m) => [...l].sort((a, b) => b - a).slice(0, m).reduce((a, b) => a + b, 0);
export function sampleTrade(W, card = (p) => p.id, show = false) {
  const { L, me } = W.built[0], id = me.rosterId, D = deskFor({ ...L, season: 2027 }, { me: id, week: WEEK, inSeason: true, draftDone: true });
  const all = findTrades(D, { goals: ['now'], show: 200, repeat: 200, variants: 6, keep: 60, tries: 80 }), own = (a) => isPick(a) && a.origRosterId === id;
  // The kind of offer a contender really sends: an own pick, alone or with one player, for one starter. The surest yes first, then the shortest offer.
  const simple = (x) => { const s = x.sides[id]; return x.level >= 2 && s.gets.length === 1 && !isPick(s.gets[0]) && s.gives.length <= 2 && s.gives.some(own) && s.gives.every((a) => own(a) || !isPick(a)); };
  const found = all.filter(simple).sort((a, b) => b.level - a.level || a.sides[id].gives.length - b.sides[id].gives.length || b.gain - a.gain)[0]; if (!found) throw new Error('No own pick for a starter in this world.');
  // The desk starts from that offer and looks for the fair middle. The middle is the sample trade, the first idea stays as the simple alternative.
  const idea = refine(D, [found])[0], deal = negotiate(D, idea, { others: all.filter((o) => o !== found) }), exact = (o) => { const sides = D.evaluate(o.trade), w = D.plausibility(sides[found.partner]); return { ...found, trade: o.trade, sides, level: w.level, others: [{ rosterId: found.partner, ...w }] }; }, x = deal.zone ? exact(deal.target) : idea, them = L.teams.find((t) => t.rosterId === x.partner), P = (a) => W.P(a.id ?? a);
  const asset = (a) => (isPick(a) ? { pick: `${a.season} ${nth(a.round)}`, from: a.origRosterId === id ? 'own' : L.teams.find((t) => t.rosterId === a.origRosterId).name, value: Math.round(D.worth(a).price) } : { id: card(P(a)) });
  const part = (v) => { const s = v.sides[id], t = v.sides[x.partner], quant = (e) => ({ points: r1(e.utility.lineupPerWeek), arrives: r1(e.utility.lineupPerWeek * (e.utility.lineupPerWeek > 0 ? D.params.arrives.value : 1)), later: Math.round(e.longTerm.price12), price: Math.round(e.market.get - e.market.give) }); return { give: s.gives.map(asset), get: s.gets.map(asset), you: quant(s), them: quant(t), spread: Math.round(100 * Math.hypot(...[...s.gives, ...s.gets].map((a) => D.worth(a).spread)) / Math.max(1, (v.sides[id].market.get + v.sides[id].market.give) / 2)) / 100, says: v.others[0].words, reasons: { plus: v.others[0].plus.map((r) => r.text), minus: v.others[0].minus.map((r) => r.text) } }; };
  const step = (o) => (o ? part(exact(o)) : null), s = x.sides[id], t = x.sides[x.partner], u = s.utility;
  const pct = (y) => r1(100 * y), side = (e) => ({ market: { delta: Math.round(e.market.get - e.market.give), unit: 'market value today' }, points: { delta: r1(e.utility.lineupPerWeek), unit: 'points a week' }, title: { delta: pct(e.utility.title), before: pct(e.utility.titleBefore), after: pct(e.utility.titleBefore + e.utility.title), unit: 'title chance, in points' }, future: { delta: Math.round(e.longTerm.price12), unit: 'value next year' } });
  // Rank of a position: the best 3 backs or 4 receivers, in this league's scoring.
  const need = { QB: 2, RB: 3, WR: 4, TE: 1 }, group = (team, pos, change = (l) => l) => best(change(team.players).map((i) => W.P(i)).filter((p) => p.pos === pos).map((p) => leaguePpg(p, L.league)), need[pos]), rank = (team, pos, change) => 1 + L.teams.filter((o) => o !== team && group(o, pos) > group(team, pos, change)).length;
  const [give] = s.gives.filter((a) => !isPick(a)).map(P), [first] = s.gives.filter(isPick), [get] = s.gets.map(P), n = L.teams.length, words = { QB: 'quarterbacks', RB: 'running backs', WR: 'receivers', TE: 'tight ends' }, limit = D.params.perPoint.value[s.mode], cost = Math.round(-s.longTerm.price12 / u.lineupPerWeek), after = rank(me, get.pos, (l) => l.filter((q) => q !== give?.id).concat(get.id)), pickName = `${first.season} ${nth(first.round)}`, whole = (v) => Math.round(v).toLocaleString('en-US');
  // One verdict from one rule: what a weekly point costs in value next year, against the most this team pays for a point. An owner decision, not a fact.
  const verdict = { word: s.longTerm.price12 >= 0 || cost <= 0.75 * limit ? 'Offer it' : cost <= 1.25 * limit ? 'Too close to call' : 'Leave it', costPerPoint: Math.max(0, cost), limit, mode: s.mode, because: cost > 0 ? `Each weekly point costs ${cost} of next year's value. A team that plays for the title may pay up to ${limit}.` : 'You gain this season and next year.', flips: `With a limit under ${Math.round(cost / 0.75)} it would be "Too close to call", under ${Math.round(cost / 1.25)} "Leave it".` };
  const trade = {
    league: L.league.league_id, partner: { team: them.name, manager: them.manager, record: `${them.record.wins}-${them.record.losses}`, stance: `${{ contend: 'In the title race', middle: 'Middle of the league', build: 'Rebuilding' }[t.mode]}, ${words[get.pos]} rank ${rank(them, get.pos)} of ${n}`, mode: t.mode, place: 1 + [...L.teams].sort((a, b) => b.record.wins - a.record.wins || (b.pf ?? 0) - (a.pf ?? 0)).indexOf(them) },
    ...(({ give: g, get: h }) => ({ give: g, get: h }))(part(x)), cut: u.cuts.length ? u.cuts.map((a) => card(P(a))) : null, you: side(s), them: side(t), verdict,
    says: x.others[0].words, reasons: { plus: x.others[0].plus.map((r) => r.text), minus: x.others[0].minus.map((r) => r.text) },
    steps: deal.zone ? { open: step(deal.open), target: step(deal.target), stop: step(deal.stop), more: step(deal.more), other: step(deal.other), simple: part(idea) } : null,
    why: [`Your ${words[get.pos]} rank ${nth(rank(me, get.pos))} of ${n}, with ${get.name} ${nth(after)}.`,
      t.mode === 'build' ? `${them.manager} is ${them.record.wins}-${them.record.losses} and rebuilds. A first helps there more than points now.` : `${them.manager} gains ${t.utility.lineupPerWeek >= 0.3 ? `${r1(t.utility.lineupPerWeek)} points a week` : `${whole(t.longTerm.price12)} of value for next year`}.`,
      `You pay with ${give ? `${give.name} and ` : ''}your ${pickName}. Of 100 points such a trade promises, about ${Math.round(100 * D.params.arrives.value)} arrive.`],
    unknown: [`Sleeper never shows offers that ${them.manager} turned down. Nobody can give you an honest percentage.`], confidence: x.level === 3 ? 'Good' : 'Medium',
    rank: { pos: get.pos, before: rank(me, get.pos), after, of: n }, size: { perWeek: startingSlots(L.league).length },
  };
  if (show) { console.log(describe(D, x).join('\n')); console.log(describeDeal(D, deal).join('\n')); console.log(JSON.stringify(trade, null, 1)); }
  return trade;
}
if (process.argv[1]?.endsWith('shared/trade.mjs')) { const { world } = await import('./world.mjs'); sampleTrade(world(), undefined, true); }
