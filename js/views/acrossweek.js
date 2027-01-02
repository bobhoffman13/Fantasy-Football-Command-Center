// HOME > "This week, all leagues": who cannot play and what that means in each league, in one place. What to do is decided in
// lib/advice.js, the same as in each league's plan and on the Lineup tab; lib/acrossleagues.js puts the leagues together.
import { div, span, btn, mount, toast } from '../lib/dom.js';
import { navigate } from '../router.js';
import { getState, setGlobalLeague, leagueTypeOf, isActionSnoozed, currentMarks, weekOf, subscribe } from '../store.js';
import { getWeekGames, askLeagueNow, refreshFacts, rostersFetchedAt, playersFetchedAt } from '../api/sleeper.js';
import { loadLeagueContext, rosteredPlayerIds } from '../lib/league.js';
import { adviceContext, leagueAdvice, clockOn, parkedIds } from '../lib/advice.js';
import { adviceFacts, clockFacts } from '../lib/advicefacts.js';
import { lineupsOn } from '../lib/lineup.js';
import { acrossLeagues, nextInLine, moveOf, doneMoves } from '../lib/acrossleagues.js';
import { groupTitle, groupRowLines, ifOutLines, nextInLineText } from '../lib/advicetext.js';
import { gamesRequest, nextCheck, nextLock, kickoffsKnown, noteFetch, requestKey, formatKickoff } from '../lib/gameclock.js';
import { watchClock } from '../lib/clockwatch.js';
import { adviceNotes, asksAgainAt, injuriesMissInactives, readAt } from '../lib/asof.js';
import { sectionTitle, ageNotes, unsureLine, errorBlock, isTooOld, markButtons, marksLine } from './components.js';

const SHOWN = 6; // groups; the rest behind one button
const local = { host: null, stop: null, seq: 0, all: false, subscribed: false };
// Anything that changes what is advised. Snoozes too: what was put away in a league's plan is put away here.
const CHANNELS = ['profiles', 'assignments', 'leagueTypes', 'legacyRankings', 'riskMode', 'weekly', 'weeklyAssignments', 'weeklyDefaultId', 'snoozes', 'marks'];

// null when fewer than two leagues have a lineup to set: a single league's own plan says it all.
export function weekCard(all) {
  const leagues = all.filter((l) => lineupsOn(l, getState().session.nflState));
  local.stop?.(); local.stop = null;
  local.host = null;
  if (leagues.length < 2) return null;
  const host = div({ class: 'card week-card' }, sectionTitle('This week, all leagues'), div({ class: 'muted small' }, `Going through your ${leagues.length} leagues…`));
  local.host = host;
  if (!local.subscribed) {
    local.subscribed = true;
    subscribe(CHANNELS, () => { if (local.host?.isConnected) load(local.host, local.leagues); });
  }
  local.leagues = leagues;
  setTimeout(() => load(host, leagues), 0); // the list of leagues first
  return host;
}

const breath = () => new Promise((r) => { setTimeout(r, 0); });
async function load(host, leagues, { quiet = false } = {}) {
  const mine = ++local.seq, isMine = () => mine === local.seq && host === local.host;
  const req = gamesRequest(getState().session.nflState), gamesAsked = req ? getWeekGames(req).catch(() => null) : null;
  const read = [], missing = [];
  for (const [i, answer] of (await Promise.allSettled(leagues.map((l) => loadLeagueContext(l.league_id)))).entries()) {
    const { league_id: id, name } = leagues[i], ctx = answer.value;
    if (!ctx) { missing.push(name); continue; }
    if (!ctx.myRoster?.players?.length) continue; // before the draft, or not in this league
    read.push({ id, name, ctx, rostered: rosteredPlayerIds(ctx.rosters), facts: adviceFacts(ctx, { isDynasty: leagueTypeOf(id) === 'dynasty', oldRankings: isTooOld(ctx.ranking) }) });
    await breath(); // one league at a time, so that a tap in between is answered
    if (!isMine()) return;
  }
  const games = gamesAsked ? await gamesAsked : null;
  if (!isMine()) return;
  if (!read.length) { mount(host, sectionTitle('This week, all leagues'), missing.length ? errorBlock('Your leagues could not be read.', () => load(host, leagues)) : div({ class: 'muted small' }, 'No rosters yet.')); return; }
  const build = (g) => page(read, missing, clockFacts(getState().session.nflState, req, g), () => load(host, leagues));
  show(host, build(games), quiet);
  watch(host, leagues, read, req, games, build);
}
// The same again is left alone: nothing moves under a finger.
function show(host, next, quiet) {
  if (quiet && host.textContent === next.textContent) return;
  mount(host, ...next.childNodes);
}

