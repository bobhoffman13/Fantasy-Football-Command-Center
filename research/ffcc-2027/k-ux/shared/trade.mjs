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
  const all = findTrades(D, { goals: ['now'], show: 80, repeat: 80 }), simple = (x) => { const s = x.sides[id]; return s.gets.length === 1 && !isPick(s.gets[0]) && s.gives.length === 2 && s.gives.filter(isPick).length === 1; };
  const found = all.filter(simple).sort((a, b) => b.level - a.level || b.gain - a.gain)[0]; if (!found) throw new Error('No player and pick for one player in this world.');
  const x = refine(D, [found])[0], deal = negotiate(D, x, { others: all.filter((o) => o !== found) }), them = L.teams.find((t) => t.rosterId === x.partner), P = (a) => W.P(a.id ?? a);
  const asset = (a) => (isPick(a) ? { pick: `${a.season} ${nth(a.round)}`, from: a.origRosterId === id ? 'own' : L.teams.find((t) => t.rosterId === a.origRosterId).name, value: Math.round(D.worth(a).price) } : { id: card(P(a)) });
  const part = (v) => { const s = v.sides[id], t = v.sides[x.partner], quant = (e) => ({ points: r1(e.utility.lineupPerWeek), arrives: r1(e.utility.lineupPerWeek * (e.utility.lineupPerWeek > 0 ? D.params.arrives.value : 1)), later: Math.round(e.longTerm.price12), price: Math.round(e.market.get - e.market.give) }); return { give: s.gives.map(asset), get: s.gets.map(asset), you: quant(s), them: quant(t), says: v.others[0].words, reasons: { plus: v.others[0].plus.map((r) => r.text), minus: v.others[0].minus.map((r) => r.text) } }; };
  const step = (o) => (o ? part(o.v?.sides ? o.v : refine(D, [{ ...found, trade: o.trade, sides: o.v }])[0]) : null), s = x.sides[id], t = x.sides[x.partner], u = s.utility;
  const pct = (y) => r1(100 * y), side = (e) => ({ market: { delta: Math.round(e.market.get - e.market.give), unit: 'market value today' }, points: { delta: r1(e.utility.lineupPerWeek), unit: 'points a week' }, title: { delta: pct(e.utility.title), before: pct(e.utility.titleBefore), after: pct(e.utility.titleBefore + e.utility.title), unit: 'title chance, in points' }, future: { delta: Math.round(e.longTerm.price12), unit: 'value next year' } });
  // Rank of a position: the best 3 backs or 4 receivers, in this league's scoring.
  const need = { QB: 2, RB: 3, WR: 4, TE: 1 }, group = (team, pos, change = (l) => l) => best(change(team.players).map((i) => W.P(i)).filter((p) => p.pos === pos).map((p) => leaguePpg(p, L.league)), need[pos]), rank = (team, pos) => 1 + L.teams.filter((o) => group(o, pos) > group(team, pos)).length;
  const [give] = s.gives.filter((a) => !isPick(a)).map(P), [get] = s.gets.map(P), n = L.teams.length, words = { QB: 'quarterbacks', RB: 'running backs', WR: 'receivers', TE: 'tight ends' }, limit = D.params.perPoint.value[s.mode], cost = Math.round(-s.longTerm.price12 / u.lineupPerWeek);
  // One verdict from one rule: what a weekly point costs in value next year, against the most this team pays for a point. An owner decision, not a fact.
  const verdict = { word: s.longTerm.price12 >= 0 || cost <= 0.75 * limit ? 'Offer it' : cost <= 1.25 * limit ? 'Too close to call' : 'Leave it', costPerPoint: Math.max(0, cost), limit, mode: s.mode, because: cost > 0 ? `Each weekly point costs ${cost} of next year's value. A team that plays for the title may pay up to ${limit}.` : 'You gain this season and next year.', flips: `Below a limit of ${Math.round(cost / 1.25)} it would be "Leave it".` };
  const trade = {
    league: L.league.league_id, partner: { team: them.name, manager: them.manager, record: `${them.record.wins}-${them.record.losses}`, stance: `${{ contend: 'In the title race', middle: 'Middle of the league', build: 'Rebuilding' }[t.mode]}, ${words[give.pos]} rank ${rank(them, give.pos)} of ${n}`, mode: t.mode },
    ...(({ give: g, get: h }) => ({ give: g, get: h }))(part(x)), cut: u.cuts.length ? u.cuts.map((a) => card(P(a))) : null, you: side(s), them: side(t), verdict,
    says: x.others[0].words, reasons: { plus: x.others[0].plus.map((r) => r.text), minus: x.others[0].minus.map((r) => r.text) },
    steps: deal.zone ? { open: step(deal.open), target: step(deal.target), stop: step(deal.stop), more: step(deal.more), other: step(deal.other) } : null,
    why: [`Your ${words[give.pos]} rank ${nth(rank(me, give.pos))} of ${n}, your ${words[get.pos]} ${nth(rank(me, get.pos))}.`, `${them.manager} ${t.utility.lineupPerWeek >= 0.3 ? `gains ${r1(t.utility.lineupPerWeek)} points a week` : `gains ${Math.round(t.longTerm.price12).toLocaleString('en-US')} of value for next year`}, so there is a reason to say yes.`, `${give.name} is ${Math.floor(give.age)}, ${get.name} ${Math.floor(get.age)}.`],
    unknown: [`Sleeper never shows offers that ${them.manager} turned down. Nobody can give you an honest percentage.`], confidence: x.level === 3 ? 'Good' : 'Medium',
    size: { perWeek: startingSlots(L.league).length }, blend: { now: r1(u.lineupPerWeek * limit / 100) / 10, future: r1(s.longTerm.price12 / 100) / 10 },
  };
  if (show) { console.log(describe(D, x).join('\n')); console.log(describeDeal(D, deal).join('\n')); console.log(JSON.stringify(trade, null, 1)); }
  return trade;
}
if (process.argv[1]?.endsWith('shared/trade.mjs')) { const { world } = await import('./world.mjs'); sampleTrade(world(), undefined, true); }
