// Hidden route #/tradelab: the dynasty general manager on your real league (js/lib/gm.js, the same code as prototypes/dynasty), from data the app already
// loaded. A prototype: nothing is sent, nothing is saved except your own direction choice per league (this device only), and the trade pages are untouched.
import { div, span, el, btn, mount } from '../lib/dom.js';
import { loadLeagueContext } from '../lib/league.js';
import { getState, getActiveLeagueId, setGlobalLeague, leagueTypeOf } from '../store.js';
import { getConsensusValues, leagueToConsensusParams } from '../api/fantasycalc.js';
import { getLeagueTradedPicks } from '../api/sleeper.js';
import { buildTradeLab, loadLabParams } from '../lib/tradelab.js';
import { createGmClient, Cancelled } from '../lib/gmclient.js';
import { scoringMismatch } from '../lib/freshness.js';
import { LABELS } from '../../prototypes/trade/d-trades/direction.mjs';
import { sectionTitle, emptyBlock, errorBlock, loadingBlock, isTooOld, healthOf, withheld } from './components.js';

const TABS = [['team', 'My team'], ['moves', 'Moves'], ['offers', 'Offers'], ['targets', 'Targets']];
const NOTHING_SENT = 'Prototype — check before offering; nothing is sent.';

export function render(container) {
  const screen = { alive: true, client: null, tab: 'team' };
  const root = div({ class: 'view tradelab' }), body = div({ class: 'view-body' });
  const { session } = getState(), leagues = session.leagues.filter((l) => leagueTypeOf(l.league_id) === 'dynasty'), activeId = getActiveLeagueId();
  root.append(sectionTitle('Trade lab', 'Prototype'),
    div({ class: 'diag diag-warn tl-note' }, 'Prototype — check before offering; nothing is sent. Ideas come from a test engine and the numbers are estimates.'));
  if (leagues.length) {
    root.append(div({ class: 'league-bar' }, span({ class: 'field-label' }, 'League'),
      el('select', { class: 'select', 'aria-label': 'League', onchange: (e) => setGlobalLeague(e.target.value) },
        ...leagues.map((l) => el('option', { value: l.league_id, selected: l.league_id === activeId }, l.name)))));
  }
  root.append(body);
  mount(container, root);
  if (!session.leagues.length) mount(body, emptyBlock('Connect your account in Setup to see your leagues.'));
  else if (!leagues.length) mount(body, emptyBlock('The Trade lab only works for dynasty leagues. Mark a league as dynasty in Setup.'));
  else start(body, leagues.some((l) => l.league_id === activeId) ? activeId : leagues[0].league_id, screen);
  return () => { screen.alive = false; screen.client?.dispose(); };
}

async function prepare(leagueId) {
  const ctx = await loadLeagueContext(leagueId), { settings, session } = getState();
  const [consensus, params, picks] = await Promise.all([
    getConsensusValues(leagueToConsensusParams(ctx.league, true)), loadLabParams(),
    getLeagueTradedPicks(leagueId).catch(() => null),
  ]);
  // Too old to act on: the list is left out altogether and everything that would lean on it waits.
  const stale = !!ctx.ranking && isTooOld(ctx.ranking);
  const built = buildTradeLab({ league: ctx.league, leagueType: leagueTypeOf(leagueId), rosters: ctx.rosters, usersById: ctx.usersById, players: ctx.players, consensus,
    rankingLookup: stale ? null : ctx.rankingLookup, tradedPicks: Array.isArray(picks) ? picks : null, nflState: session.nflState, myUserId: settings.userId, curves: params.ppg });
  if (built.ok && stale) built.notes = built.notes.filter((n) => !/rankings profile/.test(n));
  return { built, params, stale, ranking: ctx.ranking, pickRows: consensus?.picks?.length ? consensus.picks : null,
    scoringNote: scoringMismatch(healthOf(ctx.ranking)?.scoring, ctx.league) };
}

