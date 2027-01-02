// LEAGUES > Roster Rank
//
// Your whole roster stack-ranked by this league's rankings (your dynasty profile in a
// dynasty league), with the top free agents alongside so the cut list writes itself:
// who's on the bubble, and which available players outrank the people you'd drop.
import { div, span, el, btn, mount } from '../lib/dom.js';
import { loadLeagueContext, rosteredPlayerIds, rookiesLocked } from '../lib/league.js';
import { enrichPlayer, enrichRoster } from '../lib/players.js';
import { seasonOver } from '../lib/lineup.js';
import { buildCutBoard, sideBySide, primaryPos, rankKey } from '../lib/rosterrank.js';
import { getState, getActiveLeagueId, leagueTypeOf } from '../store.js';
import { useAdvice } from './useadvice.js';
import { asyncRegion, matchDiagnostic, isTooOld, withheld, rankBadge, injuryBadge, emptyBlock, sectionTitle } from './components.js';

const local = { mode: 'roster', pos: 'ALL' };
const POSITIONS = ['ALL', 'QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
const MAX_COMBINED_FAS = 60; // free agents mixed into the combined board

export function render(container) {
  const root = div({ class: 'view' });
  const body = div({ class: 'view-body' });
  const run = asyncRegion(body);
  const leagueId = getActiveLeagueId();
  root.append(body);
  mount(container, root);
  if (leagueId) run(() => load(leagueId));
}

async function load(leagueId) {
  const ctx = await loadLeagueContext(leagueId);
  if (!ctx.myRoster) return emptyBlock('No roster found for your account in this league.');

  const out = div({});
  out.appendChild(matchDiagnostic(ctx.diagnostic, { compact: true, ranking: ctx.ranking }));
  if (!ctx.ranking) return out;
  out.appendChild(sourceNote(ctx, leagueId));

  const keepIds = new Set([...(ctx.myRoster.reserve || []), ...(ctx.myRoster.taxi || [])]);
  const taxi = new Set(ctx.myRoster.taxi || []);
  const roster = enrichRoster(ctx.myRoster.players, ctx.players, ctx.rankingLookup, ctx.nflState, ctx.riskMode)
    .map((p) => ({ ...p, slotTag: taxi.has(p.playerId) ? 'TAXI' : keepIds.has(p.playerId) ? 'IR' : null }));

  // Free agents = anyone your rankings know about who isn't on a roster in this league.
  const rostered = rosteredPlayerIds(ctx.rosters);
  const freeAgents = [];
  const noRookies = rookiesLocked(ctx.league, leagueTypeOf(leagueId) === 'dynasty');
  for (const id of ctx.rankingLookup.keys()) {
    if (rostered.has(id)) continue;
    const raw = ctx.players[id];
    if (!raw || raw.active === false) continue;
    if (noRookies && raw.years_exp === 0) continue;
    freeAgents.push(enrichPlayer(id, ctx.players, ctx.rankingLookup, ctx.nflState, ctx.riskMode));
  }

  const over = leagueTypeOf(leagueId) !== 'dynasty' && seasonOver(ctx.league, ctx.nflState); // a redraft league after its final: nobody to add or drop, as on Home
  const old = isTooOld(ctx.ranking); // then the lists stay to look at, but no player is called an upgrade or a cut
  const host = div({});
  out.appendChild(host);
  // Nobody who starts for you this week is a cut, and nobody whose game has started can be dropped (lib/advice.js, as on the Lineup tab).
  let shown = null;
  const show = (advice) => {
    const startIds = advice?.startIds || new Set(), lockedIds = advice?.lockedIds || new Set(), standBy = advice?.standBy || new Map(), sign = [...startIds, '|', ...lockedIds, '|', ...standBy.keys()].join();
    if (sign === shown) return;
    shown = sign;
    const board = buildCutBoard({ roster, freeAgents, rosterPositions: ctx.league?.roster_positions || [], keepIds, startIds, lockedIds, standBy });
    const listHost = div({});
    const paint = () => mount(listHost, boardCard(old || over ? { ...board, cutIds: new Set(), bubbleIds: new Set() } : board, paint));
    paint();
    if (over) { mount(host, div({ class: 'note' }, 'The season is over in this league: nothing to add or drop before the next draft.'), listHost); return; }
    mount(host, sideBySideCard(board, old), old ? withheld('Add / drop moves', ctx.ranking, 'Add and drop advice') : movesCard(board), listHost);
  };
  await useAdvice(ctx, leagueId, host, show);
  return out;
}

function sourceNote(ctx, leagueId) {
  const r = ctx.ranking;
  const isDynasty = leagueTypeOf(leagueId) === 'dynasty';
  const mismatch = isDynasty && r.type && r.type !== 'dynasty';
  return div({ class: mismatch ? 'diag diag-warn' : 'note muted small' },
    `Ranked by ${r.name}${r.type && !r.name.toLowerCase().includes(r.type) ? ` (${r.type})` : ''}.`,
    mismatch ? ' This is a dynasty league — assign a dynasty profile in Setup → Leagues for long-term cut decisions.' : '');
}

// --- side by side: your weakest vs the best available ---

const SIDE_BY_SIDE = 10;

function sideBySideCard(board, old) {
  const rows = sideBySide(board, SIDE_BY_SIDE).map((r) => (old ? { ...r, upgrade: false } : r));
  const upgrades = rows.filter((r) => r.upgrade).length;
  const card = div({ class: 'card' },
    sectionTitle('Weakest vs best available', old ? 'not judged, list too old' : upgrades ? `${upgrades} upgrade${upgrades === 1 ? '' : 's'}` : 'no upgrades'));
  if (!rows.length) { card.appendChild(emptyBlock('Nothing to compare yet.')); return card; }
  card.appendChild(div({ class: 'sbs' },
    div({ class: 'sbs-head' }, 'Your roster', span({ class: 'muted small' }, 'lowest first')),
    div({ class: 'sbs-head' }, 'Free agents', span({ class: 'muted small' }, 'highest first')),
    ...rows.flatMap(({ mine, fa, upgrade }) => [sbsCell(mine, upgrade ? 'sbs-out' : ''), sbsCell(fa, upgrade ? 'sbs-in' : '')]),
  ));
  card.appendChild(div({ class: 'muted small pickup-note' },
    'Each row pairs your next-weakest player with the next-best free agent; highlighted rows are upgrades. Taxi, IR and unranked K/DEF are left out of your side.'));
  return card;
}

function sbsCell(p, cls) {
  if (!p) return div({ class: 'sbs-cell sbs-empty muted small' }, '—');
  return div({ class: `sbs-cell ${cls}` },
    div({ class: 'sbs-top' }, rankBadge(p.rank), span({ class: 'sbs-name' }, p.name)),
    div({ class: 'muted small sbs-meta' }, [p.positions.join('/'), p.team, p.age != null ? `age ${p.age}` : null].filter(Boolean).join(' · '),
      p.injuryStatus ? ' ' : null, injuryBadge(p.injuryStatus)),
  );
}

// --- recommended add / drop pairs ---

function movesCard({ swaps, openSpots }) {
  const sub = openSpots ? `${openSpots} open roster spot${openSpots === 1 ? '' : 's'}` : 'roster full';
  const card = div({ class: 'card' }, sectionTitle('Add / drop moves', sub));
  if (!swaps.length) {
    card.appendChild(div({ class: 'diag diag-ok' }, '✓ No available player is ranked above anyone you could cut.'));
    return card;
  }
  card.appendChild(div({ class: 'list' }, ...swaps.map(({ add, drop, gain, standsFor }) => div({ class: 'swap-row' },
    div({ class: 'swap-in' },
      span({ class: 'swap-tag add' }, 'ADD'),
      span({ class: 'pr-name' }, add.name),
      span({ class: 'pr-meta muted small' }, [add.team, add.positions.join('/')].filter(Boolean).join(' · ')),
      injuryBadge(add.injuryStatus), rankBadge(add.rank)),
    drop
      ? div({ class: 'swap-out' },
          span({ class: 'swap-tag cut' }, 'DROP'),
          span({ class: 'pr-name' }, drop.name),
          span({ class: 'pr-meta muted small' }, [drop.team, drop.positions.join('/')].filter(Boolean).join(' · ')),
          rankBadge(drop.rank))
      : div({ class: 'swap-out muted small' }, 'Open roster spot — no drop needed'),
    drop
      ? div({ class: 'muted small swap-why' }, gain != null
          ? `Ranked ${gain} spot${gain === 1 ? '' : 's'} higher.`
          : `${drop.name} isn’t in your rankings — check the match if that’s a surprise.`,
          standsFor ? ` This week ${drop.name} would be the one to replace ${standsFor.name}, who is Questionable.` : null)
      : null,
  ))));
  card.appendChild(div({ class: 'muted small pickup-note' },
    'Taxi and IR players are never suggested (cutting them frees no active spot), and a drop never leaves a starting position unfillable. Free agents may include players on waivers.'));
  return card;
}

// --- the stack rank, optionally mixed with free agents ---

function boardCard(board, repaint) {
  const { ranked, freeAgents, cutIds, bubbleIds } = board;
  const matchesPos = (p) => local.pos === 'ALL' || p.positions.includes(local.pos);

  let rows;
  if (local.mode === 'combined') {
    // Only free agents who'd beat at least your weakest ranked player are interesting.
    const floor = Math.max(0, ...ranked.filter((p) => p.rank != null).map((p) => p.rank));
    const fas = freeAgents.filter((f) => f.rank <= floor).slice(0, MAX_COMBINED_FAS).map((f) => ({ ...f, isFA: true }));
    rows = [...ranked, ...fas].sort((a, b) => rankKey(a) - rankKey(b) || (a.isFA ? 1 : -1));
  } else {
    rows = ranked;
  }
  rows = rows.filter(matchesPos);

  const modeToggle = div({ class: 'segmented' }, ...[['roster', 'My roster'], ['combined', 'Roster + free agents']].map(([key, label]) =>
    btn({ class: 'seg' + (local.mode === key ? ' active' : ''), onclick: () => { local.mode = key; repaint(); } }, label)));
  const posSel = el('select', { class: 'select', onchange: (e) => { local.pos = e.target.value; repaint(); } },
    ...POSITIONS.map((p) => el('option', { value: p, selected: p === local.pos }, p)));

  const faCount = rows.filter((r) => r.isFA).length;
  const sub = local.mode === 'combined'
    ? `${rows.length - faCount} yours · ${faCount} free agent${faCount === 1 ? '' : 's'}`
    : `${rows.length} player${rows.length === 1 ? '' : 's'}`;

  return div({ class: 'card' },
    sectionTitle('Stack rank', sub),
    div({ class: 'rr-controls' }, modeToggle, posSel),
    rows.length
      ? div({ class: 'list' }, ...rows.map((p) => (p.isFA ? faRow(p) : rosterRow(p, cutIds, bubbleIds))))
      : emptyBlock('No players at this position.'),
    div({ class: 'muted small pickup-note' },
      local.mode === 'combined'
        ? 'Free agents are shown down to your lowest-ranked player. “Would be #N” is where they’d land in your stack rank.'
        : 'CUT = an available player outranks him (see moves above). BUBBLE = your next-weakest cuttable players.'),
  );
}

function rosterRow(p, cutIds, bubbleIds) {
  const status = cutIds.has(p.playerId)
    ? span({ class: 'badge rr-cut' }, 'CUT')
    : bubbleIds.has(p.playerId) ? span({ class: 'badge rr-bubble' }, 'BUBBLE') : null;
  const meta = [
    p.team,
    `${primaryPos(p)}${p.posRank}`,
    p.age != null ? `age ${p.age}` : null,
    p.lifetimeValue != null ? `LV ${Math.round(p.lifetimeValue).toLocaleString()}` : null,
  ].filter(Boolean).join(' · ');
  return div({ class: 'player-row rr-row' + (cutIds.has(p.playerId) ? ' rr-row-cut' : '') },
    span({ class: 'rr-stack' }, p.stackRank),
    div({ class: 'pr-main' },
      span({ class: 'pr-name' }, p.name),
      span({ class: 'pr-meta muted small' }, meta)),
    div({ class: 'row-badges' },
      p.slotTag ? span({ class: 'pill pill-sm' }, p.slotTag) : null,
      status, injuryBadge(p.injuryStatus), rankBadge(p.rank)),
  );
}

function faRow(p) {
  const meta = [
    p.team,
    p.positions.join('/'),
    p.age != null ? `age ${p.age}` : null,
    `would be your #${p.wouldBe}`,
  ].filter(Boolean).join(' · ');
  return div({ class: 'player-row rr-row rr-row-fa' },
    span({ class: 'rr-stack rr-fa-tag' }, 'FA'),
    div({ class: 'pr-main' },
      span({ class: 'pr-name' }, p.name),
      span({ class: 'pr-meta muted small' }, meta)),
    div({ class: 'row-badges' }, injuryBadge(p.injuryStatus), rankBadge(p.rank)),
  );
}