function watch(host, leagues, read, req, first, build) {
  local.stop?.();
  let current = first;
  const builtAt = Date.now(), again = asksAgainAt(Math.min(...read.map((l) => l.facts.rostersAt)), builtAt);
  const newer = () => read.some((l) => rostersFetchedAt(l.id) > l.facts.rostersAt) || playersFetchedAt() > read[0].facts.injuriesAt;
  local.stop = watchClock({
    host,
    next: () => { const clock = req ? nextCheck(current?.games ?? null, Date.now(), current?.fetchedAt, requestKey(req)) : null; return clock == null ? again : Math.min(clock, again); },
    onDue: async () => {
      if (Date.now() >= again) { await Promise.all(leagues.map((l) => askLeagueNow(l.league_id))); await load(host, leagues, { quiet: true }); return; }
      if (newer()) { await load(host, leagues, { quiet: true }); return; }
      const mine = local.seq, g = await getWeekGames(req).catch(() => null);
      noteFetch(requestKey(req), g);
      if (mine !== local.seq || host !== local.host) return; // read again meanwhile: these facts are the older ones
      if (g && Array.isArray(g.games)) current = g;
      show(host, build(current), true);
    },
  });
}

// --- what was asked for earlier this week, so that it can be shown as done once Sleeper says so ---
const MOVES_KEY = 'ffcc:week-moves'; // not a setting: Sleeper has the truth, this only remembers the question
function earlierMoves(week) {
  try {
    const kept = JSON.parse(localStorage.getItem(MOVES_KEY));
    return kept?.week === week && Array.isArray(kept.moves) ? kept.moves.filter((m) => m && typeof m.key === 'string' && typeof m.text === 'string' && typeof m.name === 'string') : [];
  } catch { return []; }
}
function keepMoves(week, moves) { try { localStorage.setItem(MOVES_KEY, JSON.stringify({ week, moves: moves.slice(-60) })); } catch { /* then only what is open is known */ } }

