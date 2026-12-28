// Where will each draft pick of a league be selected, and how sure are we? Pure functions, browser and Node: no network, no file, no clock.
// Takes the plain shapes the app's read-only Sleeper calls already return (js/api/sleeper.js: league, rosters, drafts, a draft object, traded picks)
// and says, per pick: status = confirmed | configured | projected | unknown, the slot (or most likely slot and range), a one-sentence `why` and the `inputs`.
//
//   const out = positionPicks({ league, rosters, drafts, tradedPicks, bracket, config, params });   // params = shared/params/picks.json, passed in
//   const priced = valuePositions(out, { market: readMarket(rows, { n }), mode: 'middle' });      // joins B (main), A, D, C (experimental)
//
// Precedence: confirmed (Sleeper's own draft object) > configured (an override the owner typed into `config`) > projected (from results) > unknown.
// A configured slot that contradicts a confirmed one is REPORTED on the pick (`flags.conflict`), never hidden. A traded pick's slot follows its ORIGINAL roster.
// `slot` is the draft column (Sleeper's slot_to_roster_id key); `pickInRound` is the place inside the round (the same in a linear draft, reversed in the
// even rounds of a snake draft) and is what the price tiers use. Whatever is not known stays null: no slot is ever invented.
import { createPicks } from './picks.mjs';
import { slotInfo, methods, rowsFor, UTILITY } from './valuation.mjs';
import { gamesPerWeek } from '../../../test/shared/js/league.mjs';

const num = (x) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
const pts = (s, k) => (num(s?.[k]) === null ? null : num(s[k]) + (num(s[`${k}_decimal`]) ?? 0) / 100); // Sleeper keeps fpts and fpts_decimal apart
const pad = (n) => String(n).padStart(2, '0'), ord = (k) => `${k}${k % 100 >= 11 && k % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][k % 10] ?? 'th'}`;
export const DEFAULTS = { orderRule: 'standings', playoffOrder: 'finish', draftType: 'linear', projectAhead: 1, regularSeasonWeeks: 14, seasonsShown: 3, rounds: null, defaultRounds: 4 };

/** draft column -> place inside the round. Snake: even rounds run backwards. */
export const pickInRound = (column, round, n, type) => (type === 'snake' && round % 2 === 0 ? n + 1 - column : column);
const spread = (p, round, type) => (type === 'snake' && round % 2 === 0 ? [...p].reverse() : p);

// ------------------------------------------------------------------ results
function readTeams(rosters, n, issues) {
  const list = (rosters ?? []).map((r) => {
    const s = r.settings ?? {}, w = num(s.wins), l = num(s.losses), t = num(s.ties) ?? 0, ok = w !== null && l !== null, games = ok ? w + l + t : null;
    return { id: Number(r.roster_id), w, l, t, games, ok, pf: pts(s, 'fpts'), pp: pts(s, 'ppts'), pct: ok ? (games > 0 ? (w + t / 2) / games : 0) : null };
  });
  if (list.length !== n) issues.push(`The league has ${n} teams but ${list.length} rosters were given.`);
  if (new Set(list.map((t) => t.id)).size !== list.length) issues.push('Two rosters share a roster id.');
  return list;
}
// Worst first. Equal on every key = tied: a tie is never broken by roster id or by the order of the list.
const cmpStand = (a, b) => a.pct - b.pct || (a.pf ?? 0) - (b.pf ?? 0), cmpPP = (a, b) => (a.pp ?? 0) - (b.pp ?? 0) || (a.pf ?? 0) - (b.pf ?? 0);
function groups(sorted, cmp) { const out = []; for (const t of sorted) { const g = out.at(-1); if (g && cmp(g[0], t) === 0) g.push(t); else out.push([t]); } return out; }

/** Playoff results from Sleeper's winners_bracket rows [{ r, m, t1, t2, w, l, p? }]. Usable only when every game is decided.
 *  ASSUMED row shape (the app does not fetch it today): t1/t2/w/l are roster ids, r the round, p the place the game decides (1 = final). */
