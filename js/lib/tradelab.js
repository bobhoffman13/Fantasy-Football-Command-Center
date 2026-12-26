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
export async function runTradeLab(built, { params, pickRows = null, onProgress = () => {}, cancelled = () => false, sims = SIMS, show = SHOW } = {}) {
  const t0 = Date.now();
  const [desk, trades, context, picksMod, leagueMod] = await Promise.all([import('../../prototypes/trade/d-trades/desk.mjs'), import('../../prototypes/trade/d-trades/trades.mjs'), import('../../prototypes/trade/d-trades/context.mjs'),
    import('../../prototypes/trade/c-picks/picks.mjs'), import('../../test/shared/js/league.mjs')]);
  onProgress({ done: 0, total: 1, label: 'Setting up the league' }); await tick();
  const market = marketPickValue(built, pickRows, params.picks, { desk, picksMod, leagueMod });
  const D = desk.createTradeDesk(built.L, { me: built.me, week: built.week, inSeason: built.inSeason, aging: params.aging, picks: params.picks, sims, list: built.list, views: built.views, ...(market ? { pickValue: market.pickValue } : {}) });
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
  const withMarket = context.withContext(D, picked, built.raw), mine = context.rosterSummary(D, built.me);
  return { cancelled: false, ms: Date.now() - t0, blocked: stop, pickPrices: market ? market.summary : null,
    roster: { ...mine, best: mine.best.map((r) => ({ ...r, name: D.who(r.id)?.name ?? r.id })), notes: describeRosterShort(mine) }, proposals: withMarket.map((p) => present(D, p, trades, context, built)), candidates: found.length, error: error ? String(error.message || error) : null };
}
// Pick prices from FantasyCalc's pick rows. FantasyCalc's number is turned into the rank it would have among the league's listed players (between the two
// players it falls between), and that rank into the lab's price, exactly as a player is priced. Growth over the next two years keeps the shape of the pick table.
// Returns null when there is nothing to use. mods: the engine modules (desk, picksMod, leagueMod), passed in so this file loads none of them up front.
export function marketPickValue(built, rows, picksParams, { desk, picksMod, leagueMod }) {
  const L = built?.L; if (!rows?.length || !picksParams || !L || leagueMod.leagueKind(L.league) !== 'dynasty' || !built.list?.size) return null;
  const format = leagueMod.isSuperflex(L.league) ? 'superflex' : 'oneQb', prices = picksMod.pricesFromNames(rows, { source: 'FantasyCalc', format, n: L.teams.length });
  if (!prices.used) return null;
  const board = picksMod.createPicks({ params: picksParams, league: L.league, teams: L.teams, nextDraft: leagueMod.nextDraftOf(L), prices });
  const values = [...built.list.values()].filter((v) => v > 0).sort((a, b) => b - a), last = Math.max(values.length, desk.CURVE.unlisted);
  const rankOf = (x) => { if (x >= values[0]) return 1; for (let i = 0; i + 1 < values.length; i++) if (x >= values[i + 1]) return i + 1 + (values[i] - x) / (values[i] - values[i + 1] || 1); return last; };
  const seen = new Map(); let priced = 0, fallback = 0;
  const pickValue = (pick) => {
    const k = desk.keyOf(pick); if (seen.has(k)) return seen.get(k);
    const v = board.pickValue(pick), e = board.evaluate(pick); let out = v;
    if (e.status !== 'used' && e.market > 0 && e.price > 0) { const price = desk.rankToValue(rankOf(e.market)); out = { ...v, price, price12: v.price12 * (price / e.price), price24: v.price24 * (price / e.price), market: e.market, source: 'FantasyCalc' }; priced++; }
    else if (e.status !== 'used') fallback++;
    seen.set(k, out); return out;
  };
  return { pickValue, summary: { source: 'FantasyCalc', rows: prices.used, get priced() { return priced; }, get fallback() { return fallback; } } };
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
