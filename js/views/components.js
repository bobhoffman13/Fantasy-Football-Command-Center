// Shared UI building blocks used across views.

import { el, div, span, btn, mount } from '../lib/dom.js';
import { tierForRank, LOW_MATCH_THRESHOLD, STALE_DAYS } from '../data/constants.js';
import { getState, setSettings, updateMap, markPlayer, unmarkPlayer } from '../store.js';
import { refreshButton } from './refreshui.js';
import { readAt } from '../lib/asof.js';
import { rankingHealth, tooOldToAct, levelLabel, ICONS } from '../lib/freshness.js';

export function rankBadge(rank) {
  if (rank == null) return span({ class: 'badge badge-unranked' }, 'NR');
  const tier = tierForRank(rank);
  return span({ class: `badge tier-${tier.key}`, title: tier.label }, `#${rank}`);
}

// Weekly badge: the positional rank is what a human actually reasons about on a
// lineup card ("he's the RB4 this week"), so that leads, with the projection beside it.
export function weeklyBadge(weekly) {
  if (!weekly) return span({ class: 'badge badge-unranked', title: 'Not in this week\u2019s rankings' }, 'NR');
  const label = weekly.posRank != null && weekly.pos ? `${weekly.pos}${weekly.posRank}` : `#${weekly.rank}`;
  return span({ class: 'badge badge-weekly', title: `Weekly overall #${weekly.rank}` }, label);
}

// Accepts a number or a player's `weekly` object; the latter explains a TE-premium bump.
export function projBadge(projOrWeekly) {
  const w = projOrWeekly != null && typeof projOrWeekly === 'object' ? projOrWeekly : null;
  const proj = w ? w.proj : projOrWeekly;
  if (proj == null) return null;
  const title = w?.tePremium
    ? `Projected points this week: ${w.projBase.toFixed(1)} + ${w.tePremium.toFixed(1)} TE premium`
      + (w.tePremiumEstimated ? ' (receptions estimated)' : '')
    : 'Projected points this week';
  return span({ class: 'badge badge-proj', title }, `${proj.toFixed(1)} pts${w?.tePremium ? '*' : ''}`);
}

export function injuryBadge(status) {
  if (!status) return null;
  const cls = status === 'Questionable' ? 'inj-q' : 'inj-out';
  return span({ class: `badge ${cls}` }, status);
}

export function byeBadge(onBye, byeWeek) {
  if (!onBye) return null;
  return span({ class: 'badge bye' }, `BYE ${byeWeek ?? ''}`.trim());
}

// How current the season list of a league is, and whether it is too old for advice that is hard to undo.
export const healthOf = (ranking) => rankingHealth(ranking, getState().settings.autoRankings, Date.now(), STALE_DAYS);
export const isTooOld = (ranking) => tooOldToAct(healthOf(ranking));

// "✓ Current · PC checked PlayerProfiler 4 h ago", with what is wrong below it.
export function healthLine(h) {
  if (!h) return null;
  return div({ class: `health health-${h.level}` },
    div({ class: 'health-main' }, span({ class: 'health-icon', 'aria-hidden': 'true' }, ICONS[h.level]), span({}, el('strong', {}, levelLabel(h)), ` · ${h.text}`)),
    ...h.problems.slice(0, 2).map((p) => div({ class: 'health-problem' }, p)));
}

// How old the facts under the advice are, when that matters (lib/asof.js), with the way to change it.
export function ageNotes(notes, onRefresh) {
  if (!notes.length) return null;
  const again = btn({ class: 'btn btn-sm', onclick: () => { again.disabled = true; again.textContent = 'Asking Sleeper…'; onRefresh(); } }, '↻ Refresh');
  return div({ class: 'diag diag-warn age-notes' }, ...notes.map((n) => div({}, `⚠ ${n}`)), div({ class: 'btn-row' }, again));
}
export const unsureLine = (unsure) => (unsure ? div({ class: 'not-confirmed' }, `⚠ Not confirmed: ${unsure}.`) : null);

