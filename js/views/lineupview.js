// LEAGUES > Lineup Optimizer
//
// When a weekly ranking set applies to this league, the optimizer is driven by that
// week's projections instead of the season-long rankings, and the page leads with the
// changes you'd need to make versus the lineup you currently have set in Sleeper.
import { div, span, el, mount, toast } from '../lib/dom.js';
import { loadLeagueContext, rosteredPlayerIds } from '../lib/league.js';
import { enrichRoster, enrichPlayer, weeklyRosterCoverage, clearLookupCache } from '../lib/players.js';
import { optimizeLineup, weeklyOrder, lineupWeek, pairLineupChanges, findPickupUpgrades, dropCandidate } from '../lib/lineup.js';
import { getState, getActiveLeagueId, getWeeklySets, addWeeklyFile, leagueTypeOf } from '../store.js';
import { inferDefense } from '../lib/csv.js';
import { RISK_MODES } from '../data/constants.js';
import { daysSince } from '../lib/format.js';
import { getWeekGames, refreshFacts, askLeagueNow } from '../api/sleeper.js';
import { gamesRequest, gamesExpected, gameStatus, gameLabel, formatKickoff, nextCheck, nextLock, kickoffsKnown, noteFetch, requestKey } from '../lib/gameclock.js';
import { watchClock } from '../lib/clockwatch.js';
import { adviceNotes, asksAgainAt, injuriesMissInactives } from '../lib/asof.js';
import { hasByeEvidence } from '../lib/actionplan.js';
import { weeklyHealth } from '../lib/freshness.js';
import {
  asyncRegion, matchDiagnostic, healthLine, isTooOld, withheld, rankBadge, weeklyBadge, projBadge,
  injuryBadge, byeBadge, emptyBlock, sectionTitle, ageNotes, unsureLine,
} from './components.js';
import { refreshButton } from './refreshui.js';

const local = { leagueId: null, body: null, stopWatch: null, loadSeq: 0 };

// Left open across a kick-off, the page must not keep offering a move Sleeper now refuses. One timer for the next boundary plus a
// check on returning to the foreground (see lib/clockwatch.js); the scores list is asked for again (2 minute cache) and the
// page is rebuilt in place, without a loading screen, only when the text would change. After 20 minutes the rosters are asked for
// again as well: the change may have been made in Sleeper meanwhile.
function watchKickoffs(req, first, build, host, leagueId, rostersAt) {
  local.stopWatch?.();
  local.stopWatch = null;
  if (!req || !host) return;
  let current = first;
  const mine = local.loadSeq, builtAt = Date.now(), again = asksAgainAt(rostersAt, builtAt);
  const show = (page) => { if (page.textContent !== host.textContent) mount(host, page); };
  local.stopWatch = watchClock({
    host,
    next: () => { const clock = nextCheck(current?.games ?? null, Date.now(), current?.fetchedAt, requestKey(req)); return clock == null ? null : Math.min(clock, again); },
    onDue: async () => {
      if (Date.now() >= again) { // a complete new load, which starts its own watcher; without an answer this page stays
        try {
          await askLeagueNow(leagueId); // nobody is waiting: no old copy in between, and the page only changes once
          if (mine !== local.loadSeq || leagueId !== local.leagueId) return; // the screen was left, or shows another league by now
          const page = await load(leagueId);
          if (host === local.body && leagueId === local.leagueId) show(page);
        } catch { watchKickoffs(req, current, build, host, leagueId, rostersAt); }
        return;
      }
      const g = await getWeekGames(req).catch(() => null);
      noteFetch(requestKey(req), g);
      if (g && Array.isArray(g.games)) current = g;
      show(build(current));
    },
  });
}

export function render(container) {
  const root = div({ class: 'view' });
  const body = div({ class: 'view-body' });
  const run = asyncRegion(body);

  local.leagueId = getActiveLeagueId();
  local.body = body;
  local.reload = () => { if (local.leagueId) run(() => load(local.leagueId)); };

  root.append(body);
  mount(container, root);
  local.reload();
  return () => { local.loadSeq++; local.stopWatch?.(); local.stopWatch = null; }; // a load still running must not install a watcher after this
}

