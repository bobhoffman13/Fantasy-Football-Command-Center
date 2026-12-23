// From the app's objects to what the lab's engines need.
//
//   const lab = toLab(app, { base, pickPrices });   // two JSON files with measured numbers, see REPORT.md
//   const gate = check(lab);                        // gate.mjs: which questions may be answered
//
// The app has ranks, one week of projections and market prices. The engines want points per game, catches,
// spread, risk, games played, ages, prices on one scale, picks, records and a schedule. toLab() derives what is
// missing and writes down how: `from` on every player, `facts` for the gate. It never judges and does not throw
// on a strange league, that is the gate's job. Plain ES module: no network, no files, runs in the browser.
//
// app = { ...await loadLeagueContext(id), and:
//   leagueType   getState().settings.leagueTypes[id]: what the owner CHOSE in Setup, or nothing
//   season       { name, rows, byPlayerId, diagnostic, uploadedAt }: the owner's list for THIS season. A dynasty
//                league needs it next to the dynasty list; in a redraft league `ranking` already is that list
//   tradedPicks  getLeagueTradedPicks(id)    drafts  getLeagueDrafts(id)    draft  getDraft(...), for the order
//   matchups     { 1: await getMatchups(id, 1), ... } for EVERY week of the regular season: weeks that are over give the
//                points scored so far, this week who has already played, the rest the schedule
//   consensus    getConsensusValues(...) of this league      crowd  the same with isDynasty false
//   pickRows     [{ name, value }]: FantasyCalc's rows for picks, js/api/fantasycalc.js drops them today
//   lastSeason   results(rosters of league.previous_league_id): before the rookie draft they set its order
//   kickoffs { KC: ms }, byes { KC: 10 }, now: optional; the app has neither kickoffs nor byes }
//
// After the last game of a season nothing can be answered for it any more. For a dynasty league the next one begins at
// once: toLab(comingSeason(app) ?? app, ...). comingSeason() returns null while the season runs, and for redraft.

import { SLOT_ELIGIBILITY, startingSlots, leaguePpg, isSuperflex } from '../shared/js/league.mjs';
import { optimalLineup } from '../shared/js/lineup.mjs';
import { pricesFromNames, pricesFromTrades } from '../c-picks/picks.mjs';
import { houseRules } from './scoring.mjs';
export { check, howSure, QUESTIONS } from './gate.mjs';

// ---------------------------------------------------------------- measured numbers

// What a place on the market's list is worth on the lab's scale (REAL, r-real-leagues/markets/REPORT.md).
export const valueAtRank = (rank) => 10376 * Math.exp(-0.02343 * rank);

// How much wider the season risk is than in base.json, by where the points come from. REAL for season (error on
// unseen seasons 1.02 to 1.09 times base.json, one expert instead of the average up to 1.03 more) and dynasty
// (1.01 to 1.07 times a season list once corrected for age): results/ranks.json. crowd and none: ASSUMED.
export const WIDER = { season: 1.1, crowd: 1.1, dynasty: 1.15, none: 1.2 };

// A dynasty list ranks careers. For this season it puts young players this many points too high and old ones too
// low (REAL, results/ranks.json, 906 RB, WR and TE of 2021 to 2026; quarterbacks show no clear pattern).
const ageShift = (age) => (age == null ? 0 : age < 24 ? 1.4 : age >= 28 ? -1.1 : 0); // completed years

// Games after which a player's own points count as much as the list (REAL, shared/params/weekly_dist.json). In
// mid-season a list from August misses by 3.0 points a game and a fresh one by 2.7. The August list mixed with the
// points scored since misses by 2.7 too, a dynasty list by hardly more (REAL, results/ranks.json).
export const GAMES_LIKE_THE_LIST = { QB: 6, RB: 4, WR: 6, TE: 8 };

// The average kicker and defence (REAL, i-weekly/results/streaming.json, 2020 to 2026). Everybody gets the same
// one: ranks say little about them, and a trade search must not live on them.
const AVERAGE = { K: { ppg: 7.8, sdWeek: 4.5 }, DEF: { ppg: 6.3, sdWeek: 6.2 } };

// Games a player will miss, by Sleeper's mark. Injured reserve: only 44% are back after eight weeks (REAL,
// shared/params/weekly_dist.json). The rest is ASSUMED; a mark that is not listed counts as one week.
const WEEKS_OUT = { questionable: 0, out: 2, ir: 9, pup: 9, dnr: 99 };

// ---------------------------------------------------------------- helpers

const SKILL = ['QB', 'RB', 'WR', 'TE'],
  ORDER = [...SKILL, 'K', 'DEF'];
const SAME = { FB: 'RB', HB: 'RB', PK: 'K', DST: 'DEF' };
const DEFENCE = /^[A-Z]{2,4}$/; // Sleeper's id of a team defence is the club: "KC"
const LATER = 1,
  BEGUN = -1; // stand-ins for kickoff times, around now = 0