const DIR_KEY = (id) => `ffcc.tradelab.direction.${id}`;
function savedDirection(id) { try { const v = localStorage.getItem(DIR_KEY(id)); return v && Object.hasOwn(LABELS, v) ? v : null; } catch { return null; } }
function saveDirection(id, v) { try { if (v) localStorage.setItem(DIR_KEY(id), v); else localStorage.removeItem(DIR_KEY(id)); } catch { /* private mode: the choice lasts this visit */ } }

// The team first; the offer lists and targets next; the trade search (the slow part) last, with its progress.
async function start(body, leagueId, screen) {
  screen.client?.dispose(); screen.client = null;
  const run = (screen.run = (screen.run ?? 0) + 1), current = () => screen.alive && screen.run === run;
  mount(body, loadingBlock('Loading your league…'));
  const retry = () => start(body, leagueId, screen), began = Date.now();
  try {
    const { built, params, pickRows, stale, ranking, scoringNote } = await prepare(leagueId);
    if (!current()) return;
    if (!built.ok) { mount(body, emptyBlock(built.reason)); return; }
    const client = (screen.client = createGmClient({ built, params, pickRows, direction: savedDirection(leagueId), stale, scoringNote }));
    mount(body, loadingBlock('Reading your team…'));
    const team = await client.call('team');
    if (!current()) return;

    const panels = Object.fromEntries(TABS.map(([k]) => [k, div({ class: `tl-panel tl-panel-${k}`, role: 'tabpanel', id: `tl-panel-${k}` })]));
    const tabs = TABS.map(([k, name]) => btn({ class: 'tl-tab', role: 'tab', 'aria-controls': `tl-panel-${k}`, onclick: () => show(k) }, name));
    const show = (k) => { screen.tab = k; TABS.forEach(([x], i) => { panels[x].hidden = x !== k; tabs[i].setAttribute('aria-selected', String(x === k)); tabs[i].classList.toggle('active', x === k); }); };
    mount(body, div({ class: 'tl-tabs', role: 'tablist' }, ...tabs), ...Object.values(panels));
    show(screen.tab);
    body.setAttribute('data-team-ms', String(Date.now() - began));
    mount(panels.team, ...teamPanel(team, leagueId, retry));

    if (stale) {
      mount(panels.moves, withheld('Moves', ranking, 'Trade advice'));
      mount(panels.offers, withheld('Offers', ranking, 'A verdict on an offer'));
      mount(panels.targets, withheld('Targets', ranking, 'Target advice'));
      return;
    }
    const failed = (panel) => (e) => { if (!(e instanceof Cancelled) && current()) mount(panel, errorBlock(e?.message || 'The Trade lab could not work this out.', retry)); };
    const label = span({ class: 'muted small' }, 'Searching your trades…'), bar = el('progress', {});
    mount(panels.moves, div({ class: 'tl-progress', 'aria-live': 'polite' }, label, bar));
    mount(panels.targets, loadingBlock('Looking for targets…'));
    mount(panels.offers, loadingBlock('Reading the rosters…'));
    if (team.blocked) mount(panels.offers, ...cautions(team), blockedCard(team.blocked));
    else client.call('offerOptions').then((o) => { if (current()) mount(panels.offers, ...cautions(team), offerPanel(client, o, current)); }, failed(panels.offers));
    client.call('targets').then((t) => { if (current()) mount(panels.targets, ...cautions(team), targetsPanel(t)); }, failed(panels.targets));
    client.call('moves', null, (step) => { label.textContent = `${step}…`; }).then((m) => {
      if (!current()) return;
      mount(panels.moves, ...cautions(team), ...movesPanel(m));
      body.setAttribute('data-moves-ms', String(Date.now() - began));
    }, failed(panels.moves));
  } catch (e) {
    if (!(e instanceof Cancelled) && current()) mount(body, errorBlock(e?.message || 'The Trade lab could not run.', retry));
  }
}

