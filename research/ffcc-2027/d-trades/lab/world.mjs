// SYNTHETIC worlds with a hidden truth, noise sizes taken from REAL data (results/real_noise.json).
//
//   consensus  what everybody sees: projection `ppg`, market price today, expected price in 12 months
//   truth      season points per game (fixtures' hidden truth) and the price 12 months later = expected price x a surprise drawn
//              from the REAL spread of 12-month price changes at that price rank (two equal prices end up a factor 2 apart)
//   own list   one manager's opinion: consensus x a deviation as large as ONE real expert's distance from the consensus
//   signal     how much of an own-list deviation is real information: 0 = pure noise, 1 = fully right. Nobody has measured the
//              owner's signal, so experiments run over a range.
import { readFileSync } from 'node:fs';
import { makeLeague, makeUniverse } from '../../shared/js/fixtures.mjs';
import { leaguePpg, isSuperflex } from '../../shared/js/league.mjs';
import { rng, hashSeed, normal } from '../../shared/js/prng.mjs';
import { aging, picks } from '../../b-valuation/params.mjs';
import { createBook } from '../adapter.mjs';
import { createFinder } from '../search.mjs';

export const REAL = JSON.parse(readFileSync(new URL('../results/real_noise.json', import.meta.url)));
const bucketOf = (rank, table) => table.find((b) => rank <= b.rank[1]) ?? table.at(-1);

// League with prices that fit its type. The fixtures price every player as a dynasty asset; in redraft the price is this season only.
export function leagueFor(key, seed, universe = null) {
  const L = makeLeague(key, { seed, universe: universe ?? makeUniverse({ seed }) });
  if (L.league.type === 'dynasty') return L;
  const r = rng(hashSeed('redraft-price', seed)), sf = isSuperflex(L.league), n = L.teams.length, need = { QB: sf ? 1.9 * n : 1.05 * n, RB: 2.5 * n, WR: 2.6 * n, TE: 1.1 * n };
  const skill = L.universe.players.filter((p) => need[p.pos]), pts = (p) => leaguePpg(p, L.league), bar = {};
  for (const pos of Object.keys(need)) bar[pos] = skill.filter((p) => p.pos === pos).map(pts).sort((a, b) => b - a)[Math.floor(need[pos])];
  const order = skill.map((p) => [p, (Math.max(0, pts(p) - bar[p.pos] + 2) + 0.02 * pts(p)) * Math.exp(0.1 * normal(r))]).sort((a, b) => b[1] - a[1]);
  const players = L.universe.players.map((p) => ({ ...p, market: { oneQb: 0, superflex: 0 } })), byId = new Map(players.map((p) => [p.id, p]));
  order.forEach(([p], i) => { const v = Math.round(10376 * Math.exp(-0.02343 * (i + 1))); byId.get(p.id).market = { oneQb: v, superflex: v }; });
  return { ...L, universe: { ...L.universe, players, byId } };
}

const gauss = (seed, ...k) => normal(rng(hashSeed(seed, ...k)));
function surprise(rank, u) { // REAL quantiles, linear between them, mean 1
  const b = bucketOf(rank, REAL.change12.byPriceRank), q = b.quantilesPct, s = b.surpriseQuantiles; let i = 1; while (i < q.length - 1 && u * 100 > q[i]) i++;
  const w = (u * 100 - q[i - 1]) / (q[i] - q[i - 1]); return s[i - 1] + w * (s[i] - s[i - 1]);
}
const meanSurprise = REAL.change12.byPriceRank.map((b) => { let m = 0; for (let i = 0; i < 2000; i++) m += surprise(b.rank[0], (i + 0.5) / 2000); return m / 2000; });

export function makeWorld({ key = 'dynastySfTep', seed = 1, signal = 0, spread = 1, me = 1, L = leagueFor(key, seed), sims = 200, opts = {} }) {
  const book = createBook(L, { aging, picks, sims, seed, ...opts }), byId = L.universe.byId, ranks = new Map([...book.assets].sort((a, b) => b.price - a.price).map((a, i) => [a.i, i + 1]));
  const exp = REAL.expertSpread, proj = REAL.projectionSpread;
  // One manager's own list. who: any label, so every manager gets his own deviations.
  const opinion = (who) => {
    const dPrice = book.assets.map((a) => spread * bucketOf(ranks.get(a.i), exp).sdLogValue * gauss(seed, 'price', who, a.key)), dPpg = book.assets.map((a) => (a.kind === 'player' && proj[a.pos] ? spread * proj[a.pos].oneExpertSdPpg * gauss(seed, 'ppg', who, a.key) : 0));
    const asView = (trust) => book.view((a) => a.price * Math.exp(trust * dPrice[a.i]), (a) => a.later * Math.exp(trust * dPrice[a.i]), (a) => Math.max(0, a.v + trust * dPpg[a.i]));
    return { dPrice, dPpg, asView };
  };
  const mine = opinion(`owner${me}`);
  // Truth: centred on the consensus plus the informative share of the owner's deviation.
  const truthV = (a) => { const p = byId.get(a.key); if (!p) return 0; const t = Math.max(0.3, p.truth.ppg + signal * mine.dPpg[a.i]); return leaguePpg({ ...p, ppg: t, recPerGame: p.recPerGame * t / Math.max(0.5, p.ppg) }, L.league); };
  const s2 = (a) => (spread * signal * bucketOf(ranks.get(a.i), exp).sdLogValue) ** 2 / 2;
  const truthLater = (a) => { const r = ranks.get(a.i), b = REAL.change12.byPriceRank.indexOf(bucketOf(r, REAL.change12.byPriceRank)), u = rng(hashSeed(seed, 'future', a.key))(); return a.later * surprise(r, u) / meanSurprise[b] * Math.exp(signal * mine.dPrice[a.i] - s2(a)); };
  const truth = book.view((a) => a.price, truthLater, truthV), best = mine.asView(signal);

  const finder = createFinder(book);
  const seenBy = (view) => { // a finder where every team is judged with one view, but cuts are still chosen on the visible numbers
    const f = createFinder({ ...book, viewOf: () => view }); for (const t of book.ids) f.side(t).cutOrder = finder.side(t).cutOrder; return f;
  };
  return { L, book, finder, opinion, mine, truth: seenBy(truth), posterior: seenBy(best), seenBy, me, truthView: truth };
}
