// The Dynasty General Manager layer: what a team should do, from the engine's own acceptance logic, never from a list that has to be filled.
// Pure functions, browser and Node, no network. Invented leagues only; every transaction stays review-only.
//
// Rules this file keeps (tested in test/dynasty-proto.test.mjs):
//  1. A trade is SURFACED only if BOTH desks answer it with their own acceptance logic (trade/d-trades/answer.mjs): yours says take, the partner's own desk (the league opened
//     with THAT team as the owner) says take or ask, the league's rules are met (legal rosters, the quarterback rule) and the title-chance numbers shown are the engine's own.
//  2. No gate is loosened here. Candidates come from the engine's search (findTrades) with its default limits; `show` only says how many of its results are looked at.
//  3. When nothing passes, the answer is "no opportunity" with the reason, built from the funnel (funnel.mjs) and from who is short or long at which position.
//  4. Five values stay apart for every piece: market price, projected future value, value for you, acquisition ceiling, selling floor.
import { findTrades, sidesOf, keyOf, isPick, internals } from '../trade/d-trades/trades.mjs';
import { answer } from '../trade/d-trades/answer.mjs';
import { buySell } from '../trade/d-trades/targets.mjs';
import { openLeague, evaluateOffer, partnerView, pickValuer, playerName, nameOf, positionStats, surplusOf, teamView, modeWords, typeSignals, senderCheck } from './analysis.mjs';
import { funnel } from './funnel.mjs';

