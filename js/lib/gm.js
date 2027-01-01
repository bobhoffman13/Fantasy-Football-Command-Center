// The Trade lab's dynasty GM on the REAL league the app loaded: the same code as the invented-league page (prototypes/dynasty/analysis.mjs and
// opportunities.mjs), returned as plain data so it can run in a worker (gmworker.js) and be drawn by js/views/tradelab.js.
// Pure: no network, no storage, no DOM. Nothing is ever sent to Sleeper. What the data cannot say is listed in `missing`, never guessed.
import { openContext, teamView, evaluateOffer, picksOf, chanceWords, SIMS } from '../../prototypes/dynasty/analysis.mjs';
import { opportunitiesFor, verdictOf, headingOf, VERDICTS, SCALES } from '../../prototypes/dynasty/opportunities.mjs';
import { buySell } from '../../prototypes/trade/d-trades/targets.mjs';
import { label as assetLabel } from '../../prototypes/trade/d-trades/trades.mjs';
import { keyOf, isPick } from '../../prototypes/trade/d-trades/desk.mjs';
import { blockedReason, pickNote } from './tradelab.js';

export const PRICED_ENOUGH = 0.8; // JUDGEMENT: below this share of rostered players with a price, the screen warns that the advice is weak
// The play-offs of the league (or of the NFL): nothing can change this season any more, so the whole lab plans the next one.
export function planText(built) {
  if (!built.playoffs) return null;
  const last = Number(built.L.league.settings?.trade_deadline) || 99;
  const none = Number(built.L.league.settings?.playoff_week_start ?? 15) === 0; // no play-offs: only the weeks the engine can replay run out
  return `${none ? 'This season is past the last week the lab can read' : 'The play-offs are under way'}, so everything here is about next season. ${last < 99 ? `The trade deadline was week ${last}: trades open again in the off-season, so treat the ideas as a plan.` : 'Treat the ideas as a plan for the off-season, and check whether your league still allows trades now.'}`;
}
// The engine speaks of "this season"; outside the season its figures are about the next one.
const nextSeason = (x) => (typeof x === 'string' ? x.replace(/\bthis season\b/g, 'next season') : Array.isArray(x) ? x.map(nextSeason) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, nextSeason(v)])) : x);
export const STALE_HOLD = 'This waits: your own rankings list is too old to act on.';

// What the data does not say, in plain sentences (warn: true changes how far to trust the advice).
function missingList(built, { picksKnown, pickRows, scoringNote }) {
  const out = [], add = (text, warn = false) => out.push({ text, warn });
  if (!picksKnown) add('Traded picks could not be loaded, so who holds which draft pick is unknown. No pick appears in your draft capital or in any trade, and the direction was read without picks.', true);
  if (!pickRows.length) add('FantasyCalc sent no draft pick prices this time: picks are priced from the engine\'s own pick table.', true);
  const rostered = built.L.teams.flatMap((t) => t.players), priced = rostered.filter((id) => built.list.has(id)).length;
  add(`${priced} of ${rostered.length} rostered players have a FantasyCalc price.${priced < PRICED_ENOUGH * rostered.length ? ' Too many are missing: treat every figure and trade as weak.' : ''}`, priced < PRICED_ENOUGH * rostered.length);
  add(built.summary.format === 'Superflex' ? 'Read as a Superflex league: a second quarterback can start.' : 'Read as a 1QB league: only one quarterback starts.');
  if (scoringNote) add(`Your rankings list may not fit this league: ${scoringNote}.`, true);
  if (built.playoffs) add('Weekly points and title chances are estimates for next season, with the rosters as they are today.');
  else if (built.offseason) add('Off-season: no games are being played. Weekly points and title chances are estimates for next season, and the trade deadline does not apply.');
  add('No draft order is loaded: every pick slot is projected from how strong its original team is.');
  return out;
}