// In place of advice that is held back because the list is too old.
// The owner may know before Sleeper's list does. One answer for all leagues and this week only; an Out from Sleeper always wins.
export const markButtons = ({ playerId, name }) => div({ class: 'btn-row mark-row' },
  span({ class: 'muted small' }, 'Do you know more?'),
  btn({ class: 'btn btn-sm', onclick: () => markPlayer(playerId, true) }, `${name} is out`),
  btn({ class: 'btn btn-sm', onclick: () => markPlayer(playerId, false) }, `${name} plays`));
// marks: [{ id, name, out, at }]
export const marksLine = (marks) => (marks.length ? div({ class: 'marks' }, ...marks.map((m) => div({ class: 'mark small' },
  span({}, `You said ${readAt(m.at)}: ${m.name} ${m.out ? 'is out' : 'plays'}. Counts in every league this week.`),
  btn({ class: 'btn btn-sm', onclick: () => unmarkPlayer(m.id) }, 'Undo')))) : null);

export function withheld(title, ranking, what) {
  return div({ class: 'card' }, sectionTitle(title, 'on hold'),
    div({ class: 'diag diag-warn' }, `⛔ ${what} is not shown: “${ranking.name}” is too old to act on (${healthOf(ranking).text}). It comes back when your PC has checked again and this phone has synced.`));
}

// Match diagnostic banner. Shows prominent warning when below threshold. The percentage is about names only;
// with `ranking` it also says how current the list is.
export function matchDiagnostic(diagnostic, { compact = false, ranking = null } = {}) {
  if (!diagnostic) {
    return div({ class: 'diag diag-none' }, 'No rankings loaded for this league. Assign a profile in Setup.');
  }
  const pct = Math.round(diagnostic.rate * 100);
  const low = diagnostic.rate < LOW_MATCH_THRESHOLD, health = healthOf(ranking);
  const sample = diagnostic.unmatched.slice(0, 8);
  const children = [
    div({ class: 'diag-head' },
      span({ title: 'How many names in the list were recognised as Sleeper players. It says nothing about how current the list is.' }, `Names matched: ${pct}% (${diagnostic.matched} of ${diagnostic.total})`),
      low ? span({ class: 'diag-warn-tag' }, '⚠ Low match rate') : null,
    ),
  ];
  if (low && !compact && sample.length) {
    children.push(div({ class: 'diag-unmatched' },
      'Unmatched names: ' + sample.join(', ') + (diagnostic.unmatched.length > sample.length ? `, +${diagnostic.unmatched.length - sample.length} more` : '')));
    children.push(div({ class: 'diag-hint' }, 'Your CSV names may be out of sync with Sleeper. Check spelling/suffixes.'));
  }
  if (health) children.push(healthLine(health));
  if (health && !health.manual) children.push(refreshButton('dynasty')); // the list that the PC can fetch
  return div({ class: `diag ${low || (health && health.level !== 'ok') ? 'diag-warn' : 'diag-ok'}` }, ...children);
}

export function loadingBlock(text = 'Loading…') {
  return div({ class: 'loading' }, div({ class: 'spinner' }), span({}, text));
}

export function errorBlock(message, onRetry) {
  return div({ class: 'errbox' },
    div({ class: 'errbox-msg' }, '⚠ ' + message),
    onRetry ? btn({ class: 'btn', onclick: onRetry }, 'Retry') : null,
  );
}

export function emptyBlock(text) {
  return div({ class: 'empty' }, text);
}

export function sectionTitle(text, sub) {
  return div({ class: 'section-title' }, span({}, text), sub ? span({ class: 'section-sub' }, sub) : null);
}

