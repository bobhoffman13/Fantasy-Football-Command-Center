// EXPERIMENTAL, not released: ranking movement between dated snapshots.
// Pure functions, no DOM or I/O. A snapshot: { date:'YYYY-MM-DD', format, universeNote?,
// rows:[{ id?, name, pos, team, rank, lifetimeValue }] }.
// Sign convention: a positive change is good (moved up, gained value).

// Every threshold is a guess, on an invented 0-100 value scale. Set them per source before trusting any output.
export const ASSUMPTIONS = {
  // Fixed value bands, not gaps in the data: gap-derived tiers move on every update,
  // so a player could "cross a tier" while nothing about him changed.
  tierFloors: [80, 60, 40, 25], // tier 1 is >= 80 ... tier 5 is below 25
  percentFloor: 5,        // no percent change from an old value below this
  listSizeJump: 0.15,     // list grew or shrank by this share (and at least listSizeMin rows)
  listSizeMin: 5,
  minOverlap: 0.5,        // fewer common players than this share of the smaller list
  factorMinPlayers: 8,    // common-factor test needs this many valued players
  factorShift: 0.03,      // median after/before this far from 1 ...
  factorTolerance: 0.01,  // ... with values within this of the median ...
  factorShare: 0.6,       // ... for this share of players
  closerShare: 0.25,      // a value gap that shrank by this share is "closer"
  minGap: 3,              // acquisition: a smaller value gap is noise
  minRelativeGap: 0.1,    // ... and so is a gap this small next to the dropped player's value
  ageGap: 4,              // years that count as an age difference
};

const SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv', 'v']);
// Same folding as the full-name key in js/lib/match.js (not exported there).
export const nameKey = (name) => String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9\s]/g, ' ')
  .split(/\s+/).filter((t) => t && !SUFFIXES.has(t)).join('');
const posKey = (pos) => String(pos || '').toUpperCase().replace(/[^A-Z]/g, '');
const fullKey = (r) => `${nameKey(r.name)}|${posKey(r.pos)}`;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const round = (v) => Math.round(v * 100) / 100;

export function tierOf(value) {
  if (!isNum(value)) return null;
  const i = ASSUMPTIONS.tierFloors.findIndex((floor) => value >= floor);
  return i === -1 ? ASSUMPTIONS.tierFloors.length + 1 : i + 1;
}

const groupBy = (rows, keyOf) => {
  const map = new Map();
  for (const r of rows) {
    const k = keyOf(r);
    if (map.has(k)) map.get(k).push(r);
    else map.set(k, [r]);
  }
  return map;
};

// Id first, then name + position (team breaks a tie between namesakes). Never guesses.
function matchRows(before, after) {
  const pairs = [];
  const ambiguous = [];
  const used = new Set();
  const byId = (rows) => groupBy(rows.filter((r) => r.id), (r) => String(r.id));
  const oldIds = byId(before);
  for (const [id, news] of byId(after)) {
    const olds = oldIds.get(id);
    if (!olds) continue;
    if (olds.length === 1 && news.length === 1) pairs.push([olds[0], news[0]]);
    else ambiguous.push(...news);
    for (const r of [...olds, ...news]) used.add(r);
  }
  const oldNames = groupBy(before.filter((r) => !used.has(r)), fullKey);
  const newNames = groupBy(after.filter((r) => !used.has(r)), fullKey);
  const compatible = (a, b) => !(a.id && b.id && String(a.id) !== String(b.id));
  for (const [key, news] of newNames) {
    const olds = oldNames.get(key);
    if (!olds) continue;
    const single = olds.length === 1 && news.length === 1;
    for (const n of news) {
      const fits = olds.filter((o) => compatible(o, n) && (single || (n.team && o.team === n.team)));
      const rivals = news.filter((x) => x.team === n.team);
      if (fits.length === 1 && (single || rivals.length === 1)) {
        pairs.push([fits[0], n]);
        used.add(fits[0]).add(n);
      } else if (olds.some((o) => compatible(o, n))) {
        ambiguous.push(n);
        used.add(n);
        for (const o of olds) if (compatible(o, n)) used.add(o);
      }
    }
  }
  return {
    pairs,
    ambiguous,
    added: after.filter((r) => !used.has(r)),
    left: before.filter((r) => !used.has(r)),
  };
}