export function readBracket(bracket) {
  if (!Array.isArray(bracket) || !bracket.length) return null;
  const teams = new Set(), place = new Map(), out = new Map(); let open = 0;
  for (const g of bracket) {
    for (const x of [g.t1, g.t2]) if (Number.isInteger(x)) teams.add(x);
    if (!Number.isInteger(g.w) || !Number.isInteger(g.l)) { open++; continue; }
    out.set(g.l, Math.max(out.get(g.l) ?? 0, g.r ?? 0));
    if (Number.isInteger(g.p)) { place.set(g.w, g.p); place.set(g.l, g.p + 1); }
  }
  return { teams, place, eliminated: out, final: open === 0 && teams.size > 0 };
}

/** Draft order of a finished regular season: Map(rosterId -> { lo, hi, slot, mostLikely, tied, lineTie, playoff, byRecord }) in draft columns (1 = first).
 *  Non-playoff teams first, worst first by the rule; then playoff teams, champion last. slot is null whenever a range is all that can be said. */
function finalOrder(T, { rule, p, bracket }) {
  const n = T.length, res = new Map(), cmpRule = rule === 'potentialPoints' ? cmpPP : cmpStand;
  let set, tie = [], above = 0;
  if (bracket?.final) set = new Set(bracket.teams);
  else { // top p by record, then points for; a group of equals that straddles the line is reported, not split
    set = new Set(); const cut = Math.min(p, n);
    for (const g of groups([...T].sort(cmpStand), cmpStand).reverse()) { if (above + g.length <= cut) { g.forEach((t) => set.add(t.id)); above += g.length; } else { if (above < cut) tie = g; break; } }
  }
  const lineIn = tie.length ? p - above : 0, lineOut = tie.length - lineIn, k = n - p, blockStart = n - set.size - lineIn + 1;
  const non = T.filter((t) => !set.has(t.id) && !tie.includes(t)).sort(cmpRule);
  let pos = 1;
  for (const g of groups(non, cmpRule)) {
    const lo = pos, hi = pos + g.length - 1; pos = hi + 1;
    for (const t of g) res.set(t.id, { lo, hi: hi + lineOut, slot: lo === hi && !lineOut ? lo : null, tied: g.length > 1, lineTie: lineOut > 0, playoff: false });
  }
  for (const t of tie) res.set(t.id, { lo: rule === 'standings' ? pos : 1, hi: Math.min(n, k + lineIn), slot: null, tied: false, lineTie: true, playoff: null });
  const P = [...set].map((id) => T.find((t) => t.id === id)).filter(Boolean);
  if (bracket?.final) { // champion last; the later a team went out, the later its pick; same exit: record
    const key = (t) => (bracket.place.has(t.id) ? -bracket.place.get(t.id) : -100 + (bracket.eliminated.get(t.id) ?? 0));
    let at = blockStart;
    for (const g of groups([...P].sort((a, b) => key(a) - key(b) || cmpStand(a, b)), (a, b) => key(a) - key(b) || cmpStand(a, b))) {
      const lo = at, hi = at + g.length - 1; at = hi + 1;
      for (const t of g) res.set(t.id, { lo, hi, slot: lo === hi ? lo : null, mostLikely: lo, tied: g.length > 1, lineTie: false, playoff: true, byRecord: false });
    }
  } else { // no usable bracket: most likely by record, but the whole playoff block is possible
    let at = blockStart;
    for (const g of groups([...P].sort(cmpStand), cmpStand)) { for (const t of g) res.set(t.id, { lo: blockStart, hi: n, slot: null, mostLikely: at, tied: g.length > 1, lineTie: false, playoff: true, byRecord: true }); at += g.length; }
  }
  return res;
}

// ------------------------------------------------------------------ traded picks
/** Who holds each pick. Rows [{ season, round, roster_id (original), previous_owner_id, owner_id }]. Several rows for one pick are followed as a chain from
 *  the original owner; a chain that cannot be followed without guessing is reported and gives no holder. Returns Map('season|round|orig' -> info). */