const sum = (l, f = (x) => x) => l.reduce((s, x) => s + f(x), 0), whole = (x) => Math.round(x).toLocaleString('en-US'), signed = (x, d = 1) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(d)}`, pct = (x) => `${Math.round(100 * x)}%`;
const ACCEPT_THEIRS = ['take', 'ask']; // the answers that count as "this desk would do it as it stands"
export const VALUE_WORDS = {
  market: 'Market price', future: 'Projected future value', utility: 'Value for you', ceiling: 'Acquisition ceiling', floor: 'Selling floor',
};

/** The same league opened with another team as the owner: that team's own desk, its own direction, its own limits. */
export const deskOf = (ctx, rosterId) => (rosterId === ctx.me ? ctx : openLeague(ctx.key, { me: rosterId, params: ctx.params, sims: ctx.sims }));

// ---------------------------------------------------------------- acceptance by both sides
/**
 * Both desks look at the same trade with the same two tests. The side that SENDS an offer judges it by its own proposal test (desk `judge`: its goal reached, the other side
 * has a reason, quarterback rule); the side that RECEIVES it answers with `answer` (take, ask, change, no; next-year gains count at 60%). A trade is acceptable when one side
 * would send it and the other would take it (or ask for a little more): `via` says which. The league's rules and the quarterback rule must hold for both.
 */
export function acceptance(ctx, trade, partner) {
  const D = ctx.D, Dp = deskOf(ctx, partner).D, problems = D.problems(trade), judged = (desk) => desk.judge(trade, 'now') ?? desk.judge(trade, 'later');
  const mine = answer(D, trade), theirs = answer(Dp, trade), myJudge = judged(D), theirJudge = judged(Dp), sd = sidesOf(trade).get(ctx.me);
  const sender = senderCheck(ctx, { partner, give: sd.gives.map(keyOf), get: sd.gets.map(keyOf), plaus: D.plausibility(D.evaluate(trade, { method: 'linear' })[partner]) }), legal = problems.length === 0;
  const youSend = !!myJudge && ACCEPT_THEIRS.includes(theirs.say), theySend = !!theirJudge && ACCEPT_THEIRS.includes(mine.say);
  return { ok: legal && sender.keepsQb && (youSend || theySend), via: youSend ? 'you propose' : theySend ? 'they propose' : null, legal, problems: problems.map((p) => p.text), mine: mine.say, theirs: theirs.say, youWouldSend: !!myJudge, theyWouldSend: !!theirJudge, keepsQb: sender.keepsQb,
    gain: (youSend ? myJudge.gain : mine.gain) ?? 0, goal: (youSend ? myJudge.goal : mine.goal) ?? null };
}

// ---------------------------------------------------------------- the five values, kept apart
const gapRatio = (ctx) => (ctx._gapRatio ??= (() => { const all = ctx.D.L.teams.flatMap((t) => ctx.D.assetsOf(t)).map((a) => ctx.D.worth(a)).filter((w) => w.price > 0); return sum(all, (w) => w.gap) / Math.max(1, sum(all, (w) => w.price)); })());
/** One asset, role 'acquire' (he would join you) or 'sell' (he would leave). Players: from the engine's own numbers and the desk's limits (marked JUDGEMENT where restated). Picks: pick valuation. */
export function fiveValues(ctx, key, role = 'acquire') {
  const { D, me } = ctx, k = String(key);
  if (k.includes('.')) { // a pick: season.round.originalTeam
    const pick = D.L.teams.flatMap((t) => t.picks ?? []).find((p) => keyOf(p) === k); if (!pick) return null;
    const v = pickValuer(ctx)(pick), label = `${pick.season} round ${pick.round}${pick.origRosterId === me ? ' (yours)' : ` (${nameOf(ctx, pick.origRosterId)}'s)`}`;
    if (v.status !== 'open') return { key: k, kind: 'pick', label, status: v.status, note: v.reasons[0] };
    return { key: k, kind: 'pick', label, status: 'open', market: v.methods.A, future: v.methods.B, negotiation: v.methods.D, utility: v.utility.value, utilityFactor: v.utility.factor, ceiling: v.ceiling.value, floor: v.floor.value, experimental: v.methods.C, slotConfidence: v.confidence, range: [v.range.low, v.range.high],
      notes: ['Market price is the generic row (A). Projected worth (B) is what the pick should be worth once the draft order is known; it is the primary figure. Negotiation price (D) supports a price discussion.', `Value for you is the negotiation price times ${v.utility.factor} (${modeWords(v.utility.mode)}), an EXPERIMENTAL assumption.`] };
  }
  const p = D.who(k), w = D.worth(k), F = internals.fastState(D), mode = D.profile(me).mode, P = (n) => D.params[n].value, rate = P('perPoint')[mode], ratio = gapRatio(ctx), prof = D.profile(me);
  const gain = role === 'acquire' ? F.gain(me, k) : 0, loss = role === 'sell' ? F.loss(me, k) : 0;
  // JUDGEMENT: the desk's own limits (desk.mjs ownerGain), restated per player on the market-price scale. Acquisition ceiling: the most price you could send for him and still be inside your own limits.
  // Win now / middle: next-year value you may spend is the smaller of your spend share and what his points are worth to you; build: you must still gain at least the smallest worthwhile next-year gain.
  const need = Math.max(P('minLater') * w.price, P('leastLater')), spend = mode === 'build' ? -need : Math.min(P('spend')[mode] * prof.later, rate * gain);
  const ceiling = role === 'acquire' ? Math.max(0, (w.gapMine + spend) / Math.max(1e-9, ratio)) : null, floor = role === 'sell' ? Math.max(0, (w.gapMine + Math.max(need, rate * loss)) / Math.max(1e-9, ratio)) : null;
  return { key: k, kind: 'player', label: `${p.name} (${p.pos}, ${p.age ? Math.floor(p.age) : '?'})`, status: 'open', market: w.price, future: w.later, utility: role === 'acquire' ? gain : -loss, utilityUnit: 'line-up points a week', ceiling, floor,
    notes: ['Market price: the invented price list on the engine scale. Projected future value: what he is expected to be worth in a year (age curve included), not today\'s price.', role === 'acquire' ? `Value for you: the weekly points he would add to your best line-up (${signed(gain)}).` : `Value for you: the weekly points your best line-up would lose without him (${signed(-loss)}).`, 'Ceiling and floor restate the desk\'s own limits (win-now spend, price of a weekly point, smallest worthwhile next-year gain) as a market price: a rough guide.'] };
}

// ---------------------------------------------------------------- one concrete trade, presented
function kindOf(ctx, give, get) {
  const men = (l) => l.filter((a) => !isPick(a)).length, pk = (l) => l.filter(isPick).length;
  if (!men(give) && pk(give)) return { kind: 'buy', title: `Buy with picks` }; if (!men(get) && pk(get)) return { kind: 'sell', title: 'Sell for picks' };
  if (give.length > get.length && get.length === 1) return { kind: 'consolidate', title: 'Consolidate: several pieces for one better one' };
  if (give.length === 1 && get.length > 1) return { kind: 'spread', title: 'Spread one piece into several' };
  if (pk(give) + pk(get) > 0) return { kind: 'pick+player', title: 'Player and pick' };
  return { kind: 'swap', title: 'Swap' };
}
const names = (ctx, l) => l.map((a) => (isPick(a) ? `${a.season} round ${a.round} pick${a.origRosterId === ctx.me ? ' (yours)' : ` (${nameOf(ctx, a.origRosterId)}'s)`}` : playerName(ctx, keyOf(a))));

/** Everything the screen shows for one surfaced trade. p: a findTrades result. */
export async function present(ctx, p, acc) {
  const { D, me } = ctx, sd = sidesOf(p.trade), give = sd.get(me).gives, get = sd.get(me).gets, partner = p.partner, e = D.evaluate(p.trade), mine = e[me], theirs = e[partner];
  const ev = await evaluateOffer(ctx, { partner, give: give.map(keyOf), get: get.map(keyOf) }), k = kindOf(ctx, give, get);
  const a = ev.answers, partnerName = nameOf(ctx, partner);
  const answers = { ...a, do: `Propose to ${partnerName}: send ${names(ctx, give).join(' + ')}, get ${names(ctx, get).join(' + ')}.` };
  return {
    id: `${partner}:${give.map(keyOf).sort().join('+')}>${get.map(keyOf).sort().join('+')}`, ...k, goal: p.goal, partner, partnerName, giveKeys: give.map(keyOf), getKeys: get.map(keyOf), give: names(ctx, give), get: names(ctx, get), trade: p.trade,
    numbers: { points: mine.utility.lineupPerWeek, nextYear: mine.longTerm.price12, titleBefore: mine.utility.titleBefore, titleAfter: mine.utility.titleBefore + mine.utility.title, partnerTitleBefore: theirs.utility.titleBefore, partnerTitleAfter: theirs.utility.titleBefore + theirs.utility.title, marketGive: mine.market.give, marketGet: mine.market.get, spread: mine.market.spread, partnerPoints: theirs.utility.lineupPerWeek, partnerNextYear: theirs.longTerm.price12 },
    values: { give: give.map((x) => fiveValues(ctx, keyOf(x), 'sell')), get: get.map((x) => fiveValues(ctx, keyOf(x), 'acquire')) },
    roster: ev.change, accept: acc, partnerView: ev.partnerView, plausibility: p.others?.[0]?.words ?? null, answers, evaluation: ev,
  };
}

// ---------------------------------------------------------------- my opportunities
/**
 * The best realistic things this team can do. At most `top` (3), fewer when fewer pass; each a concrete trade, or a hold with its reason.
 * Returns { items, none, searched: { found, bothSides, ... }, acquire, sell }. `none` is set exactly when items is empty and says why.
 */
export async function opportunitiesFor(ctx, { top = 3, look = 40 } = {}) {
  const { D, me } = ctx, stats = {}, mineFound = findTrades(D, { show: look, repeat: 2, stats }), refused = { neither: 0, receiver: 0, illegal: 0, qb: 0 }, seen = new Set(), cands = [];
  // Two sources of candidates, one acceptance test. 1) your own search (best for you; the partner's reasons are only the engine's ordinal "plausible" there).
  // 2) every other manager's own search for what it would send to you (best for them). A trade is asked about once however it was found.
  const add = (trade, partner, source, goal = null) => { const key = tradeKeyOf(trade); if (seen.has(key)) return; seen.add(key); cands.push({ trade, partner, source, goal, key }); };
  for (const p of mineFound) add(p.trade, p.partner, 'yours', p.goal);
  const theirs = await incomingFor(ctx, { perSender: 6 }); for (const x of theirs) add(x.from.trade, x.partner, 'theirs', x.from.goal);
  const pool = [];
  for (const c of cands) {
    const acc = acceptance(ctx, c.trade, c.partner);
    if (acc.ok) pool.push({ ...c, acc, head: heavyKey(D, c.trade), mineKey: lightKey(D, c.trade, me) }); else if (!acc.legal) refused.illegal++; else if (!acc.keepsQb) refused.qb++; else if (!acc.youWouldSend && !acc.theyWouldSend) refused.neither++; else refused.receiver++;
  }
  // order: your own goal first (win now: weekly points, build: next-year value, middle: alternate); inside a goal by the gain your desk's own answer reports
  for (const x of pool) { x.gain = x.acc.gain; x.goalNow = x.acc.goal ?? x.goal; }
  const goalOrder = ctx.mode === 'build' ? ['later', 'now'] : ['now', 'later'], byGoal = goalOrder.map((g) => pool.filter((x) => x.goalNow === g).sort((a, b) => b.gain - a.gain));
  const ordered = []; if (ctx.mode === 'middle') { for (let i = 0; i < Math.max(...byGoal.map((l) => l.length), 0); i++) for (const l of byGoal) if (l[i]) ordered.push(l[i]); } else ordered.push(...byGoal.flat());
  const chosen = [], partners = new Set(), heads = new Set();
  for (const x of ordered) { if (chosen.length >= top) break; if (partners.has(x.partner) || heads.has(x.head) || heads.has(x.mineKey)) continue; chosen.push(x); partners.add(x.partner); heads.add(x.head); heads.add(x.mineKey); }
  const items = []; for (const x of chosen) items.push({ type: 'trade', source: x.source, ...(await present(ctx, { trade: x.trade, partner: x.partner, goal: x.goalNow, others: null }, x.acc)) });
  // worth acquiring / selling: the pieces that appear in the most trades that both sides accept (never a piece that appears in none)
  const count = (sideOf) => { const m = new Map(); for (const x of pool) for (const a of sidesOf(x.trade).get(me)[sideOf]) m.set(keyOf(a), (m.get(keyOf(a)) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).slice(0, 4); };
  const acquire = count('gets').map(([key, n]) => ({ n, ...fiveValues(ctx, key, 'acquire') })), sell = count('gives').map(([key, n]) => ({ n, ...fiveValues(ctx, key, 'sell') }));
  // a hold: the list flags a piece to sell but no trade passes both desks. Only offered when there is room, and only with the engine's flag as the reason.
  if (items.length < top) { const bs = buySell(D, { top: 3 }), listed = new Set(pool.flatMap((x) => sidesOf(x.trade).get(me).gives.map(keyOf))); const flag = bs.sell.find((r) => !listed.has(r.id));
    if (flag) items.push({ type: 'hold', kind: 'hold', title: `Hold ${flag.name}`, give: [], get: [], player: flag.id, name: flag.name, why: flag.why, values: { give: [fiveValues(ctx, flag.id, 'sell')], get: [] }, answers: { do: `Hold ${flag.name} for now.`, why: [...flag.why, 'Selling is flagged, but no trade the engine can find works for you and for the other manager at the same time.'], theyAgree: ['There is no offer to agree to.'], givingUp: ['Nothing: you keep him.'], couldChange: ['A manager with a need at his position, or a change in your direction, would make a sale possible.'], confidence: { level: 'low', text: 'Low. This is a flag from the list with no deal behind it.' } } }); }
  const searched = { engine: stats, yours: mineFound.length, theirs: theirs.length, candidates: cands.length, acceptedByBoth: pool.length, refused, shown: items.filter((i) => i.type === 'trade').length, found: cands.length };
  return { items, searched, acquire, sell, pool, none: items.some((i) => i.type === 'trade') ? null : await whyNone(ctx, searched) };
}
const tradeKeyOf = (trade) => trade.legs.map((l) => `${l.from}>${l.to}:${l.assets.map(keyOf).sort().join('+')}`).sort().join('|');
const priceOf = (D, a) => D.worth(a).price, heavyOf = (D, l) => l.reduce((a, b) => (priceOf(D, b) > priceOf(D, a) ? b : a));
const heavyKey = (D, trade) => keyOf(heavyOf(D, sidesOf(trade).get(D.me).gets)), lightKey = (D, trade, me) => keyOf(heavyOf(D, sidesOf(trade).get(me).gives));

// ---------------------------------------------------------------- no opportunity: say why
/** The reasons a team has no good move, from the funnel and from who is short or long where. Never empty. */
export async function whyNone(ctx, searched = null) {
  const { D, me } = ctx, ps = positionStats(ctx), mine = surplusOf(ctx, me, ps), reasons = [], others = D.L.teams.filter((t) => t.rosterId !== me);
  const shortAt = (pos) => others.filter((t) => partnerView(ctx, t.rosterId).needs.some((n) => n.pos === pos));
  if (!mine.length) reasons.push('You have no spare starters: every good player you hold is in your line-up, so nothing can be sold without hurting it.');
  for (const s of mine) { const short = shortAt(s.pos); reasons.push(short.length ? `Your spare depth is at ${s.pos} (${s.players.slice(0, 2).map((id) => playerName(ctx, id)).join(', ')}); ${short.length === 1 ? 'one manager is' : `${short.length} managers are`} short there (${short.slice(0, 3).map((t) => t.name).join(', ')}), but none has a package that also passes your own test.` : `Your spare depth is at ${s.pos} (${s.players.slice(0, 2).map((id) => playerName(ctx, id)).join(', ')}) and no rival is short at ${s.pos}, so nobody has a reason to pay for it.`); }
  const f = funnel(D, { exact: true }), g = f.gate, share = (a, b) => (b ? pct(a / b) : '0%');
  const numbers = { pairs: g.size, inPriceWindow: g.price, passYourTest: g.owner, passTheirReasons: g.partner, legal: g.legal, minPointsFail: f.why.owner.minPoints, minLaterFail: f.why.owner.minLater };
  reasons.push(`Of ${whole(g.size)} package pairs the engine looked at, ${whole(g.price)} were inside the price window (no side pays more than 1.58 times what it gets), ${whole(g.owner)} met your own test (at least 2 points a week, or next-year value you can afford), ${whole(g.partner)} also gave the other manager a reason, and ${whole(g.legal)} survived the roster rules.`);
  if (g.owner === 0 || g.owner < g.price * 0.02) reasons.push(`Your own test removes almost everything (${share(g.owner, g.price)} pass): a line-up this strong gains less than 2 points a week from almost any trade.`);
  else if (g.partner < g.owner * 0.1) reasons.push(`The other managers' reasons remove most of what is left (${share(g.partner, g.owner)} pass): nobody gains enough to say yes.`);
  if (searched && searched.found > 0 && searched.acceptedByBoth === 0) reasons.push(`The engine proposed ${searched.found} trade${searched.found > 1 ? 's' : ''}, but no one of them was both something one side would send and something the other side would take as it stands (${searched.refused.receiver} the receiving desk would not take or ask for a little more, ${searched.refused.neither} neither side would send, ${searched.refused.illegal} break roster rules).`);
  return { reasons, numbers, text: reasons[0] };
}