const number = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const people = (list) => [...new Set((list || []).map(String))].filter((id) => id && id !== '0');
const ageGroup = (rank) => (rank <= 12 ? 'top12' : rank <= 36 ? '13to36' : 'rest');

/** What players at this rank of their position really scored per game: half-PPR, no tight-end premium. */
export function pointsAtRank(base, pos, rank) {
  const curve = base.pos[pos].ppgByPreseasonRank,
    n = curve.length;
  if (rank <= n) return curve[Math.max(0, rank - 1)];
  return Math.max(0.8, curve[n - 1] * Math.exp(-0.03 * (rank - n))); // past the curve, as in fixtures.mjs
}

// ---------------------------------------------------------------- league and calendar

// Sleeper says with a number what kind of league it is; the engines look for a word. The app shows a keeper
// league as dynasty, but the engines know neither kind of keeping, so only "redraft" is taken from the owner.
function typeOf({ league, leagueType }) {
  const type = { 0: 'redraft', 1: 'keeper', 2: 'dynasty' }[league.settings?.type];
  if (type === 'keeper') return leagueType === 'redraft' ? 'redraft' : 'keeper';
  return leagueType || type || null;
}

function labLeague(app) {
  const l = app.league;
  return {
    league_id: l.league_id,
    name: l.name,
    status: l.status || null,
    type: typeOf(app),
    season: Number(l.season),
    total_rosters: app.rosters.length,
    // The length of this list is the size of the active roster: injured reserve and taxi must not be in it.
    roster_positions: (l.roster_positions || []).filter((s) => s !== 'IR' && s !== 'TAXI'),
    scoring_settings: { ...l.scoring_settings },
    settings: { ...l.settings },
  };
}

// The records decide which week comes next, not the calendar: on a Tuesday Sleeper already says week 10 while
// the league may still count eight games. js/lib/playoffs.js does the same.
function calendar(app, league) {
  const s = league.settings,
    nfl = app.nflState || {},
    n = app.rosters.length;
  const first = Math.max(1, number(s.start_week)),
    last = (number(s.playoff_week_start) || 15) - 1;
  const results = sum(app.rosters, ({ settings: r }) => number(r?.wins) + number(r?.losses) + number(r?.ties));
  const perWeek = n - (n % 2) + (number(s.league_average_match) === 1 ? n : 0); // a game against the median counts too
  const played = perWeek ? Math.round(results / perWeek) : 0;
  const sameYear = Number(nfl.season) === league.season;
  const running = sameYear && ['regular', 'post'].includes(nfl.season_type);
  const nflWeek = running ? Math.max(number(nfl.week), number(nfl.display_week), 1) : 1; // the app's lineupWeek()
  const week = played ? first + played : running ? Math.max(first, nflWeek) : first;
  const old = Number(nfl.season) > league.season || league.status === 'complete';
  return {
    week,
    last,
    nflWeek,
    played,
    old,
    inSeason: running || played > 0,
    over: old || week > last || (sameYear && nfl.season_type === 'post'),
    playoffs: s.playoff_teams == null || number(s.playoff_teams) >= 2,
  };
}

/**
 * A dynasty league between its last regular-season game and the day its commissioner renews it, seen as next season
 * before the rookie draft: nobody has played, nobody is hurt, all lists of the old season are gone, everybody is a year
 * older. Points then come from a dynasty order. The results of the old season stay, they set the order of the next draft.
 */
export function comingSeason(app) {
  const league = labLeague(app),
    cal = calendar(app, league),
    next = league.season + 1;
  if (league.type !== 'dynasty' || !cal.over || Number(app.nflState?.season) > next) return null;
  const fresh = (r) => ({ ...r, settings: { ...r.settings, wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 } });
  const healthy = Object.entries(app.players || {}).map(([id, p]) => [id, p?.injury_status ? { ...p, injury_status: null } : p]);
  return {
    ...app,
    ahead: true,
    playing: app.league.status === 'in_season' && app.nflState?.season_type !== 'off' ? number(league.settings.trade_deadline) % 99 : null, // the play-offs still run
    league: { ...app.league, season: String(next), status: 'pre_draft' },
    nflState: { season: String(next), season_type: 'off', week: 0, display_week: 0 },
    rosters: app.rosters.map(fresh),
    myRoster: app.myRoster && fresh(app.myRoster),
    players: Object.fromEntries(healthy),
    ...{ matchups: {}, drafts: [], draft: null, season: null, crowd: null, weekly: null, kickoffs: null },
    lastSeason: results(app.rosters),
  };
}

