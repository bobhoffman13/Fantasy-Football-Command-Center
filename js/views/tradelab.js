// Hidden route #/tradelab: dynasty trade ideas from the prototype desk (prototypes/trade/), on data the app already loaded. A prototype: nothing is sent,
// nothing is saved except the owner's own direction choice per league (this device only), and the existing trade pages are untouched.
import { div, span, el, btn, mount } from '../lib/dom.js';
import { loadLeagueContext } from '../lib/league.js';
import { getState, getActiveLeagueId, setGlobalLeague, leagueTypeOf } from '../store.js';
import { getConsensusValues, leagueToConsensusParams } from '../api/fantasycalc.js';
import { getLeagueTradedPicks } from '../api/sleeper.js';
import { buildTradeLab, loadLabParams, runTradeLab, judgeOffer, pickNote } from '../lib/tradelab.js';
import { LABELS } from '../../prototypes/trade/d-trades/direction.mjs';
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
    const out = await runTradeLab(built, { params, pickRows, direction: savedDirection(leagueId), cancelled: () => !alive(), onProgress: ({ done, total, label: t }) => { label.textContent = `${t}…`; bits.max = total || 1; bits.value = done; } });
    if (out.cancelled || !alive()) return;
    mount(body, result(built, out, () => start(body, leagueId, alive), leagueId));
  } catch (e) {
    if (alive()) mount(body, errorBlock(e?.message || 'The Trade lab could not run.', () => start(body, leagueId, alive)));
  }
}

const DIR_KEY = (id) => `ffcc.tradelab.direction.${id}`;
function savedDirection(id) { try { const v = localStorage.getItem(DIR_KEY(id)); return v && Object.hasOwn(LABELS, v) ? v : null; } catch { return null; } }
function saveDirection(id, v) { try { if (v) localStorage.setItem(DIR_KEY(id), v); else localStorage.removeItem(DIR_KEY(id)); } catch { /* private mode: the choice lasts this visit */ } }

// Which way the team is going: the lab's reading, the evidence, what it changes, and the owner's own choice.
function directionCard(d, leagueId, again) {
  if (!d) return null;
  const pick = el('select', { class: 'select tl-dir-select', 'aria-label': 'Your team direction', onchange: (e) => { saveDirection(leagueId, e.target.value || null); again(); } },
    el('option', { value: '', selected: !d.overridden }, `Lab's reading: ${d.auto}`), ...Object.keys(LABELS).filter((k) => k !== 'uncertain').map((k) => el('option', { value: k, selected: d.overridden && d.label === k }, k)));
  return div({ class: 'card tl-direction' },
    div({ class: 'tl-who small muted' }, 'Your direction'), div({ class: 'tl-dir-label' }, `${d.label}${d.overridden ? ' (your choice)' : ''}: ${d.text}`),
    ...d.why.map((t) => div({ class: 'muted small' }, t)), ...d.effects.map((t) => div({ class: 'small' }, t)),
    div({ class: 'league-bar' }, span({ class: 'field-label' }, 'Direction'), pick),
    div({ class: 'muted small' }, 'The labels and their cut-offs are a proposal, not measured. Changing it re-runs the lab with that direction for your team.'));
}

// An offer someone sent you, or one you are thinking about: choose the pieces, get take / ask for more / change / no.
function offerCard(built, out) {
  const D = out.desk; if (!D) return null;
  const me = built.me, others = built.L.teams.filter((t) => t.rosterId !== me), name = (a) => D.who?.(a)?.name ?? (typeof a === 'object' ? `${a.season} round ${a.round}${a.origRosterId !== a.ownerRosterId ? ` (${D.team.get(a.origRosterId)?.name ?? 'other team'})` : ''}` : String(a));
  const key = (a) => (typeof a === 'object' ? `${a.season}.${a.round}.${a.origRosterId}` : String(a)), sorted = (t) => [...D.assetsOf(t)].sort((x, y) => D.worth(y).price - D.worth(x).price);
  const box = (a, side) => el('label', { class: 'tl-pick small' }, el('input', { type: 'checkbox', value: key(a), 'data-side': side, onchange: () => answer.replaceChildren() }), ` ${name(a)}`);
  const answer = div({ class: 'tl-answer', 'aria-live': 'polite' });
  const giveList = div({ class: 'tl-list' }, ...sorted(D.team.get(me)).map((a) => box(a, 'give'))), getList = div({ class: 'tl-list' });
  const fill = (id) => { getList.replaceChildren(...sorted(D.team.get(Number(id))).map((a) => box(a, 'get'))); answer.replaceChildren(); };
  const partner = el('select', { class: 'select', id: 'tl-offer-from', 'aria-label': 'Trade partner', onchange: (e) => fill(e.target.value) }, ...others.map((t) => el('option', { value: t.rosterId }, t.name)));
  fill(others[0]?.rosterId);
  const judge = async () => {
    const chosen = (side, list) => [...list.querySelectorAll(`input[data-side="${side}"]:checked`)].map((x) => x.value);
    answer.replaceChildren(div({ class: 'muted small' }, 'Checking…'));
    await new Promise((r) => setTimeout(r, 30)); // let "Checking…" paint before the search
    try {
      const j = await judgeOffer(out, built, { partner: Number(partner.value), give: chosen('give', giveList), get: chosen('get', getList) });
      answer.replaceChildren(div({ class: `tl-say tl-say-${j.say}` }, ({ take: 'Take it', ask: 'Ask for more first', change: 'Counter', no: 'Say no', impossible: 'Not possible' })[j.say] ?? j.say),
        ...j.lines.map((t) => div({ class: 'small' }, t)), ...(j.values ? [j.values.market, j.values.nextYear, j.values.yours].filter(Boolean).map((v) => div({ class: 'small muted' }, v.text)) : []),
        ...(j.notes ?? []).map((t) => div({ class: 'tl-warn small' }, t)), div({ class: 'tl-proto small muted' }, 'Prototype — nothing is sent.'));
    } catch (e) { answer.replaceChildren(div({ class: 'tl-warn small' }, e?.message || 'Could not judge this offer.')); }
  };
  return el('details', { class: 'card tl-offer' }, el('summary', {}, 'Answer an offer'),
    div({ class: 'league-bar' }, el('label', { class: 'field-label', for: 'tl-offer-from' }, 'From'), partner),
    div({ class: 'tl-cols' }, div({}, div({ class: 'tl-tag give' }, 'You give'), giveList), div({}, div({ class: 'tl-tag get' }, 'You get'), getList)),
    btn({ class: 'btn btn-sm', onclick: judge }, 'Judge this offer'), answer);
}

