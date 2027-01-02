// HOME / Dashboard
import { div, span, btn, mount, toast } from '../lib/dom.js';
import { getState, getProfiles, setGlobalLeague, setSettings, setSession, subscribe, snoozeAction, unsnoozeAction, clearSnoozes, isActionSnoozed, getSnoozeState, snoozedCount, leagueTypeOf } from '../store.js';
import { navigate } from '../router.js';
import { seasonTypeLabel } from '../lib/format.js';
import { SNOOZE_LIMIT } from '../data/constants.js';
import { getRosters, getLeagueUsers, playersFetchedAt, rostersFetchedAt, gamesFetchedAt, refreshFacts, askLeagueNow, getWeekGames } from '../api/sleeper.js';
import { gamesRequest, gamesExpected, nextLock, kickoffsKnown, nextCheck, noteFetch, requestKey, formatKickoff } from '../lib/gameclock.js';
import { watchClock } from '../lib/clockwatch.js';
import { adviceNotes, asksAgainAt, readAt, injuriesMissInactives } from '../lib/asof.js';
import { computeStandings, loadLeagueContext, ownerDisplayName, rosteredPlayerIds, rookiesLocked } from '../lib/league.js';
import { enrichPlayer } from '../lib/players.js';
import { describeWithValue } from '../lib/tradevalue.js';
import { getConsensusValues, pricesReadAt, leagueToConsensusParams, getTePremium } from '../api/fantasycalc.js';
import { recommendActions } from '../lib/actionplan.js';
import { inheritPatch } from '../lib/rollover.js';
import { sectionTitle, loadingBlock, emptyBlock, errorBlock, healthLine, healthOf, isTooOld, ageNotes, unsureLine } from './components.js';
import { weeklyHealth } from '../lib/freshness.js';

// Same TE-premium approximation the Trade Finder uses, so both value TEs identically.
const TE_BUMP_PER_POINT = 0.4;
// Free agents worth considering at all: ranked this high or better in your rankings.
const FA_RANK_CAP = 250;
const FA_POOL_MAX = 150;

// Which league cards are open, and the assembled plan inputs per league. Both are
// module-level so a re-render (or a snooze) doesn't collapse cards or refetch the API.
const expanded = new Set();
const planInputs = new Map(); // leagueId -> input object for recommendActions()
const planHosts = new Map(); // leagueId -> { host, league } for the OPEN cards, so a
                              // rankings/league-type change can rebuild them without a full re-render.
let storeSubscribed = false;

// Anything that can change what a plan should recommend: a new/edited rankings profile,
// a league's profile assignment or dynasty/redraft flag, the legacy-rankings fallback, or
// risk tolerance (affects which players are startable). Deliberately narrow — it must NOT
// include 'snoozes' or 'forSale', which fire on every tap inside the plan itself and are
// already handled by a direct repaint, not a rebuild.
const INVALIDATING_CHANNELS = ['profiles', 'assignments', 'leagueTypes', 'legacyRankings', 'riskMode',
  'weekly', 'weeklyAssignments', 'weeklyDefaultId'];

function invalidatePlans() {
  planInputs.clear();
  for (const [id, ref] of planHosts) {
    if (!expanded.has(id) || !ref.host.isConnected) continue;
    openPlan(ref.host, ref.league);
  }
}

