// LEAGUES > Lineup Optimizer
//
// When a weekly ranking set applies to this league, the page is driven by that week's projections instead of the season-long
// rankings. What to change, what if somebody is ruled out and whom to pick up is decided in lib/advice.js, the same as on Home.
import { div, span, el, mount, toast } from '../lib/dom.js';
import { loadLeagueContext } from '../lib/league.js';
import { weeklyRosterCoverage, clearLookupCache } from '../lib/players.js';
import { lineupWeek, lineupsOn, seasonOver } from '../lib/lineup.js';
import { adviceContext, leagueAdvice, parkedIds, clockUnsure, startingSlotsOf } from '../lib/advice.js';
import { adviceFacts, clockFacts } from '../lib/advicefacts.js';
import { swapReason, swapSteps, clockWarning, byWhen, roomText, holeText, gapsText, costText, ifOutTitle, ifOutLines } from '../lib/advicetext.js';
import { getState, subscribe, getActiveLeagueId, getWeeklySets, addWeeklyFile, leagueTypeOf } from '../store.js';
import { inferDefense } from '../lib/csv.js';
import { RISK_MODES } from '../data/constants.js';
import { daysSince } from '../lib/format.js';
import { getWeekGames, refreshFacts, askLeagueNow } from '../api/sleeper.js';
import { gamesRequest, gameStatus, gameLabel, nextCheck, nextLock, kickoffsKnown, noteFetch, requestKey } from '../lib/gameclock.js';
import { watchClock } from '../lib/clockwatch.js';
import { adviceNotes, asksAgainAt, injuriesMissInactives } from '../lib/asof.js';
import { weeklyHealth } from '../lib/freshness.js';
import {
  asyncRegion, matchDiagnostic, healthLine, isTooOld, withheld, rankBadge, weeklyBadge, projBadge,
  injuryBadge, byeBadge, emptyBlock, sectionTitle, ageNotes, unsureLine, markButtons, marksLine,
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
  // "He is out", "he plays": said here or on Home. The page changes in place.
  const stop = subscribe('marks', async () => { const page = await load(local.leagueId).catch(() => null); if (page && local.body === body) mount(body, page); });
  return () => { stop(); local.loadSeq++; local.stopWatch?.(); local.stopWatch = null; }; // a load still running must not install a watcher after this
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

  const weekly = ctx.weekly, parked = parkedIds(ctx.myRoster);
  const facts = adviceFacts(ctx, { isDynasty: leagueTypeOf(leagueId) === 'dynasty', oldRankings: isTooOld(ctx.ranking) });
  const first = gamesAsked ? await gamesAsked : null;
  // Everything below depends on the clock, so it is a function: the page is built again (without asking for anything but
  // the scores list) when a kick-off passes while the page stays open.
  const build = (games) => {
    const now = Date.now(), clock = clockFacts(getState().session.nflState, req, games);
    const view = adviceContext({ ...facts, ...clock, now }), advice = leagueAdvice(view), players = view.myPlayers;
    const clockRuns = clock.scores !== undefined; // between the seasons there is none
    if (clockRuns) for (const p of players) p.game = gameStatus(clock.scores, p.team, now, clock.scoresAt);
    const starting = new Set(ctx.myRoster.starters || []);
    const riskMode = getState().settings.riskMode;
    // After the league's final (all winter too), or the NFL's regular season: what Sleeper has, and no advice or warning about it.
    const over = seasonOver(ctx.league, ctx.nflState) || (clockRuns && !lineupsOn(ctx.league, ctx.nflState));
    const out = div({});
    if (over) return finished(out, ctx, view, weekly);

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

    const tooOld = facts.oldRankings, onHold = !weekly && tooOld; // no weekly file: this whole page would rest on the old list
    const judged = !!(weekly || ctx.ranking);
    const empty = advice.holes.filter((h) => !h.player), useless = advice.holes.filter((h) => h.player && h.reason !== 'unknown'); // unknown: named above
    if (empty.length) {
      out.appendChild(div({ class: 'diag diag-warn' },
        `⚠ ${empty.length} slot(s) could not be filled with a healthy, available player: ${empty.map((h) => h.slot).join(', ')}.`));
    }
    for (const h of useless) out.appendChild(div({ class: 'diag diag-warn' }, `⚠ ${holeText(h)}`));
    if (advice.gaps.length) out.appendChild(div({ class: 'diag diag-warn' }, `⚠ ${gapsText(advice.gaps)}`));

    // How old the facts are. Only players who can still be moved count for "the next kick-off".
    const lock = clockRuns ? nextLock(players.filter((p) => !parked.has(p.playerId)), clock.scores, now, clock.scoresAt) : null;
    const read = { rostersAt: ctx.rostersAt, injuriesAt: ctx.injuriesAt, nextKickoff: lock?.at.getTime() ?? null, kickoffsKnown: kickoffsKnown(clock.scores, now, clock.scoresAt), now };
    const age = clockRuns ? adviceNotes(read) : { notes: [], unsure: null };
    const note = ageNotes(age.notes, async () => { await refreshFacts({ injuries: injuriesMissInactives({ ...read, now: Date.now() }) }); if (leagueId === local.leagueId) local.reload(); });
    if (note) out.appendChild(note);
    const said = view.inSeason && facts.marks ? marksLine(players.filter((p) => facts.marks.has(p.playerId)).map((p) => ({ id: p.playerId, name: p.name, ...facts.marks.get(p.playerId) }))) : null;
    if (said) out.appendChild(said);

    const isSet = (ctx.myRoster.starters || []).some((id) => id && id !== '0');
    if (judged && isSet) out.appendChild(changesCard(advice, ctx, age.unsure));
    if (judged && view.inSeason && advice.ifOut.length) out.appendChild(ifOutCard(advice.ifOut, now, age.unsure));
    if (judged) {
      out.appendChild(onHold ? withheld('Pickups', ctx.ranking, 'Pickup advice')
        : advice.stale ? pickupsWait(weekly, ctx.nflState) : pickupCard(advice, ctx, view, age.unsure));
    }

    // Sleeper's lineup with the changes above, and nothing else moved: what the page shows is what the list leads to.
    const waiting = onHold || advice.stale, changed = advice.changes.length > 0;
    // A suggestion never holds somebody who cannot play: his slot is open, and the lines above say so.
    const open = (p) => !(waiting && isSet) && p && !p.startable && !p.questionable && p.game?.locked !== true; // Questionable and Cautious: better he than nobody
    const lineup = advice.lineup.map((s) => (open(s.player) ? { ...s, player: null } : s)), same = lineup.every((s, i) => s === advice.lineup[i]);
    const inLineup = new Set(lineup.filter((s) => s.player).map((s) => s.player.playerId)), bench = players.filter((p) => !inLineup.has(p.playerId));
    out.appendChild(div({ class: 'card' },
      sectionTitle(waiting && isSet ? 'Your lineup' : 'Suggested starters', !isSet ? null : changed ? 'with the changes above' : same ? 'as set in Sleeper' : null),
      div({ class: 'list' }, ...lineup.map((s) => slotRow(s, !!weekly))),
    ));

    out.appendChild(benchCard(bench, weekly));
    return out;
  };

  const page = build(first);
  if (mine === local.loadSeq && host === local.body && leagueId === local.leagueId) watchKickoffs(req, first, build, host, leagueId, ctx.rostersAt);
  return page;
}