async function load(leagueId) {
  // Only the newest load may watch the clock: an older one that finishes last must not stop the newer watcher or mount old data.
  const mine = ++local.loadSeq;
  const host = local.body;
  local.stopWatch?.(); local.stopWatch = null;
  // Kick-offs are asked for at the same time as the rest, so a slow answer never holds the page back more than it must.
  const req = gamesRequest(getState().session.nflState);
  const gamesAsked = req ? getWeekGames(req).catch(() => null) : null;
  const ctx = await loadLeagueContext(leagueId);
  if (!ctx.myRoster) return emptyBlock('No roster found for your account in this league.');

  const weekly = ctx.weekly;
  // Sleeper won't let you start a player sitting in an IR or taxi slot, so neither can
  // the optimizer (and neither counts against your bench when picking someone up).
  const reserve = new Set(ctx.myRoster.reserve || []);
  const taxi = new Set(ctx.myRoster.taxi || []);
  const players = enrichRoster(
    ctx.myRoster.players, ctx.players, ctx.rankingLookup, ctx.nflState, ctx.riskMode,
    weekly?.byPlayerId || null,
  ).map((p) => {
    if (taxi.has(p.playerId)) return { ...p, startable: false, questionable: false, reason: 'Taxi squad' };
    if (reserve.has(p.playerId)) return { ...p, startable: false, questionable: false, reason: 'IR slot' };
    return p;
  });
  const first = gamesAsked ? await gamesAsked : null;
  // Everything below depends on the clock, so it is a function: the page is built again (without asking for anything but
  // the scores list) when a kick-off passes while the page stays open.
  const build = (games) => {
    // Kick-offs: who is locked, who can still be moved. Without them the page is as it always was.
    const clock = req || gamesExpected(getState().session.nflState) ? { scores: games?.games ?? null, at: games?.fetchedAt ?? null, now: Date.now() } : null;
    if (clock) for (const p of players) p.game = gameStatus(clock.scores, p.team, clock.now, clock.at);

    const starting = new Set(ctx.myRoster.starters || []);
    players.sort((a, b) => starting.has(b.playerId) - starting.has(a.playerId)); // on a tie the current starter stays
    const rosterPositions = ctx.league?.roster_positions || [];
    const opts = weekly ? { rankOf: weeklyOrder(weekly, players, ctx.myRoster.starters) } : {};
    // Locked starters stay in their slots and locked bench players stay out: never show a lineup Sleeper would refuse.
    const lockedIds = new Set(players.filter((p) => p.game?.locked === true).map((p) => p.playerId));
    const { starters, bench, unfilled } = optimizeLineup(players, rosterPositions,
      lockedIds.size ? { ...opts, locked: { ids: lockedIds, current: ctx.myRoster.starters || [] } } : opts);
    // Who the locks hold back: locked players the unconstrained lineup would have moved.
    let heldBack = [];
    if (lockedIds.size) {
      const freeIds = new Set(optimizeLineup(players, rosterPositions, opts).starters.filter((s) => s.player).map((s) => s.player.playerId));
      heldBack = players.filter((p) => lockedIds.has(p.playerId) && starting.has(p.playerId) !== freeIds.has(p.playerId)).map((p) => p.name);
    }
    const riskMode = getState().settings.riskMode;

    const out = div({});

    out.appendChild(sourceBanner(weekly, ctx));
    if (weekly) {
      const staleness = weekStaleness(weekly, ctx.nflState);
      if (staleness) out.appendChild(staleness);
      out.appendChild(coverageBlock(weekly, ctx));
      const defHelp = defenseHelp(weekly, players);
      if (defHelp) out.appendChild(defHelp);
    } else {
      out.appendChild(matchDiagnostic(ctx.diagnostic, { compact: true, ranking: ctx.ranking }));
    }
    // Starters the rankings say nothing about sort last and would be benched: name them.
    const blind = players.filter((p) => (weekly || ctx.ranking) && starting.has(p.playerId) && p.startable && (weekly ? !p.weekly : p.rank == null)
      && p.positions.some((pos) => ['QB', 'RB', 'WR', 'TE'].includes(pos)));
    if (blind.length) {
      out.appendChild(div({ class: 'diag diag-warn' }, `⚠ ${weekly ? 'No projection this week' : 'Not in your rankings'}: ${blind.map((p) => p.name).join(', ')}. `
        + `${weekly ? 'On bye, or missing from your files' : 'Missing, or spelled differently in your file'}: check before you follow the changes below.`));
    }

    out.appendChild(div({ class: 'note muted small' },
      `Risk tolerance: ${RISK_MODES[riskMode].label} — ${RISK_MODES[riskMode].desc}. Change it in Setup.`));

    if (unfilled.length) {
      out.appendChild(div({ class: 'diag diag-warn' },
        `⚠ ${unfilled.length} slot(s) could not be filled with a healthy, available player: ${unfilled.join(', ')}.`));
    }

    // How old the facts are. Only players who can still be moved count for "the next kick-off".
    const lock = clock ? nextLock(players.filter((p) => !reserve.has(p.playerId) && !taxi.has(p.playerId)), clock.scores, clock.now, clock.at) : null;
    const facts = clock && { rostersAt: ctx.rostersAt, injuriesAt: ctx.injuriesAt, nextKickoff: lock?.at.getTime() ?? null, kickoffsKnown: kickoffsKnown(clock.scores, clock.now, clock.at), now: clock.now };
    const age = clock ? adviceNotes(facts) : { notes: [], unsure: null };
    const note = ageNotes(age.notes, async () => { await refreshFacts({ injuries: injuriesMissInactives({ ...facts, now: Date.now() }) }); if (leagueId === local.leagueId) local.reload(); });
    if (note) out.appendChild(note);

    const tooOld = isTooOld(ctx.ranking), onHold = !weekly && tooOld; // no weekly file: this whole page would rest on the old list
    const changes = weekly || ctx.ranking ? lineupChanges(starters, players, ctx.myRoster.starters, !!weekly, clock, heldBack, onHold ? ctx.ranking : null, age.unsure) : null;
    if (changes) out.appendChild(changes);

    if (weekly || ctx.ranking) {
      out.appendChild(onHold ? withheld('Pickups', ctx.ranking, 'Pickup advice')
        : pickupCard(ctx, players, rosterPositions, weekly, new Set([...reserve, ...taxi]), clock, lockedIds, tooOld, age.unsure));
    }

    // On hold, the page shows the lineup as it is set in Sleeper instead of one ordered by the old ranks.
    const inOrder = onHold ? asSet(rosterPositions, ctx.myRoster.starters, players) : { starters, bench };
    out.appendChild(div({ class: 'card' },
      onHold ? sectionTitle('Your lineup', 'as set in Sleeper') : sectionTitle('Suggested starters'),
      div({ class: 'list' }, ...inOrder.starters.map((s) => slotRow(s, !!weekly))),
    ));

    out.appendChild(div({ class: 'card' },
      sectionTitle('Bench', `${inOrder.bench.length}`),
      inOrder.bench.length
        ? div({ class: 'list' }, ...inOrder.bench.map((p) => playerLine(p, !!weekly)))
        : emptyBlock('Bench is empty.'),
    ));

    return out;
  };

  const page = build(first);
  if (mine === local.loadSeq && host === local.body && leagueId === local.leagueId) watchKickoffs(req, first, build, host, leagueId, ctx.rostersAt);
  return page;
}