const n0 = (x) => Math.round(x).toLocaleString('en-US');
const signed0 = (x) => `${x >= 0 ? '+' : '-'}${n0(Math.abs(x))}`;
const signed1 = (x) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(1)}`;
const ord = (k) => `${k}${k % 10 === 1 && k % 100 !== 11 ? 'st' : k % 10 === 2 && k % 100 !== 12 ? 'nd' : k % 10 === 3 && k % 100 !== 13 ? 'rd' : 'th'}`;
const card = (cls, title, ...children) => div({ class: `card tl-block ${cls}` }, title ? el('h3', {}, title) : null, ...children);
const lines = (list, cls = 'small') => (list?.length ? el('ul', { class: `tl-ul ${cls}` }, ...list.map((t) => el('li', {}, t))) : null);
const more = (cls, title, ...children) => el('details', { class: `tl-more ${cls}` }, el('summary', {}, title), ...children);
const proto = () => div({ class: 'tl-proto small muted' }, NOTHING_SENT);
const blockedCard = (text) => div({ class: 'diag diag-warn' }, text);

// What holds for every tab: the season it is about, and data too weak to lean on.
const cautions = (t) => [t.plan, ...t.missing.filter((m) => m.warn).map((m) => m.text)].filter(Boolean).map((text) => div({ class: 'diag diag-warn tl-caution' }, text));

// ---- My team
function teamPanel(t, leagueId, again) {
  const d = t.direction, p = t.picks;
  const choose = el('select', { class: 'select tl-dir-select', 'aria-label': 'Your team direction', onchange: (e) => { saveDirection(leagueId, e.target.value || null); again(); } },
    el('option', { value: '', selected: !d.overridden }, `Lab's reading: ${d.auto}`), ...Object.keys(LABELS).filter((k) => k !== 'uncertain').map((k) => el('option', { value: k, selected: d.overridden && d.label === k }, k)));
  return [
    card('tl-head', t.name,
      div({ class: 'tl-chips' }, ...[t.planning ? 'Play-offs' : t.offseason ? 'Offseason' : t.inSeason ? `Week ${t.week}` : 'Preseason', t.format, `${t.teams} teams`, `${t.taxiSlots} taxi · ${t.reserveSlots} IR spots`].map((x) => span({ class: 'badge' }, x))),
      div({ class: 'small' }, `${t.record.wins}-${t.record.losses}${t.record.ties ? `-${t.record.ties}` : ''} · ${t.roster}`),
      t.rosterNote ? div({ class: 'muted small' }, t.rosterNote) : null,
      div({ class: 'small' }, `Title chance${t.offseason ? ' next season' : ''} ${t.title} · playoffs ${t.playoffs}`),
      div({ class: 'muted small' }, `Ranges: two standard errors of the season simulation (${t.sims} runs).`),
      t.blocked ? blockedCard(t.blocked) : null,
      t.stale ? div({ class: 'diag diag-warn' }, 'Your own rankings list is too old: it is left out here, and Moves, Offers and Targets wait.') : null,
      ...cautions(t)),
    card('tl-direction', 'Your direction',
      div({ class: 'tl-dir-label' }, `${d.label}${d.overridden ? ' (your choice)' : ''}: ${d.text}`),
      lines(d.why, 'muted small'),
      d.border ? div({ class: 'tl-warn small' }, d.border) : null,
      lines(d.effects),
      div({ class: 'league-bar' }, span({ class: 'field-label' }, 'Direction'), choose),
      div({ class: 'muted small' }, 'The labels and their cut-offs are a proposal, not measured. Changing it runs the lab again with that direction for your team.')),
    card('tl-window', `Competitive window: ${t.window.state}`, div({ class: 'small' }, t.window.text)),
    card('tl-positions', 'Positions against the league', ...t.positions.map((x) => div({ class: 'tl-row' },
      div({ class: 'tl-row-head' }, el('b', {}, x.pos), span({ class: `badge tl-${x.tag}` }, `${ord(x.rank)} of ${x.of} · ${x.tag}`), span({ class: 'muted small' }, `${x.points.toFixed(1)} pts/wk`)),
      x.notes.length ? div({ class: 'muted small' }, x.notes.join('; ')) : null)),
      div({ class: 'muted small' }, `Line-up ${ord(t.lineup.rank)} of ${t.lineup.of} (${t.lineup.points.toFixed(1)} points a week), bench depth ${ord(t.lineup.benchRank)}.`)),
    card('tl-aging', 'Who loses value soon', t.aging.length ? lines(t.aging.map((a) => `${a.name} (${a.pos}, ${Math.floor(a.age ?? 0) || '?'}): ${n0(a.now)} today, ${n0(a.later)} in a year (trade-engine price, against the league's average drift)`))
      : div({ class: 'small' }, 'Nobody important is expected to lose value faster than the league average.')),
    card('tl-capital', p.known ? `Draft capital: ${p.state}` : 'Draft capital: unknown',
      p.known ? div({ class: 'small' }, `You hold ${p.held} picks (${p.own} of your own), ${ord(p.rank)} most valuable of ${p.of} teams.`) : div({ class: 'tl-warn small' }, 'Traded picks could not be loaded, so your picks are not known. Nothing is assumed.'),
      p.rows.length ? more('tl-pickrows', `Your picks (${p.rows.length}), slots projected`,
        lines(p.rows.map((r) => `${r.label}, slot projected${r.expected !== null ? `: projected worth ${n0(r.expected)}${r.market !== null ? `, market ${n0(r.market)}` : ''} (FantasyCalc scale)` : ''}`))) : null,
      p.rows.some((r) => r.text) ? more('tl-pickvalues', 'Your picks, valued four ways', ...p.rows.filter((r) => r.text).map((r) => div({ class: 'small' }, r.text)), ...(p.pickNotes ?? []).map((x) => div({ class: 'muted small' }, x))) : null),
    card('tl-missing', 'What the data does not say', lines(t.missing.map((m) => m.text)),
      more('tl-notes', 'What this assumes', ...[...t.notes, t.pickNote].filter(Boolean).map((x) => div({ class: 'muted small' }, x)),
        div({ class: 'muted small' }, 'Points per game come from FantasyCalc\'s rank through a public average curve, not from projections. Injury length and bye weeks are unknown to the lab.')),
      proto()),
  ];
}