// Shared Pushover credentials card. Used by both Setup and Waiver Alerts so the
// two never drift. Saves are debounced so typing doesn't thrash localStorage.
export function notifCredsCard() {
  const card = div({ class: 'card' },
    sectionTitle('Pushover credentials', 'Used only by the exported companion alert script'));
  card.appendChild(credInput('App token', () => getState().settings.notifCreds.pushoverToken,
    (v) => setSettings({ notifCreds: { ...getState().settings.notifCreds, pushoverToken: v } })));
  card.appendChild(credInput('User key', () => getState().settings.notifCreds.pushoverUser,
    (v) => setSettings({ notifCreds: { ...getState().settings.notifCreds, pushoverUser: v } })));
  card.appendChild(div({ class: 'muted small' }, 'Get these from pushover.net. Stored locally; only the downloaded script uses them.'));
  return card;
}

function credInput(label, getValue, onChange) {
  let t = null;
  const input = el('input', { type: 'text', class: 'input', value: getValue() || '', placeholder: label,
    autocapitalize: 'none', autocorrect: 'off', spellcheck: false,
    oninput: (e) => { clearTimeout(t); const v = e.target.value.trim(); t = setTimeout(() => onChange(v), 500); } });
  return div({ class: 'field' }, span({ class: 'field-label' }, label), input);
}

// League selector dropdown that remembers the last selection per view.
// onChange(leagueId) is called on selection. filterCommish limits to commish leagues.
export function leagueSelector(viewId, onChange, { filterCommish = false } = {}) {
  const { settings, session } = getState();
  let leagues = session.leagues;
  if (filterCommish) leagues = leagues.filter((l) => settings.commishFlags[l.league_id]);

  const wrap = div({ class: 'league-select' });
  if (!leagues.length) {
    wrap.appendChild(span({ class: 'muted' }, filterCommish ? 'No commissioner leagues. Mark some in Setup.' : 'No leagues. Connect your account in Setup.'));
    return { node: wrap, selectedId: null };
  }

  const remembered = settings.lastLeagueByView[viewId];
  const selectedId = leagues.some((l) => l.league_id === remembered) ? remembered : leagues[0].league_id;

  const select = el('select', {
    class: 'select',
    onchange: (e) => {
      updateMap('lastLeagueByView', viewId, e.target.value);
      onChange(e.target.value);
    },
  }, ...leagues.map((l) => el('option', { value: l.league_id, selected: l.league_id === selectedId }, l.name)));

  wrap.appendChild(el('label', { class: 'field-label' }, 'League'));
  wrap.appendChild(select);
  return { node: wrap, selectedId };
}

// Async region manager: handles loading/error states and ignores stale renders.
// The runId means a rapid re-trigger (double-tap) only renders the latest result;
// combined with the API layer's in-flight dedup, exactly one request is honored. (6.1)
export function asyncRegion(body) {
  let runId = 0;
  async function run(loadFn) {
    const my = ++runId;
    mount(body, loadingBlock());
    try {
      const content = await loadFn();
      if (my !== runId) return;
      mount(body, content);
    } catch (e) {
      if (my !== runId) return;
      mount(body, errorBlock(e?.message || 'Something went wrong.', () => run(loadFn)));
    }
  }
  return run;
}

// A debounced number input that persists via a setter. Avoids saving 1,10,100
// while the user types "100". (Spec 5.2.5 / 5.4)
export function debouncedNumberInput({ value, placeholder, min, max, onCommit, delay = 600 }) {
  let timer = null;
  const input = el('input', {
    type: 'number',
    class: 'input',
    inputmode: 'numeric',
    value: value ?? '',
    placeholder: placeholder || '',
    min, max,
    oninput: (e) => {
      clearTimeout(timer);
      const raw = e.target.value;
      timer = setTimeout(() => {
        if (raw === '') { onCommit(null); return; }
        let n = parseInt(raw, 10);
        if (!Number.isFinite(n)) return;
        if (min != null) n = Math.max(min, n);
        if (max != null) n = Math.min(max, n);
        onCommit(n);
      }, delay);
    },
  });
  return input;
}