const benchCard = (bench, weekly) => div({ class: 'card' }, sectionTitle('Bench', `${bench.length}`),
  bench.length ? div({ class: 'list' }, ...bench.map((p) => playerLine(p, !!weekly))) : emptyBlock('Bench is empty.'));

function finished(out, ctx, view, weekly) {
  const byId = new Map(view.myPlayers.map((p) => [p.playerId, p])), ids = ctx.myRoster.starters || [], current = new Set(ids);
  out.append(div({ class: 'note' }, 'The season is over in this league: no lineup has to be set any more.'),
    div({ class: 'card' }, sectionTitle('Your lineup', 'as set in Sleeper'),
      div({ class: 'list' }, ...startingSlotsOf(view).map((slot, i) => slotRow({ slot, player: byId.get(ids[i]) || null }, !!weekly)))),
    benchCard(view.myPlayers.filter((p) => !current.has(p.playerId)), weekly));
  return out;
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

const clockLine = (chk, what) => {
  const line = byWhen(chk, what);
  return line && (clockUnsure(chk) ? div({ class: 'diag diag-warn small' }, `⚠ ${line}`) : div({ class: 'muted small swap-why' }, line));
};
const why = (text) => (text ? div({ class: 'muted small swap-why' }, text) : null);

function changesCard(advice, ctx, notSure) {
  const { changes, held, late, stale } = advice, isWeekly = !!ctx.weekly, gone = [...late.values()];
  const lockedNote = gone.length
    ? div({ class: 'diag diag-warn' }, `⚠ Too late to change: ${gone.join(', ')} — the game has started and Sleeper has locked ${gone.length === 1 ? 'him' : 'them'}.`) : null;
  // Two players who can both play: a list that is too old, or for another week, does not say who is better.
  const onHold = held.oldList ? `Start and sit advice by rank is on hold: “${ctx.ranking.name}” is too old to act on. Only starters who cannot play are named.`
    : held.oldWeek ? `Start and sit advice by projected points is on hold: your file is for week ${ctx.weekly.week}. Only starters who cannot play are named.` : null;
  const rows = changes.map((job) => div({ class: 'swap-row' },
    div({ class: 'swap-in' }, span({ class: 'swap-tag start' }, 'START'), span({ class: 'pr-name' }, job.in.name),
      isWeekly ? projBadge(job.in.weekly) : rankBadge(job.in.rank)),
    job.out
      ? div({ class: 'swap-out' }, span({ class: 'swap-tag sit' }, 'SIT'), span({ class: 'pr-name' }, job.out.name),
          isWeekly ? projBadge(job.out.weekly) : rankBadge(job.out.rank))
      : div({ class: 'swap-out muted small' }, 'fills an empty slot'),
    job.out ? why(swapReason(job)) : null,
    why(swapSteps(job)),
    unsureLine(notSure),
    clockLine(job.clock),
  ));
  const none = gone.length ? '✓ Nothing left that can still be changed.'
    : held.noComparison ? '✓ Nothing to change on what these rankings say. Who has no projection or rank keeps his place.'
    : '✓ Your current lineup already matches these rankings.';
  return div({ class: 'card' },
    sectionTitle('Changes to make', rows.length || onHold ? `${rows.length}` : null),
    lockedNote,
    onHold ? div({ class: 'diag diag-warn' }, `⛔ ${onHold}`) : null,
    rows.length ? div({ class: 'list' }, ...rows) : onHold || stale ? null : div({ class: 'diag diag-ok' }, none));
}

// --- a questionable starter: what if he is ruled out ---

function ifOutCard(jobs, now, notSure) {
  return div({ class: 'card' },
    sectionTitle('If somebody is ruled out', 'questionable starters'),
    div({ class: 'list' }, ...jobs.map((job) => {
      const t = ifOutLines(job, now), line = (label, text) => (text ? div({ class: 'small swap-why' }, el('strong', {}, `${label} `), text) : null);
      const warn = clockUnsure(job.clock) ? clockWarning(job.clock) : null;
      return div({ class: 'swap-row ifout-row' },
        div({ class: 'swap-in' }, span({ class: 'pr-name' }, ifOutTitle(job))),
        line('Now:', t.now), line(`If ${job.player.name} plays:`, t.active), line('If not:', t.out),
        why(t.wait), why(t.news), unsureLine(notSure),
        warn ? div({ class: 'diag diag-warn small' }, `⚠ ${warn}`) : null, markButtons(job.player));
    })));
}

// --- available players who would start for you ---

const PICKUP_LIMIT = 8;

const pickupsWait = (weekly, nflState) => div({ class: 'card' }, sectionTitle('Pickup upgrades', 'on hold'),
  div({ class: 'diag diag-warn' }, `⛔ Pickup advice waits for your week ${lineupWeek(nflState)} file: this one is for week ${weekly.week}.`));

function pickupCard(advice, ctx, view, notSure) {
  const { pickups, byPoints } = advice, shown = pickups.slice(0, PICKUP_LIMIT), tooOld = view.oldRankings;
  const openSpots = Math.max(0, (ctx.league?.roster_positions || []).length - view.myPlayers.filter((p) => !parkedIds(ctx.myRoster).has(p.playerId)).length);
  const lset = ctx.league?.settings || {};
  const faabTotal = Number(lset.waiver_type) === 2 ? Number(lset.waiver_budget) || 0 : 0;
  const faabLeft = faabTotal - (Number(ctx.myRoster?.settings?.waiver_budget_used) || 0);
  const sub = [
    byPoints ? 'by this week’s projections' : 'by your season rankings',
    faabTotal > 0 ? `FAAB $${faabLeft} left` : null,
    openSpots ? `${openSpots} open roster spot${openSpots === 1 ? '' : 's'}` : null,
  ].filter(Boolean).join(' · ');

  const card = div({ class: 'card' }, sectionTitle('Pickup upgrades', sub));
  if (!byPoints && view.isDynasty) {
    card.appendChild(div({ class: 'muted small pickup-note' },
      'Heads up: these use your dynasty rankings (long-term value), not this week’s outlook. Upload weekly rankings in Setup for start/sit-accurate pickups.'));
  }
  if (!pickups.length) {
    card.appendChild(div({ class: 'diag diag-ok' }, byPoints ? '✓ No available player would add a point or more to this week’s lineup.' : '✓ No available player is clearly ranked above one of your starters.'));
    return card;
  }
  const unsure = shown.filter((u) => clockUnsure(u.clock));
  if (unsure.length) card.appendChild(div({ class: 'diag diag-warn small' }, `⚠ ${[...new Set(unsure.map((u) => clockWarning(u.clock)))].join(' ')}`));
  card.appendChild(div({ class: 'list' }, ...shown.map((u) => pickupRow(u, byPoints, notSure))));
  if (pickups.length > shown.length) card.appendChild(div({ class: 'muted small pickup-note' }, `${pickups.length - shown.length} more would help a little less.`));
  card.appendChild(div({ class: 'muted small pickup-note' },
    `Includes players on waivers (a claim may be needed). Each line counts on its own, not one after the other.${tooOld ? '' : ' The drop candidate is the lowest on your season list who does not start and is not needed to cover a position: double-check before cutting anyone in dynasty.'}`));
  return card;
}

function pickupRow(u, byPoints, notSure) {
  const { player, slot, out, sits, gain, gainKnown, room, drop, standsFor } = u;
  const more = !out ? '' : !byPoints ? ` (ranked ${gain} spot${gain === 1 ? '' : 's'} higher)`
    : !gainKnown ? ` (${player.weekly.proj.toFixed(1)} projected pts; ${out.name} has no projection, so the gain is unknown)` : ` (+${gain.toFixed(1)} projected pts)`;
  const cost = costText(u, player);
  return div({ class: 'swap-row pickup-row' },
    div({ class: 'swap-in' },
      span({ class: 'swap-tag add' }, 'ADD'),
      span({ class: 'pr-name' }, player.name),
      span({ class: 'pr-meta muted small' },
        [player.team, player.positions.join('/'), byPoints ? matchupNote(player) : null].filter(Boolean).join(' · ')),
      player.questionable ? span({ class: 'badge inj-q', title: 'Questionable' }, 'Q') : null,
      byPoints ? projBadge(player.weekly) : null,
      byPoints ? weeklyBadge(player.weekly) : rankBadge(player.rank)),
    why(out ? `Starts at ${slot}, bumping ${out.name} from your lineup${more}` : sits ? `Starts at ${slot} in place of ${sits.name}, who cannot score this week` : `Starts at ${slot} — fills an empty slot`),
    u.steps.length > 1 ? why(swapSteps(u)) : null,
    unsureLine(notSure),
    room === 'open' ? div({ class: 'muted small pickup-drop' }, 'Room on your roster — no drop needed.')
      : room === 'drop' ? div({ class: 'muted small pickup-drop' }, 'Drop candidate: ', span({ class: 'pr-name' }, drop.name), ' ', rankBadge(drop.rank),
          drop.positions?.length ? ` (${drop.positions.join('/')})` : '', standsFor ? `, though ${drop.name} would be the one to replace ${standsFor.name}` : '')
      : room === 'oldList' ? div({ class: 'muted small pickup-drop' }, '⛔ No drop is named: the season list is too old. Decide that yourself.')
      : div({ class: 'muted small pickup-drop' }, roomText(u)),
    cost ? div({ class: 'muted small pickup-drop' }, cost) : null,
    clockUnsure(u.clock) ? null : clockLine(u.clock, 'Add and start him'),
  );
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
            [player.team, player.positions.join('/'), isWeekly ? matchupNote(player) : null, gameTag(player), player.startable ? null : `(${player.reason})`].filter(Boolean).join(' · ')))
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