// ---- Moves
const assetLine = (tag, cls, list) => div({ class: 'tl-line' }, span({ class: `tl-tag ${cls}` }, tag), span({}, list.join(' + ')));
const cutLine = (who, list) => div({ class: list.length ? 'tl-forced small' : 'muted small' }, list.length ? `⚠ ${who} would have to cut ${list.join(', ')}.` : `No forced cut for ${who === 'You' ? 'you' : who}.`);
function sixAnswers(a) {
  const part = (title, list) => [el('h4', {}, title), lines(list)];
  return [el('h4', {}, 'What to do'), div({ class: 'small' }, a.do), ...part('Why', a.why), ...part('Why they might agree', a.theyAgree), ...part('What you give up', a.givingUp), ...part('What could change it', a.couldChange), el('h4', {}, 'How confident'), div({ class: 'small' }, a.confidence)];
}
function priceTable(table, scale) {
  const side = { give: 'you send', get: 'you get', cut: 'you cut', pickup: 'you keep or pick up' };
  return el('table', { class: 'tl-table small' },
    el('thead', {}, el('tr', {}, el('th', {}, `Piece (${scale})`), el('th', {}, 'Price'), el('th', {}, 'Next year'))),
    el('tbody', {}, ...table.rows.map((r) => el('tr', {}, el('td', {}, `${r.label} (${side[r.side]}${r.note ? `, ${r.note}` : ''})`), el('td', {}, r.price === null ? '-' : n0(r.price)), el('td', {}, signed0(r.effect)))),
      el('tr', {}, el('th', {}, 'Total'), el('th', {}, `${n0(table.total.give)} out, ${n0(table.total.get)} in`), el('th', {}, signed0(table.total.effect)))));
}
function moveCard(x, i, scale, next) {
  return div({ class: 'card tl-block tl-card' },
    el('h3', {}, `${i + 1}. ${x.title}`),
    div({ class: 'tl-chips' }, span({ class: 'badge' }, x.goal === 'now' ? `helps ${next ? 'next' : 'this'} season` : 'builds next year'), x.counter ? span({ class: 'badge tl-weakness' }, 'counter first') : null),
    div({ class: 'muted small' }, `With ${x.partnerName}`),
    assetLine('Give', 'give', x.give), assetLine('Get', 'get', x.get),
    div({ class: 'small' }, `Line-up ${signed1(x.points)} points a week · next-year value ${signed0(x.nextYear)} in full${Math.abs(x.nextYear - x.nextYearCounted) > 0.5 ? ` (your desk counts ${signed0(x.nextYearCounted)})` : ''}`),
    div({ class: 'small tl-title' }, `Your title chance: ${x.titleText}`), div({ class: 'muted small' }, `Theirs: ${x.partnerTitle}`),
    cutLine('You', x.cuts), cutLine(x.partnerName, x.partnerCuts),
    x.taxi.length ? div({ class: 'muted small' }, `Moves to your taxi squad: ${x.taxi.join(', ')}.`) : null,
    x.beyond ? div({ class: 'small tl-beyond' }, x.beyond) : null,
    div({ class: 'small tl-first' }, x.firstMove === 'theirs' ? 'Who moves first: they would have to offer it.' : 'Who moves first: you can propose it.'),
    div({ class: 'muted small' }, `Your desk, answering it as an offer, says "${x.mine}"; theirs says "${x.theirs}".`),
    more('tl-figures', 'The figures, on one price scale', priceTable(x.table, scale)),
    more('tl-why', 'What to do, why, and how sure', ...sixAnswers(x.answers)),
    proto());
}
function movesPanel(m) {
  if (m.onHold) return [blockedCard(m.text)];
  if (m.blocked) return [blockedCard(m.blocked)];
  return [
    ...m.items.map((x, i) => moveCard(x, i, m.scale, m.offseason)),
    m.none ? card('tl-none', 'No trade found', div({ class: 'small' }, `None found, because: ${m.none.reasons[0]}`), lines(m.none.reasons.slice(1))) : null,
    m.hold ? card('tl-hold', m.hold.title, lines(m.hold.why)) : null,
    div({ class: 'muted small' }, `${m.checked} possible trades checked. A trade is shown only when your own desk would accept it as an offer and the other manager would send or take it. Up to three; never filled in.`),
  ].filter(Boolean);
}

