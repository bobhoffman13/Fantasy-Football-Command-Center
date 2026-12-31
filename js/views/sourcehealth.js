// SETUP > Source health: every ranking list on this phone, where it came from and how current it is.
import { div, span, el, mount } from '../lib/dom.js';
import { getState, getProfiles, getWeeklySets, resolveRankingForLeague, resolveWeeklyForLeague } from '../store.js';
import { getPlayers } from '../api/sleeper.js';
import { buildRankingLookup } from '../lib/match.js';
import { mergeWeeklySet } from '../lib/weekly.js';
import { lineupWeek } from '../lib/lineup.js';
import { weeklyHealth, scoringMismatch, levelLabel, ICONS, ago } from '../lib/freshness.js';
import { sectionTitle, healthLine, healthOf } from './components.js';

const when = (at) => (at ? `${new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} (${at > Date.now() + 600000 ? 'in the future' : ago(at, Date.now())})` : null);
const fact = (label, value, warn = false) => div({ class: 'sh-fact' }, span({ class: 'muted' }, label), span({ class: warn ? 'err-text' : '' }, value));

export function sourceHealthSection() {
  const { session, settings } = getState(), cfg = settings.autoRankings || {};
  const inSeason = ['regular', 'post'].includes(session.nflState?.season_type);
  const card = div({ class: 'card source-health' }, sectionTitle('Source health', 'Where each list comes from and how current it is'));
  const items = [
    ...getProfiles().map((p) => ({ name: p.name, health: healthOf(p), rows: p.rows, leagues: session.leagues.filter((l) => resolveRankingForLeague(l.league_id)?.id === p.id) })),
    ...getWeeklySets().filter((s) => s.files?.length).map((s) => {
      const merged = mergeWeeklySet(s);
      return { name: s.name, health: weeklyHealth({ set: s }, cfg), rows: merged.rows, week: merged.week, mixed: merged.mixedWeeks, weekly: true, leagues: session.leagues.filter((l) => resolveWeeklyForLeague(l.league_id)?.set.id === s.id) };
    }),
  ];
  if (!items.length) { card.appendChild(div({ class: 'muted' }, 'No rankings on this phone yet.')); return card; }
  for (const it of items) card.appendChild(item(it, session.nflState, inSeason));
  card.appendChild(div({ class: 'muted small' }, 'PlayerProfiler does not say when it published a list, so no such date is shown. “List changed” is when the PC first saw different contents.'));
  return card;
}

function item({ name, health, rows, week, mixed, weekly, leagues }, nfl, inSeason) {
  const matching = span({ class: 'muted' }, 'Counting…');
  const body = div({ class: 'sh-body' });
  const box = el('details', { class: `sh-item health-${health.level}`, ontoggle: () => { if (box.open && !body.hasChildNodes()) fill(); } },
    el('summary', {}, div({ class: 'sh-name' }, name), healthLine({ ...health, problems: [] })), body);

  function fill() {
    const facts = [];
    if (weekly) {
      const now = lineupWeek(nfl), wrong = inSeason && week != null && now != null && Number(week) !== now;
      facts.push(fact('For week', `${mixed ? mixed.join(' and ') : week ?? 'not given in the file'}${wrong ? ` (it is week ${now})` : ''}`, wrong || !!mixed));
      if (!inSeason) facts.push(fact('Season', 'Weekly files are only needed during the season'));
    }
    const parts = weekly ? health.parts : [{ label: null, ...health }];
    // What is the same for every file of a set is said once, above them.
    const lists = parts.map((h) => sourceFacts(h, leagues)), key = (f) => f.join('|');
    const shared = parts.length > 1 ? lists[0].filter((f) => lists.every((l) => l.some((x) => key(x) === key(f)))) : [];
    for (const f of shared) facts.push(fact(...f));
    parts.forEach((h, i) => {
      if (parts.length > 1) facts.push(div({ class: 'sh-part' }, span({ 'aria-hidden': 'true' }, `${ICONS[h.level]} `), `${h.label}: ${levelLabel(h)}`));
      for (const f of lists[i]) if (!shared.some((x) => key(x) === key(f))) facts.push(fact(...f));
      for (const p of h.problems) facts.push(div({ class: 'health-problem' }, p));
    });
    facts.push(div({ class: 'sh-fact' }, span({ class: 'muted' }, 'Names matched'), matching));
    facts.push(fact('Used by', leagues.length ? leagues.map((l) => l.name).join(', ') : 'no league'));
    mount(body, ...facts);
    getPlayers().then((players) => {
      const d = buildRankingLookup(rows, players).diagnostic;
      matching.classList.remove('muted');
      matching.textContent = `${Math.round(d.rate * 100)}% (${d.matched} of ${d.total})${d.unmatched.length ? `, not found: ${d.unmatched.slice(0, 5).join(', ')}${d.unmatched.length > 5 ? ' and more' : ''}` : ''}`;
    }, () => { matching.textContent = 'not known without the player list'; });
  }
  return box;
}

// [label, value, warn] for one downloaded or hand-loaded file.
function sourceFacts(h, leagues) {
  if (h.manual) return [['Source', 'Loaded by you'], ['Loaded', when(h.changedAt) || 'not known']];
  const out = [['Source', `${h.provider || 'PlayerProfiler'}, through your PC`]];
  if (h.scoring) {
    out.push(['Scoring', h.scoring]);
    for (const l of leagues) { const m = scoringMismatch(h.scoring, l); if (m) out.push(['Scoring differs', `${l.name}: ${m}`, true]); }
  }
  out.push(
    ['PC last checked', when(h.checkedAt) || 'not known', !h.checkedAt],
    ['List changed', when(h.changedAt) || 'not known'],
    ['Phone last synced', when(h.syncedAt) || 'not known']);
  if (h.failed) out.push(['Last try failed', `${when(h.attemptAt) || ''} ${h.error}`.trim(), true]);
  return out;
}