export function render(container) {
  const { settings, session } = getState();
  const leagues = session.leagues;
  const connected = !!settings.userId;

  if (!storeSubscribed) {
    storeSubscribed = true;
    subscribe(INVALIDATING_CHANNELS, invalidatePlans);
  }

  const root = div({ class: 'view view-home' });

  if (!connected) {
    root.appendChild(div({ class: 'card cta' },
      div({ class: 'cta-title' }, '🏈 Welcome to your Command Center'),
      div({ class: 'cta-text' }, 'Connect your Sleeper account to pull in all your leagues, then upload your player rankings to overlay them everywhere.'),
      btn({ class: 'btn btn-primary', onclick: () => navigate('setup') }, 'Connect Sleeper account →'),
    ));
    mount(container, root);
    return;
  }

  const dynasty = leagues.filter((l) => leagueTypeOf(l.league_id) === 'dynasty').length;
  const redraft = leagues.length - dynasty;
  const commish = leagues.filter((l) => settings.commishFlags[l.league_id]).length;

  // New season ready on Sleeper (offseason renewal): offer the switch.
  const ro = session.rollover;
  if (ro && ro.season !== settings.season) root.appendChild(rolloverCard(ro, leagues.length));

  // Season / week banner
  root.appendChild(div({ class: 'card season-banner' },
    div({}, span({ class: 'season-year' }, `${settings.season || session.nflState?.season} Season`),
      session.nflState?._fallback ? span({ class: 'muted-tag' }, ' (estimated)') : null),
    div({ class: 'season-week' }, seasonTypeLabel(session.nflState)),
  ));

  // Counts
  root.appendChild(div({ class: 'stat-grid' },
    statCard(leagues.length, 'Leagues'),
    statCard(dynasty, 'Dynasty'),
    statCard(redraft, 'Redraft'),
    statCard(commish, 'Commish'),
  ));

  // Your leagues — standings summary per league, each expandable into an action plan.
  if (leagues.length) {
    root.appendChild(sectionTitle('Your leagues', 'Tap a league for your top 5 moves'));
    const cards = div({ class: 'overview-cards' });
    for (const l of leagues) cards.appendChild(leagueCard(l, settings));
    root.appendChild(cards);
  }

  // Rankings status
  const profiles = getProfiles();
  const rankCard = div({ class: 'card' }, sectionTitle('Rankings'));
  if (!profiles.length && !settings.legacyRankings.dynasty && !settings.legacyRankings.redraft) {
    rankCard.appendChild(div({ class: 'muted' }, 'No rankings loaded yet.'));
    rankCard.appendChild(btn({ class: 'btn', onclick: () => navigate('setup') }, 'Upload rankings'));
  } else {
    if (profiles.length) {
      rankCard.appendChild(div({ class: 'list' }, ...profiles.map((p) => {
        return div({ class: 'rank-item' },
          div({ class: 'list-row' },
            span({}, `${p.name} `, span({ class: 'pill' }, p.type)),
            span({ class: 'muted' }, `${p.rows.length} players`)),
          healthLine(healthOf(p)),
        );
      })));
    }
    for (const t of ['dynasty', 'redraft']) {
      const lr = settings.legacyRankings[t];
      if (lr) rankCard.appendChild(div({ class: 'list-row' }, span({}, `Legacy ${t}`), span({ class: 'muted' }, `${lr.rows.length} players`)));
    }
    // Count assigned leagues
    const assigned = leagues.filter((l) => settings.assignments[l.league_id]).length;
    rankCard.appendChild(div({ class: 'muted small' }, `${assigned} of ${leagues.length} leagues have an assigned profile.`));
  }
  root.appendChild(rankCard);

  // Quick nav
  root.appendChild(div({ class: 'card' }, sectionTitle('Jump to'),
    div({ class: 'quicknav' },
      quick('Lineup', () => navigate('leagues', 'lineup')),
      quick('Matchup', () => navigate('leagues', 'matchup')),
      quick('Free Agents', () => navigate('leagues', 'freeagents')),
      quick('Trade Finder', () => navigate('leagues', 'tradefinder')),
      quick('Draft', () => navigate('leagues', 'draft')),
      quick('Targets', () => navigate('leagues', 'targets')),
      quick('Transactions', () => navigate('leagues', 'transactions')),
      quick('Commish', () => navigate('commish')),
      quick('Tools', () => navigate('tools')),
      quick('Setup', () => navigate('setup')),
    ),
  ));

  mount(container, root);
}

// --- league card --------------------------------------------------------------