// The lineup exactly as Sleeper has it: one player (or nobody) per starting slot, everybody else on the bench.
function asSet(rosterPositions, current, players) {
  const byId = new Map(players.map((p) => [p.playerId, p])), ids = current || [];
  const slots = rosterPositions.filter((s) => !['BN', 'IR', 'TAXI'].includes(s));
  return { starters: slots.map((slot, i) => ({ slot, player: byId.get(ids[i]) || null })), bench: players.filter((p) => !ids.includes(p.playerId)) };
}

// --- which rankings are driving this page ---

function sourceBanner(weekly, ctx) {
  if (weekly) {
    const health = weeklyHealth(weekly, getState().settings.autoRankings);
    const scope = weekly.source === 'league' ? 'this league only' : 'default for all leagues';
    return div({ class: 'card weekly-source' },
      div({ class: 'ws-head' },
        span({ class: 'badge badge-weekly' }, weekly.week != null ? `Week ${weekly.week}` : 'Weekly'),
        span({ class: 'ws-name' }, weekly.name),
      ),
      div({ class: 'muted small' },
        `Ranked by projected points · ${weekly.rows.length} players · ${scope} · `
        + `newest file ${daysSince(weekly.uploadedAt)}d old`),
      healthLine(health),
      health?.parts?.some((p) => !p.manual) ? refreshButton('weekly') : null, // files that the PC can fetch
      weekly.tePremium
        ? div({ class: 'muted small' },
          `TE premium: +${weekly.tePremium} per TE reception added to TE projections (marked *). `
          + (weekly.rows.some((r) => r.tePremiumEstimated) ? 'Receptions estimated from projected points.' : ''))
        : null,
    );
  }
  const name = ctx.ranking?.name;
  return div({ class: 'note muted small' },
    name
      ? `Using season rankings: ${name}. Upload weekly rankings in Setup to order this lineup by weekly projections instead. Byes are unknown without them.`
      : 'No rankings loaded for this league. Assign a profile or upload weekly rankings in Setup.');
}