function page(read, missing, clock, reload) {
  const now = Date.now(), nfl = getState().session.nflState, week = weekOf(nfl);
  const leagues = read.map((l) => { const view = adviceContext({ ...l.facts, ...clock, now }); return { ...l, view, advice: leagueAdvice(view) }; });
  const { groups, todo, next, small, late } = acrossLeagues(leagues, { hidden: (id, key) => isActionSnoozed(id, key) });
  const asked = groups.flatMap((g) => g.rows).filter((r) => r.now).map(moveOf).filter(Boolean);
  const { moves, done } = doneMoves(earlierMoves(week), asked, leagues);
  keepMoves(week, moves);

  // The oldest answer counts for the whole card.
  const mine = leagues.flatMap((l) => l.view.myPlayers.filter((p) => !parkedIds(l.view.myRoster).has(p.playerId)));
  const lock = clockOn(leagues[0].view) ? nextLock(mine, clock.scores, now, clock.scoresAt) : null;
  const facts = { rostersAt: Math.min(...read.map((l) => l.facts.rostersAt)), injuriesAt: read[0].facts.injuriesAt, nextKickoff: lock?.at.getTime() ?? null, kickoffsKnown: kickoffsKnown(clock.scores, now, clock.scoresAt) };
  const age = adviceNotes({ ...facts, now });
  const refresh = async (e) => {
    if (e?.target) { e.target.disabled = true; e.target.textContent = 'Asking Sleeper…'; }
    const asking = Date.now();
    await refreshFacts({ injuries: injuriesMissInactives({ ...facts, now: asking }) });
    await reload();
    if (!read.every((l) => rostersFetchedAt(l.id) >= asking)) toast('Sleeper cannot be reached. This is still the old advice.', 'error');
  };

  const shown = local.all ? groups : groups.slice(0, SHOWN), marks = currentMarks(now);
  const known = new Map(mine.map((p) => [p.playerId, p.name]));
  const held = leagues.map((l) => (l.advice.held.oldWeek ? `${l.name}: your weekly file is for another week, so only starters who cannot play are named.`
    : l.advice.held.oldList ? `${l.name}: your rankings are too old to act on, so only starters who cannot play are named.`
    : !l.facts.weekly && !l.ctx.ranking ? `${l.name}: no rankings assigned, so only starters who cannot play are named.` : null)).filter(Boolean);
  const out = div({},
    sectionTitle('This week, all leagues', todo ? `${todo} thing${todo === 1 ? '' : 's'} to do${next ? `, first before ${formatKickoff(new Date(next))}` : ''}` : null),
    ageNotes(age.notes, refresh),
    marks ? marksLine([...marks].filter(([id]) => known.has(id)).map(([id, m]) => ({ id, name: known.get(id), ...m }))) : null,
    groups.length ? div({ class: 'week-groups' }, ...shown.map((g) => groupBlock(g, leagues, now, age.unsure)))
      : div({ class: age.unsure || late.length ? 'muted small' : 'diag diag-ok' }, age.unsure ? `Nothing to change on what is known here. Not confirmed: ${age.unsure}.` : late.length ? 'Nothing left to change.' : `✓ Nothing to change in ${leagues.length === 1 ? 'your league' : `your ${leagues.length} leagues`}.`),
    groups.length > shown.length ? btn({ class: 'btn btn-sm week-more', onclick: () => { local.all = true; reload(); } }, `Show ${groups.length - shown.length} more`) : null,
    small.length ? div({ class: 'muted small week-note' }, `Smaller improvements are on the Lineup tab: ${small.map((s) => `${s.name} ${s.count}`).join(', ')}.`) : null,
    late.length ? div({ class: 'muted small week-note' }, `Too late to change, the game has started: ${late.map((l) => `${l.players.join(', ')} (${l.name})`).join('; ')}.`) : null,
    ...held.map((t) => div({ class: 'muted small week-note' }, t)),
    missing.length ? div({ class: 'diag diag-warn' }, `⚠ Could not be read, so not in here: ${missing.join(', ')}.`) : null,
    done.length ? div({ class: 'week-done small' }, div({ class: 'week-done-head' }, `Done, seen in Sleeper ${readAt(facts.rostersAt, now)}`),
      ...done.slice(-6).map((m) => div({ class: 'muted' }, `✓ ${m.name}: ${m.text}`))) : null,
    div({ class: 'plan-freshness muted small' },
      span({}, `Rosters read ${readAt(facts.rostersAt, now)}, injuries ${readAt(facts.injuriesAt, now)}.`),
      btn({ class: 'btn btn-sm plan-refresh', onclick: refresh }, 'Check Sleeper')),
  );
  return out;
}

const WHERE = { bench: 'on your bench', starts: 'starts', parked: 'on IR or taxi' };
function groupBlock(g, leagues, now, unsure) {
  const open = (id) => { setGlobalLeague(id); navigate('leagues', 'lineup'); };
  const next = g.player && (g.kind === 'out' || g.kind === 'ifOut') ? nextInLine(g.player, leagues[0].ctx.players, leagues) : null;
  const quiet = g.fine.filter((f) => f.where !== 'starts'), late = g.rows.find((r) => r.type === 'ifOut' && r.job.newsRead);
  return div({ class: `week-group${g.must ? ' week-must' : ''}` },
    div({ class: 'week-title' }, groupTitle(g)),
    unsureLine(unsure),
    late ? div({ class: 'muted small week-line' }, ifOutLines(late.job, now).news) : null,
    ...g.rows.map((r) => div({ class: 'week-row' },
      btn({ class: 'week-league', 'aria-label': `${r.name}: open lineup`, onclick: () => open(r.id) }, r.name, span({ class: 'week-go', 'aria-hidden': 'true' }, '›')),
      ...groupRowLines(r, now).map((t) => div({ class: 'small week-line' }, t)))),
    quiet.length ? div({ class: 'muted small week-line' }, `Nothing to do in ${quiet.map((f) => `${f.name} (${WHERE[f.where]})`).join(', ')}.`) : null,
    next ? div({ class: 'muted small week-line' }, nextInLineText(next)) : null,
    g.kind === 'ifOut' ? markButtons(g.player) : null);
}