function leagueCard(league, settings) {
  const id = league.league_id;
  const isDynasty = leagueTypeOf(id) === 'dynasty';
  const planHost = div({ class: 'lc-plan' });
  const caret = span({ class: 'lc-caret' }, expanded.has(id) ? '▾' : '▸');
  planHosts.set(id, { host: planHost, league });

  const head = btn({
    class: 'lc-head lc-toggle',
    'aria-expanded': expanded.has(id) ? 'true' : 'false',
    onclick: () => toggle(),
  },
    span({ class: 'lc-head-left' },
      caret,
      span({ class: 'lc-name' }, league.name),
    ),
    span({ class: 'lc-tags' },
      span({ class: 'pill' }, isDynasty ? 'dynasty' : 'redraft'),
      settings.commishFlags[id] ? span({ class: 'pill pill-commish' }, 'commish') : null,
    ),
  );

  const card = div({ class: 'card league-card' },
    head,
    div({ class: 'lc-meta muted small' }, `${league.total_rosters || '?'} teams · ${league.season}`),
    div({ class: 'lc-body' }, loadingBlock('Loading standings…')),
    planHost,
  );

  loadCard(card.querySelector('.lc-body'), league, settings.userId);

  function toggle() {
    const open = expanded.has(id);
    if (open) {
      expanded.delete(id);
      stopWatch(id);
      mount(planHost);
    } else {
      expanded.add(id);
      openPlan(planHost, league);
    }
    caret.textContent = expanded.has(id) ? '▾' : '▸';
    head.setAttribute('aria-expanded', expanded.has(id) ? 'true' : 'false');
  }

  if (expanded.has(id)) openPlan(planHost, league);
  return card;
}

// A plan is calculated again when it is older than ten minutes, than the player list (injuries) or than the rosters.
const PLAN_MAX_AGE = 10 * 60 * 1000;
const isCurrent = (input, id) => input.injuriesAt >= playersFetchedAt() && input.rostersAt >= rostersFetchedAt(id) && Date.now() - input.builtAt < PLAN_MAX_AGE;

// Open (and if needed, build) the action plan for a league. The assembled inputs are
// cached per league so collapsing and reopening — or snoozing an action — recomputes the
// plan locally. An old plan stays on the screen until the new one is there. quiet: repaint only if the advice changed.
async function openPlan(host, league, { again = false, quiet = false } = {}) {
  const id = league.league_id;
  const old = planInputs.get(id);
  if (old && !quiet) paintPlan(host, league);
  if (old && !again && isCurrent(old, id)) {
    if (gamesFetchedAt(gamesRequest(getState().session.nflState)) > (old.scoresAt || 0)) recheckClock(host, league); // newer kick-offs came in
    return;
  }

  if (!old) mount(host, loadingBlock('Building your action plan…'));
  try {
    const input = await buildPlanInput(league, leagueTypeOf(id) === 'dynasty');
    planInputs.set(id, input);
    if (!expanded.has(id)) return; // user collapsed it while we were loading
    if (quiet && planSignature(id, input) === shownSig.get(id)) repaintRead(host, input); // the same advice, confirmed: leave it alone
    else paintPlan(host, league);
  } catch (e) {
    if (old) paintPlan(host, league); // the old plan stays, its button works again
    else mount(host, errorBlock(e?.message || 'Could not build an action plan.', () => openPlan(host, league)));
  }
}