// Weekly rankings go stale in days, not weeks — warn loudly on a week mismatch.
function weekStaleness(weekly, nflState) {
  const current = lineupWeek(nflState);
  if (weekly.mixedWeeks) {
    return div({ class: 'diag diag-warn' },
      `⚠ This set mixes files from weeks ${weekly.mixedWeeks.join(' and ')}. `
      + 'Replace the stale file in Setup so every position is projected for the same week.');
  }
  if (weekly.week == null) return div({ class: 'diag diag-warn' }, '⚠ This file does not say which week it is for. Check it before trusting these suggestions.');
  if (current == null || Number(weekly.week) === Number(current)) return staleFilesNote(weekly);
  return div({ class: 'diag diag-warn' },
    `⚠ These rankings are for week ${weekly.week}, but it's week ${current}. `
    + 'Upload this week’s files in Setup before trusting these suggestions.');
}

// Only the kicker or defense file is old: the main rankings stay current, just those positions are flagged.
function staleFilesNote(weekly) {
  const old = Object.entries(weekly.stalePositions || {});
  if (!old.length) return null;
  const names = { K: 'Kicker', DEF: 'Defense' };
  return div({ class: 'diag diag-warn' },
    `⚠ ${old.map(([p, w]) => `${names[p] || p} projections are for week ${w}`).join('; ')}, not week ${weekly.week}. `
    + 'Upload the new file in Setup; your other positions are current.');
}

// Your defense has no projection: say exactly why, and fix the common case in one tap —
// the DST file was uploaded as its own weekly set instead of into the set this league uses.
function defenseHelp(weekly, players) {
  const unprojected = players.filter((p) => p.positions.includes('DEF') && !p.weekly);
  if (!unprojected.length) return null;
  const setHasDef = weekly.rows.some((r) => r.pos === 'DEF');
  if (setHasDef) {
    return div({ class: 'diag diag-warn' },
      `⚠ “${weekly.name}” has defense rankings, but none for ${unprojected.map((p) => p.name).join(', ')}. `
      + 'Check that team is in your DST file.');
  }
  // Is there a DEF file sitting in another set?
  let source = null;
  for (const set of getWeeklySets()) {
    if (set.id === weekly.set.id) continue;
    for (const f of set.files || []) {
      if (!(f.rows || []).some((r) => inferDefense({ ...r }).pos === 'DEF')) continue;
      if (!source || (f.uploadedAt || 0) > (source.file.uploadedAt || 0)) source = { set, file: f };
    }
  }
  if (!source) {
    return div({ class: 'diag diag-warn' },
      `⚠ No defense projections: this league uses the weekly set “${weekly.name}”, which has no DST file. `
      + `Add it in Setup → Weekly rankings → “${weekly.name}” → Add / replace file.`);
  }
  const fix = el('button', { type: 'button', class: 'btn btn-sm btn-primary',
    onclick: async () => {
      fix.disabled = true;
      await addWeeklyFile(weekly.set.id, { label: 'DEF', rows: source.file.rows, week: source.file.week });
      clearLookupCache();
      toast(`Added defenses to “${weekly.name}”`, 'success');
      local.reload?.();
    } }, `Add them to “${weekly.name}”`);
  return div({ class: 'diag diag-warn' },
    div({}, `⚠ Your defense projections are in the weekly set “${source.set.name}”, but this league uses “${weekly.name}”.`),
    div({ class: 'btn-row' }, fix));
}