// ---------------------------------------------------------------- offers other managers' own searches would send me
/** Each other team searches (with its own desk) for what it would send to this team; this team's desk answers each. A census of what could arrive, not a forecast. */
/** Let the browser paint and answer taps between slow steps (one macrotask turn; harmless in Node). */
const breathe = () => new Promise((r) => setTimeout(r, 0));
export async function incomingFor(ctx, { perSender = 3 } = {}) {
  const { me, D } = ctx, out = [];
  for (const t of D.L.teams) {
    if (t.rosterId === me) continue; await breathe(); const sx = deskOf(ctx, t.rosterId);
    for (const p of findTrades(sx.D, { partners: [me], show: perSender })) {
      const sd = sidesOf(p.trade), give = sd.get(me).gives.map(keyOf), get = sd.get(me).gets.map(keyOf), key = `${t.rosterId}:${give.sort().join('+')}>${get.sort().join('+')}`;
      if (out.some((x) => x.key === key)) continue;
      out.push({ key, partner: t.rosterId, give, get, from: p });
    }
  }
  return out;
}
/** The decision type of an evaluated offer: accept, counter, hold or reject. hold: a no that the engine itself says depends on something undecided (your direction, or how much of a price gap lasts). */
export function verdictOf(ev) {
  if (ev.say === 'take') return 'accept'; if (ev.say === 'ask' || ev.say === 'change') return 'counter'; if (ev.say === 'impossible') return 'impossible';
  const a = ev.answers; return (a?.flips?.length && !a.flips[0].same) || a?.rangeFlips ? 'hold' : 'reject';
}
export const VERDICTS = { accept: 'Accept', reject: 'Reject', hold: 'Hold', counter: 'Counter' };