export function resolveHolders(rows, rosterIds, issues = []) {
  const ids = new Set(rosterIds.map(Number)), by = new Map(), held = new Map();
  for (const r of rows ?? []) {
    const key = `${Number(r.season)}|${Number(r.round)}|${Number(r.roster_id)}`;
    if (![r.roster_id, r.owner_id].every((x) => ids.has(Number(x)))) { issues.push(`A traded-pick row for ${r.season} round ${r.round} names a roster that is not in this league (${r.roster_id} to ${r.owner_id}); it was ignored.`); continue; }
    if (!by.has(key)) by.set(key, []);
    by.get(key).push({ prev: num(r.previous_owner_id), owner: Number(r.owner_id), orig: Number(r.roster_id) });
  }
  for (const [key, all] of by) {
    const orig = all[0].orig, text = key.replaceAll('|', ' / '), seen = new Set(), list = all.filter((x) => { const s = `${x.prev}>${x.owner}`; if (seen.has(s)) return false; seen.add(s); return true; });
    if (list.length < all.length) issues.push(`Duplicate traded-pick rows for ${text}: counted once.`);
    if (list.length === 1) { held.set(key, { holder: list[0].owner, trades: 1, back: list[0].owner === orig, contradictory: false }); continue; }
    const left = [...list]; let cur = orig, trades = 0, ok = true;
    for (;;) {
      const next = left.filter((x) => x.prev === cur); if (!next.length) break;
      if (next.length > 1) { ok = false; break; }
      left.splice(left.indexOf(next[0]), 1); cur = next[0].owner; trades++;
    }
    if (ok && !left.length) held.set(key, { holder: cur, trades, back: cur === orig, contradictory: false });
    else { const candidates = [...new Set(list.map((x) => x.owner))]; held.set(key, { holder: null, trades: list.length, back: false, contradictory: true, candidates }); issues.push(`The traded-pick rows for ${text} contradict each other (holders ${candidates.join(', ')}); no holder is guessed.`); }
  }
  return held;
}

// ------------------------------------------------------------------ Sleeper's own order, and the owner's overrides
function draftFor(drafts, season, preferred) {
  const all = (drafts ?? []).filter((d) => String(d?.season) === String(season));
  if (preferred) { const d = all.find((x) => String(x.draft_id) === String(preferred)); return { draft: d ?? null, note: d ? null : `The draft ${preferred} named in the config was not found for ${season}.` }; }
  if (all.length <= 1) return { draft: all[0] ?? null, note: null };
  const rookie = all.filter((d) => Number(d.settings?.player_type) === 1);
  return rookie.length === 1 ? { draft: rookie[0], note: null } : { draft: null, note: `${all.length} drafts are listed for ${season} and none can be told apart as the rookie draft (set config.draftIds).` };
}
/** Sleeper's order for one draft as Map(rosterId -> column), or null. draft_order null or missing is NOT an order; a partial or doubled order is reported, not used. */
function readOrder(draft, rosters, n, issues) {
  if (!draft) return null;
  const has = (o) => o && typeof o === 'object' && Object.keys(o).length > 0;
  const fromSlots = has(draft.slot_to_roster_id) ? new Map(Object.entries(draft.slot_to_roster_id).map(([s, r]) => [Number(r), Number(s)])) : null;
  let fromUsers = null;
  if (has(draft.draft_order)) {
    fromUsers = new Map();
    for (const [uid, slot] of Object.entries(draft.draft_order)) { const r = (rosters ?? []).find((x) => x.owner_id != null && String(x.owner_id) === String(uid)); if (r) fromUsers.set(Number(r.roster_id), Number(slot)); }
  }
  const use = fromSlots ?? fromUsers; if (!use) return null;
  const cols = [...use.values()], ids = new Set((rosters ?? []).map((r) => Number(r.roster_id)));
  const bad = use.size !== n || new Set(cols).size !== cols.length || cols.some((c) => !(Number.isInteger(c) && c >= 1 && c <= n)) || [...use.keys()].some((r) => !ids.has(r));
  if (bad) { issues.push(`Sleeper's draft order for ${draft.season} is incomplete or inconsistent (${use.size} of ${n} teams placed); it is not treated as confirmed.`); return null; }
  if (fromSlots && fromUsers && [...use].some(([r, s]) => fromUsers.get(r) !== s)) issues.push(`Sleeper's draft_order and slot_to_roster_id disagree for ${draft.season}; slot_to_roster_id is used.`);
  return use;
}
/** config.overrides: [{ season, order: [rosterId at slot 1, 2, ...] }] for a whole order, or [{ season, round?, origRosterId, slot }] for single picks
 *  (round left out = every round). Slots are draft columns. Self-contradicting entries are dropped and reported. */