async function buildPlanInput(league, isDynasty) {
  const id = league.league_id;
  const req = gamesRequest(getState().session.nflState);
  const gamesAsked = req ? getWeekGames(req).catch(() => null) : null; // in parallel with everything below
  const ctx = await loadLeagueContext(id);

  const params = leagueToConsensusParams(ctx.league, isDynasty);
  const consensus = await getConsensusValues(params); // null on failure — optional
  const teFactor = 1 + getTePremium(ctx.league) * TE_BUMP_PER_POINT;

  const myRosterId = ctx.myRoster?.roster_id ?? null;
  // Weekly projections are overlaid on your own players only, so the action plan's
  // start/sit advice matches what the Lineup tab shows instead of contradicting it.
  // Sleeper won't start anyone from a taxi or IR slot.
  const parked = new Set([...(ctx.myRoster?.taxi || []), ...(ctx.myRoster?.reserve || [])]);
  const myPlayers = (ctx.myRoster?.players || [])
    .map((pid) => describeWithValue(pid, ctx, consensus, teFactor, ctx.weekly?.byPlayerId || null))
    .map((p) => (parked.has(p.playerId) ? { ...p, startable: false } : p));

  const opponentPlayers = [];
  for (const r of ctx.rosters) {
    if (r.roster_id === myRosterId) continue;
    const owner = ownerDisplayName(ctx.usersById, r.owner_id);
    for (const pid of r.players || []) {
      const p = describeWithValue(pid, ctx, consensus, teFactor);
      p.owner = owner;
      p.rosterId = r.roster_id;
      opponentPlayers.push(p);
    }
  }

  // Free-agent pool, same rule the Free Agents page uses: unrostered and ranked inside
  // your top FA_RANK_CAP; in redraft leagues also everyone with a line in this week's file. Without an assigned rankings profile this comes back empty
  // and the plan simply leans on the generators that don't need rankings.
  const rostered = rosteredPlayerIds(ctx.rosters);
  const freeAgents = [];
  const noRookies = rookiesLocked(ctx.league, isDynasty);
  // Redraft: whoever is in this week's file counts too, wherever the season list ranks him.
  const thisWeek = (pid) => !isDynasty && ctx.weekly?.byPlayerId?.get(pid)?.proj != null;
  for (const pid of Object.keys(ctx.players)) {
    if (rostered.has(pid)) continue;
    const raw = ctx.players[pid];
    if (!raw || raw.active === false) continue;
    if (noRookies && raw.years_exp === 0) continue;
    const row = ctx.rankingLookup.get(pid);
    if (!thisWeek(pid) && (!row || row.rank == null || row.rank > FA_RANK_CAP)) continue;
    freeAgents.push(enrichPlayer(pid, ctx.players, ctx.rankingLookup, ctx.nflState, ctx.riskMode));
  }
  freeAgents.sort((a, b) => (a.rank ?? 1e5) - (b.rank ?? 1e5));

  // This week's kick-offs. null when they cannot be had: the plan then says so only where a suggestion depends on it.
  const games = gamesAsked ? await gamesAsked : null;

  return {
    league: ctx.league,
    isDynasty,
    // undefined: out of season, no clock. null: games are due but cannot be had (also an estimated week): the plan says so.
    scores: req ? (games?.games ?? null) : gamesExpected(getState().session.nflState) ? null : undefined,
    scoresAt: games?.fetchedAt ?? null,
    standings: computeStandings(ctx.rosters, ctx.usersById),
    myOwnerId: ctx.myRoster?.owner_id ?? getState().settings.userId,
    myRoster: ctx.myRoster,
    rosters: ctx.rosters,
    usersById: ctx.usersById,
    myPlayers,
    opponentPlayers,
    freeAgents: freeAgents.filter((p, i) => i < FA_POOL_MAX || thisWeek(p.playerId)),
    nflState: ctx.nflState,
    consensus,
    consensusAt: pricesReadAt(consensus),
    hasRankings: !!ctx.ranking,
    rankingName: ctx.ranking?.name || null,
    ranking: ctx.ranking ? { id: ctx.ranking.id, name: ctx.ranking.name, uploadedAt: ctx.ranking.uploadedAt } : null,
    weekly: ctx.weekly || null,
    diagnostic: ctx.diagnostic,
    builtAt: Date.now(),
    rostersAt: ctx.rostersAt, // without a connection: older than builtAt
    injuriesAt: ctx.injuriesAt,
  };
}