// ---------------------------------------------------------------- every team at a glance
const GROUP = { 'strong contender': 'Contend', contender: 'Contend', 'competitive but vulnerable': 'Retool', retooling: 'Retool', uncertain: 'Retool', rebuilding: 'Rebuild', 'asset accumulation': 'Rebuild' };
/** One row per team: contend / retool / rebuild with the reason, the window, strengths and vulnerabilities, aging and depth risks, draft capital. Every word from teamView (engine numbers). */
export function glance(ctx) {
  return ctx.D.L.teams.map((t) => {
    const c = deskOf(ctx, t.rosterId), v = teamView(c), strong = v.positions.filter((p) => p.tag === 'strength'), weak = v.positions.filter((p) => p.tag === 'weakness');
    const aging = v.aging.slice(0, 2).map((a) => `${a.name} (${Math.floor(a.age)})`), thin = v.positions.filter((p) => p.notes.some((n) => n.startsWith('thin'))).map((p) => p.pos), old = v.positions.filter((p) => p.notes.some((n) => n.startsWith('old'))).map((p) => p.pos);
    return { id: t.rosterId, name: t.name, record: t.record, type: ctx.teamTypes[t.rosterId], label: v.direction.label, group: GROUP[v.direction.label] ?? 'Retool', reason: `${v.direction.text}. ${v.direction.why[0]}`, window: v.window, strengths: strong.map((p) => `${p.pos} (${p.rank}${ord(p.rank)})`), weaknesses: weak.map((p) => `${p.pos} (${p.rank}${ord(p.rank)})`), aging, thin, old,
      capital: { count: v.picks.mine.count, firsts: v.picks.mine.firsts, rank: v.picks.mine.rank, state: v.picks.state, of: v.picks.ranked }, titleChance: v.lineup.title };
  });
}
const ord = (k) => (k % 10 === 1 && k % 100 !== 11 ? 'st' : k % 10 === 2 && k % 100 !== 12 ? 'nd' : k % 10 === 3 && k % 100 !== 13 ? 'rd' : 'th');