// Competition ranking (ties share a place) of the given rows by their published rank.
function places(rows) {
  const sorted = [...rows].sort((a, b) => a.rank - b.rank);
  const out = new Map();
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    out.set(r, prev && prev.rank === r.rank ? out.get(prev) : i + 1);
  });
  return out;
}
function positionPlaces(rows) {
  const out = new Map();
  for (const group of groupBy(rows, (r) => posKey(r.pos)).values()) {
    for (const [r, p] of places(group)) out.set(r, p);
  }
  return out;
}

function reliability(before, after, pairs) {
  const A = ASSUMPTIONS;
  const why = [];
  const a = before.rows.length;
  const b = after.rows.length;
  if (Math.abs(b - a) >= A.listSizeMin && Math.abs(b - a) / a > A.listSizeJump) {
    why.push(`The list size jumped from ${a} to ${b} players.`);
  }
  if (pairs.length < Math.min(a, b) * A.minOverlap) why.push('Too few players appear in both lists.');
  if ((before.universeNote || '') !== (after.universeNote || '')) why.push('The source describes a different ranking universe.');
  const ratios = pairs
    .filter(([o, n]) => isNum(o.lifetimeValue) && isNum(n.lifetimeValue) && o.lifetimeValue >= A.percentFloor)
    .map(([o, n]) => n.lifetimeValue / o.lifetimeValue)
    .sort((x, y) => x - y);
  if (ratios.length >= A.factorMinPlayers) {
    const mid = ratios[Math.floor(ratios.length / 2)];
    const near = ratios.filter((r) => Math.abs(r - mid) <= A.factorTolerance).length;
    if (Math.abs(mid - 1) > A.factorShift && near / ratios.length >= A.factorShare) {
      why.push(`Most values moved by the same factor (about ${round(mid)}x): likely a methodology change.`);
    }
  }
  return why;
}

export function compare(before, after) {
  if (!before?.rows?.length || !after?.rows?.length) return { comparable: false, why: 'A snapshot is empty.' };
  if (!before.format || before.format !== after.format) {
    return { comparable: false, why: `Scoring formats differ or are missing: ${before.format || 'none'} and ${after.format || 'none'}.` };
  }
  const { pairs, ambiguous, added, left } = matchRows(before.rows, after.rows);
  // Adjusted ranks use only players on both lists, so rookies and list size do not count.
  const oldCommon = pairs.map(([o]) => o);
  const newCommon = pairs.map(([, n]) => n);
  const adjOld = places(oldCommon);
  const adjNew = places(newCommon);
  const posOld = positionPlaces(oldCommon);
  const posNew = positionPlaces(newCommon);
  const posPublished = positionPlaces(after.rows);

  const moves = [];
  const corrections = [];
  for (const [o, n] of pairs) {
    const from = isNum(o.lifetimeValue) ? o.lifetimeValue : null;
    const to = isNum(n.lifetimeValue) ? n.lifetimeValue : null;
    const valueChange = from === null || to === null ? null : round(to - from);
    const rankChange = o.rank - n.rank;
    let label = 'unknown';
    if (valueChange > 0) label = 'rose';
    else if (valueChange < 0) label = 'fell';
    else if (valueChange === 0) label = rankChange || adjOld.get(o) !== adjNew.get(n) ? 'moved by others' : 'unchanged';
    const corrected = o.id && n.id && String(o.id) === String(n.id) && fullKey(o) !== fullKey(n);
    const fromTier = tierOf(from);
    const toTier = tierOf(to);
    const move = {
      id: n.id ?? o.id ?? null,
      name: n.name,
      pos: n.pos,
      team: n.team,
      label,
      rankBefore: o.rank,
      rankAfter: n.rank,
      rankChange,
      adjustedRankChange: adjOld.get(o) - adjNew.get(n),
      // A changed position has no comparable position rank.
      posRankChange: posKey(o.pos) === posKey(n.pos) ? posOld.get(o) - posNew.get(n) : null,
      posRank: posPublished.get(n),
      valueBefore: from,
      valueAfter: to,
      valueChange,
      percentChange: valueChange === null || from < ASSUMPTIONS.percentFloor ? null : round((valueChange / from) * 100),
      tier: fromTier && toTier && fromTier !== toTier ? { from: fromTier, to: toTier, direction: toTier < fromTier ? 'up' : 'down' } : null,
    };
    if (corrected) corrections.push({ ...move, was: { name: o.name, pos: o.pos } });
    else moves.push(move);
  }
  const why = reliability(before, after, pairs);
  return {
    comparable: true,
    reliable: why.length === 0,
    why,
    from: before.date,
    to: after.date,
    moves,
    corrections,
    added,
    left,
    ambiguous,
  };
}