/** What a finished season says about the order of the next draft: wins, and points scored where they are equal. */
export function results(rosters) {
  const top = Math.max(1, ...rosters.map((r) => number(r.settings?.fpts)));
  const teams = rosters.map(({ roster_id, settings: r }) => ({
    rosterId: roster_id,
    strength: number(r?.wins) + number(r?.ties) / 2 + number(r?.fpts) / top / 10,
    games: number(r?.wins) + number(r?.losses) + number(r?.ties),
  }));
  return teams.some((t) => t.games) ? teams : null;
}

// schedule[week][team] = index of the opponent. Who has no game plays himself: the engine reads that as a rest.
function scheduleOf({ app, cal, teams }) {
  const index = new Map(teams.map((t, i) => [t.rosterId, i])),
    schedule = [],
    missing = [];
  for (let week = cal.week; week <= cal.last; week++) {
    const games = new Map(),
      opponent = teams.map((_, i) => i);
    for (const m of app.matchups?.[week] || []) {
      if (m?.matchup_id == null || !index.has(m.roster_id)) continue;
      games.set(m.matchup_id, [...(games.get(m.matchup_id) || []), index.get(m.roster_id)]);
    }
    const pairs = [...games.values()].filter((g) => g.length === 2);
    for (const [a, b] of pairs) {
      opponent[a] = b;
      opponent[b] = a;
    }
    if (!pairs.length) missing.push(week);
    schedule.push(opponent);
  }
  const drawn = Object.values(app.matchups || {}).some((w) => w?.some((m) => m?.matchup_id != null));
  return { schedule: missing.length || !schedule.length ? null : schedule, missing, drawn };
}

// ---------------------------------------------------------------- the owner's list: ranks become points

// Which list tells the points of this season? The dynasty list comes last: it answers another question.
function pickList(app, dynasty) {
  const r = app.ranking,
    has = r?.rows?.length > 0;
  const own = {
    name: r?.name,
    rows: r?.rows,
    byPlayerId: app.rankingLookup,
    diagnostic: app.diagnostic,
    uploadedAt: r?.uploadedAt,
  };
  const careers = r?.type ? r.type === 'dynasty' : dynasty;
  // The list the owner assigned to this league comes before any other list for this season.
  if (has && !careers) return { ...own, source: 'season' };
  if (app.season?.rows?.length) return { ...app.season, source: 'season' };
  if (app.crowd?.size) return { source: 'crowd', name: 'FantasyCalc, this season', crowd: app.crowd };
  return has ? { ...own, source: 'dynasty' } : { source: null };
}

// The market's order for the question the owner's list answers. A dynasty order stands in when there is no list for the
// season yet, from January to July.
function marketList(app, dynasty, list) {
  if (list.source === 'season' && app.crowd?.size)
    return { source: 'crowd', name: 'FantasyCalc, this season', crowd: app.crowd };
  if (dynasty && (list.source === 'dynasty' || !list.source) && app.consensus?.size)
    return { source: 'dynasty', name: 'FantasyCalc, dynasty', crowd: app.consensus };
  return null;
}

// The rank inside the position is the only part of a list whose worth in points was measured, and it means the
// same in 1QB and Superflex. Rows without a matching player keep their place, or everybody behind moves up.
function positionRanks({ list, positionsOf }) {
  const ranks = new Map(),
    count = {};
  const add = (id, pos) => {
    if (!SKILL.includes(pos)) return;
    count[pos] = (count[pos] || 0) + 1;
    if (id != null && !ranks.has(id)) ranks.set(id, { pos, rank: count[pos] });
  };
  if (list.crowd) {
    const byValue = [...list.crowd].sort((a, b) => b[1].value - a[1].value);
    for (const [id] of byValue) add(String(id), positionsOf(String(id))[0]);
    return { ranks, count };
  }
  const idOf = new Map([...(list.byPlayerId || [])].map(([id, row]) => [row, id])); // the app keeps the row itself
  for (const row of [...(list.rows || [])].sort((a, b) => a.rank - b.rank)) {
    const id = idOf.get(row) ?? null,
      can = id == null ? [] : positionsOf(id);
    const word = String(row.pos || '')
        .toUpperCase()
        .replace(/[^A-Z]/g, ''),
      said = SAME[word] || word; // "RB12"
    add(id, can.length && !can.includes(said) ? can[0] : said); // the file decides between two positions
  }
  return { ranks, count };
}

// What players have scored so far. Sleeper sends it with the games of every week, for everybody on a roster, in the
// scoring of this league. 0 means "did not play" nearly always, so a real zero is not counted either.
function scoredSoFar({ app, cal }) {
  const seen = new Map();
  for (let week = 1; week < cal.week; week++)
    for (const m of app.matchups?.[week] || []) {
      for (const [id, x] of Object.entries(m?.players_points || {})) {
        if (number(x) === 0) continue;
        const s = seen.get(id) || { games: 0, points: 0 };
        s.games++;
        s.points += number(x);
        seen.set(id, s);
      }
    }
  return seen;
}