// Force a rebuild of one league's plan, bypassing the cache — powers the manual Refresh control.
async function forceRefresh(host, league) {
  const asked = Date.now();
  const old = planInputs.get(league.league_id), readAt = () => planInputs.get(league.league_id)?.rostersAt || 0;
  await refreshFacts({ injuries: !!old && injuriesMissInactives(lockFacts(old)) });
  await openPlan(host, league, { again: true });
  // The answer to a question that was on its way already when Refresh was tapped: newer than the old plan, but the move made in Sleeper just before may not be in it.
  if (readAt() < asked && old && readAt() > old.rostersAt) await openPlan(host, league, { again: true });
  if (readAt() < asked && !(old && readAt() > old.rostersAt)) toast('Sleeper cannot be reached. This is still the old plan.', 'error');
}

// --- the plan across a kick-off ---
// The plan is worked out when it is painted, so an app left open past a kick-off would keep offering a move that Sleeper now
// refuses. One timer per open plan waits for the next boundary (a kick-off, or the scores list turning old) and the same check
// runs when the app returns to the foreground. It asks for the scores list again (cached for 2 minutes inside getWeekGames)
// and repaints only when what is shown would actually change. Rosters older than 20 minutes are asked for again too: the move may
// have been made in Sleeper meanwhile.
const watchers = new Map(); // leagueId -> { host, stop }
const shownSig = new Map(); // leagueId -> signature of what is on screen
function stopWatch(id) { watchers.get(id)?.stop(); watchers.delete(id); shownSig.delete(id); }
function watchPlan(host, league) {
  const id = league.league_id;
  if (watchers.get(id)?.host === host) return;
  watchers.get(id)?.stop();
  const stop = watchClock({
    host,
    next: () => {
      const input = planInputs.get(id);
      const req = gamesRequest(getState().session.nflState);
      if (!expanded.has(id) || !input || !req) return null;
      const clock = nextCheck(input.scores, Date.now(), input.scoresAt, requestKey(req)), again = asksAgainAt(input.rostersAt, input.builtAt);
      return clock == null ? null : Math.min(clock, again);
    },
    onDue: () => recheckClock(host, league),
  });
  watchers.set(id, { host, stop });
}
async function recheckClock(host, league) {
  const id = league.league_id;
  const input = planInputs.get(id);
  if (!input || !expanded.has(id)) return;
  if (Date.now() >= asksAgainAt(input.rostersAt, input.builtAt)) { await askLeagueNow(id); await openPlan(host, league, { again: true, quiet: true }); return; }
  const req = gamesRequest(getState().session.nflState);
  const games = req ? await getWeekGames(req).catch(() => null) : null;
  noteFetch(requestKey(req), games);
  if (games && Array.isArray(games.games)) { input.scores = games.games; input.scoresAt = games.fetchedAt; }
  if (!expanded.has(id) || planInputs.get(id) !== input) return;
  if (planSignature(id, input) !== shownSig.get(id)) paintPlan(host, league);
}
function planSignature(id, input) {
  const { posture, actions } = recommendActions({ ...input, oldRankings: isTooOld(input.ranking), isSnoozed: (key) => isActionSnoozed(id, key) });
  return JSON.stringify([posture.key, planHealth(input).map((x) => [x.name, x.h.level]), actions.map((a) => [a.key, a.title, a.detail, a.must]), lockLine(input)?.textContent || '', ageOf(input)]);
}
// How old the facts are that the lineup and pickup advice rests on. Between the seasons there is no lineup to set: nothing to say.
function ageOf(input) {
  if (!input.myRoster || !gamesExpected(getState().session.nflState)) return { notes: [], unsure: null };
  return adviceNotes(lockFacts(input));
}
function lockFacts(input) {
  const parked = new Set([...(input.myRoster?.taxi || []), ...(input.myRoster?.reserve || [])]);
  const lock = nextLock(input.myPlayers.filter((p) => !parked.has(p.playerId)), input.scores, Date.now(), input.scoresAt);
  return { rostersAt: input.rostersAt, injuriesAt: input.injuriesAt, nextKickoff: lock?.at.getTime() ?? null, kickoffsKnown: kickoffsKnown(input.scores, Date.now(), input.scoresAt) };
}

