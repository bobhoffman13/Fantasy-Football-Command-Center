// Weekly ranking sets: merging the position-group files that make up one week,
// and turning their projections into a single cross-position ordering.
//
// Sources publish weekly rankings split by position group — typically one flex
// file (RB/WR/TE) and one quarterback file, sometimes kickers and defenses too.
// Each file restarts its own Rank column at 1, so those ranks cannot be compared
// across files: the top quarterback and the top running back are both "1". The
// only column that IS comparable across files is projected points, so a set's
// overall rank is synthesized by sorting the merged rows by projection.
//
// That synthesized rank is what the lineup optimizer consumes, which is exactly
// what a FLEX or SUPER_FLEX slot needs in order to weigh a quarterback against a
// running back.

// Identity for de-duplication across files. Name plus position, normalized the
// same way the Sleeper matcher normalizes names, so "Kenneth Walker III" in one
// file and "Kenneth Walker" in another collapse to one player.
import { inferDefense } from './csv.js';

const SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv', 'v']);

function dedupeKey(row) {
  const tokens = (row.name || '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((t) => t && !SUFFIXES.has(t));
  return `${tokens.join('')}|${(row.pos || '').replace(/[^A-Z]/gi, '').toUpperCase()}`;
}

// Merge every file in a set into one ranked list.
// files: [{ id, label, rows, week, uploadedAt }] — later files win on conflict,
// so re-uploading a corrected file replaces its rows rather than duplicating them.
export function mergeWeeklySet(set) {
  const files = (set?.files || []).slice().sort((a, b) => (a.uploadedAt || 0) - (b.uploadedAt || 0));

  // A set's week is the week its main files (anything with quarterbacks, running backs, receivers or tight ends)
  // agree on. If they disagree the OLDEST of them is the set's week, so everything that compares weekly.week treats
  // the set as old (mixedWeeks says which weeks). Kickers and defenses are routinely published separately and
  // updated late: a K or DST file for an OLDER week must not make the whole set old, and must not drive advice
  // either: its rows are left out and the position is reported in stalePositions.
  const isKickerOrDef = (pos) => pos === 'K' || pos === 'DEF';
  const posOf = (row) => inferDefense({ ...row }).pos;
  const hasMain = (f) => (f.rows || []).some((r) => !isKickerOrDef(posOf(r)));
  const weekOf = (list) => [...new Set(list.map((f) => f.week).filter((w) => w != null))].sort((a, b) => a - b);
  const mainWeeks = weekOf(files.filter(hasMain));
  const weeks = mainWeeks.length ? mainWeeks : weekOf(files);
  const week = weeks.length ? weeks[0] : null;

  const stale = new Map(); // K / DEF -> week of the file that holds it, when that is older than the set's week
  if (mainWeeks.length) {
    for (const f of files) {
      if (f.week == null || f.week >= week) continue;
      for (const row of f.rows || []) if (isKickerOrDef(posOf(row))) stale.set(posOf(row), f.week);
    }
  }

  const byKey = new Map();
  for (const f of files) {
    for (const row of f.rows || []) {
      // Files stored before defenses were recognized have no position on those rows.
      const r = inferDefense({ ...row });
      if (isKickerOrDef(r.pos) && f.week != null && f.week < week && mainWeeks.length) continue;
      byKey.set(dedupeKey(r), { ...r, fileId: f.id, fileLabel: f.label });
    }
  }
  const { rows, posCounters } = rankByProjection([...byKey.values()]);
  for (const p of [...stale.keys()]) if (posCounters.has(p)) stale.delete(p); // a current file for it exists too

  return {
    rows,
    week,
    mixedWeeks: weeks.length > 1 ? weeks : null,
    stalePositions: stale.size ? Object.fromEntries([...stale].sort()) : null,
    positions: [...posCounters.keys()].filter(Boolean).sort(),
    countsByPosition: Object.fromEntries(posCounters),
  };
}

// Sort by projection, then assign overall rank plus rank within each position.
// Mutates the rows it is given; callers pass fresh copies.
function rankByProjection(input) {
  const rows = input.sort((a, b) => (b.proj ?? -Infinity) - (a.proj ?? -Infinity));
  const posCounters = new Map();
  rows.forEach((row, i) => {
    row.rank = i + 1;
    const n = (posCounters.get(row.pos) || 0) + 1;
    posCounters.set(row.pos, n);
    row.posRank = n;
  });
  return { rows, posCounters };
}

// TE premium: published weekly rankings never include it, so a TE-premium league
// adds bonus_rec_te for every projected TE reception on our side.
//
// Most files don't carry projected receptions, so when a row has none they are
// estimated from the projection itself. A half-PPR TE catch is worth about 2 points
// (0.5 for the catch, ~1.05 for ~10.5 yards, ~0.4 of touchdown equity), which puts
// receptions at roughly half the projected points. Close enough to rank TEs fairly
// against flex options; an exact receptions column is used whenever a file has one.
export const TE_REC_PER_POINT = 0.5;

// merged: mergeWeeklySet() output. bonus: points per TE reception (0 = no change).
// Returns a new merged set with TE projections raised and every rank recomputed,
// since a boosted TE can overtake a WR or RB for a FLEX spot.
export function applyTePremium(merged, bonus) {
  if (!merged || !(bonus > 0)) return merged;
  const adjusted = merged.rows.map((row) => {
    if (row.pos !== 'TE' || row.proj == null) return { ...row };
    const estimated = row.rec == null;
    const rec = estimated ? row.proj * TE_REC_PER_POINT : row.rec;
    const tePremium = Math.round(rec * bonus * 10) / 10;
    return {
      ...row,
      projBase: row.proj,
      proj: Math.round((row.proj + tePremium) * 10) / 10,
      tePremium,
      tePremiumEstimated: estimated,
    };
  });
  const { rows } = rankByProjection(adjusted);
  return { ...merged, rows, tePremium: bonus };
}

// Latest upload time across a set's files — drives staleness display and cache keys.
export function weeklySetUpdatedAt(set) {
  return (set?.files || []).reduce((max, f) => Math.max(max, f.uploadedAt || 0), 0);
}