function readOverrides(list, n, ids, issues) {
  const whole = new Map(), single = new Map(), bad = new Set();
  for (const o of list ?? []) {
    const season = Number(o.season);
    if (Array.isArray(o.order)) {
      if (!(o.order.length === n && new Set(o.order.map(Number)).size === n && o.order.every((r) => ids.has(Number(r))))) { issues.push(`The configured order for ${season} is not a list of every team exactly once; it was ignored.`); continue; }
      if (whole.has(season) || bad.has(`whole|${season}`)) { whole.delete(season); bad.add(`whole|${season}`); issues.push(`Two configured orders for ${season}; neither is used.`); continue; }
      whole.set(season, new Map(o.order.map((r, i) => [Number(r), i + 1])));
    } else if (Number.isInteger(o.slot) && o.slot >= 1 && o.slot <= n && ids.has(Number(o.origRosterId))) {
      const k = `${season}|${o.round ? Number(o.round) : '*'}|${Number(o.origRosterId)}`;
      if (bad.has(k) || (single.has(k) && single.get(k) !== o.slot)) { single.delete(k); bad.add(k); issues.push(`Two different configured slots for ${k.replaceAll('|', ' / ')}; neither is used.`); } else single.set(k, o.slot);
    } else issues.push(`A configured pick override for ${season} is not valid (needs origRosterId and a slot from 1 to ${n}); it was ignored.`);
  }
  return { whole, single, bad };
}
function configuredColumn(ov, season, round, orig) {
  const k1 = `${season}|${round}|${orig}`, k2 = `${season}|*|${orig}`;
  if (ov.bad.has(k1) || ov.bad.has(k2)) return { dropped: true };
  const own = ov.single.get(k1) ?? ov.single.get(k2), all = ov.whole.get(season)?.get(orig) ?? null;
  if (own && all && own !== all) return { dropped: true, reason: 'a single-pick note and the whole-order note disagree' };
  return own ?? all ? { slot: own ?? all } : null;
}

// ------------------------------------------------------------------ the main function
/**
 * input: { league, rosters, drafts, tradedPicks, bracket, config, params, weeksPlayed? }
 *   league       Sleeper league: season, status ('pre_draft' | 'drafting' | 'in_season' | 'complete'), total_rosters, roster_positions, settings { playoff_teams, playoff_week_start, draft_rounds? }
 *   rosters      Sleeper rosters: roster_id, owner_id, settings { wins, losses, ties, fpts, fpts_decimal, ppts, ppts_decimal }, of the season that DECIDES the next draft
 *   drafts       FULL draft objects (getDraft, not the list: the list lacks the order): draft_id, season, status, type, settings.rounds, draft_order, slot_to_roster_id
 *   tradedPicks  getLeagueTradedPicks rows
 *   bracket      optional winners bracket rows (see readBracket); without it playoff teams are ordered by record and given a range
 *   config       { orderRule: 'standings'|'potentialPoints', playoffOrder: 'finish'|'record', draftType: 'linear'|'snake', rounds, nextDraft, seasons, projectAhead,
 *                  regularSeasonWeeks, draftIds: { season: id }, overrides, teamNames }
 *   params       shared/params/picks.json, needed only to forecast an unfinished season (or a season after the next)
 */
