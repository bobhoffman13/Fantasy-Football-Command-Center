// Trade lab (prototype) runner: puts the prototype trade desk (prototypes/trade/) to work on data the app already loaded.
// The engine modules are imported only when the lab is opened, so the rest of the app never pays for them. Everything here is display or calculation:
// nothing is sent to Sleeper, nothing is stored.
import { buildTradeLab } from '../../prototypes/trade/adapter.mjs';

export { buildTradeLab };
const PARAM_FILES = ['ppg', 'aging', 'picks'];
const SIMS = 400;   // season simulations behind each title chance: a phone can afford this, the lab's 1500 is for research
const SHOW = 8;     // proposals shown
const PER_PARTNER = 3;
let paramCache = null;

// fetchJson(url) -> parsed JSON. In the browser: fetch; tests pass a file reader. Parameters are static files of the app itself.
export async function loadLabParams(fetchJson = defaultFetch) {
  if (paramCache) return paramCache;
  const got = await Promise.all(PARAM_FILES.map((n) => fetchJson(new URL(`../../prototypes/trade/shared/params/${n}.json`, import.meta.url).href)));
  const out = Object.fromEntries(PARAM_FILES.map((n, i) => [n, got[i]]));
  if (fetchJson === defaultFetch) paramCache = out;
  return out;
}
async function defaultFetch(url) { const r = await fetch(url); if (!r.ok) throw new Error(`Could not load ${url.split('/').pop()} (${r.status}).`); return r.json(); }

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const signed = (x, d = 1) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(d)}`;
const whole = (x) => `${x >= 0 ? '+' : '-'}${Math.round(Math.abs(x)).toLocaleString('en-US')}`;

// built: the result of buildTradeLab(). options.params: loadLabParams() result. onProgress({ done, total, label }), cancelled() -> true to stop early.
// pickRows: FantasyCalc's own pick rows ([{ name, value }], getConsensusValues(...).picks). With them every pick costs what that list says, put on the lab's
// price scale like a player of the same FantasyCalc value; without them (or for a round the list does not price) the lab's pick table decides, as before.
// direction: a label of prototypes/trade/d-trades/direction.mjs LABELS chosen by the owner, or null for the lab's own reading.
export async function runTradeLab(built, { params, pickRows = null, direction = null, onProgress = () => {}, cancelled = () => false, sims = SIMS, show = SHOW } = {}) {
  const t0 = Date.now();
  const [desk, trades, context, picksMod, leagueMod, dir, tg, valuation] = await Promise.all([import('../../prototypes/trade/d-trades/desk.mjs'), import('../../prototypes/trade/d-trades/trades.mjs'), import('../../prototypes/trade/d-trades/context.mjs'),
    import('../../prototypes/trade/c-picks/picks.mjs'), import('../../test/shared/js/league.mjs'), import('../../prototypes/trade/d-trades/direction.mjs'), import('../../prototypes/trade/d-trades/targets.mjs'), import('../../prototypes/trade/c-picks/valuation.mjs')]);
  onProgress({ done: 0, total: 1, label: 'Setting up the league' }); await tick();
  const market = marketPickValue(built, pickRows, params.picks, { desk, picksMod, leagueMod });
  const make = (modes) => desk.createTradeDesk(built.L, { me: built.me, week: built.week, inSeason: built.inSeason, aging: params.aging, picks: params.picks, sims, list: built.list, views: built.views, modes, ...(market ? { pickValue: market.pickValue } : {}) });
  let D = make({}); const read = dir.teamDirection(D, built.me, { override: direction });
  if (read.mode !== D.profile(built.me).mode) D = make({ [built.me]: read.mode }); // the owner's label changes the desk's mode for their own team only
  if (market) for (const t of built.L.teams) for (const p of D.team.get(t.rosterId)?.picks ?? []) D.worth(p); // every pick priced once, so the pick note counts them all
  const partners = built.L.teams.map((t) => t.rosterId).filter((id) => id !== built.me), found = [];
  let error = null;
  const stop = blockedReason(built), search = stop ? [] : partners;
  for (let i = 0; i < search.length; i++) {
    if (cancelled()) return { cancelled: true };
    onProgress({ done: i, total: partners.length, label: `Looking at ${D.team.get(search[i]).name}` }); await tick(); // let the screen paint between partners
    try { found.push(...trades.findTrades(D, { partners: [search[i]], show: PER_PARTNER + 1, keep: 4, tries: 12, improve: 8 })); } catch (e) { error = e; }
  }
  onProgress({ done: search.length, total: search.length, label: 'Done' });
  const score = (p) => p.gain * (p.direction?.often ?? 1), seen = new Map(), picked = [];
  for (const p of found.sort((a, b) => score(b) - score(a))) { // the same target once, the same main piece of yours at most twice
    const t = `>${p.head}`, m = `<${p.mine}`; if ((seen.get(t) ?? 0) >= 1 || (seen.get(m) ?? 0) >= 2) continue; seen.set(t, 1); seen.set(m, (seen.get(m) ?? 0) + 1); picked.push(p);
    if (picked.length >= show) break;
  }
  let pickValues = null; try { pickValues = comparePicks(built, pickRows, params.picks, { picksMod, leagueMod, valuation }, { mode: D.profile(built.me).mode }); } catch { pickValues = null; } // a side view: never stops the lab
  let targets = null, targetsError = null; try { targets = D.dynasty ? tg.buySell(D) : null; } catch (e) { targetsError = String(e?.message || e); }
  const withMarket = context.withContext(D, picked, built.raw), mine = context.rosterSummary(D, built.me);
  return { cancelled: false, ms: Date.now() - t0, blocked: stop, pickPrices: market ? market.summary : null, pickValues, direction: read, desk: D, targets, targetsError,
    roster: { ...mine, best: mine.best.map((r) => ({ ...r, name: D.who(r.id)?.name ?? r.id })), notes: describeRosterShort(mine) }, proposals: withMarket.map((p) => present(D, p, trades, context, built)), candidates: found.length, error: error ? String(error.message || error) : null };
}
// Pick prices from FantasyCalc's pick rows. FantasyCalc's number is turned into the rank it would have among the league's listed players (between the two
// players it falls between), and that rank into the lab's price, exactly as a player is priced. Growth over the next two years keeps the shape of the pick table.
// Returns null when there is nothing to use. mods: the engine modules (desk, picksMod, leagueMod), passed in so this file loads none of them up front.
export function marketPickValue(built, rows, picksParams, { desk, picksMod, leagueMod }) {
  const L = built?.L; if (!rows?.length || !picksParams || !L || leagueMod.leagueKind(L.league) !== 'dynasty' || !built.list?.size) return null;
  const format = leagueMod.isSuperflex(L.league) ? 'superflex' : 'oneQb', prices = picksMod.pricesFromNames(rows, { source: 'FantasyCalc', format, n: L.teams.length });
  if (!prices.used) return null;
  const board = picksMod.createPicks({ params: picksParams, league: L.league, teams: L.teams, nextDraft: leagueMod.nextDraftOf(L), prices, weeksPlayed: weeksPlayedOf(built, leagueMod) }); // the record firms up the slot as weeks are played
  const values = [...built.list.values()].filter((v) => v > 0).sort((a, b) => b - a), last = Math.max(values.length, desk.CURVE.unlisted);
  const rankOf = (x) => { if (x >= values[0]) return 1; for (let i = 0; i + 1 < values.length; i++) if (x >= values[i + 1]) return i + 1 + (values[i] - x) / (values[i] - values[i + 1] || 1); return last; };
  const seen = new Map(); let priced = 0, fallback = 0;
  const nextDraft = leagueMod.nextDraftOf(L);
  const pickValue = (pick) => {
    const k = desk.keyOf(pick); if (seen.has(k)) return seen.get(k);
    const q = withConfirmedSlot(built, pick, nextDraft), v = board.pickValue(q), e = board.evaluate(q); let out = v;
    if (e.status !== 'used' && e.market > 0 && e.price > 0) { const price = desk.rankToValue(rankOf(e.market)); out = { ...v, price, price12: v.price12 * (price / e.price), price24: v.price24 * (price / e.price), market: e.market, source: 'FantasyCalc' }; priced++; }
    else if (e.status !== 'used') fallback++;
    seen.set(k, out); return out;
  };
  return { pickValue, summary: { source: 'FantasyCalc', rows: prices.used, get priced() { return priced; }, get fallback() { return fallback; } } };
}

// Your own picks valued four ways side by side (prototypes/trade/c-picks/valuation.mjs, PICK-VALUATION.md), on FantasyCalc's own scale; nothing chosen for you.
// Every pick is projected by its ORIGINAL team's strength, with the same correlation the lab's pick board uses. mode: the desk's mode for your team.
// Returns null without readable pick rows or outside dynasty; else { rows: [{ key, label, from, v, text }], notes }.
export function comparePicks(built, rows, picksParams, { picksMod, leagueMod, valuation }, { mode = 'middle' } = {}) {
  const L = built?.L; if (!rows?.length || !picksParams || !L || leagueMod.leagueKind(L.league) !== 'dynasty') return null;
  const n = L.teams.length, market = valuation.readMarket(rows, { n }); if (!Object.keys(market).length) return null;
  const nextDraft = leagueMod.nextDraftOf(L), board = picksMod.createPicks({ params: picksParams, league: L.league, teams: L.teams, nextDraft, weeksPlayed: weeksPlayedOf(built, leagueMod) });
  const strengths = L.teams.map((t) => ({ rosterId: t.rosterId, strength: t.strength })), byAhead = new Map(), teamIds = L.teams.map((t) => t.rosterId), name = (id) => L.teams.find((t) => t.rosterId === id)?.name ?? `team ${id}`;
  const projection = (ahead) => { if (!byAhead.has(ahead)) byAhead.set(ahead, valuation.projectLeague(strengths, { r: board.correlationAt(ahead), n })); return byAhead.get(ahead); };
  const mine = (L.teams.find((t) => t.rosterId === built.me)?.picks ?? []).filter((p) => !p.used && Number(p.season) >= nextDraft).sort((a, b) => a.season - b.season || a.round - b.round);
  const out = mine.map((p) => {
    const v = valuation.valuePick({ market, pick: withConfirmedSlot(built, p, nextDraft), n, nextDraft, projection: projection(Math.max(0, p.season - nextDraft)), mode, teamIds }), label = `${p.season} round ${p.round}${p.origRosterId !== built.me ? ` (from ${name(p.origRosterId)})` : ''}`;
    return { key: `${p.season}.${p.round}.${p.origRosterId}`, label, from: p.origRosterId, v, text: valuation.describe(v, label) };
  });
  return { rows: out, mode, weeksPlayed: weeksPlayedOf(built, leagueMod), notes: [
    'Plain market price: what FantasyCalc lists for a pick of that round and year, whoever\'s pick it is. Expected worth: what the pick should be worth once the draft order is known, from how strong its original team is.',
    'Price for this pick: in between; the surer we are of the slot, the closer it is to the expected worth. FantasyCalc lists a pick of unknown slot well below the average of its Early, Mid and Late prices. Whether that is a real discount or a quirk of its data is not known, so both are shown.',
    `The buy and sell figures are a rough guide, not advice. Your direction (${mode}) moves your own value by ${Math.round(100 * (valuation.UTILITY.value[mode] - 1))}%, a judgement, not measured.`] };
}

// Games played that decide the next draft, from the records themselves (median of wins + losses + ties, per weekly game), so the projection's confidence
// always matches the strength it projects from (adapter.mjs: the record after 3 games). Out of season Sleeper keeps the finished records, so the order is
// then as settled as the regular season makes it (14 games: r 0.99). Not the league's status: a complete league without records has no record-based strength.
// Playoff results are not read: for playoff teams only Sleeper's confirmed draft order (built.draftSlots) settles the slot.
export function weeksPlayedOf(built, leagueMod) {
  const L = built?.L; if (!L) return 0;
  const g = L.teams.map((t) => Number(t.record?.wins ?? 0) + Number(t.record?.losses ?? 0) + Number(t.record?.ties ?? 0)).filter(Number.isFinite).sort((a, b) => a - b);
  if (!g.length) return 0;
  const median = (g[(g.length - 1) >> 1] + g[g.length >> 1]) / 2;
  return Math.max(0, Math.round(median / leagueMod.gamesPerWeek(L.league)));
}
// A confirmed slot for a pick of the next draft: built.draftSlots, Map(original roster id -> slot in the round), from Sleeper's draft (slot_to_roster_id)
// when the caller has it. The lab view does not load it yet, so today every pick is projected.
export function withConfirmedSlot(built, pick, nextDraft) {
  const s = built?.draftSlots?.get?.(Number(pick?.origRosterId)), n = built?.L?.teams?.length ?? 0;
  return !pick?.slot && Number(pick?.season) === Number(nextDraft) && Number.isInteger(s) && s >= 1 && s <= n ? { ...pick, slot: s } : pick;
}

// Rules of the league that make every proposal impossible today (the engine would reject each one with the same reason).
export function blockedReason(built) {
  const set = built.L.league.settings || {}, last = Number(set.trade_deadline) || 99;
  if (set.disable_trades) return 'Trading is switched off in this league.';
  if (built.inSeason && last < 99 && built.week > last) return `The trade deadline of this league was week ${last}; no trade can be offered before the offseason.`;
  return null;
}
const describeRosterShort = (s) => `${s.name}: ${s.text} (active limit ${s.limit})`;

// One proposal as plain data for the screen.
export function present(D, p, trades, context, built) {
  const me = built.me, side = p.sides[me], partnerId = p.partner, other = p.sides[partnerId], names = (l) => l.map((a) => trades.label(D, a));
  const stat = (s) => ({ points: s.utility.lineupPerWeek, nextYear: D.dynasty ? s.longTerm.price12 : 0, send: s.market.give, get: s.market.get });
  const line = (who, s) => { const x = stat(s); return `${who}: ${signed(x.points)} points a week, next-year value ${whole(x.nextYear)} (market ${Math.round(x.send).toLocaleString('en-US')} out, ${Math.round(x.get).toLocaleString('en-US')} in)`; };
  const forced = [...context.rosterNotes(D, side), ...context.rosterNotes(D, other, other.name)];
  return {
    key: p.key, goal: p.goal, partnerId, partner: other.name, give: names(side.gives), get: names(side.gets),
    you: line('You', side), them: line(other.name, other), youStat: stat(side), themStat: stat(other),
    forced, market: p.context?.text ?? '', lopsided: !!p.context?.lopsided, short: trades.describeShort(D, p).slice(1),
    warnings: (p.warnings ?? []).filter((w) => w.code !== 'price').map((w) => w.text),
  };
}

// ---- an offer someone sent you (or one you are thinking of): take, ask for more, change, or say no (d-trades/answer.mjs), with the three kinds of value apart.
// out: a runTradeLab() result (its desk). give / get: keys of your assets and of the partner's (player id, or season.round.originalTeam for a pick).
// A market value: what the consensus list (FantasyCalc) says each side costs today. B next-year value: what is expected to be left of that difference in a year,
// with the market's own drift (`lasting`, REAL, 15,698 accepted trades) and the engine's age and pick opinion as far as it is trusted. C your position: the weekly line-up
// change for your team and whether the trade fits your direction. A cheaper price (A) alone is no sign of a good trade: it counts only as far as B keeps it.
export async function judgeOffer(out, built, { partner, give = [], get = [] }) {
  const D = out?.desk; if (!D) throw new Error('Run the lab first.');
  const [desk, ans] = await Promise.all([import('../../prototypes/trade/d-trades/desk.mjs'), import('../../prototypes/trade/d-trades/answer.mjs')]);
  const pick = (id, keys) => { const t = D.team.get(id), all = t ? D.assetsOf(t) : []; return keys.map((k) => all.find((a) => desk.keyOf(a) === String(k)) ?? null); };
  const S = pick(built.me, give), T = pick(partner, get);
  if (!D.team.get(partner) || partner === built.me) return { say: 'impossible', lines: ['Choose another team.'] };
  if (!S.length || !T.length) return { say: 'impossible', lines: ['Choose at least one piece on each side.'] };
  if (S.includes(null) || T.includes(null)) return { say: 'impossible', lines: ['A piece is no longer on that roster. Run the lab again.'] };
  const offer = desk.twoTeam(built.me, partner, S, T), r = ans.answer(D, offer, { raw: built.raw }), lines = ans.describeAnswer(D, r);
  if (r.say === 'impossible') return { say: r.say, lines };
  const e = r.sides[built.me], lasting = D.params.lasting.value;
  const values = {
    market: { give: e.market.give, get: e.market.get, net: e.market.get - e.market.give, text: `A. Market today: you send ${Math.round(e.market.give).toLocaleString('en-US')}, you get ${Math.round(e.market.get).toLocaleString('en-US')} on the lab's price scale (FantasyCalc ranks put on the curve of real trades), so not the same numbers as FantasyCalc's own.` },
    nextYear: D.dynasty ? { net: r.later, full: e.longTerm.price12, text: `B. Next year: ${whole(r.later)} of value expected to be left, the same figure as above (about ${Math.round(100 * lasting)}% of a price gap lasts a year; the engine's age and pick view are included, your own rankings are not (they did not forecast price); a gain counts at only part of its size, a loss in full).` } : null,
    yours: { points: e.utility.lineupPerWeek, mode: e.mode, text: `C. For your team (${out.direction?.label ?? e.mode}): ${signed(e.utility.lineupPerWeek)} line-up points a week.` },
  };
  const cheapOnly = D.dynasty && values.market.net > 0.05 * Math.max(1, values.market.give) && values.nextYear.net <= 0 ? `You pay less than the market price, but none of that is expected to last a year: the discount itself is no reason to accept${r.say === 'take' ? '; the reason here is the weekly points (C)' : ''}.` : null;
  return { say: r.say, lines, values, notes: [cheapOnly].filter(Boolean), raw: r };
}

// Where the pick prices came from, from what the run actually used (not from whether rows arrived).
export function pickNote(p) {
  if (!p) return 'Picks are priced from the lab\'s pick table: FantasyCalc\'s pick values were missing or could not be read this time.';
  if (!p.priced) return `FantasyCalc gave ${p.rows} readable pick values, but none matched a pick in this league; picks are priced from the lab's pick table.`;
  return `${p.priced} pick${p.priced === 1 ? ' is' : 's are'} priced from FantasyCalc's own pick values (${p.rows} readable rows), on the same scale as the players${p.fallback ? `; ${p.fallback} that it does not price use the lab's pick table` : ''}.`;
}
