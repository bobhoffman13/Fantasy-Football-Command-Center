// Fuzzy name matching between CSV rankings and Sleeper player data.
//
// Sleeper's player set includes ~11k people — many share a name (e.g. QB "Josh Allen"
// and an offensive lineman "Josh Allen"; RB "Kenneth Walker III" and a WR "Kenneth
// Walker"). So a name alone is ambiguous. We gather every Sleeper player matching a CSV
// name and pick the best one using the CSV row's Position and Team columns, falling back
// to fantasy-relevance. This keeps a star's ranking from landing on the wrong player.

import { isDefenseRow, teamFromDefenseName, normalizeTeam } from './teams.js';

const SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv', 'v']);
const FANTASY_POS = new Set(['QB', 'RB', 'WR', 'TE', 'K', 'DEF']);

// "Estimé" and "Estime" are the same player.
const fold = (name) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Gabe and Gabriel, Mike and Michael, D.J. and DeMario: yes. Jeremiyah and Jordan: no.
const firstName = (name) => fold(name).toLowerCase().replace(/[^a-z\s]/g, '').trim().split(/\s+/)[0] || '';
const LONG = { mike: 'michael', joe: 'joseph', joey: 'joseph', jake: 'jacob', jim: 'james', jimmy: 'james', tom: 'thomas', tommy: 'thomas', larry: 'lawrence', ted: 'theodore' };
const alike = (a, b) => a.length <= 2 || b.length <= 2 || (LONG[a] || a).slice(0, 3) === (LONG[b] || b).slice(0, 3);