// Coverage of YOUR roster, which is the number that matters for a lineup.
function coverageBlock(weekly, ctx) {
  const cov = weeklyRosterCoverage(ctx.myRoster.players, weekly.byPlayerId, ctx.players);
  if (!cov.missing.length) {
    return div({ class: 'diag diag-ok' }, `All ${cov.total} rostered players have a projection this week.`);
  }
  // Kickers and defenses are routinely absent from weekly files and fill only their
  // own slots, so they're noted separately from a genuine gap at a flex position.
  const names = cov.missing.map((m) => m.name);
  const sample = names.slice(0, 6);
  return div({ class: 'diag diag-none' },
    div({ class: 'diag-head' }, `${cov.covered} of ${cov.total} rostered players projected this week`),
    div({ class: 'diag-unmatched' },
      'No projection: ' + sample.join(', ')
      + (names.length > sample.length ? `, +${names.length - sample.length} more` : '')),
    div({ class: 'diag-hint' },
      'These sort below every projected player. Kickers and defenses are normally missing '
      + 'from weekly files and still fill their own slots correctly.'),
  );
}

// --- changes versus the lineup currently set in Sleeper ---

function lineupChanges(starters, players, currentStarters, isWeekly, clock = null, heldBack = [], oldList = null, notSure = null) {
  const current = new Set((currentStarters || []).filter((id) => id && id !== '0'));
  if (!current.size) return null;

  const byId = new Map(players.map((p) => [p.playerId, p]));
  const optimalIds = new Set(starters.filter((s) => s.player).map((s) => s.player.playerId));
  const bringIn = starters.map((s) => s.player).filter((p) => p && !current.has(p.playerId));
  const sitDown = [...current].filter((id) => !optimalIds.has(id)).map((id) => byId.get(id)).filter(Boolean);

  const lockedNote = heldBack.length
    ? div({ class: 'diag diag-warn' }, `⚠ Too late to change: ${heldBack.join(', ')} — the game has started and Sleeper has locked ${heldBack.length === 1 ? 'him' : 'them'}.`) : null;
  if (!bringIn.length) {
    return div({ class: 'card' },
      sectionTitle('Changes to make'),
      lockedNote,
      div({ class: 'diag diag-ok' }, heldBack.length ? '✓ Nothing left that can still be changed.' : '✓ Your current lineup already matches these rankings.'));
  }

  const key = (p) => (isWeekly ? (p.weekly?.rank ?? Infinity) : (p.rank ?? Infinity));
  bringIn.sort((a, b) => key(a) - key(b) || 0);
  sitDown.sort((a, b) => key(b) - key(a) || 0);

  const rows = [];
  let warned = false, waiting = 0;
  for (const { inP, outP } of pairLineupChanges(bringIn, sitDown, { starters, current: currentStarters })) {
    // A started game cannot be undone: never offer a move Sleeper would refuse.
    const locked = [inP, outP].filter((p) => p?.game?.locked === true);
    if (locked.length) continue; // cannot happen with locked players held in place; kept as a guard
    if (oldList && outP?.startable) { waiting++; continue; } // both can play: only an old list says who is better
    const unsure = clock && [inP, outP].some((p) => p && p.game && p.game.locked === null);
    if (unsure) warned = true;
    const upcoming = [inP, outP].filter((p) => p?.game?.state === 'upcoming').sort((a, b) => a.game.kickoff - b.game.kickoff);
    const deadline = upcoming[0]?.game.kickoff;
    const tbc = upcoming.some((p) => p.game.tentative);
    rows.push(div({ class: 'swap-row' },
      div({ class: 'swap-in' }, span({ class: 'swap-tag start' }, 'START'), span({ class: 'pr-name' }, inP.name),
        isWeekly ? projBadge(inP.weekly) : rankBadge(inP.rank)),
      outP
        ? div({ class: 'swap-out' }, span({ class: 'swap-tag sit' }, 'SIT'), span({ class: 'pr-name' }, outP.name),
            isWeekly ? projBadge(outP.weekly) : rankBadge(outP.rank))
        : div({ class: 'swap-out muted small' }, 'fills an empty slot'),
      reasonLine(inP, outP, isWeekly),
      unsure ? div({ class: 'diag diag-warn small' }, '⚠ Kick-off times unavailable: check Sleeper before changing.') : null,
      unsureLine(notSure),
      deadline && !unsure ? div({ class: 'muted small swap-why' }, tbc ? `Kick-off time is not final yet (around ${formatKickoff(deadline)}): check Sleeper for the real time.` : `Make this change before ${formatKickoff(deadline)}.`) : null,
    ));
  }

  return div({ class: 'card' },
    sectionTitle('Changes to make', `${rows.length}`),
    lockedNote,
    waiting ? div({ class: 'diag diag-warn' }, `⛔ Start and sit advice by rank is on hold: “${oldList.name}” is too old to act on. Only starters who cannot play are named.`) : null,
    rows.length ? div({ class: 'list' }, ...rows) : waiting ? null : emptyBlock('Nothing left that can still be changed.'));
}