// ---- Offers
function offerPanel(client, o, current) {
  const others = o.teams.filter((t) => t.id !== o.me), mine = o.teams.find((t) => t.id === o.me);
  const answer = div({ class: 'tl-answer', 'aria-live': 'polite' }), getList = div({ class: 'tl-list' });
  let asked = 0; // a changed choice makes the answer on its way out of date
  const stale = () => { asked++; mount(answer); };
  const box = (a) => el('label', { class: 'tl-pick small' }, el('input', { type: 'checkbox', value: a.key, onchange: stale }), span({}, a.label));
  const giveList = div({ class: 'tl-list' }, ...mine.assets.map(box));
  const fill = (id) => { mount(getList, ...(others.find((t) => String(t.id) === String(id))?.assets ?? []).map(box)); stale(); };
  const partner = el('select', { class: 'select', id: 'tl-offer-from', 'aria-label': 'Trade partner', onchange: (e) => fill(e.target.value) }, ...others.map((t) => el('option', { value: t.id }, t.name)));
  fill(others[0]?.id);
  const judge = async () => {
    const chosen = (list) => [...list.querySelectorAll('input:checked')].map((x) => x.value), mineAsked = ++asked;
    mount(answer, div({ class: 'muted small' }, 'Checking…'));
    try {
      const j = await client.call('offer', { partner: Number(partner.value), give: chosen(giveList), get: chosen(getList) });
      if (current() && mineAsked === asked) mount(answer, verdict(j));
    } catch (e) { if (!(e instanceof Cancelled) && mineAsked === asked) mount(answer, div({ class: 'tl-warn small' }, e?.message || 'Could not judge this offer.')); }
  };
  return card('tl-offer', 'Judge an offer',
    div({ class: 'league-bar' }, el('label', { class: 'field-label', for: 'tl-offer-from' }, 'From'), partner),
    div({ class: 'tl-tag get' }, 'You get'), getList,
    div({ class: 'tl-tag give' }, 'You give'), giveList,
    btn({ class: 'btn btn-primary tl-judge', onclick: judge }, 'Judge this offer'), answer);
}
function offerColumn(title, c) {
  return div({ class: 'tl-column' }, el('h4', {}, title),
    div({ class: 'small' }, `Line-up ${signed1(c.points)} points a week · next-year value ${signed0(c.nextYear)}`),
    c.title ? div({ class: 'small' }, `Title chance: ${c.title}`) : null,
    div({ class: 'muted small' }, `Trade-engine price: you send ${n0(c.marketGive)}, you get ${n0(c.marketGet)}`),
    cutLine('You', c.cuts), c.partnerCuts ? cutLine('the other manager', c.partnerCuts) : null);
}
function verdict(j) {
  if (j.onHold) return [blockedCard(j.text)];
  if (j.say === 'impossible') return [div({ class: 'tl-say tl-say-impossible' }, 'Not possible'), ...j.lines.map((t) => div({ class: 'small' }, t))];
  const c = j.counter, cls = { accept: 'take', counter: 'change', hold: 'change', reject: 'no' }[j.decision];
  return [
    div({ class: `tl-say tl-say-${cls}` }, j.verdict), div({ class: 'small' }, j.heading), div({ class: 'small' }, j.answers.do),
    div({ class: 'tl-column' }, el('h4', {}, 'Hold'), div({ class: 'small' }, 'Nothing changes: you keep your roster and your picks.')),
    offerColumn('Accept', j.accept),
    c ? div({ class: 'tl-counter' }, offerColumn('Counter (closest that works)', c), assetLine('Give', 'give', c.give), assetLine('Get', 'get', c.get),
      c.fromSearch ? div({ class: 'muted small' }, 'Found by changing one piece of the offer.') : null)
      : j.decision === 'accept' ? null : div({ class: 'muted small tl-nocounter' }, 'No working counter found one or two pieces away.'),
    more('tl-why', 'Why, and how sure', ...sixAnswers(j.answers), el('h4', {}, 'The engine\'s own words'), lines(j.lines, 'muted small')),
    proto(),
  ].filter(Boolean);
}

