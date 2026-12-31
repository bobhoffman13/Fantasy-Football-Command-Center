// Adapter: the app's own data (Sleeper rosters, users, players, league settings, FantasyCalc values, the owner's rankings profile, traded picks, season state)
// -> the league shape the prototype desk expects ({ league, universe, teams, freeAgents, season }). Pure functions: no network, no storage, no DOM, so Node tests
// and the browser use the same code. Nothing here decides a trade; it only says what the app knows and what it had to assume (`notes`).
//
// What the app does NOT have, and so is assumed (each is stated in `notes`):
//   - points per game: taken from the position rank on FantasyCalc's list through a public aggregate curve (shared/params/ppg.json), not from projections.
//   - weeks out for an injured player: unknown, so an injured player keeps his normal availability (his mark still decides who may go on IR).
//   - bye weeks: Sleeper's player list does not carry them.
//   - picks: every team starts with its own pick in every round of the next three drafts; Sleeper's traded-picks list says who holds which now.
import { isSuperflex, startingSlots } from '../../test/shared/js/league.mjs';
import { ranksOf, CURVE } from './d-trades/desk.mjs';

export const TE_BUMP_PER_POINT = 0.4; // the same rough TE-premium bump the Trade Finder applies to FantasyCalc's TE values
export const FREE_AGENTS_KEPT = 120; // unrostered players that go into the engine (best FantasyCalc value first): they set replacement level
const POSITIONS = new Set(['QB', 'RB', 'WR', 'TE', 'K', 'DEF']);
const FLEX_POS = ['QB', 'RB', 'WR', 'TE'];
const KDEF_PPG = { K: 8, DEF: 7.5 }; // no curve for these; only matters in leagues that start them

const num = (x, d = null) => { const n = Number(x); return Number.isFinite(n) ? n : d; };
const nameOf = (id, p) => p?.full_name || [p?.first_name, p?.last_name].filter(Boolean).join(' ') || (/^[A-Z]{2,4}$/.test(id) ? `${id} Defense` : `Player ${id}`);
const posOf = (id, p) => (p?.position && POSITIONS.has(p.position) ? p.position : !p && /^[A-Z]{2,4}$/.test(id) ? 'DEF' : null);
const fcValue = (consensus, id) => { const c = consensus?.get ? consensus.get(String(id)) : consensus?.[String(id)]; return num(c?.value ?? c, 0); };

export function ppgAt(curves, pos, rank) {
  if (KDEF_PPG[pos]) return KDEF_PPG[pos];
  const c = curves.pos[pos].ppgByPreseasonRank;
  return Math.round((rank <= c.length ? c[rank - 1] : Math.max(0.8, c[c.length - 1] * Math.exp(-0.03 * (rank - c.length)))) * 100) / 100;
}

function playerRecord(id, sp, pos, posRank, value, curves) {
  const c = curves.pos[pos], age = num(sp?.age), ppg = ppgAt(curves, pos, posRank);
  const rate = c ? (posRank <= 12 ? c.gamesPlayedRate.top12 : posRank <= 36 ? c.gamesPlayedRate['13to36'] : c.gamesPlayedRate.rest) : 0.98;
  return {
    id, name: nameOf(id, sp), pos, positions: [pos], team: sp?.team ?? null, age, exp: num(sp?.years_exp), posRank, ppg,
    recPerGame: c ? Math.round(ppg * c.recPerPoint * 100) / 100 : 0,
    sdWeek: c ? Math.round((c.weeklySd.intercept + c.weeklySd.slope * ppg) * 100) / 100 : 4.5,
    seasonSd: c ? Math.round(c.seasonPpgSd * (age !== null && age < 23.5 ? 1.25 : 1) * 100) / 100 : 1,
    pActive: rate, injury_status: sp?.injury_status || null, market: { oneQb: value, superflex: value },
  };
}

// The rookie-draft picks of the next three drafts. A draft this season that is still to come (pre_draft, drafting) counts; one that is over does not.
export function picksFor({ league, teamIds, tradedPicks }) {
  const season = num(league.season), open = ['pre_draft', 'drafting'].includes(league.status), first = open ? season : season + 1;
  const rounds = Math.max(1, Math.min(8, num(league.settings?.draft_rounds, 4))), ids = new Set(teamIds), held = new Map();
  for (const t of tradedPicks || []) { // Sleeper: roster_id = the pick's original team, owner_id = the roster that holds it now
    const s = num(t.season), r = num(t.round), o = num(t.roster_id), h = num(t.owner_id);
    if (s >= first && s < first + 3 && r >= 1 && r <= rounds && ids.has(o) && ids.has(h)) held.set(`${s}.${r}.${o}`, h);
  }
  const out = new Map(teamIds.map((id) => [id, []]));
  for (let s = first; s < first + 3; s++) for (let r = 1; r <= rounds; r++) for (const o of teamIds) out.get(held.get(`${s}.${r}.${o}`) ?? o).push({ season: s, round: r, origRosterId: o, ownerRosterId: held.get(`${s}.${r}.${o}`) ?? o });
  return out;
}