// --- available players who would start for you ---

const PICKUP_LIMIT = 8;

function pickupCard(ctx, roster, rosterPositions, weekly, keepIds, clock = null, lockedIds = new Set(), tooOld = false, notSure = null) {
  const isWeekly = !!weekly;
  // Candidates: anyone unrostered that the active rankings know about.
  const rostered = rosteredPlayerIds(ctx.rosters);
  const ids = new Set([...ctx.rankingLookup.keys(), ...(weekly ? weekly.byPlayerId.keys() : [])]);
  const freeAgents = [];
  for (const id of ids) {
    if (rostered.has(id)) continue;
    const raw = ctx.players[id];
    if (raw && raw.active === false) continue;
    const fa = enrichPlayer(id, ctx.players, ctx.rankingLookup, ctx.nflState, ctx.riskMode, weekly?.byPlayerId || null);
    if (clock) fa.game = gameStatus(clock.scores, fa.team, clock.now, clock.at);
    if (fa.game?.locked === true) continue; // his game has started: he cannot be started
    freeAgents.push(fa);
  }

  const proj = (p) => p?.weekly?.proj ?? null;
  const gainOf = isWeekly
    ? (fa, out) => {
        if (!out) return Infinity;
        if (proj(fa) != null && proj(out) != null) return proj(fa) - proj(out);
        if (proj(fa) != null) return proj(fa);
        return ((out.rank ?? 1e5) - (fa.rank ?? 1e5)) / 1e6; // unprojected (K/DEF): order only
      }
    : undefined;
  const upgrades = findPickupUpgrades(roster, freeAgents, rosterPositions,
    { ...(isWeekly ? { rankOf: weeklyOrder(weekly, [...roster, ...freeAgents], ctx.myRoster.starters), gainOf } : {}), limit: PICKUP_LIMIT,
      locked: lockedIds.size ? { ids: lockedIds, current: ctx.myRoster.starters || [] } : null });

  const activeCount = roster.filter((p) => !keepIds.has(p.playerId)).length;
  const openSpots = Math.max(0, rosterPositions.length - activeCount);

  const lset = ctx.league?.settings || {};
  const faabTotal = Number(lset.waiver_type) === 2 ? Number(lset.waiver_budget) || 0 : 0;
  const faabLeft = faabTotal - (Number(ctx.myRoster?.settings?.waiver_budget_used) || 0);
  const sub = [
    isWeekly ? 'by this week’s projections' : 'by your season rankings',
    faabTotal > 0 ? `FAAB $${faabLeft} left` : null,
    openSpots ? `${openSpots} open roster spot${openSpots === 1 ? '' : 's'}` : null,
  ].filter(Boolean).join(' · ');

  const card = div({ class: 'card' }, sectionTitle('Pickup upgrades', sub));
  const leagueType = leagueTypeOf(ctx.league?.league_id);
  if (!isWeekly && leagueType === 'dynasty') {
    card.appendChild(div({ class: 'muted small pickup-note' },
      'Heads up: these use your dynasty rankings (long-term value), not this week’s outlook. Upload weekly rankings in Setup for start/sit-accurate pickups.'));
  }
  if (!upgrades.length) {
    card.appendChild(div({ class: 'diag diag-ok' }, '✓ No available player would crack your starting lineup.'));
    return card;
  }

  // Warn when the list is missing, or when any player in a shown move has an unknown kick-off (old list, team not listed).
  // A player the user's own file or Sleeper shows on bye has no game to find: that is not an unknown kick-off.
  const unknown = (p) => p && p.game?.locked == null && !(p.game?.noGame && hasByeEvidence({ weekly: isWeekly ? weekly : null, lineupWeek: lineupWeek(ctx.nflState) }, p));
  if (clock && (!Array.isArray(clock.scores) || upgrades.some((u) => unknown(u.player) || unknown(u.displaced)))) {
    card.appendChild(div({ class: 'diag diag-warn small' }, '⚠ Kick-off times unavailable: check Sleeper before changing.'));
  }
  card.appendChild(div({ class: 'list' }, ...upgrades.map(({ player, slot, displaced, gain, lineup }) => {
    const why = !displaced
      ? `Starts at ${slot} — fills an empty slot`
      : `Starts at ${slot}, bumping ${displaced.name} from your lineup${pickupGain(player, displaced, isWeekly)}`;
    const drop = openSpots > 0 || tooOld ? null : dropCandidate(lineup, new Set([...keepIds, ...lockedIds])); // a locked player cannot be dropped, and an old list names nobody
    return div({ class: 'swap-row pickup-row' },
      div({ class: 'swap-in' },
        span({ class: 'swap-tag add' }, 'ADD'),
        span({ class: 'pr-name' }, player.name),
        span({ class: 'pr-meta muted small' },
          [player.team, player.positions.join('/'), isWeekly ? matchupNote(player) : null].filter(Boolean).join(' · ')),
        player.questionable ? span({ class: 'badge inj-q', title: 'Questionable' }, 'Q') : null,
        isWeekly ? projBadge(proj(player)) : null,
        isWeekly ? weeklyBadge(player.weekly) : rankBadge(player.rank)),
      div({ class: 'muted small swap-why' }, why),
      unsureLine(notSure),
      openSpots > 0
        ? div({ class: 'muted small pickup-drop' }, 'Room on your roster — no drop needed.')
        : drop
          ? div({ class: 'muted small pickup-drop' }, 'Drop candidate: ', span({ class: 'pr-name' }, drop.name), ' ', rankBadge(drop.rank),
              drop.positions?.length ? ` (${drop.positions.join('/')})` : '')
          : tooOld ? div({ class: 'muted small pickup-drop' }, '⛔ No drop is named: the season list is too old. Decide that yourself.') : null,
    );
  })));
  card.appendChild(div({ class: 'muted small pickup-note' },
    tooOld ? 'Includes players on waivers (a claim may be needed).' : 'Includes players on waivers (a claim may be needed). The drop candidate is your lowest-ranked bench player by season rankings — double-check before cutting anyone in dynasty.'));
  return card;
}