// ---------------------------------------------------------------- scenarios: realistic offers of each of the four decisions
const WANT = { accept: 'Accept', counter: 'Counter', hold: 'Hold', reject: 'Reject' };
const KEEP = { accept: 'The offer helps you as it stands.', counter: 'Close, but not good enough as it stands: a changed offer would work for both sides.', hold: 'A no today that the engine itself says depends on something you have not decided (your direction, or how much of a price gap lasts).', reject: 'The offer hurts you and nothing close to it works for both sides.' };
/**
 * A deterministic search through the invented leagues for `per` realistic examples of each decision. Offers come from the other managers' own searches (incomingFor); every
 * answer is the engine's (evaluateOffer). The decision for a "no" is hold when the engine says it flips under your other direction or across the measured range of what lasts; otherwise reject.
 * `onProgress` is optional. Returns { list: [{ decision, league, me, partner, evaluation, ctx }], missing: [decision] }.
 */
export async function findScenarios(params, { per = 2, leagues = [['sf-tep', 12], ['oneqb', 10]], sims, onProgress = null } = {}) {
  const got = { accept: [], counter: [], hold: [], reject: [] }, full = () => Object.values(got).every((l) => l.length >= per);
  outer: for (const [key, n] of leagues) for (let me = 1; me <= n; me++) {
    await breathe(); const ctx = openLeague(key, { me, params, ...(sims ? { sims } : {}) }); onProgress?.(`${key} team ${me}`);
    for (const x of await incomingFor(ctx, { perSender: 3 })) {
      const shallow = await evaluateOffer(ctx, { partner: x.partner, give: x.give, get: x.get }, { deep: false }), first = shallow.say === 'take' ? 'accept' : shallow.say === 'ask' || shallow.say === 'change' ? 'counter' : shallow.say === 'no' ? 'no' : null;
      if (!first) continue; const want = first === 'no' ? null : first; if (want && got[want].length >= per) continue;
      if (got[want ?? 'hold'].length >= per && got.reject.length >= per && first === 'no') continue;
      if ([...Object.values(got).flat()].some((s) => s.league === key && s.me === me && s.partner === x.partner)) continue; // one example per pair of teams
      const ev = await evaluateOffer(ctx, { partner: x.partner, give: x.give, get: x.get }), d = verdictOf(ev);
      if (got[d] && got[d].length < per) got[d].push({ decision: d, league: key, me, partner: x.partner, evaluation: ev, ctx });
      if (full()) break outer;
    }
  }
  return { list: ['accept', 'reject', 'hold', 'counter'].flatMap((d) => got[d]), missing: Object.entries(got).filter(([, l]) => l.length < per).map(([d]) => d), WANT, KEEP };
}
/** For a counter: what the owner's rules were short by, and what the changed offer brings (the engine's own figures). null when the offer has no counter. */
export function shortfallOf(ev) {
  const c = ev.columns?.counter, g = ev.answers?.gap; if (!c || !g) return null;
  return { missingPoints: g.points, missingLater: g.later, goal: g.goal, counterPoints: c.points, counterNextYear: c.nextYear, closes: (g.points <= 0.05 || c.points >= g.need.points - 1e-6) && (g.later <= 0.5 || c.nextYear >= g.need.later - 1e-6) };
}