// built: buildTradeLab(); built.picksKnown false when traded picks did not load. stale: the owner's own list is too old (built without it).
export function createGm({ built, params, pickRows = null, direction = null, stale = false, scoringNote = null, sims = SIMS }) {
  const rows = pickRows ?? [], picksKnown = built.picksKnown !== false;
  const source = { key: String(built.L.league.league_id), params, rows, desks: new Map(), words: { priceList: "FantasyCalc's values" }, scrub: (t) => String(t),
    forTeam: (id) => (id === built.me ? built : { ...built, me: id, views: null }) }; // your own list is yours alone: never another manager's opinion
  let ctx = null;
  const open = () => (ctx ??= openContext(source, { me: built.me, direction, sims }));
  const say = (x) => (built.offseason ? nextSeason(x) : x), plan = planText(built);
  const names = (list) => list.map((a) => (isPick(a) && a.ownerRosterId !== undefined ? `${assetLabel(open().D, a)} (slot projected)` : assetLabel(open().D, a)));
  const who = (ids) => ids.map((id) => open().D.who(String(id))?.name ?? String(id));

  function team() {
    const c = open(), v = teamView(c), d = v.direction, p = v.picks;
    const why = picksKnown ? d.why : d.why.map((t) => t.replace(/, picks \d+% of the team's value.*$/, '; draft picks unknown.'));
    const held = picksOf(c, c.me);
    const back = built.offseason ? Math.max(0, v.lineup.active + v.lineup.ir - v.lineup.rosterLimit) : 0;
    return say({
      name: v.name, record: v.record, sims: c.sims,
      direction: { label: d.label, auto: d.auto, overridden: d.overridden, mode: d.mode, text: d.text, why, effects: d.effects, border: [d.border?.label.text, d.border?.mode.text].filter(Boolean).join(' ') || null },
      window: v.window,
      title: chanceWords(v.lineup.title, d.border?.titleNoise), playoffs: chanceWords(v.lineup.playoffs, d.border?.playoffsNoise),
      roster: `${v.lineup.active} active + ${v.lineup.taxi} taxi + ${v.lineup.ir} IR (active limit ${v.lineup.rosterLimit})`,
      rosterNote: back ? `${v.lineup.ir ? `When your ${v.lineup.ir === 1 ? 'player on injured reserve comes' : `${v.lineup.ir} players on injured reserve come`} back, ${back} ${back === 1 ? 'player has' : 'players have'} to go` : `Your roster is ${back} ${back === 1 ? 'player' : 'players'} over the limit`}. That is not charged to any trade here; only extra cuts are.` : null, plan,
      positions: v.positions.map((x) => ({ pos: x.pos, rank: x.rank, of: x.of, tag: x.tag, points: x.points, leader: x.leader, notes: x.notes })),
      aging: v.aging.map((a) => ({ name: a.name, pos: a.pos, age: a.age, now: a.now, later: a.later / v.avgDrift })),
      lineup: { rank: v.lineup.rank, of: v.lineup.of, points: v.lineup.total, benchRank: v.lineup.benchRank, active: v.lineup.active, limit: v.lineup.rosterLimit, taxi: v.lineup.taxi, ir: v.lineup.ir },
      picks: picksKnown ? { known: true, state: p.state, held: p.held, own: p.own, rank: p.mine.rank, of: p.ranked, average: p.average,
        rows: held.map((h) => { const r = p.rows.find((x) => x.key === h.key); return { key: h.key, label: h.label.replace(' (own)', ' (yours)'), market: r?.status === 'open' ? r.market ?? null : null, expected: r?.status === 'open' ? r.expected : null, text: r?.text ?? null }; }), pickNotes: p.notes }
        : { known: false, rows: [] },
      pickNote: c.market ? pickNote(c.market.summary) : null,
      blocked: blockedReason(built), stale,
      missing: missingList(built, { picksKnown, pickRows: rows, scoringNote }),
      notes: built.notes, offseason: built.offseason, inSeason: built.inSeason, week: built.week, format: built.summary.format, teams: built.summary.teams, taxiSlots: built.summary.taxiSlots, reserveSlots: built.summary.reserveSlots, planning: !!built.playoffs,
    });
  }

  async function moves(onStep = () => {}) {
    if (stale) return { onHold: true, text: STALE_HOLD };
    const c = open(), blocked = blockedReason(built); if (blocked) return { blocked };
    const o = await opportunitiesFor(c, { onStep });
    const items = o.items.filter((x) => x.type === 'trade').map((x) => ({
      id: x.id, title: x.title, goal: x.goal, counter: x.counter, firstMove: x.firstMove, partner: x.partner, partnerName: x.partnerName, giveKeys: x.giveKeys, getKeys: x.getKeys,
      give: names(sideOf(c, x.trade, 'gives')), get: names(sideOf(c, x.trade, 'gets')),
      points: x.numbers.points, nextYear: x.numbers.nextYear, nextYearCounted: x.numbers.nextYearCounted, titleText: x.numbers.title.text, partnerTitle: x.numbers.partnerTitle.short,
      mine: x.accept.mine, theirs: x.accept.theirs, beyond: x.beyond?.text ?? null,
      table: { rows: x.table.rows.map((r) => ({ side: r.side, label: r.label, price: r.price, effect: r.effect, note: r.note })), total: x.table.total },
      cuts: x.roster.cuts.map((k) => k.name), taxi: x.roster.taxi, reserve: x.roster.reserve, partnerCuts: x.partnerCuts.map((k) => k.name),
      answers: plainAnswers(x.answers),
    }));
    const h = o.hold;
    return say({ offseason: built.offseason, items, scale: SCALES.engine, hold: h ? { title: h.title, why: h.answers.why } : null, none: o.none ? { reasons: o.none.reasons } : null, checked: o.searched.candidates });
  }

  function targets() {
    if (stale) return { onHold: true, text: STALE_HOLD };
    const c = open(); const blocked = blockedReason(built); return c.D.dynasty ? say({ ...(built.L.league.settings?.disable_trades ? { onHold: true, text: blocked } : buySell(c.D)), blocked }) : null;
  }

  // Every team and what it holds, for building an offer.
  function offerOptions() {
    const c = open(), D = c.D;
    return { me: c.me, teams: built.L.teams.map((t) => ({ id: t.rosterId, name: t.name,
      assets: [...D.assetsOf(D.team.get(t.rosterId))].sort((x, y) => D.worth(y).price - D.worth(x).price).map((a) => ({ key: String(keyOf(a)), label: names([a])[0] })) })) };
  }

  async function offer({ partner, give = [], get = [] }) {
    if (stale) return { onHold: true, text: STALE_HOLD };
    const c = open(), D = c.D, blocked = blockedReason(built); if (blocked) return { say: 'impossible', lines: [blocked] };
    const ev = await evaluateOffer(c, { partner, give, get });
    if (ev.say === 'impossible') return { say: 'impossible', lines: ev.lines };
    const decision = verdictOf(ev), theirCuts = (trade) => who(D.evaluate(trade, { method: 'linear' })[partner].utility.cuts);
    const column = (x, extra = {}) => ({ points: x.points, title: x.titleChange?.text ?? null, nextYear: x.nextYear, marketGive: x.marketGive, marketGet: x.marketGet, cuts: x.cuts, taxi: x.taxi, reserve: x.ir, ...extra });
    const counter = ev.columns.counter;
    return say({
      say: ev.say, decision, verdict: VERDICTS[decision], heading: headingOf(ev), partnerName: ev.partnerName, give: ev.give, get: ev.get, titleText: ev.title?.text ?? null,
      accept: column(ev.columns.accept, { partnerCuts: theirCuts(ev.offer) }),
      counter: counter ? column(counter, { give: counter.give, get: counter.get, giveKeys: counter.giveKeys, getKeys: counter.getKeys, partnerCuts: theirCuts(counter.trade), fromSearch: !!counter.fromSearch }) : null,
      answers: plainAnswers(ev.answers), lines: ev.lines,
    });
  }

  return { team, moves, targets, offerOptions, offer };
}
const sideOf = (ctx, trade, side) => trade.legs.filter((l) => (side === 'gives' ? l.from : l.to) === ctx.me).flatMap((l) => l.assets);
const plainAnswers = (a) => ({ do: a.do, why: a.why, theyAgree: a.theyAgree, givingUp: a.givingUp, couldChange: a.couldChange, confidence: a.confidence.text });