// The list speaks half-PPR without a premium, Sleeper's points speak this league's scoring.
function mixed(ppg, pos, seen, curve, scoring, rules) {
  if (!seen) return ppg;
  const extra = number(scoring.rec) - 0.5 + (pos === 'TE' ? number(scoring.bonus_rec_te) : 0),
    k = GAMES_LIKE_THE_LIST[pos];
  const got = seen.points / seen.games,
    catches = 1 + extra * curve.recPerPoint;
  let own = got / catches;
  for (let i = 0; i < 4 && rules.odd.length; i++) own = Math.max(0, (got - rules.add(pos, own)) / catches); // take the house rules out again
  return (k * ppg + seen.games * own) / (k + seen.games);
}

// ---------------------------------------------------------------- prices: only the order of the list is used

// FantasyCalc has its own scale. The pick table, the share of value kept with age, the spread between experts and
// every spending limit in the engines are on the lab's scale. So a place on FantasyCalc's list gets the price of
// that place on the lab's scale, and FantasyCalc's own numbers are for display only.
function pricesOf({ app, league, fmt, positionsOf }) {
  if (!app.consensus?.size) return null;
  const rows = [...app.consensus]
    .map(([id, c]) => ({ id: String(id), value: number(c?.value), can: positionsOf(String(id)) }))
    .filter((r) => r.value > 0 && r.can.some((p) => SKILL.includes(p)))
    .sort((a, b) => b.value - a.value);
  // FantasyCalc does not know the premium. Real managers paid 1.50 / 1.15 = 1.3 times as much for the same tight end
  // where his catches count half a point more (REAL, r-real-leagues/markets/REPORT.md). On the measured price curve,
  // price = ((rank + 12) / 13) ^ -slope, that moves him up to the place below. Again only the order is used.
  const bonus = number(league.scoring_settings.bonus_rec_te),
    raise = 1 + 0.6 * Math.max(0, Math.min(1, bonus));
  const slope = fmt === 'superflex' ? 1.333 : 1.498,
    up = (rank) => Math.max(0.5, (rank + 12) * raise ** (-1 / slope) - 12);
  const values = rows.map((r) => -r.value);
  rows.forEach((r, i) => {
    r.at = r.can.includes('TE') ? up(i + 1) : i + 1;
  });
  rows.sort((a, b) => a.at - b.at);
  const at = rows.map((r) => r.at);
  return {
    list: rows.map((r) => r.id),
    rank: new Map(rows.map((r, i) => [r.id, i + 1])),
    raised: raise > 1,
    unlisted: Math.max(rows.length + 1, 250), // the trade desk does the same
    rankOf: (value) => placeIn(at, placeIn(values, -value)), // for FantasyCalc's own prices of picks
  };
}

// Where does x stand in a rising list? 2.5 = halfway between the second and the third.
function placeIn(list, x) {
  const i = list.findIndex((v) => v >= x);
  if (i < 0) return list.length + 1;
  return i === 0 ? 1 : i + (x - list[i - 1]) / (list[i] - list[i - 1] || 1);
}

// What picks cost: FantasyCalc's rows if the caller kept them, otherwise real trades of 2019 to 2021.
function pickPriceSource({ app, prices, pickPrices, fmt, teams, now }) {
  if (app.pickRows?.length && prices) {
    const rows = app.pickRows.map((r) => ({
      name: String(r.name || '').trim(),
      value: valueAtRank(prices.rankOf(number(r.value))),
    }));
    const live = pricesFromNames(rows, { source: 'FantasyCalc', format: fmt, n: teams.length });
    // "2027 1st" is the price of an average first. Once the order is set it says nothing about 1.01: without rows
    // for early, late or single slots there is no price, or every early pick would look like a bargain.
    const fine = new Set(
      rows.filter((r) => /\d\.\d\d|early|mid|late/i.test(r.name)).map((r) => Number(r.name.slice(0, 4))),
    );
    if (live.used) return { ...live, price: (p) => (p.slots.length > 1 || fine.has(p.season) ? live.price(p) : null) };
  }
  if (!pickPrices) return null;
  const order = [...teams].sort((a, b) => a.strength - b.strength).map((t) => t.rosterId);
  return pricesFromTrades(pickPrices, {
    now,
    ownerStrength: (id) => order.indexOf(id) / Math.max(1, order.length - 1),
  });
}

// ---------------------------------------------------------------- picks

