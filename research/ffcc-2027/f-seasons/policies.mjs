// The seven strategies. Each one is a way of valuing assets; League.planned() then looks for the best trades at market price plus friction.
// n = most trades in May and at the deadline; pts = market units for one more expected line-up point a week; old, prime, young, pick = factors on
// the market price; elite / low = factor for the top 24 / for everything outside the top 60. k = seasons since the plan started.
const inRace = (L, t) => { let r = 0; for (let o = 0; o < L.T; o++) if (L.wins[o] > L.wins[t]) r++; return r < 6 ? 2 : r < 8 ? 1 : 0; }; // 2 = playoff place, 0 = bottom four
const COMPETE = { n: [4, 2], pts: 1100, old: 1, prime: 1, young: 0.85, pick: 0.7 }, BUY = { n: [0, 1], pts: 700, old: 1, prime: 1, young: 0.95, pick: 0.9 }, SELL = { n: [0, 1], pts: 100, old: 0.8, prime: 1, young: 1.1, pick: 1.1 };
const BAL = { n: [2, 0], pts: 250, old: 0.9, prime: 1, young: 1.05, pick: 1.05 }, RETOOL = { n: [4, 0], pts: 350, old: 0.7, prime: 1, young: 1.15, pick: 0.95 }, TEAR = { n: [6, 3], pts: 30, old: 0.6, prime: 0.85, young: 1.15, pick: 1.25 }, PICKS = { n: [5, 2], pts: 30, old: 0.7, prime: 0.9, young: 1, pick: 1.5 }, ELITE = { n: [3, 1], pts: 300, old: 1, prime: 1, young: 1, pick: 0.9, elite: 1.35, low: 0.8, three: true };
const compete = (L, t, phase) => (phase && inRace(L, t) === 0 ? null : COMPETE), balanced = (L, t, phase) => (phase === 0 ? BAL : [SELL, null, BUY][inRace(L, t)]);
export const make = (start) => ({
  hold: { plan: () => null },
  balanced: { plan: (L, t, y, ph) => balanced(L, t, ph) },
  compete: { plan: (L, t, y, ph) => compete(L, t, ph) },
  retool: { plan: (L, t, y, ph) => (ph === 0 ? RETOOL : inRace(L, t) === 0 ? SELL : null) },
  rebuild: { plan: (L, t, y, ph) => (y - start < 2 ? TEAR : compete(L, t, ph)) },
  picks: { plan: (L, t, y, ph) => (y - start < 3 ? PICKS : balanced(L, t, ph)) },
  consolidate: { plan: () => ELITE },
  // variants of the two patient plans, only for rebuild_ends.mjs
  rebuild1: { plan: (L, t, y, ph) => (y - start < 1 ? TEAR : compete(L, t, ph)) },
  rebuild3: { plan: (L, t, y, ph) => (y - start < 3 ? TEAR : compete(L, t, ph)) },
  rebuildHold: { plan: (L, t, y) => (y - start < 2 ? TEAR : null) },
  rebuildNoEnd: { plan: () => TEAR },
  picksHold: { plan: (L, t, y) => (y - start < 3 ? PICKS : null) },
});
export const NAMES = ['hold', 'balanced', 'compete', 'retool', 'rebuild', 'picks', 'consolidate'];
