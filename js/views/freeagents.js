// LEAGUES > Free Agents
import { div, span, el, btn, mount } from '../lib/dom.js';
import { navigate } from '../router.js';
import { loadLeagueContext, rosteredPlayerIds, rookiesLocked } from '../lib/league.js';
import { enrichPlayer } from '../lib/players.js';
import { getState, getActiveLeagueId, leagueTypeOf } from '../store.js';
import { asyncRegion, matchDiagnostic, rankBadge, injuryBadge, byeBadge, emptyBlock } from './components.js';
import { useAdvice } from './useadvice.js';
import { FA_RANK_CAP as RANK_CAP } from '../lib/advicefacts.js';

const local = { leagueId: null, pos: 'ALL', q: '', onlyAlerts: false };
const POSITIONS = ['ALL', 'QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
const MAX_LIST = 300;

export function render(container) {
  const root = div({ class: 'view' });
  const body = div({ class: 'view-body' });
  const run = asyncRegion(body);

  local.leagueId = getActiveLeagueId();

  root.append(body);
  mount(container, root);
  if (local.leagueId) run(() => load(local.leagueId));
}

async function load(leagueId) {
  const ctx = await loadLeagueContext(leagueId);
  const rostered = rosteredPlayerIds(ctx.rosters);
  const threshold = getState().settings.thresholds[leagueId] || null;

  // Build the free-agent pool: unrostered players ranked within your top RANK_CAP.
  // Anyone ranked below that (or absent from your rankings) probably doesn't belong on
  // your roster, so we leave them off the list.
  const pool = [];
  let helps = new Map(); // playerId -> his pickup in lib/advice.js: he would start for you this week
  const noRookies = rookiesLocked(ctx.league, leagueTypeOf(leagueId) === 'dynasty');
  const slots = ctx.league?.roster_positions || [];
  for (const id of Object.keys(ctx.players)) {
    if (rostered.has(id)) continue;
    const p = ctx.players[id];
    if (!p || p.active === false) continue;
    const rankRow = ctx.rankingLookup.get(id);
    // Kickers and defenses are missing from most lists: show them unranked, at the end.
    const special = !rankRow && p.team && ['K', 'DEF'].includes(p.position) && slots.includes(p.position);
    if (!special && (!rankRow || rankRow.rank == null || rankRow.rank > RANK_CAP)) continue;
    if (noRookies && p.years_exp === 0) continue;
    pool.push(enrichPlayer(id, ctx.players, ctx.rankingLookup, ctx.nflState, ctx.riskMode));
  }
  pool.sort((a, b) => (a.rank ?? 1e6) - (b.rank ?? 1e6));

  // FAAB / waiver indicator.
  const lset = ctx.league?.settings || {};
  const faabTotal = Number(lset.waiver_type) === 2 ? Number(lset.waiver_budget) || 0 : 0; // Sleeper sends a budget for every league
  const used = Number(ctx.myRoster?.settings?.waiver_budget_used) || 0;
  const faabNode = faabTotal > 0
    ? span({ class: 'pill' }, `FAAB: $${faabTotal - used} of $${faabTotal} left`)
    : span({ class: 'pill' }, 'Rolling waivers');

  const out = div({});
  out.appendChild(matchDiagnostic(ctx.diagnostic, { compact: true, ranking: ctx.ranking }));

  // Controls
  const listHost = div({ class: 'fa-list' });
  const search = el('input', {
    type: 'search', class: 'input', placeholder: 'Search name…', value: local.q,
    oninput: debounce((e) => { local.q = e.target.value.trim().toLowerCase(); paint(); }, 250),
  });
  const posSel = el('select', { class: 'select', onchange: (e) => { local.pos = e.target.value; paint(); } },
    ...POSITIONS.map((p) => el('option', { value: p, selected: p === local.pos }, p)));

  const alertToggle = threshold
    ? el('label', { class: 'toggle' },
        el('input', { type: 'checkbox', checked: local.onlyAlerts, onchange: (e) => { local.onlyAlerts = e.target.checked; paint(); } }),
        span({}, `Only rank ≤ ${threshold}`))
    : null;

  out.appendChild(div({ class: 'card fa-controls' },
    div({ class: 'fa-controls-top' },
      faabNode,
      btn({ class: 'btn btn-sm', onclick: () => navigate('leagues', 'waivers') }, '🔔 Waiver Alerts'),
    ),
    threshold ? div({ class: 'muted small' }, `Alert threshold: ${threshold}`) : null,
    div({ class: 'fa-controls-row' }, search, posSel),
    alertToggle ? div({ class: 'fa-controls-row' }, alertToggle) : null,
    div({ class: 'muted small' }, `Showing free agents ranked in your top ${RANK_CAP}.`),
  ));
  out.appendChild(listHost);

  function paint() {
    const listed = new Set(pool.map((p) => p.playerId)); // a starter for this week is shown wherever the season list has him
    let rows = [...pool, ...[...helps.values()].map((u) => u.player).filter((p) => !listed.has(p.playerId))];
    if (local.pos !== 'ALL') rows = rows.filter((p) => p.positions.includes(local.pos));
    if (local.q) rows = rows.filter((p) => p.name.toLowerCase().includes(local.q));
    if (local.onlyAlerts && threshold) rows = rows.filter((p) => p.rank != null && p.rank <= threshold);
    const capped = rows.slice(0, MAX_LIST);
    mount(listHost,
      div({ class: 'muted small fa-count' }, `${rows.length} available${rows.length > MAX_LIST ? ` (showing top ${MAX_LIST})` : ''}`),
      capped.length
        ? div({ class: 'card' }, div({ class: 'list' }, ...capped.map((p) => faRow(p, helps.get(p.playerId)))))
        : emptyBlock('No matching free agents.'),
    );
  }
  paint();
  useAdvice(ctx, leagueId, listHost, (advice) => {
    const now = new Map((advice?.pickups || []).map((u) => [u.player.playerId, u]));
    const same = now.size === helps.size && [...now].every(([id, u]) => startsText(helps.get(id)) === startsText(u));
    helps = now;
    if (!same) paint();
  });
  return out;
}

// "Would start: +4.2 points": the same as on the Lineup tab, where the drop and the deadline are.
const startsText = (u) => (!u ? '' : !u.out ? (u.sits ? `Would start in place of ${u.sits.name}` : 'Would fill an empty slot') : u.compare === 'rank' ? `Would start: ranked ${u.gain} higher than ${u.out.name}`
  : !u.gainKnown ? `Would start: ${u.out.name} has no projection` : `Would start: +${u.gain.toFixed(1)} points over ${u.out.name}`);

function faRow(p, pickup) {
  return div({ class: 'player-row' },
    div({ class: 'pr-main' },
      span({ class: 'pr-name' }, p.name),
      span({ class: 'pr-meta muted small' }, [p.team, p.positions.join('/')].filter(Boolean).join(' · ')),
      pickup ? btn({ class: 'fa-starts', onclick: () => navigate('leagues', 'lineup') }, startsText(pickup), span({ 'aria-hidden': 'true' }, ' ›')) : null,
    ),
    div({ class: 'row-badges' }, byeBadge(p.onBye, p.byeWeek), injuryBadge(p.injuryStatus), rankBadge(p.rank)),
  );
}

function debounce(fn, ms) {
  let t = null;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}