// Sleeper lists only TRADED picks, keeps the used ones and writes the season as text. So: every team gets its own
// picks of the next three drafts, then the trades are applied.
function picksOf({ app, league, cal }) {
  const drafts = [app.draft, ...(app.drafts || [])].filter((d) => d && Number(d.season) === league.season);
  const running = league.status === 'drafting' || drafts.some((d) => ['drafting', 'paused'].includes(d.status));
  const open = drafts.length ? drafts.some((d) => d.status !== 'complete') : league.status === 'pre_draft';
  const done = running || cal.inSeason || !open; // while a draft runs its picks cannot be traded here either
  const next = league.season + (done ? 1 : 0),
    rounds = number(league.settings.draft_rounds) || 4;
  const teams = app.rosters.map((r) => r.roster_id),
    picks = new Map(),
    slotOf = slotsOf(app.draft, next);
  const put = (season, round, from, owner) => {
    const pick = { season, round, origRosterId: from, ownerRosterId: owner },
      slot = slotOf?.(pick);
    picks.set(`${season}.${round}.${from}`, slot ? { ...pick, slot } : pick);
  };
  for (let y = next; y < next + 3; y++) for (let r = 1; r <= rounds; r++) for (const id of teams) put(y, r, id, id);
  let used = 0;
  for (const t of app.tradedPicks || []) {
    if (!teams.includes(t.roster_id) || !teams.includes(t.owner_id)) continue;
    if (Number(t.season) < next) used++;
    else put(Number(t.season), Number(t.round), t.roster_id, t.owner_id);
  }
  return { picks: [...picks.values()], next, done, running, used };
}

// The slot of a pick once the draft order is set: the arithmetic of the app's draft page.
function slotsOf(draft, next) {
  if (Number(draft?.season) !== next || !draft.draft_order || !draft.slot_to_roster_id) return null;
  const slot = new Map(Object.entries(draft.slot_to_roster_id).map(([s, id]) => [Number(id), Number(s)]));
  const turn = number(draft.settings?.reversal_round);
  return ({ season, round, origRosterId }) => {
    const s = season === next ? slot.get(origRosterId) : null;
    if (!s || draft.type !== 'snake') return s || null;
    const back = (round % 2 === 0) !== (turn > 0 && round >= turn);
    return back ? slot.size - s + 1 : s;
  };
}

// ---------------------------------------------------------------- players and teams

function playerMaker({ app, base, league, cal, list, ranks, count, prices, fmt, startable, scored, positionsOf }) {
  const left = Math.max(1, cal.last + 3 - cal.week), // weeks to the final
    rules = houseRules(league.scoring_settings);
  // Somebody who can never start here gets a position nobody starts: the trade search skips kickers and
  // defences, and one more position would double its time.
  const nobody = ['K', 'DEF'].find((p) => !startable.includes(p)) || 'NA';
  return (id) => {
    const p = app.players?.[id],
      can = positionsOf(id),
      r = ranks.get(id),
      main = SAME[p?.position] || p?.position;
    const pos = r?.pos ?? (can.includes(main) ? main : can[0]) ?? nobody,
      curve = can.length ? base.pos[pos] : null;
    const mark = String(p?.injury_status || '').toLowerCase(),
      weeksOut = mark ? (WEEKS_OUT[mark] ?? 1) : 0;
    const there = Math.max(0, left - weeksOut) / left;
    const x = {
      id,
      name: p?.full_name || [p?.first_name, p?.last_name].filter(Boolean).join(' ') || id,
      pos,
      positions: can.length ? can : [pos],
      team: p?.team || null,
      bye: app.byes?.[p?.team] ?? null,
      age: ageOf(p, league.season),
      exp: p?.years_exp ?? null,
      status: p?.injury_status || null,
      weeksOut,
      posRank: r?.rank ?? null,
      from: r ? list.source : 'none',
      market: { [fmt]: 0 },
      ppg: 0,
      recPerGame: 0,
      sdWeek: 0,
      seasonSd: 0,
      pActive: 0,
    };
    if (!can.length) return { ...x, from: 'cannot start here' };
    if (!curve) return { ...x, ...AVERAGE[pos], pActive: there, from: 'average' };
    // Not on the list: behind everybody who is, and at least behind the end of the curve.
    const rank = r?.rank ?? Math.max((count[pos] || 0) + 1, curve.ppgByPreseasonRank.length + 1);
    const shift = x.from === 'dynasty' && pos !== 'QB' ? ageShift(x.age) : 0;
    const listed = Math.max(0.8, pointsAtRank(base, pos, rank) - shift);
    x.games = scored.get(id)?.games || 0;
    x.ppg = Math.max(0, mixed(listed, pos, scored.get(id), curve, league.scoring_settings, rules));
    x.recPerGame = curve.recPerPoint * x.ppg;
    x.ppg = Math.max(0, x.ppg + rules.add(pos, x.ppg)); // the league's own rules; the engines add catches and the tight-end bonus themselves
    x.sdWeek = curve.weeklySd.intercept + curve.weeklySd.slope * x.ppg;
    x.seasonSd = curve.seasonPpgSd * WIDER[x.from];
    x.pActive = curve.gamesPlayedRate[ageGroup(rank)] * there;
    if (prices) x.market[fmt] = valueAtRank(prices.rank.get(id) ?? prices.unlisted);
    return x;
  };
}