// Lowercase + strip apostrophes/smart quotes/periods. Tier-1 key.
function lowerKey(name) {
  return fold(name)
    .toLowerCase()
    .replace(/[’'`.]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Full normalization: also drop suffixes and all non-alphanumerics. Tier-2 key.
function fullKey(name) {
  const cleaned = fold(name)
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = cleaned.split(' ').filter((t) => t && !SUFFIXES.has(t));
  return tokens.join('');
}

// Last-resort heuristic key: first initial + last token.
function initialLastKey(name) {
  const cleaned = fold(name)
    .toLowerCase()
    .replace(/[’'`.]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = cleaned.split(' ').filter((t) => t && !SUFFIXES.has(t));
  if (tokens.length < 2) return null;
  return tokens[0][0] + tokens[tokens.length - 1];
}

// Normalize a position string (CSV "RB12" / "D/ST" or a Sleeper position) to a core code.
function normPos(pos) {
  const a = (pos || '').replace(/[^a-z]/gi, '').toUpperCase();
  if (!a) return '';
  if (a.startsWith('QB')) return 'QB';
  if (a.startsWith('RB')) return 'RB';
  if (a.startsWith('WR')) return 'WR';
  if (a.startsWith('TE')) return 'TE';
  if (a === 'PK' || a === 'K') return 'K';
  if (a.startsWith('DEF') || a.startsWith('DST') || a.startsWith('DS')) return 'DEF';
  return a;
}

function playerMeta(p) {
  const raw = p.fantasy_positions || (p.position ? [p.position] : []);
  const positions = raw.map(normPos).filter(Boolean);
  return {
    positions,
    team: (p.team || '').toUpperCase(),
    fantasy: positions.some((pos) => FANTASY_POS.has(pos)),
    active: p.active !== false,
  };
}

// Build name-key -> [{id, meta}] candidate lists from Sleeper players.
export function buildPlayerIndex(playersMap) {
  const byLower = new Map();
  const byFull = new Map();
  const byInitialLast = new Map();
  const defByTeam = new Map(); // "KC" -> Sleeper id of the Chiefs defense
  const add = (map, key, entry) => {
    if (!key) return;
    const list = map.get(key);
    if (list) list.push(entry);
    else map.set(key, [entry]);
  };
  for (const [id, p] of Object.entries(playersMap || {})) {
    const meta = playerMeta(p);
    // Index defenses BEFORE the name check: they're matched by team, not by name.
    if (meta.positions.includes('DEF')) defByTeam.set(normalizeTeam(p.team || id) || id, id);
    const name = p.full_name || [p.first_name, p.last_name].filter(Boolean).join(' ');
    if (!name) continue;
    const entry = { id, meta, first: firstName(name) };
    add(byLower, lowerKey(name), entry);
    add(byFull, fullKey(name), entry);
    add(byInitialLast, initialLastKey(name), entry);
  }
  return { byLower, byFull, byInitialLast, defByTeam };
}

// Score a candidate against the CSV row's position/team. Position is the strongest
// signal, then team, then general fantasy relevance.
function scoreCandidate(meta, rowPos, rowTeam) {
  let s = 0;
  if (rowPos && meta.positions.includes(rowPos)) s += 200;
  if (rowTeam && meta.team && meta.team === rowTeam) s += 60;
  if (meta.fantasy) s += 50;
  if (meta.active) s += 10;
  return s;
}

// Best candidate from a list. Returns { id, tie } — tie flags an inconclusive top score.
function pickBest(cands, rowPos, rowTeam) {
  let best = null;
  let bestScore = -Infinity;
  let tie = false;
  for (const c of cands) {
    const s = scoreCandidate(c.meta, rowPos, rowTeam);
    if (s > bestScore) { bestScore = s; best = c; tie = false; }
    else if (s === bestScore) tie = true;
  }
  return { id: best ? best.id : null, tie };
}

// Match a single CSV row (or bare name) to a Sleeper player_id, or null.
export function matchName(row, index) {
  const r = typeof row === 'string' ? { name: row } : (row || {});
  if (!r.name) return null;
  const rowPos = normPos(r.pos);
  const rowTeam = (r.team || '').toUpperCase();

  // Team defenses: Sleeper names them "Kansas City Chiefs" (id "KC") while ranking files
  // say "Chiefs" or "Chiefs D/ST", so match them by team rather than by name.
  // Sleeper's roster id for a team defense IS the team abbreviation ("KC"), so even if
  // the player database lacks (or reshapes) the entry, the abbreviation is the answer.
  if (isDefenseRow(r)) {
    const team = teamFromDefenseName(r.name) || normalizeTeam(r.team);
    if (team) return index.defByTeam?.get(team) || team;
  }

  // Tiers 1+2 merged: exact-lowercase and suffix-stripped candidates, deduped by id.
  // Merging means a suffix-stripped match (Kenneth Walker III) competes with an exact
  // match (a different Kenneth Walker), and Position/Team decides between them.
  const merged = new Map();
  for (const list of [index.byLower.get(lowerKey(r.name)), index.byFull.get(fullKey(r.name))]) {
    if (list) for (const c of list) if (!merged.has(c.id)) merged.set(c.id, c);
  }
  if (merged.size) {
    const { id } = pickBest([...merged.values()], rowPos, rowTeam);
    if (id) return id;
  }

  // Tier 3: first-initial + last-name, restricted to fantasy-relevant players, and only
  // when it resolves unambiguously (don't make a wild guess on a common name).
  const ik = initialLastKey(r.name);
  const ikCands = ik ? (index.byInitialLast.get(ik) || []).filter((c) => c.meta.fantasy
    && (!rowPos || c.meta.positions.includes(rowPos)) && (alike(firstName(r.name), c.first) || (rowTeam && c.meta.team === rowTeam))) : [];
  if (ikCands.length === 1) return ikCands[0].id;
  if (ikCands.length > 1) {
    const { id, tie } = pickBest(ikCands, rowPos, rowTeam);
    if (id && !tie) return id;
  }
  return null;
}

// Match an entire ranking profile against Sleeper players.
// Returns a Map(player_id -> {rank, name, pos, team, score}) and a diagnostic.
const indexes = new WeakMap(); // playersMap -> its index: the same players serve every rankings file
function indexOf(playersMap) {
  if (!playersMap) return buildPlayerIndex(playersMap);
  if (!indexes.has(playersMap)) indexes.set(playersMap, buildPlayerIndex(playersMap));
  return indexes.get(playersMap);
}

export function buildRankingLookup(rankingRows, playersMap) {
  const index = indexOf(playersMap);
  const byPlayerId = new Map();
  const unmatched = [];
  for (const row of rankingRows) {
    const id = matchName(row, index);
    if (id) {
      // Keep the best (lowest) rank if a duplicate id appears.
      const existing = byPlayerId.get(id);
      if (!existing || row.rank < existing.rank) byPlayerId.set(id, row);
    } else {
      unmatched.push(row.name);
    }
  }
  const total = rankingRows.length;
  const matched = total - unmatched.length;
  return {
    byPlayerId,
    diagnostic: {
      total,
      matched,
      rate: total ? matched / total : 0,
      unmatched,
    },
  };
}