function pickupGain(fa, out, isWeekly) {
  if (isWeekly) {
    const a = fa.weekly?.proj;
    const b = out.weekly?.proj;
    if (a != null && b != null) return ` (+${(a - b).toFixed(1)} projected pts)`;
    if (a != null) return ` (${a.toFixed(1)} projected pts; ${out.name} has no projection)`;
    return '';
  }
  if (fa.rank != null && out.rank != null) { const d = out.rank - fa.rank; return ` (ranked ${d} spot${d === 1 ? "" : "s"} higher)`; }
  if (fa.rank != null) return ` (${out.name} is unranked)`;
  return '';
}

function reasonLine(inP, outP, isWeekly) {
  if (!outP) return null;
  if (isWeekly) {
    const a = inP.weekly?.proj, b = outP.weekly?.proj;
    if (a == null || b == null) return null;
    const gap = (a - b).toFixed(1);
    const opp = inP.weekly?.opponent;
    return div({ class: 'muted small swap-why' },
      `${gap} more projected points this week${opp ? ` · ${inP.name} faces ${opp}` : ''}`);
  }
  if (inP.rank == null || outP.rank == null || inP.rank >= outP.rank) return null; // an injured starter is often ranked higher
  return div({ class: 'muted small swap-why' },
    `Ranked ${outP.rank - inP.rank} spots higher in this league’s rankings.`);
}