// Date-only arithmetic in UTC, so daylight saving and the device timezone cannot shift a day.
function dayNumber(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  if (!m) return null;
  const t = Date.UTC(+m[1], m[2] - 1, +m[3]);
  return new Date(t).toISOString().slice(0, 10) === date ? t / 86400000 : null;
}
const dated = (snapshots) => (snapshots || [])
  .filter((s) => dayNumber(s.date) !== null)
  .sort((a, b) => dayNumber(a.date) - dayNumber(b.date));

export function sinceLast(snapshots) {
  const list = dated(snapshots);
  if (list.length < 2) return { result: null, why: 'There is no earlier snapshot.' };
  return { result: compare(list.at(-2), list.at(-1)), why: null };
}

// Against the newest snapshot on or before (latest - days). No interpolation.
export function trend(snapshots, days) {
  const list = dated(snapshots);
  if (!list.length) return { result: null, why: 'There are no dated snapshots.' };
  const latest = list.at(-1);
  const target = dayNumber(latest.date) - days;
  const base = list.findLast((s) => s !== latest && s.format === latest.format && dayNumber(s.date) <= target);
  if (!base) return { result: null, why: `No snapshot in this format is at least ${days} days old.` };
  return { result: compare(base, latest), spanDays: dayNumber(latest.date) - dayNumber(base.date), why: null };
}

const byValue = (sign) => (a, b) => sign * (b.valueChange - a.valueChange) || a.name.localeCompare(b.name);
// Ordered by value change, not rank change. An unreliable comparison has no risers or fallers.
export const risers = (c, limit = Infinity) => (c?.reliable ? c.moves.filter((m) => m.label === 'rose').sort(byValue(1)).slice(0, limit) : []);
export const fallers = (c, limit = Infinity) => (c?.reliable ? c.moves.filter((m) => m.label === 'fell').sort(byValue(-1)).slice(0, limit) : []);

// A ref is { id?, name, pos }. Ids decide when both sides have one.
export const sameRef = (player, ref) => (player.id && ref.id
  ? String(player.id) === String(ref.id)
  : fullKey(player) === fullKey(ref));
export const forRoster = (moves, roster) => moves.filter((m) => roster.some((r) => sameRef(m, r)));
export const forTargets = forRoster;
export const forFreeAgents = (moves, rosteredAnywhere) => moves.filter((m) => !rosteredAnywhere.some((r) => sameRef(m, r)));