// Completed years on 1 September: the age the curves were measured with.
function ageOf(p, season) {
  const [y, m, d] = String(p?.birth_date || '')
    .split('-')
    .map(Number);
  if (!(y > 1900)) return p?.age ?? null;
  return season - y - (m > 9 || (m === 9 && d > 1) ? 1 : 0);
}

// A league can shrink its taxi squad or injured reserve between two seasons. Whoever does not fit any more stands on the active roster:
// the cheapest ones, as their manager would decide. Without this every trade of such a team counts as illegal.
function spots(ids, limit, app) {
  const l = people(ids),
    price = (id) => app.consensus?.get?.(id)?.value ?? 0;
  return l.length <= limit ? l : [...l].sort((a, b) => price(b) - price(a)).slice(0, limit);
}

function teamsOf({ app }) {
  const set = app.league?.settings || {};
  return app.rosters.map((r) => {
    const s = r.settings || {},
      user = app.usersById?.[r.owner_id],
      half = number(s.ties) / 2,
      taxi = spots(r.taxi, number(set.taxi_slots), app),
      reserve = spots(r.reserve, number(set.reserve_slots), app),
      moved = people(r.taxi).length + people(r.reserve).length - taxi.length - reserve.length;
    return {
      rosterId: r.roster_id,
      name: user?.metadata?.team_name || user?.display_name || `Team ${r.roster_id}`,
      players: people([...(r.players || []), ...(r.reserve || []), ...(r.taxi || [])]),
      taxi, // Sleeper sends null for an empty list
      reserve,
      ...(moved ? { moved } : {}),
      picks: [],
      starters: (r.starters || []).map((id) => (id && id !== '0' ? String(id) : null)), // "0" is an empty slot
      record: { wins: number(s.wins) + half, losses: number(s.losses) + half, ties: 0 }, // the engines count wins only
      pointsFor: number(s.fpts) + number(s.fpts_decimal) / 100,
    };
  });
}

// ---------------------------------------------------------------- this week

// A club has played, or is playing, once anybody of it has points this week. Sleeper sends no kickoff times.
function clubsBegun(app, week) {
  const clubs = new Set();
  for (const m of app.matchups?.[week] || []) {
    for (const [id, x] of Object.entries(m?.players_points || {}))
      if (number(x) !== 0) clubs.add(app.players?.[id]?.team);
  }
  return clubs;
}

function weeklyOf({ app, league, cal, slots, me, universe, owned, positionsOf, now }) {
  const file = app.weekly,
    rows = file?.byPlayerId || new Map(),
    starters = me?.starters || [];
  const begun = clubsBegun(app, cal.nflWeek),
    kinds = new Set(),
    clubs = new Set();
  for (const [id, row] of rows) {
    if (row?.proj == null) continue;
    positionsOf(id).forEach((p) => kinds.add(p));
    clubs.add(app.players?.[id]?.team || row.team);
  }
  // Without kickoff times: a club that nobody in the files plays for has its bye, once the files name most clubs.
  const kickoff = (team) => {
    if (app.kickoffs) return app.kickoffs[team] ?? null;
    return begun.has(team) ? BEGUN : clubs.size >= 20 && !clubs.has(team) ? null : LATER;
  };
  const player = (id) => {
    const p = universe.byId.get(id),
      list = me?.taxi.includes(id) ? 'taxi' : me?.reserve.includes(id) ? 'reserve' : undefined;
    return {
      id,
      name: p.name,
      pos: p.pos,
      positions: p.positions,
      team: p.team,
      proj: rows.get(id)?.proj ?? null,
      status: p.status || '',
      kickoff: kickoff(p.team),
      list,
      season: leaguePpg(p, league),
    };
  };
  const mine = me ? [...new Set([...starters.filter(Boolean), ...me.players])] : []; // who starts now comes first: a tie keeps him
  return {
    week: cal.nflWeek,
    now: app.kickoffs ? now : 0,
    slots,
    current: slots.map((_, i) => starters[i] || null),
    players: mine.map(player),
    free: universe.players.filter((p) => !owned.has(p.id) && rows.has(p.id)).map((p) => player(p.id)),
    fileWeek: file?.week ?? null,
    mixed: file?.mixedWeeks || null,
    any: rows.size > 0,
    own: file?.source === 'league',
    kinds: [...kinds],
  };
}

// ---------------------------------------------------------------- all together