// input: { league, leagueType, rosters, usersById, players (Sleeper map), consensus (Map id -> { value }), rankingLookup (Map id -> { rank }), tradedPicks, nflState, myUserId, curves }
// returns { ok: false, reason } or { ok: true, L, me, inSeason, week, offseason, list, raw, views, summary, notes }
export function buildTradeLab(input) {
  const { league, leagueType, rosters, usersById = {}, players = {}, consensus, rankingLookup, tradedPicks, nflState, myUserId, curves } = input;
  if (!league) return { ok: false, reason: 'No league is selected.' };
  if (leagueType !== 'dynasty') return { ok: false, reason: 'The Trade lab only works for dynasty leagues.' };
  if (!rosters?.length) return { ok: false, reason: 'The rosters of this league are not available.' };
  const me = rosters.find((r) => r.owner_id === myUserId || (r.co_owners || []).includes(myUserId));
  if (!me) return { ok: false, reason: 'No roster of yours was found in this league.' };
  if (!consensus || !consensus.size) return { ok: false, reason: 'FantasyCalc values are not available right now, so the lab has no market prices to work from.' };
  const notes = [], sf = isSuperflex({ roster_positions: league.roster_positions }), slots = startingSlots(league);
  const leagueIn = { ...league, type: 'dynasty', season: String(league.season), settings: { ...(league.settings || {}) } };

  // ---- who is in the league: positions the engine knows, and every rostered player
  let unsupported = 0; const teamPlayers = new Map(), rostered = new Set();
  for (const r of rosters) {
    const ids = [...new Set((r.players || []).map(String))].filter((id) => { if (posOf(id, players[id])) return true; unsupported++; return false; });
    teamPlayers.set(r.roster_id, ids); for (const id of ids) rostered.add(id);
  }
  if (unsupported) notes.push(`${unsupported} rostered player${unsupported > 1 ? 's' : ''} at positions the lab does not value (for example defensive linemen) ${unsupported > 1 ? 'are' : 'is'} left out.`);

  // ---- market: FantasyCalc value (TE premium bumped like the Trade Finder), positional rank on that list
  const bump = 1 + num(league.scoring_settings?.bonus_rec_te, 0) * TE_BUMP_PER_POINT, valueOf = (id, pos) => fcValue(consensus, id) * (pos === 'TE' ? bump : 1);
  const pool = [...rostered], freeCandidates = [];
  for (const [id, c] of consensus.entries ? consensus.entries() : Object.entries(consensus)) {
    const sp = players[id], pos = posOf(id, sp);
    if (!pos || !FLEX_POS.includes(pos) || rostered.has(String(id)) || !(num(c?.value ?? c, 0) > 0) || sp?.active === false) continue;
    freeCandidates.push(String(id));
  }
  freeCandidates.sort((a, b) => valueOf(b, posOf(b, players[b])) - valueOf(a, posOf(a, players[a])));
  const free = freeCandidates.slice(0, FREE_AGENTS_KEPT), universeIds = [...pool, ...free];
  const byPos = {}; for (const id of universeIds) { const pos = posOf(id, players[id]); (byPos[pos] ||= []).push(id); }
  const posRank = new Map(); let unlisted = 0;
  for (const [pos, ids] of Object.entries(byPos)) {
    const priced = ids.filter((id) => valueOf(id, pos) > 0).sort((a, b) => valueOf(b, pos) - valueOf(a, pos) || String(a).localeCompare(String(b)));
    priced.forEach((id, i) => posRank.set(id, i + 1));
    const rest = ids.filter((id) => !(valueOf(id, pos) > 0)); if (FLEX_POS.includes(pos)) unlisted += rest.filter((id) => rostered.has(id)).length;
    rest.sort().forEach((id, i) => posRank.set(id, priced.length + 10 + i));
  }
  if (unlisted) notes.push(`${unlisted} rostered player${unlisted > 1 ? 's have' : ' has'} no FantasyCalc value and ${unlisted > 1 ? 'are' : 'is'} treated as a roster filler.`);
  const list = new Map(universeIds.filter((id) => valueOf(id, posOf(id, players[id])) > 0).map((id) => [id, valueOf(id, posOf(id, players[id]))]));
  const raw = new Map([...list.keys()].map((id) => [id, fcValue(consensus, id)])); // FantasyCalc's own number, for the market line
  const universePlayers = universeIds.map((id) => { const pos = posOf(id, players[id]); return playerRecord(id, players[id], pos, posRank.get(id), valueOf(id, pos), curves); });
  const universe = { season: num(league.season), players: universePlayers, byId: new Map(universePlayers.map((p) => [p.id, p])) };

  // ---- teams
  // null: the traded-picks list did not load, so who holds which pick is unknown and no team is given any (never assumed to be its own).
  const teamIds = rosters.map((r) => r.roster_id), picksKnown = tradedPicks !== null, pickMap = picksKnown ? picksFor({ league: leagueIn, teamIds, tradedPicks }) : new Map(teamIds.map((id) => [id, []]));
  const teams = rosters.map((r) => {
    const set = new Set(teamPlayers.get(r.roster_id)), keep = (l) => [...new Set((l || []).map(String))].filter((id) => set.has(id)), u = usersById[r.owner_id];
    return {
      rosterId: r.roster_id, name: u?.metadata?.team_name || u?.display_name || u?.username || `Team ${r.roster_id}`, players: [...set],
      taxi: keep(r.taxi), reserve: keep(r.reserve), picks: pickMap.get(r.roster_id),
      record: { wins: num(r.settings?.wins, 0), losses: num(r.settings?.losses, 0), ties: num(r.settings?.ties, 0) },
    };
  });
  for (const t of teams) t.taxi = t.taxi.filter((id) => !t.reserve.includes(id)); // one place per player: injured reserve wins
  // Strength for the draft order of unknown picks (higher = better team = later pick). After 3 games the record decides, the roster's market value breaks ties;
  // before that the market value of its 10 best players alone. Without it every pick would be ordered by roster id.
  const top10 = (t) => t.players.map((id) => list.get(id) ?? 0).sort((a, b) => b - a).slice(0, 10).reduce((s, v) => s + v, 0), most = Math.max(1, ...teams.map(top10));
  for (const t of teams) { const g = t.record.wins + t.record.losses + t.record.ties, pct = g >= 3 ? (t.record.wins + t.record.ties / 2) / g : 0; t.strength = (g >= 3 ? 10 * pct : 0) + top10(t) / most; }
  const L = { league: leagueIn, universe, teams, freeAgents: free, season: num(league.season) };

  // ---- season state
  // Past the league's first play-off week (or in the NFL's own play-offs) this season can no longer be traded for and the engine cannot replay it, so everything is
  // read as the off-season before the next one. `playoffs` tells the screen to say so.
  const type = nflState?.season_type, now = Math.max(1, num(nflState?.week, 1)), playoffs = type === 'post' || (type === 'regular' && now > (num(league.settings?.playoff_week_start, 0) || 15));
  const offseason = type === 'off' || playoffs, inSeason = type === 'regular' && !playoffs, week = inSeason ? now : 1;
  if (!nflState) notes.push('The NFL season state is unknown; the lab assumes the season has not started.');

  // ---- the owner's own order (rankings profile), turned into prices on the same scale as the market list: his i-th ranked player of this league is priced
  // like the market's i-th ranked player among the same group. Scale-free, like the Trade Finder's market tags.
  const fcRanks = ranksOf(list), both = universeIds.filter((id) => fcRanks.has(id) && rankingLookup?.get(id)?.rank != null), views = {};
  if (both.length >= 20) {
    const mine = [...both].sort((a, b) => rankingLookup.get(a).rank - rankingLookup.get(b).rank || fcRanks.get(a) - fcRanks.get(b)), market = both.map((id) => fcRanks.get(id)).sort((a, b) => a - b), fmt = sf ? 'superflex' : 'oneQb';
    mine.forEach((id, i) => { views[id] = 10000 * ((market[i] + CURVE.c) / (1 + CURVE.c)) ** -CURVE.a[fmt]; });
  } else notes.push('Your rankings profile covers too few of these players to count; the lab uses the market order only.');
  const settings = leagueIn.settings, reserveSlots = num(settings.reserve_slots, 0), taxiSlots = num(settings.taxi_slots, 0);
  const summary = { teams: teams.length, format: sf ? 'Superflex' : '1QB', slots: slots.length, taxiSlots, reserveSlots, ownRanked: Object.keys(views).length, universe: universePlayers.length, freeAgents: free.length };
  return { ok: true, picksKnown, L, me: me.roster_id, inSeason, offseason, playoffs, week, list, raw, views: Object.keys(views).length ? { value: views } : null, summary, notes };
}