function paintPlan(host, league) {
  const id = league.league_id;
  const input = planInputs.get(id);
  if (!input) return;
  shownSig.set(id, planSignature(id, input));
  watchPlan(host, league);

  const { posture, actions } = recommendActions({
    ...input,
    oldRankings: isTooOld(input.ranking),
    isSnoozed: (key) => isActionSnoozed(id, key),
  });

  const repaint = () => paintPlan(host, league);

  const nodes = [];

  nodes.push(div({ class: `plan-posture posture-${posture.key}` },
    span({ class: 'plan-posture-label' }, posture.label),
    span({ class: 'plan-posture-detail muted small' }, posture.detail),
  ));

  const lock = lockLine(input);
  if (lock) nodes.push(lock);
  const age = ageOf(input);
  if (input.myPlayers.length) nodes.push(ageNotes(age.notes, () => forceRefresh(host, league)));
  // Which list is old, before the advice that rests on it.
  for (const { name, h } of planHealth(input)) {
    if (h.level === 'ok') continue;
    nodes.push(div({ class: 'diag diag-warn plan-health' }, div({}, `“${name}”`), healthLine(h),
      h.level === 'stale' && !h.parts ? div({ class: 'health-problem' }, 'Ideas from this list are on hold until your PC has checked again and this phone has synced. Starters who cannot play are still named.') : null));
  }

  if (!input.myRoster) {
    nodes.push(emptyBlock('No team found here for your account.'));
  } else if (!input.myPlayers.length) {
    nodes.push(emptyBlock('Your roster is still empty. Advice starts after the draft.'));
  } else if (!actions.length) {
    nodes.push(emptyBlock(snoozedCount(id)
      ? 'Nothing left to suggest — everything current is snoozed.'
      : age.unsure ? `No moves on what is known here. Not confirmed: ${age.unsure}.`
      : 'No clear moves right now. That usually means your lineup is optimal and no obvious value gaps exist.'));
  } else {
    nodes.push(div({ class: 'plan-list' }, ...actions.map((a) => actionRow(a, id, repaint, age.unsure))));
  }

  nodes.push(planFooter(input, league, host, repaint));
  mount(host, ...nodes);
}

// The lists this plan rests on and how current each is.
function planHealth(input) {
  const out = [];
  if (input.ranking) out.push({ name: input.ranking.name, h: healthOf(input.ranking) });
  const w = input.weekly && getState().session.nflState?.season_type === 'regular' ? weeklyHealth(input.weekly, getState().settings.autoRankings) : null;
  if (w) out.push({ name: input.weekly.name, h: w });
  return out;
}

// "Next lock: Sun 1:00 PM (2 starters)": when the first of your starters kicks off, after which he cannot be moved.
function lockLine(input) {
  if (!Array.isArray(input.scores) || !input.myRoster) return null;
  const ids = new Set((input.myRoster.starters || []).filter((x) => x && x !== '0'));
  const lock = nextLock(input.myPlayers.filter((p) => ids.has(p.playerId)), input.scores, Date.now(), input.scoresAt);
  if (!lock) return null;
  const n = lock.players.length;
  return div({ class: 'plan-lock muted small' }, `Next lock: ${formatKickoff(lock.at)}${lock.tentative ? ' (time not final)' : ''} (${n === 1 ? lock.players[0] : `${n} starters`}). Change your lineup before then.`);
}