// ownListIs: 'opinion' (default) or 'truth'. An own order of players was right for 15% of its distance from the
// market (d-trades/REPORT.md), so everybody's points come from the market's order for this season, partners are
// judged by it, and the owner's list goes to the trade desk as an opinion (desk.views). 'truth' is for a list that
// is itself an average of many experts. Without the market's list the owner's list is all there is.
export function toLab(app, { base, pickPrices = null, ownListIs = 'opinion' }) {
  const league = labLeague(app),
    slots = startingSlots(league),
    dynasty = league.type === 'dynasty';
  const startable = ORDER.filter((pos) => slots.some((s) => (SLOT_ELIGIBILITY[s] || [s]).includes(pos)));
  const c = {
    app,
    base,
    pickPrices,
    league,
    slots,
    startable,
    dynasty,
    cal: calendar(app, league),
    now: app.now ?? Date.now(),
    ownListIs,
  };
  c.fmt = isSuperflex(league) ? 'superflex' : 'oneQb';
  c.positionsOf = positionReader(app.players, startable);
  c.list = pickList(app, dynasty);
  Object.assign(c, positionRanks(c));
  // The owner's list and its ranks stay as an opinion; the market's order takes their place.
  const market = marketList(app, dynasty, c.list),
    own = market && c.list.source && ownListIs === 'opinion' ? { list: c.list, ranks: c.ranks, count: c.count } : null;
  if (market && (own || !c.list.source)) {
    c.list = market;
    Object.assign(c, positionRanks(c));
  }
  c.scored = scoredSoFar(c);
  c.prices = pricesOf(c);
  c.teams = teamsOf(c);
  c.owned = new Set(c.teams.flatMap((t) => t.players));

  // Who can be picked up: he has a club, and rookies belong to the rookie draft until it is over.
  const locked = dynasty && ['pre_draft', 'drafting'].includes(league.status);
  const isFree = (id) => {
    const p = app.players?.[id];
    return (
      !!p?.team &&
      p.active !== false &&
      !c.owned.has(id) &&
      c.positionsOf(id).length > 0 &&
      !(locked && p.years_exp === 0)
    );
  };
  const ids = new Set(c.owned),
    known = [c.ranks, own?.ranks, c.prices?.rank, app.weekly?.byPlayerId].flatMap((m) => [...(m?.keys() || [])]);
  const streamed = Object.keys(app.players || {}).filter((id) =>
    c.positionsOf(id).some((p) => p === 'K' || p === 'DEF'),
  );
  for (const id of [...known, ...streamed]) if (isFree(String(id))) ids.add(String(id));
  const players = [...ids].map(playerMaker(c));
  c.own = own;
  c.opinion = own
    ? Object.fromEntries([...ids].map(playerMaker({ ...c, ...own })).filter((p) => p.posRank).map((p) => [p.id, p.ppg]))
    : null;
  c.universe = { season: league.season, players, byId: new Map(players.map((p) => [p.id, p])) };

  const byRoster = new Map(c.teams.map((t) => [t.rosterId, t])),
    worth = (p) => leaguePpg(p, league) * p.pActive;
  for (const t of c.teams)
    t.strength = optimalLineup(
      t.players.map((id) => c.universe.byId.get(id)),
      slots,
      worth,
    ).total;
  c.draft = picksOf(c);
  if (dynasty) for (const p of c.draft.picks) byRoster.get(p.ownerRosterId).picks.push(p);
  c.me = byRoster.get(app.myRoster?.roster_id) || null;
  c.plan = scheduleOf(c);
  c.pickSource = pickPriceSource(c);
  const before = !c.draft.done && !!app.lastSeason; // the draft of this year is still to come and its order is known

  return {
    league,
    teams: c.teams,
    universe: c.universe,
    freeAgents: players.filter((p) => !c.owned.has(p.id)).map((p) => p.id),
    season: league.season,
    week: Math.min(c.cal.week, c.cal.last),
    schedule: c.plan.schedule,
    // createPicks()
    board: {
      league,
      teams: before ? app.lastSeason : boardTeams(c),
      nextDraft: c.draft.next,
      weeksPlayed: before ? 14 : c.cal.played,
      prices: c.pickSource,
    },
    desk: deskOptions(c),
    weekly: weeklyOf(c),
    facts: factsOf(c), // createTradeDesk(), weekly.mjs, gate
  };
}

// Only positions that can start here, always in the same order: RB/WR and WR/RB are the same player to the engines,
// and every further combination makes the trade search slower.
function positionReader(players, startable) {
  const seen = new Map();
  return (id) => {
    if (!seen.has(id)) {
      const p = players?.[id],
        raw = p ? p.fantasy_positions || [p.position] : DEFENCE.test(id) ? ['DEF'] : [];
      const all = raw.map((x) => SAME[x] || x);
      seen.set(
        id,
        startable.filter((x) => all.includes(x)),
      );
    }
    return seen.get(id);
  };
}