export function positionPicks({ league, rosters, drafts = [], tradedPicks = [], bracket = null, config = {}, params = null, weeksPlayed = null } = {}) {
  if (!league) throw new Error('positionPicks needs a league');
  const issues = [], n = Number(league.total_rosters) || (rosters ?? []).length, cfg = { ...DEFAULTS, ...config };
  const ruleAssumed = config.orderRule === undefined, playoffRuleAssumed = config.playoffOrder === undefined;
  let rule = cfg.orderRule; if (!['standings', 'potentialPoints'].includes(rule)) { issues.push(`Unknown order rule "${rule}": standings assumed.`); rule = 'standings'; }
  const playoffOrder = cfg.playoffOrder === 'record' ? 'record' : 'finish', status = league.status, over = status === 'complete', season = Number(league.season);
  const nextDraft = Number(cfg.nextDraft) || (status === 'pre_draft' || status === 'drafting' ? season : season + 1), seasons = cfg.seasons ?? Array.from({ length: cfg.seasonsShown }, (_, i) => nextDraft + i);
  const T = readTeams(rosters, n, issues), ids = new Set(T.map((t) => t.id)), name = (id) => cfg.teamNames?.[id] ?? `team ${id}`;
  const games = T.filter((t) => t.ok).map((t) => t.games).sort((a, b) => a - b), median = games.length ? (games[(games.length - 1) >> 1] + games[games.length >> 1]) / 2 : 0;
  const weeks = weeksPlayed ?? Math.round(median / gamesPerWeek(league)), regWeeks = (num(league.settings?.playoff_week_start) ?? cfg.regularSeasonWeeks + 1) - 1, p = num(league.settings?.playoff_teams) ?? 6;
  const regularOver = over || weeks >= regWeeks;
  let noBasis = null; // the reason there is nothing to project from, if so
  if (T.length !== n || !T.every((t) => t.ok) || new Set(T.map((t) => t.id)).size !== T.length) noBasis = 'the records of every team are not all available.';
  else if (rule === 'potentialPoints' && !T.every((t) => t.pp !== null)) noBasis = 'Max PF (ppts) is missing for some teams, so the Max PF order cannot be worked out.';
  else if (!regularOver && !weeks) noBasis = 'no games have been played yet, so there is nothing to project from.';
  const br = readBracket(bracket), bracketUsed = regularOver && playoffOrder === 'finish' && br?.final ? br : null;
  if (br && !br.final && regularOver) issues.push('The playoff bracket is not finished: playoff teams are ordered by record with a range.');
  const exact = !noBasis && regularOver ? finalOrder(T, { rule, p, bracket: bracketUsed }) : null;
  let board = null;
  if (!noBasis && params && (!regularOver || seasons.some((s) => s - nextDraft >= 1))) {
    const ranked = [...T].sort(rule === 'potentialPoints' ? cmpPP : cmpStand), strength = new Map(); let i = 0; // equal on every key = equal strength
    for (const g of groups(ranked, rule === 'potentialPoints' ? cmpPP : cmpStand)) { g.forEach((t) => strength.set(t.id, i + (g.length - 1) / 2)); i += g.length; }
    board = createPicks({ params, league: { ...league, roster_positions: league.roster_positions ?? [], total_rosters: n }, teams: T.map((t) => ({ rosterId: t.id, strength: strength.get(t.id) })), nextDraft, orderBy: rule, weeksPlayed: regularOver ? 0 : weeks });
  }
  const holders = resolveHolders(tradedPicks, [...ids], issues), ov = readOverrides(cfg.overrides, n, ids, issues), cache = new Map(), picks = [], seasonInfo = {};

  for (const s of seasons) {
    const { draft, note } = draftFor(drafts, s, cfg.draftIds?.[s]); if (note) issues.push(note);
    const auction = draft?.type === 'auction', order = auction ? null : readOrder(draft, rosters, n, issues);
    if (auction) issues.push(`The ${s} draft is an auction: pick slots do not apply, so its order is not read.`);
    const fromDraft = draft?.type === 'snake' || draft?.type === 'linear', dtype = fromDraft ? draft.type : cfg.draftType, typeFrom = fromDraft ? 'Sleeper draft' : (config.draftType ? 'config' : 'assumed');
    const nr = num(cfg.rounds) ?? num(draft?.settings?.rounds) ?? num(league.settings?.draft_rounds), rounds = nr ?? cfg.defaultRounds, roundsFrom = num(cfg.rounds) ? 'config' : num(draft?.settings?.rounds) ? 'draft' : nr ? 'league' : 'assumed';
    const notStarted = draft?.status === 'pre_draft', ahead = s - nextDraft;
    seasonInfo[s] = { draftId: draft?.draft_id ?? null, draftStatus: draft?.status ?? null, draftType: dtype, draftTypeFrom: typeFrom, rounds, roundsFrom, confirmed: !!order };
    for (let round = 1; round <= rounds; round++) for (const orig of [...ids].sort((a, b) => a - b)) {
      const key = `${s}|${round}|${orig}`, h = holders.get(key), rec = T.find((t) => t.id === orig), who = name(orig);
      const inputs = { draftId: draft?.draft_id ?? null, draftStatus: draft?.status ?? null, draftType: dtype, draftTypeFrom: typeFrom, rounds, roundsFrom, nextDraft, ahead, orderRule: rule, orderRuleSource: ruleAssumed ? 'assumed' : 'configured',
        playoffOrder, playoffOrderSource: playoffRuleAssumed ? 'assumed' : 'configured', weeksPlayed: weeks, regularSeasonWeeks: regWeeks, regularSeasonOver: regularOver, bracketUsed: !!bracketUsed,
        tradedRows: h ? { holder: h.holder, trades: h.trades, candidates: h.candidates ?? null } : null, record: rec ? { w: rec.w, l: rec.l, t: rec.t, pf: rec.pf, ppts: rec.pp } : null };
      const mk = (o) => ({ key, season: s, round, origRosterId: orig, holderRosterId: h ? h.holder : orig, traded: !!h && !h.back && !h.contradictory, tradedBack: !!h?.back, trades: h?.trades ?? 0, holderContradiction: !!h?.contradictory,
        used: draft?.status === 'complete', status: 'unknown', slot: null, pickInRound: null, overall: null, range: null, mostLikely: null, distribution: null, projection: null,
        flags: { commissionerCanStillChange: false, tied: false, lineTie: false, orderRuleAssumed: ruleAssumed, conflict: null }, ...o, inputs: { ...inputs, ...(o.inputs ?? {}) } });
      const at = (column) => { const pir = pickInRound(column, round, n, dtype); return { slot: column, pickInRound: pir, overall: (round - 1) * n + pir, range: [pir, pir], mostLikely: pir }; };
      const unknown = (reason) => mk({ status: 'unknown', why: `Unknown: ${reason}`, inputs: { reason } });

      const fromResults = () => {
        if (auction) return unknown('this draft is an auction, so picks have no slots.');
        if (!rec) return unknown('this team is not in the league data.');
        if (ahead < 0) return unknown('this draft lies in the past.');
        if (noBasis) return unknown(noBasis);
        if (ahead > cfg.projectAhead) return unknown(`${s} is ${ahead} seasons after the next draft: today's results say nothing reliable about it, and Sleeper has not set an order.`);
        const ck = `${s}|${orig}`; let col = cache.get(ck);
        if (!col) {
          if (ahead === 0 && exact) col = { kind: 'final', e: exact.get(orig) };
          else if (board) col = { kind: 'forecast', dist: board.slotsOf({ season: s, round: 1, origRosterId: orig }).map((x) => x.p), r: board.correlationAt(ahead) };
          else return unknown('no forecast parameters were given.');
          cache.set(ck, col);
        }
        const recText = `${rec.w}-${rec.l}${rec.t ? `-${rec.t}` : ''}`, rl = rule === 'potentialPoints' ? 'Max PF (best possible line-up points)' : 'record';
        const note = ruleAssumed ? ` This assumes the order follows ${rule === 'potentialPoints' ? 'Max PF' : 'the standings'}, which nobody has confirmed for this league.` : '';
        const base = { status: 'projected', flags: { commissionerCanStillChange: true, tied: false, lineTie: false, orderRuleAssumed: ruleAssumed, conflict: null } };
        if (col.kind === 'final') {
          const e = col.e, lo = pickInRound(e.lo, round, n, dtype), hi = pickInRound(e.hi, round, n, dtype), range = [Math.min(lo, hi), Math.max(lo, hi)], uni = new Array(n).fill(0);
          for (let c = e.lo; c <= e.hi; c++) uni[c - 1] = 1 / (e.hi - e.lo + 1);
          const common = { ...base, range, distribution: spread(uni, round, dtype), flags: { ...base.flags, tied: !!e.tied, lineTie: !!e.lineTie }, inputs: { source: 'results of the finished regular season', playoffTeam: e.playoff, orderedByRecord: !!e.byRecord } };
          if (e.slot) return mk({ ...common, ...at(e.slot), range, why: `${s}: ${who} finished ${recText} and missed the playoffs, so it picks ${ord(e.slot)} worst by ${rl}. Sleeper has not set the order yet.${note}` });
          const ml = pickInRound(e.mostLikely ?? e.lo, round, n, dtype);
          if (e.playoff && !e.tied) return mk({ ...common, mostLikely: ml, why: `${who} made the playoffs (${recText}) and ${bracketUsed ? 'the bracket is not enough to separate it' : 'the playoff bracket is not known, so playoff teams are ordered by record'}: most likely ${round}.${pad(ml)}, anywhere from ${round}.${pad(range[0])} to ${round}.${pad(range[1])}. Sleeper has not set the order yet.${note}` });
          if (e.lineTie) return mk({ ...common, why: `${who} (${recText}) is level with other teams at the playoff line, so whether it makes the playoffs, and with it its slot, is not settled: ${round}.${pad(range[0])} to ${round}.${pad(range[1])}.${note}` });
          return mk({ ...common, mostLikely: e.playoff ? ml : null, why: `${who} is level with other teams on ${rl} and points for (${recText}), so it could pick anywhere from ${round}.${pad(range[0])} to ${round}.${pad(range[1])} until the commissioner breaks the tie.${note}` });
        }
        const dist = spread(col.dist, round, dtype), info = slotInfo(dist), cum = []; dist.reduce((a, x, i) => { cum[i] = a + x; return cum[i]; }, 0);
        const mode = dist.indexOf(Math.max(...dist)) + 1, lo = cum.findIndex((c) => c >= 0.1 - 1e-9) + 1, hi = cum.findIndex((c) => c >= 0.9 - 1e-9) + 1;
        const when = ahead > 0 ? `${s} is decided by the season after next, so today's results explain little of it` : `the season is ${weeks} of ${regWeeks} weeks in`;
        return mk({ ...base, range: [lo, hi], mostLikely: mode, distribution: dist, inputs: { source: 'results so far, forecast', correlation: col.r, confidence: info.confidence },
          why: `${who} is ${recText} by ${rl}; ${when}. Most likely pick ${round}.${pad(mode)}, anywhere from ${round}.${pad(lo)} to ${round}.${pad(hi)} (${Math.round(100 * info.confidence)}% of the slot is settled).${note}` });
      };

      const cc = configuredColumn(ov, s, round, orig);
      if (order && !auction) { // 1. confirmed
        const column = order.get(orig), conflict = cc?.slot && cc.slot !== column ? { confirmedSlot: column, configuredSlot: cc.slot } : null, a = at(column);
        picks.push(mk({ ...a, status: 'confirmed', inputs: { source: 'draft.slot_to_roster_id', column },
          flags: { commissionerCanStillChange: notStarted, tied: false, lineTie: false, orderRuleAssumed: ruleAssumed, conflict },
          why: `Sleeper's draft board for ${s} puts ${who}'s pick at ${round}.${pad(a.pickInRound)}${notStarted ? ', but the draft has not started, so the commissioner can still change it' : ''}.${conflict ? ` Your own note says slot ${conflict.configuredSlot}: Sleeper's board is used, and the two disagree, so check which is right.` : ''}` }));
      } else if (cc?.slot) { // 2. configured
        const a = at(cc.slot), alt = fromResults(), far = alt.status === 'projected' && alt.range && (a.pickInRound < alt.range[0] || a.pickInRound > alt.range[1]);
        picks.push(mk({ ...a, status: 'configured', inputs: { source: 'config.overrides', column: cc.slot }, flags: { commissionerCanStillChange: true, tied: false, lineTie: false, orderRuleAssumed: ruleAssumed, conflict: null },
          projection: alt.status === 'projected' ? { mostLikely: alt.mostLikely, range: alt.range, distribution: alt.distribution } : null,
          why: `You told us ${who} picks at ${round}.${pad(a.pickInRound)} in ${s}; Sleeper has not published an order, so this is only as good as that note.${far ? ' The results point elsewhere, so check the note.' : ''}` }));
      } else { // 3. projected, else 4. unknown
        if (cc?.dropped) issues.push(`The configured notes for ${key.replaceAll('|', ' / ')} contradict each other, so the pick is positioned from results instead.`);
        picks.push(fromResults());
      }
    }
  }
  return { n, nextDraft, seasons, picks, issues: [...new Set(issues)], seasonInfo,
    order: { orderRule: rule, orderRuleSource: ruleAssumed ? 'assumed' : 'configured', playoffOrder, playoffOrderSource: playoffRuleAssumed ? 'assumed' : 'configured', regularSeasonOver: regularOver, weeksPlayed: weeks, regularSeasonWeeks: regWeeks, bracketUsed: !!bracketUsed, playoffTeams: p } };
}

// ------------------------------------------------------------------ values
/** Adds the values to every pick of positionPicks(): B projected worth (main), A generic market price, D negotiation range, C experimental blend and
 *  `personal` = D x the direction factor (experimental, configurable: `utility`, default valuation.mjs UTILITY 0.85 / 1 / 1.15). A pick of unknown position is
 *  priced as valuation.mjs prices any pick of unknown slot (every slot equally likely), and says so. */
export function valuePositions(out, { market, mode = 'middle', utility = UTILITY.value } = {}) {
  const n = out.n, factor = utility[mode] ?? 1;
  return { ...out, picks: out.picks.map((pk) => {
    if (pk.used) return { ...pk, values: { status: 'used', note: 'This draft has already taken place.' } };
    const rows = rowsFor(market, pk.season, pk.round);
    if (!rows) return { ...pk, values: { status: 'unpriced', note: `No market price for round ${pk.round} of ${pk.season} or earlier.` } };
    const known = pk.status === 'unknown' ? {} : pk.pickInRound ? { slot: pk.pickInRound } : { p: pk.distribution }, m = methods(rows, { ...known, n });
    const D = m.D ?? m.B, A = m.A ?? m.B, informed = m.confidence > 0;
    return { ...pk, values: { status: 'ok', B: m.B, A: m.A, D: m.D, C: m.C, confidence: m.confidence, personal: D * factor, personalFactor: factor, personalMode: mode, negotiation: { low: informed ? Math.min(A, D) : A, high: informed ? Math.max(A, m.B) : A },
      unknownFallback: pk.status === 'unknown', notes: rows.notes,
      note: pk.status === 'unknown' ? 'Slot unknown: priced like a pick of any team (every slot equally likely), so B is the average of the market tiers and D is the generic price.' : null } };
  }) };
}
