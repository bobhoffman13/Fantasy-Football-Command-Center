// Exact optimal lineup. Starting slots and players form a transversal matroid and each player's
// value does not depend on the slot, so "take players in descending value, keep each one whose
// addition still leaves a legal slot matching" is provably optimal, for ANY mix of flex slots,
// slot order and multi-position players. (A slot-by-slot greedy is not: see a-audit.)
import { SLOT_ELIGIBILITY } from './league.mjs';

const eligible = (slot, p) => {
  const ok = SLOT_ELIGIBILITY[slot] || [slot];
  return p.positions ? p.positions.some((x) => ok.includes(x)) : ok.includes(p.pos);
};

// players: any objects with pos or positions; valueOf(player) -> number (null/NaN = not startable).
// Returns { total, starters: [{slot, player|null}], bench, unfilled }.
export function optimalLineup(players, slots, valueOf = (p) => p.value) {
  const order = players.map((p) => [p, valueOf(p)]).filter(([, v]) => v != null && !Number.isNaN(v)).sort((a, b) => b[1] - a[1]);
  const slotOf = new Array(slots.length).fill(null); // slot index -> [player, value]
  const canPlace = (entry, seen) => {
    for (let i = 0; i < slots.length; i++) {
      if (seen[i] || !eligible(slots[i], entry[0])) continue;
      seen[i] = 1;
      if (!slotOf[i] || canPlace(slotOf[i], seen)) { slotOf[i] = entry; return true; }
    }
    return false;
  };
  let filled = 0;
  for (const entry of order) {
    if (filled === slots.length) break;
    if (canPlace(entry, new Uint8Array(slots.length))) filled++;
  }
  // Display tidy-up: strict slots show the better player when a swap is legal.
  for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
    const a = slotOf[i], b = slotOf[j];
    if (a && b && slots[i].length < slots[j].length && b[1] > a[1] && eligible(slots[i], b[0]) && eligible(slots[j], a[0])) { slotOf[i] = b; slotOf[j] = a; }
  }
  const used = new Set(slotOf.filter(Boolean).map((e) => e[0]));
  return {
    total: slotOf.reduce((s, e) => s + (e ? e[1] : 0), 0),
    starters: slots.map((slot, i) => ({ slot, player: slotOf[i] ? slotOf[i][0] : null })),
    bench: players.filter((p) => !used.has(p)),
    unfilled: slots.filter((_, i) => !slotOf[i]),
  };
}

// Fast total only, for simulation inner loops. pts: Float64Array aligned with players.
export function makeLineupScorer(players, slots) {
  const POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
  const mask = players.map((p) => (p.positions || [p.pos]).reduce((m, x) => m | (1 << POS.indexOf(x)), 0));
  const slotMask = slots.map((s) => (SLOT_ELIGIBILITY[s] || [s]).reduce((m, x) => m | (1 << POS.indexOf(x)), 0));
  const n = players.length, S = slots.length;
  const idx = Array.from({ length: n }, (_, i) => i);
  const at = new Int16Array(S);
  let seen = 0;
  const place = (pi) => {
    for (let s = 0; s < S; s++) {
      if ((seen >> s) & 1 || !(slotMask[s] & mask[pi])) continue;
      seen |= 1 << s;
      if (at[s] < 0 || place(at[s])) { at[s] = pi; return true; }
    }
    return false;
  };
  // rankBy (optional): choose starters by projection, but score them with actual points.
  return (pts, rankBy = pts) => {
    idx.sort((a, b) => rankBy[b] - rankBy[a]);
    at.fill(-1);
    let filled = 0;
    for (let k = 0; k < n && filled < S; k++) { if (!(rankBy[idx[k]] > 0)) break; seen = 0; if (place(idx[k])) filled++; }
    let t = 0;
    for (let s = 0; s < S; s++) if (at[s] >= 0) t += pts[at[s]];
    return t;
  };
}