// The pick board guesses the draft order from the strength of the teams: results once games are played, line-ups
// before. With neither it must get no teams at all: equal strengths would silently mean "in the order of the list".
function boardTeams({ teams, cal, list }) {
  if (!cal.played && !list.source) return [];
  const top = Math.max(1, ...teams.map((t) => t.pointsFor));
  return teams.map((t) => ({
    rosterId: t.rosterId,
    strength: cal.played ? t.record.wins + t.pointsFor / top / 10 : t.strength,
  }));
}

const deskOptions = ({ me, cal, draft, prices, dynasty, opinion }) => ({
  me: me?.rosterId,
  week: cal.week,
  inSeason: cal.inSeason,
  draftDone: draft.done,
  ...(prices && dynasty ? { list: prices.list } : {}),
  ...(opinion ? { views: { points: opinion } } : {}),
});

// ---------------------------------------------------------------- facts: what is there and what is not. gate.mjs judges

function factsOf({
  app,
  league,
  cal,
  slots,
  startable,
  list,
  ranks,
  count,
  scored,
  prices,
  draft,
  plan,
  me,
  teams,
  universe,
  pickSource,
  own,
  ownListIs,
  now,
}) {
  const owner = new Map(),
    twice = [],
    unknown = [],
    healthy = (p) => p?.team && !p.weeksOut;
  for (const t of teams)
    for (const id of t.players) {
      if (owner.has(id)) twice.push(id);
      else owner.set(id, t.rosterId);
      if (!app.players?.[id] && !DEFENCE.test(id)) unknown.push(id);
    }
  const has = {},
    need = {};
  for (const { pos } of ranks.values()) has[pos] = (has[pos] || 0) + 1;
  for (const pos of SKILL) {
    const starts = slots.filter((s) => s === pos || (pos === 'QB' && s === 'SUPER_FLEX')).length;
    if (startable.includes(pos)) need[pos] = teams.length * Math.max(1, starts);
  }
  // The market knows players by number, the owner's file by name. A healthy star with a price and no rank was
  // probably not matched, and would be treated as a bench player.
  const lost = [...(prices?.rank || [])].filter(
    ([id, r]) => r <= 100 && !ranks.has(id) && healthy(universe.byId.get(id)),
  );
  const mine = (me?.players || []).map((id) => universe.byId.get(id)).filter((p) => p.from === 'none' && healthy(p));
  return {
    type: league.type,
    bestBall: number(league.settings.best_ball) === 1,
    slots: slots.filter((s) => !SLOT_ELIGIBILITY[s]),
    deadline: number(league.settings.trade_deadline) % 99,
    tradesOff: number(league.settings.disable_trades) === 1,
    rules: houseRules(league.scoring_settings),
    cal,
    me: !!me,
    twice,
    unknown,
    teams: {
      is: teams.length,
      should: number(app.league.total_rosters),
      empty: teams.filter((t) => !t.players.length).length,
    },
    list: {
      source: list.source,
      name: list.name || null,
      count,
      thin: Object.keys(need).filter((p) => (has[p] || 0) < need[p]),
      days: list.uploadedAt ? (now - list.uploadedAt) / 864e5 : null,
      lost: lost.map(([id]) => universe.byId.get(id).name),
      mine: mine.map((p) => p.name),
    },
    // The owner's list when it is an opinion beside the market's order.
    listIsTruth: ownListIs === 'truth',
    after: app.ahead ? league.season - 1 : null, // seen as next season, see comingSeason()
    playing: app.playing ?? null, // null: finished, otherwise the deadline that has passed (0: none)
    // A dynasty list says nothing about this season, and as a forecast of next year's prices it was worth nothing either.
    unused: list.source !== 'dynasty' && app.ranking?.rows?.length && app.ranking.type === 'dynasty' ? app.ranking.name || 'Your dynasty list' : null,
    own: own ? { name: own.list.name || null, players: own.ranks.size, days: own.list.uploadedAt ? (now - own.list.uploadedAt) / 864e5 : null } : null,
    prices: prices ? { players: prices.rank.size, raised: prices.raised } : null,
    pickSource: pickSource?.source || null,
    draft: { next: draft.next, running: draft.running, used: draft.used },
    schedule: { missing: plan.missing, drawn: plan.drawn },
    startable,
    moved: teams.filter((t) => t.moved).map((t) => `${t.name} (${t.moved})`),
    scored: scored.size > 0,
    kickoffs: !!app.kickoffs,
    byes: !!app.byes,
    hurt: universe.players.filter((p) => owner.has(p.id) && p.weeksOut).length,
    noAge: universe.players.filter((p) => owner.has(p.id) && p.age == null && SKILL.includes(p.pos)).length,
  };
}