function actionRow(a, leagueId, repaint, unsure = null) {
  const state = getSnoozeState(leagueId, a.key);
  const remaining = SNOOZE_LIMIT - state.n;
  const xTitle = remaining <= 1
    ? 'Dismiss permanently — you’ve snoozed this twice already'
    : `Snooze for a week (${remaining} snoozes before it’s dismissed for good)`;

  return div({ class: 'plan-action' },
    span({ class: 'plan-num' }, String(a.rank)),
    div({ class: 'plan-main' },
      div({ class: 'plan-title' }, a.title),
      div({ class: 'plan-detail muted small' }, a.detail),
      ['lineup', 'freeagent'].includes(a.category) ? unsureLine(unsure) : null,
      a.why?.length ? div({ class: 'plan-why' }, ...a.why.slice(0, 3).map((w) => div({ class: 'plan-why-row' }, w))) : null,
      a.guardrail ? div({ class: 'plan-guardrail' }, `⚠ ${a.guardrail}`) : null,
      div({ class: 'plan-cta-row' },
        span({ class: `pill horizon-${a.horizon}` }, horizonLabel(a.horizon)),
        state.n ? span({ class: 'muted small' }, `snoozed ${state.n}×`) : null,
        a.cta ? btn({
          class: 'btn btn-sm',
          onclick: () => { setGlobalLeague(leagueId); navigate('leagues', a.cta.view); },
        }, a.cta.label) : null,
      ),
    ),
    btn({
      class: 'plan-x', title: xTitle, 'aria-label': xTitle,
      onclick: () => {
        const res = snoozeAction(leagueId, a.key);
        repaint();
        toast(
          res.dismissed ? 'Dismissed for good' : 'Snoozed for a week',
          'info',
          { label: 'Undo', onClick: () => { unsnoozeAction(leagueId, a.key); repaint(); } },
        );
      },
    }, '✕'),
  );
}

function horizonLabel(h) {
  if (h === 'future') return 'Long term';
  if (h === 'both') return 'Now + later';
  return 'Win now';
}

// A time, not "5 minutes ago": the app stays open for hours, and the words would stay the same.
const readLine = (input) => `Rosters read ${readAt(input.rostersAt)}. Rebuilds automatically when your rankings change.`;
const repaintRead = (host, input) => { const line = host.querySelector('.plan-read'); if (line) line.textContent = readLine(input); };

// Data-provenance line, a "how fresh is this" readout with a manual refresh, and a
// way back from over-eager snoozing.
function planFooter(input, league, host, repaint) {
  const leagueId = league.league_id;
  const sources = [
    input.hasRankings ? `your “${input.rankingName}” rankings` : null,
    input.consensus ? `public market values (FantasyCalc, read ${readAt(input.consensusAt)})` : null,
    `NFL data read ${readAt(input.injuriesAt)} (injuries, depth chart, age, byes)`,
  ].filter(Boolean);

  const hidden = snoozedCount(leagueId);
  return div({ class: 'plan-footer' },
    div({ class: 'plan-freshness muted small' },
      span({ class: 'plan-read' }, readLine(input)),
      btn({ class: 'btn btn-sm plan-refresh', onclick: (e) => {
        e.target.disabled = true;
        e.target.textContent = 'Asking Sleeper…';
        forceRefresh(host, league);
      } }, '↻ Refresh'),
    ),
    div({ class: 'muted small' }, `Based on ${sources.join(', ')}.`),
    !input.hasRankings
      ? div({ class: 'diag diag-warn' }, '⚠ No rankings profile is assigned to this league, so value-based moves are hidden. Assign one in Setup.')
      : null,
    !input.consensus
      ? div({ class: 'muted small' }, 'Public consensus unavailable right now — buy-low / sell-high moves are hidden.')
      : null,
    hidden
      ? div({ class: 'plan-hidden-row' },
          span({ class: 'muted small' }, `${hidden} recommendation${hidden === 1 ? '' : 's'} hidden`),
          btn({ class: 'btn btn-sm', onclick: () => { clearSnoozes(leagueId); repaint(); toast('Hidden recommendations restored', 'success'); } }, 'Restore'),
        )
      : null,
  );
}

// --- standings summary (unchanged behaviour) ------------------------------------

