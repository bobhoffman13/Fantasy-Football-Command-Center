// Hidden route #/tradelab: dynasty trade ideas from the prototype desk (prototypes/trade/), on data the app already loaded. A prototype: nothing is sent,
// nothing is saved, and the existing trade pages are untouched.
import { div, span, el, btn, mount } from '../lib/dom.js';
import { loadLeagueContext } from '../lib/league.js';
import { getState, getActiveLeagueId, setGlobalLeague, leagueTypeOf } from '../store.js';
import { getConsensusValues, leagueToConsensusParams } from '../api/fantasycalc.js';
import { getLeagueTradedPicks } from '../api/sleeper.js';
import { buildTradeLab, loadLabParams, runTradeLab } from '../lib/tradelab.js';
import { sectionTitle, emptyBlock, errorBlock, loadingBlock } from './components.js';

export function render(container) {
  let alive = true;
  const root = div({ class: 'view tradelab' }), body = div({ class: 'view-body' });
  const { session } = getState(), leagues = session.leagues.filter((l) => leagueTypeOf(l.league_id) === 'dynasty'), activeId = getActiveLeagueId();
  root.append(sectionTitle('Trade lab', 'Prototype'),
    div({ class: 'diag diag-warn tl-note' }, 'Prototype — check before offering; nothing is sent. Ideas come from a test engine and the numbers are estimates.'));
  if (leagues.length) {
    root.append(div({ class: 'league-bar' }, span({ class: 'field-label' }, 'League'),
      el('select', { class: 'select', onchange: (e) => setGlobalLeague(e.target.value) },
        ...leagues.map((l) => el('option', { value: l.league_id, selected: l.league_id === activeId }, l.name)))));
  }
  root.append(body);
  mount(container, root);
  if (!session.leagues.length) mount(body, emptyBlock('Connect your account in Setup to see your leagues.'));
  else if (!leagues.length) mount(body, emptyBlock('The Trade lab only works for dynasty leagues. Mark a league as dynasty in Setup.'));
  else start(body, leagues.some((l) => l.league_id === activeId) ? activeId : leagues[0].league_id, () => alive);
  return () => { alive = false; };
}

async function prepare(leagueId) {
  const ctx = await loadLeagueContext(leagueId), { settings, session } = getState();
  const [consensus, params, picks] = await Promise.all([
    getConsensusValues(leagueToConsensusParams(ctx.league, true)), loadLabParams(),
    getLeagueTradedPicks(leagueId).catch(() => null),
  ]);
  const built = buildTradeLab({ league: ctx.league, leagueType: leagueTypeOf(leagueId), rosters: ctx.rosters, usersById: ctx.usersById, players: ctx.players, consensus,
    rankingLookup: ctx.rankingLookup, tradedPicks: picks || [], nflState: session.nflState, myUserId: settings.userId, curves: params.ppg });
  if (built.ok && !picks) built.notes.push('Traded picks could not be loaded; every pick is shown with its original team.');
  const pickRows = consensus?.picks?.length ? consensus.picks : null;
  if (built.ok) built.notes.push(pickRows ? `Pick prices come from FantasyCalc's own pick values (${pickRows.length} rows), put on the same scale as the players; a round it does not price uses the lab's pick table.`
    : 'FantasyCalc gave no pick values this time; picks are priced from the lab\'s pick table.');
  return { built, params, pickRows };
}

async function start(body, leagueId, alive) {
  const label = span({ class: 'muted small' }, 'Loading your league…');
  mount(body, loadingBlock('Loading your league…'));
  try {
    const { built, params, pickRows } = await prepare(leagueId);
    if (!alive()) return;
    if (!built.ok) { mount(body, emptyBlock(built.reason)); return; }
    const progress = div({ class: 'tl-progress' }, label, el('progress', { max: 1, value: 0 }));
    mount(body, progress);
    const bits = progress.querySelector('progress');
    const out = await runTradeLab(built, { params, pickRows, cancelled: () => !alive(), onProgress: ({ done, total, label: t }) => { label.textContent = `${t}…`; bits.max = total || 1; bits.value = done; } });
    if (out.cancelled || !alive()) return;
    mount(body, result(built, out, () => start(body, leagueId, alive)));
  } catch (e) {
    if (alive()) mount(body, errorBlock(e?.message || 'The Trade lab could not run.', () => start(body, leagueId, alive)));
  }
}

function result(built, out, again) {
  const s = built.summary, top = div({ class: 'card tl-head' },
    div({ class: 'tl-chips' },
      span({ class: 'badge' }, built.offseason ? 'Offseason' : built.inSeason ? `Week ${built.week}` : 'Preseason'),
      span({ class: 'badge' }, s.format), span({ class: 'badge' }, `${s.teams} teams`),
      span({ class: 'badge' }, `${s.taxiSlots} taxi · ${s.reserveSlots} IR spots`)),
    div({ class: 'tl-roster' }, out.roster.notes),
    out.roster.best?.length ? div({ class: 'muted small' }, `Most valuable: ${out.roster.best.slice(0, 5).map((r) => r.name || r.id).join(', ')}`) : null,
    div({ class: 'muted small' }, `${out.proposals.length} idea${out.proposals.length === 1 ? '' : 's'} from ${out.candidates} checked, in ${(out.ms / 1000).toFixed(1)} s.`),
    btn({ class: 'btn btn-sm', onclick: again }, 'Run again'));
  const nodes = [top];
  if (out.blocked) nodes.push(div({ class: 'diag diag-warn' }, out.blocked));
  else if (!out.proposals.length) nodes.push(emptyBlock(out.error ? `The engine stopped: ${out.error}` : 'No trade idea cleared the engine\'s tests for both sides today.'));
  nodes.push(...out.proposals.map(card));
  const assumptions = [...built.notes, built.views ? `Your rankings profile orders ${s.ownRanked} players.` : '', `${s.universe} players valued (${s.freeAgents} free agents as replacement level).`].filter(Boolean);
  nodes.push(el('details', { class: 'card tl-notes' }, el('summary', {}, 'What this assumes'), ...assumptions.map((t) => div({ class: 'muted small' }, t)),
    div({ class: 'muted small' }, 'Points per game come from FantasyCalc\'s rank through a public average curve, not from projections. Injury length and bye weeks are unknown to the lab.')));
  return div({}, ...nodes);
}

function card(p) {
  return div({ class: 'card tl-card' + (p.lopsided ? ' tl-lopsided' : '') },
    div({ class: 'tl-who muted small' }, `With ${p.partner} · goal: ${p.goal === 'now' ? 'points now' : 'next years'}`),
    div({ class: 'tl-line' }, span({ class: 'tl-tag give' }, 'Give'), span({}, p.give.join(' + '))),
    div({ class: 'tl-line' }, span({ class: 'tl-tag get' }, 'Get'), span({}, p.get.join(' + '))),
    div({ class: 'tl-val small' }, p.you), div({ class: 'tl-val small muted' }, p.them),
    ...p.forced.map((t) => div({ class: 'tl-forced small' }, '⚠ ' + t)),
    p.market ? div({ class: 'tl-market small muted' }, p.market) : null,
    ...p.short.map((t) => div({ class: 'muted small' }, t)),
    ...p.warnings.map((t) => div({ class: 'tl-warn small' }, t)),
    div({ class: 'tl-proto small muted' }, 'Prototype — check before offering; nothing is sent.'));
}