// previous = { add: ref, drop: ref }: does the earlier add/drop advice still stand?
export function reconsider(previous, before, after) {
  const c = compare(before, after);
  const unknown = (reason) => ({ status: 'unknown', reason });
  if (!c.comparable) return unknown(c.why);
  if (!c.reliable) return unknown(`The lists cannot be compared reliably. ${c.why[0]}`);
  const all = [...c.moves, ...c.corrections];
  const add = all.find((m) => sameRef(m, previous.add));
  const drop = all.find((m) => sameRef(m, previous.drop));
  if (!add || !drop) return unknown(`${(add ? previous.drop : previous.add).name} is not clearly on both lists.`);
  if ([add, drop].some((m) => m.valueBefore === null || m.valueAfter === null)) return unknown('A value is missing.');
  const was = round(add.valueBefore - drop.valueBefore);
  const now = round(add.valueAfter - drop.valueAfter);
  const done = (status, reason) => ({ status, reason, gapBefore: was, gapAfter: now });
  if (was <= 0) return done('unknown', `The earlier values did not put ${add.name} ahead of ${drop.name}.`);
  if (now < 0) return done('reversed', `${drop.name} is now worth ${-now} more than ${add.name}.`);
  if (now === 0 || (was - now) / was >= ASSUMPTIONS.closerShare) {
    return done('closer than before', `The value lead of ${add.name} over ${drop.name} shrank from ${was} to ${now}.`);
  }
  return done('still holds', `${add.name} still leads ${drop.name} by ${now} in value (was ${was}).`);
}

// context: { starters:{QB:1,...}, roster:[{pos}], superflex?, tePremium?, claimCost?: string | false }
// add/drop: rows that may also carry age. A higher rank alone decides nothing.
export function acquisitionNote(add, drop, context = {}) {
  const A = ASSUMPTIONS;
  const reasons = [];
  const unknown = ['Player outlook (injury, role, usage) is not in the rankings.'];
  if (isNum(add.rank) && isNum(drop.rank)) reasons.push(`Rank gap: ${drop.rank - add.rank} places (shown only, not used to decide).`);
  if (!isNum(add.lifetimeValue) || !isNum(drop.lifetimeValue)) {
    unknown.push('A value is missing, so the two cannot be weighed.');
    return { lean: 'too close', reasons, unknown };
  }
  const gap = round(add.lifetimeValue - drop.lifetimeValue);
  const real = Math.abs(gap) >= A.minGap && Math.abs(gap) >= A.minRelativeGap * Math.abs(drop.lifetimeValue);
  reasons.push(`Value gap: ${gap > 0 ? '+' : ''}${gap} (${real ? 'meaningful' : 'small, could be noise'}).`);
  let score = real ? 1.5 * Math.sign(gap) : 0;

  let breaksLineup = false;
  if (context.starters && context.roster) {
    const count = (pos) => context.roster.filter((p) => posKey(p.pos) === pos).length;
    // Superflex makes a second quarterback a need for depth. It does not change values.
    const needed = (pos) => (context.starters[pos] || 0) + (pos === 'QB' && context.superflex ? 1 : 0);
    const inPos = posKey(add.pos);
    const outPos = posKey(drop.pos);
    if (inPos !== outPos) {
      if (count(inPos) < needed(inPos)) { score += 1; reasons.push(`You are short at ${inPos}.`); }
      else if (count(inPos) > needed(inPos) + 2) { score -= 0.5; reasons.push(`You already have plenty of ${inPos}.`); }
      if (count(outPos) - 1 < needed(outPos)) { breaksLineup = true; reasons.push(`Dropping him leaves too few ${outPos} for your lineup.`); }
    }
  } else unknown.push('Your roster or starting slots were not given.');

  if (isNum(add.age) && isNum(drop.age)) {
    if (add.age - drop.age >= A.ageGap) { score -= 1; reasons.push(`He is ${add.age - drop.age} years older.`); }
    else if (drop.age - add.age >= A.ageGap) { score += 0.5; reasons.push(`He is ${drop.age - add.age} years younger.`); }
  } else unknown.push('Age is missing.');

  if (context.claimCost) { score -= 0.5; reasons.push(`Opportunity cost: ${context.claimCost}.`); }
  else if (context.claimCost === undefined) unknown.push('Waiver cost and other players you could add instead.');
  if (context.superflex || context.tePremium) {
    reasons.push('Superflex and TE premium are taken as already in the values, so they are not added again.');
  }

  // Need and age can cancel an add, never create one out of a gap that may be noise.
  let lean = score >= 1 && real && gap > 0 ? 'add' : score <= -1 ? 'hold' : 'too close';
  if (breaksLineup) lean = 'hold';
  return { lean, reasons, unknown };
}