// ---- Buy and sell (prototypes/trade/d-trades/targets.mjs): A market, B next year, C line-up points, each shown, never added.
function targetsPanel(T) {
  if (!T || T.onHold) return blockedCard(T?.text ?? 'Buy and sell lists are for dynasty leagues.');
  const row = (r, side) => div({ class: 'tl-target' },
    div({}, el('b', {}, r.name), span({ class: 'muted small' }, ` ${r.pos}${r.age ? `, ${r.age}` : ''}${side === 'buy' ? ` · ${r.team}` : ''}`)),
    div({ class: 'small' }, `A ${n0(r.A)} · B ${n0(r.B)} (keeps ${Math.round(100 * r.keeps)}% as much as an average player) · C ${r.C >= 0 ? '+' : ''}${r.C.toFixed(1)} pts/wk`),
    ...r.why.map((t) => div({ class: 'muted small' }, t)));
  const list = (title, rows, side) => card('tl-targets', `${title} (${rows.length})`, rows.length ? rows.map((r) => row(r, side)) : div({ class: 'muted small' }, 'Nobody stands out today.'));
  return div({}, T.blocked ? blockedCard(`${T.blocked} These lists are for planning only.`) : null, div({ class: 'muted small' }, T.note), list('Think about selling', T.sell, 'sell'), list('Ask about', T.buy, 'buy'),
    div({ class: 'tl-proto small muted' }, 'Prototype — ideas to look at, not advice to act on; nothing is sent.'));
}