function result(built, out, again, leagueId) {
  const s = built.summary, top = div({ class: 'card tl-head' },
    div({ class: 'tl-chips' },
      span({ class: 'badge' }, built.offseason ? 'Offseason' : built.inSeason ? `Week ${built.week}` : 'Preseason'),
      span({ class: 'badge' }, s.format), span({ class: 'badge' }, `${s.teams} teams`),
      span({ class: 'badge' }, `${s.taxiSlots} taxi · ${s.reserveSlots} IR spots`)),
    div({ class: 'tl-roster' }, out.roster.notes),
    out.roster.best?.length ? div({ class: 'muted small' }, `Most valuable: ${out.roster.best.slice(0, 5).map((r) => r.name || r.id).join(', ')}`) : null,
    div({ class: 'muted small' }, `${out.proposals.length} idea${out.proposals.length === 1 ? '' : 's'} from ${out.candidates} checked, in ${(out.ms / 1000).toFixed(1)} s.`),
    btn({ class: 'btn btn-sm', onclick: again }, 'Run again'));
  const nodes = [top, directionCard(out.direction, leagueId, again), out.targetsError ? div({ class: 'tl-warn small' }, `Buy and sell lists could not be made: ${out.targetsError}`) : targetsCard(out.targets), offerCard(built, out), pickValuesCard(out.pickValues)].filter(Boolean);
  if (out.blocked) nodes.push(div({ class: 'diag diag-warn' }, out.blocked));
  else if (!out.proposals.length) nodes.push(emptyBlock(out.error ? `The engine stopped: ${out.error}` : 'No trade idea cleared the engine\'s tests for both sides today.'));
  nodes.push(...out.proposals.map(card));
  const assumptions = [...built.notes, pickNote(out.pickPrices), built.views ? `Your rankings profile orders ${s.ownRanked} players.` : '', `${s.universe} players valued (${s.freeAgents} free agents as replacement level).`].filter(Boolean);
  nodes.push(el('details', { class: 'card tl-notes' }, el('summary', {}, 'What this assumes'), ...assumptions.map((t) => div({ class: 'muted small' }, t)),
    div({ class: 'muted small' }, 'Points per game come from FantasyCalc\'s rank through a public average curve, not from projections. Injury length and bye weeks are unknown to the lab.')));
  return div({}, ...nodes);
}

// Your picks, four values side by side (lib/tradelab.js comparePicks): none of them is chosen for you.
function pickValuesCard(P) {
  if (!P?.rows?.length) return null;
  return el('details', { class: 'card tl-pickvalues' }, el('summary', {}, `Your picks, valued four ways (${P.rows.length})`),
    ...P.rows.map((r) => div({ class: 'small' }, r.text)), ...P.notes.map((t) => div({ class: 'muted small' }, t)),
    div({ class: 'tl-proto small muted' }, 'Prototype — FantasyCalc\'s scale, not the lab\'s price scale; nothing is sent.'));
}

// Buy and sell targets (prototypes/trade/d-trades/targets.mjs): A market, B next year, C line-up points, each shown, never added.
function targetsCard(T) {
  if (!T || (!T.sell.length && !T.buy.length)) return null;
  const n = (x) => Math.round(x).toLocaleString('en-US'), row = (r, side) => div({ class: 'tl-target' },
    div({}, el('b', {}, r.name), span({ class: 'muted small' }, ` ${r.pos}${r.age ? `, ${r.age}` : ''}${side === 'buy' ? ` · ${r.team}` : ''}`)),
    div({ class: 'small' }, `A ${n(r.A)} · B ${n(r.B)} (keeps ${Math.round(100 * r.keeps)}% as much as an average player) · C ${r.C >= 0 ? '+' : ''}${r.C.toFixed(1)} pts/wk`),
    ...r.why.map((t) => div({ class: 'muted small' }, t)));
  const list = (title, rows, side) => rows.length ? div({}, div({ class: `tl-tag ${side === 'sell' ? 'give' : 'get'}` }, title), ...rows.map((r) => row(r, side))) : null;
  return el('details', { class: 'card tl-targets' }, el('summary', {}, `Buy and sell (${T.sell.length} to sell, ${T.buy.length} to ask about)`),
    div({ class: 'muted small' }, T.note), list('Think about selling', T.sell, 'sell'), list('Ask about', T.buy, 'buy'),
    div({ class: 'tl-proto small muted' }, 'Prototype — ideas to look at, not advice to act on; nothing is sent.'));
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