// --- rows ---

function slotRow({ slot, player }, isWeekly) {
  return div({ class: 'player-row slot-row' },
    span({ class: 'slot-tag' }, slot),
    player
      ? div({ class: 'pr-main' },
          span({ class: 'pr-name' }, player.name,
            player.questionable ? span({ class: 'badge inj-q', title: 'Questionable starter' }, ' Q?') : null),
          span({ class: 'pr-meta muted small' },
            [player.team, player.positions.join('/'), isWeekly ? matchupNote(player) : null, gameTag(player)].filter(Boolean).join(' · ')))
      : span({ class: 'muted' }, '— empty —'),
    player
      ? div({ class: 'row-badges' },
          injuryBadge(player.injuryStatus),
          isWeekly ? projBadge(player.weekly) : null,
          isWeekly ? weeklyBadge(player.weekly) : rankBadge(player.rank))
      : null,
  );
}

function playerLine(p, isWeekly) {
  return div({ class: 'player-row' },
    div({ class: 'pr-main' },
      span({ class: 'pr-name' }, p.name),
      span({ class: 'pr-meta muted small' },
        [p.team, p.positions.join('/'), isWeekly ? matchupNote(p) : null, gameTag(p), p.startable ? null : `(${p.reason})`]
          .filter(Boolean).join(' · ')),
    ),
    div({ class: 'row-badges' },
      byeBadge(p.onBye, p.byeWeek), injuryBadge(p.injuryStatus),
      isWeekly ? projBadge(p.weekly) : null,
      isWeekly ? weeklyBadge(p.weekly) : rankBadge(p.rank)),
  );
}

// Locked / kick-off time / Final / Bye. Nothing when the game cannot be placed: the advice carries that warning.
function gameTag(p) {
  const label = gameLabel(p.game);
  if (!label) return null;
  return label;
}

// Matchup context straight from the weekly file — turns "start him" into "start him,
// and here's the matchup that says so".
function matchupNote(p) {
  const w = p.weekly;
  if (!w) return null;
  const bits = [];
  if (w.opponent) bits.push(`vs ${w.opponent}`);
  if (w.oppRankVsPos != null && w.pos) bits.push(`${ordinal(w.oppRankVsPos)} vs ${w.pos}`);
  if (w.impliedTotal != null) bits.push(`${w.impliedTotal} implied`);
  return bits.length ? bits.join(' · ') : null;
}

function ordinal(n) {
  const v = Math.round(n);
  const s = ['th', 'st', 'nd', 'rd'];
  const m = v % 100;
  return v + (s[(m - 20) % 10] || s[m] || s[0]);
}