async function loadCard(body, league, userId) {
  try {
    const [rosters, users] = await Promise.all([getRosters(league.league_id), getLeagueUsers(league.league_id)]);
    const usersById = {};
    for (const u of users) usersById[u.user_id] = u;
    const standings = computeStandings(rosters, usersById);
    const mine = rosters.find((r) => r.owner_id === userId || (r.co_owners || []).includes(userId)); // a co-owner too, as in lib/league.js
    const myIdx = mine ? standings.findIndex((s) => s.rosterId === mine.roster_id) : -1;
    const begun = standings.some((s) => s.wins + s.losses + s.ties > 0); // before the first game everybody would be "1st" or "12th" by accident
    const me = myIdx >= 0 ? standings[myIdx] : null;
    const playoffSpots = league.settings?.playoff_teams || 6;
    // Division winners are seeded first (unless switched off for this league), so rank alone does not decide this.
    const divisionOf = (s) => rosters.find((r) => r.roster_id === s.rosterId)?.settings?.division;
    const useDivisions = league.settings?.divisions >= 2 && getState().settings.divisionModes?.[league.league_id] !== 'none';
    const winners = new Set(useDivisions ? standings.filter((s, i) => standings.findIndex((o) => divisionOf(o) === divisionOf(s)) === i) : []);
    const seeds = [...standings.filter((s) => winners.has(s)), ...standings.filter((s) => !winners.has(s))];
    const inPlayoffs = !!me && seeds.indexOf(me) < playoffSpots;

    mount(body,
      me
        ? div({ class: 'lc-stats' },
            ...(!begun ? [span({ class: 'muted' }, 'No games yet')] : [
              span({}, `${me.wins}-${me.losses}${me.ties ? '-' + me.ties : ''}`),
              span({ class: 'muted' }, `${ordinalRank(myIdx + 1)} of ${standings.length}`),
              league.status === 'complete'
                ? span({ class: 'muted' }, 'Season over')
                : span({ class: inPlayoffs ? 'pill pill-good' : 'pill pill-bad' }, inPlayoffs ? 'In playoff spot' : 'Outside'),
            ]),
          )
        : emptyBlock('No team found here for your account.'),
    );
  } catch (e) {
    mount(body, div({ class: 'errbox-inline' }, '⚠ ' + (e?.message || 'Failed to load.')));
  }
}

function ordinalRank(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function statCard(n, label) {
  return div({ class: 'card stat' }, div({ class: 'stat-n' }, String(n)), div({ class: 'stat-label' }, label));
}

function quick(label, onclick) {
  return btn({ class: 'quicknav-btn', onclick }, label);
}

function rolloverCard(ro, currentCount) {
  const carried = Object.keys(ro.idMap).length;
  const fresh = ro.leagues.length - carried;
  const detail = [
    carried ? `${carried} of your ${currentCount} leagues renewed — their settings (dynasty/redraft, rankings, alerts, playoff options) come along.` : null,
    carried && carried < currentCount
      ? currentCount - carried === 1
        ? 'The other one stays under the old season until it is renewed, and then gets its settings too.'
        : `The other ${currentCount - carried} stay under the old season until they are renewed, and then get theirs too.`
      : null,
    Object.keys(getState().settings.thresholds || {}).length ? 'Push alerts: export the alert file again after the switch.' : null,
    fresh > 0 ? `${fresh} new league${fresh === 1 ? '' : 's'} to set up.` : null,
  ].filter(Boolean).join(' ');
  return div({ class: 'card cta rollover-card' },
    div({ class: 'cta-title' }, `Your ${ro.season} leagues are on Sleeper`),
    div({ class: 'cta-text' }, detail || `${ro.leagues.length} leagues found.`),
    btn({ class: 'btn btn-primary', onclick: () => {
      const { settings } = getState();
      planInputs.clear();
      expanded.clear();
      setSettings({ ...inheritPatch(settings, ro.leagues), season: ro.season });
      setSession({ leagues: ro.leagues, rollover: null });
      toast(`Switched to ${ro.season}. You can go back under Setup → Season.`);
      navigate('home');
      render(document.querySelector('.app-content'));
    } }, `Switch to ${ro.season}`),
  );
}
