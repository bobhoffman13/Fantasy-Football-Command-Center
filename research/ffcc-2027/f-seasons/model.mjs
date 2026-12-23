// Turns the lab's parameter files into the tables the simulator needs. Plain ES module, no file access (Node helper: params.mjs).
// Every number is read from the current files at run time. What nobody measured sits in ASSUMED, with the range used in the sensitivity study.
import { startingSlots, activeRosterLimit, tePremiumOf, PRESETS } from '../shared/js/league.mjs';

export const POS = ['QB', 'RB', 'WR', 'TE'];
export const ASSUMED = {
  carry: { value: 0.6, range: [0.4, 0.8], what: 'share of a season\'s surprise that still counts a year later' },
  youngVol: { value: [1.6, 1.35, 1.15], range: [0.85, 1.15], what: 'extra uncertainty in NFL years 1, 2, 3 (range = factor on it)' },
  rookieGrowth: { value: 0.89, range: [0.81, 1.02], what: 'extra growth between first and second season; set so that rookies gain 1.11 times as much as veterans of the same price, C\'s forecast for 2027 (range = its 95% interval 0.76 to 1.61)' },
  rookieRole: { value: [0.88, 0.9, 0.9, 1.0], range: null, what: 'share of his ability a rookie shows in year 1' },
  discount: { value: 0.6, range: [0.5, 0.8], what: 'what the market pays for a point next year instead of this year; set so that older players of equal price give about 15 points more now and younger ones hold 0.28 of the price more after a year (real: 12 [6, 17] and 0.32 [0.26, 0.38])' },
  positionTilt: { value: [1.32, 0.97, 1.05, 0.88], range: null, what: 'exponent on the worth of a position; set so that the top 12, 24, 50 and 100 hold the real number of QB, RB, WR and TE' },
  roleShift: { value: 0.15, range: null, what: 'change of role in mid season (log scale)' },
  matchup: { value: 1.2, range: null, what: 'week-to-week change of the projection, points' },
  lineupError: { value: 1.3, range: null, what: 'spread of a manager\'s own projection error, points' },
  friction: { value: 0.1, range: [0, 0.25], what: 'extra price our team pays in every trade it starts (real youth buyers paid 15%, -5 to 30)' },
  block: { value: 0.4, range: [0.2, 0.8], what: 'share of a rival\'s players and picks he is willing to discuss in one trading window' },
  naturalTrades: { value: [14, 7], range: [0.3, 1.7], what: 'trade attempts between rivals per league: off-season, season (calibrated to real trade counts; range = factor)' },
  stance: { value: 0.7, range: [0, 1.5], what: 'how differently rivals who go for it and rivals who rebuild price a point now (0 = everybody neutral)' },
  skill: { value: 3, range: [0, 4], what: 'spread between managers in points a week from line-ups and waivers that lasts for years' },
  taste: { value: 0.18, range: null, what: 'spread of one manager\'s own valuation (log scale)' },
  draftNoise: { value: 0.18, range: null, what: 'spread of rookie boards (log scale)' },
  nextYearRatio: { value: null, range: [0.46, 0.85], what: 'price of next year\'s first over this year\'s; null = the measured 0.54' },
  ageShift: { value: 0, range: [-1, 1], what: 'ageing curves moved inside their own 95% intervals (-1 = low end, 1 = high end)' },
  classScale: { value: 1, range: [0.5, 1.5], what: 'factor on the spread of rookie class strength' },
  startupSpread: { value: 0.1, range: null, what: 'spread of valuations in the start-up draft' },
  farPick: { value: 0.85, range: null, what: 'price of a pick two years out over one year out: nobody has measured it' },
  popBurn: { value: 9, range: null, what: 'years the player pool runs before the first league' },
};
const flat = (over) => Object.fromEntries(Object.entries(ASSUMED).map(([k, v]) => [k, over[k] ?? v.value]));
export const cdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = Math.exp(-z * z / 2) / 2.50662827463 * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z > 0 ? 1 - p : p; };
const excess = (m, bar, sd) => { const z = (m - bar) / sd; return (m - bar) * cdf(z) + sd * Math.exp(-z * z / 2) / 2.50662827463; };
const byAge = (o, ci = null, shift = 0) => { const k = Object.keys(o).filter((a) => o[a] != null).map(Number).sort((a, b) => a - b), out = new Float64Array(50); for (let a = 0; a < 50; a++) { const c = Math.max(k[0], Math.min(k[k.length - 1], a)); let v = o[c]; if (ci && shift && ci[c]) v += shift > 0 ? shift * (ci[c][1] - v) : -shift * (ci[c][0] - v); out[a] = v; } return out; };

/** raw = { base, aging, weekly, picks, horizon, replacement, season, market, pickPrices }; over = changed assumptions; league = Sleeper-shaped. */
export function buildModel(raw, over = {}, league = PRESETS.dynastySfTep) {
  const A = flat(over), M = { ...A, youngVol: [...A.youngVol, 1], league, assumed: A }, tep = tePremiumOf(league), slots = startingSlots(league), count = (s) => slots.filter((x) => x === s).length;
  if (slots.some((s) => !['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'].includes(s))) throw new Error('This simulator knows QB, RB, WR, TE, FLEX and SUPER_FLEX slots only');
  M.S = { QB: count('QB'), RB: count('RB'), WR: count('WR'), TE: count('TE'), FLEX: count('FLEX'), SF: count('SUPER_FLEX') }; M.nTeams = league.total_rosters; M.active = activeRosterLimit(league); M.taxi = league.settings.taxi_slots || 0;
  M.playoffTeams = league.settings.playoff_teams; const sf = M.S.SF > 0, fmt = sf ? 'superflex' : 'oneQb';
  M.scale = POS.map((q) => (q === 'TE' ? 1 + tep * raw.base.pos.TE.recPerPoint : 1)); // league points over half-PPR points
  M.pool = [50, 105, 145, 60]; M.classSize = 72; M.ageMean = [27.5, 24.6, 25.4, 26]; M.ageSd = [4.3, 2.2, 2.8, 2.9]; M.ageLast = [39, 32, 34, 35];
  M.curve = POS.map((q, i) => { const c = raw.base.pos[q].ppgByPreseasonRank, out = new Float64Array(400); for (let k = 0; k < 400; k++) out[k] = M.scale[i] * (k < c.length ? c[k] - k * 1e-4 : c[c.length - 1] * Math.exp(-0.03 * (k - c.length + 1))); return out; });
  M.ref = M.curve.map((c) => c[11]);
  M.wkA = POS.map((q, i) => raw.weekly.pos[q].sd.intercept * M.scale[i]); M.wkB = POS.map((q) => raw.weekly.pos[q].sd.slope);
  const wv = POS.map((_, i) => (M.wkA[i] + M.wkB[i] * M.ref[i]) ** 2);
  M.sdTrue = POS.map((q, i) => Math.sqrt(Math.max(1, (raw.base.pos[q].seasonPpgSd * M.scale[i]) ** 2 - wv[i] / 13))); // season error without the luck of 13 games
  M.k = POS.map((_, i) => 0.8 * wv[i] / M.sdTrue[i] ** 2);
  M.news = POS.map((q, i) => { const h = raw.horizon.simulator[q], inc = h[2].residualSdPpg ** 2 - h[1].residualSdPpg ** 2, k = A.carry * 12 / (12 + M.k[i]); return M.scale[i] * Math.sqrt(Math.max(0.1, inc - (k * raw.base.pos[q].seasonPpgSd) ** 2)); });
  M.growth = POS.map((q) => byAge(raw.aging.pos[q].production, raw.aging.pos[q].ci95?.production, A.ageShift)); M.plays = POS.map((q) => byAge(raw.aging.pos[q].plays)); M.keep = POS.map((q) => byAge(raw.aging.pos[q].valueRetentionMean));
  M.oldFrom = POS.map((q) => raw.season.value_change.age_groups[q].old_from); M.youngBelow = POS.map((q) => raw.season.value_change.age_groups[q].young_below);
  const av = POS.map((q) => { const g = raw.base.pos[q].gamesPlayedRate; return [g.top12, g['13to36'], g.rest ?? g['13to36']]; }); M.avail = (q, rk) => av[q][rk <= 12 ? 0 : rk <= 36 ? 1 : 2];
  // normal and standardised point quantiles on 16,384 equal steps
  const n = 16384, GT = M.GT = new Float32Array(n); { let a = -5; for (let i = 0; i < n; i++) { const p = (i + 0.5) / n; let lo = a, hi = 5; for (let j = 0; j < 30; j++) { const m = (lo + hi) / 2; if (cdf(m) < p) lo = m; else hi = m; } GT[i] = lo; a = lo; } }
  M.ZQ = POS.map((q) => { const s = raw.weekly.pos[q].shape, L = [0.0005, ...s.zLevels, 0.9995], z0 = s.zQuantiles, Z = [z0[0] - 0.6, ...z0, z0[z0.length - 1] + 1.6], out = new Float32Array(n); let j = 0, m = 0, v = 0; for (let i = 0; i < n; i++) { const p = Math.min(0.9995, Math.max(0.0005, (i + 0.5) / n)); while (j < L.length - 2 && p > L[j + 1]) j++; out[i] = Z[j] + (Z[j + 1] - Z[j]) * (p - L[j]) / (L[j + 1] - L[j]); m += out[i]; } m /= n; for (let i = 0; i < n; i++) { out[i] -= m; v += out[i] ** 2; } v = Math.sqrt(v / n); for (let i = 0; i < n; i++) out[i] /= v; return out; });
  const CI = new Int16Array(4096); for (let i = 0; i < 4096; i++) CI[i] = Math.min(n - 1, Math.floor(cdf((i + 0.5) / 4096 * 10 - 5) * n)); M.cdfIndex = (z) => CI[z <= -5 ? 0 : z >= 4.99 ? 4095 : ((z + 5) * 409.6) | 0];
  const c = raw.weekly.correlations.use.sameTeam; M.qbLink = [c['QB-WR1'], c['QB-WR2'], c['QB-WR3'], c['QB-TE1'], c['QB-RB1']]; M.qbOwn = Math.sqrt(1 - M.qbLink.reduce((s, x) => s + x * x, 0));

  // what the market pays: discounted expected points above replacement, turned into a rank, turned into a price on the curve real trades follow (R1)
  const rep = raw.replacement.formats[sf ? (tep ? 'sf12_tep' : 'sf12') : (tep ? 'oneqb12_tep' : 'oneqb12')], bar = M.replacement = POS.map((q) => rep[q].replacementPpg), H = 9, G = 281, step = 0.1;
  const V = [0, 1, 2].map((ph) => POS.map((_, q) => { const t = new Float64Array(50 * G), inc = M.news[q] ** 2 + (0.4 * M.sdTrue[q]) ** 2; for (let a = 19; a < 50; a++) for (let j = 0; j < G; j++) { const m = Math.max(0.05, j * step); let live = 1, mult = 1, s = 0; for (let h = 0; h < H; h++) { const x = m * mult * (ph === 2 && h === 0 ? A.rookieRole[q] : 1), sd = Math.sqrt((M.sdTrue[q] ** 2 + h * inc) * Math.max(x, 2) / M.ref[q]); s += (h === 0 && ph === 1 ? 6 / 17 : 1) * A.discount ** h * live * excess(x, bar[q], sd); const g = Math.min(49, a + h); live *= M.plays[q][g]; mult *= M.growth[q][g]; } t[a * G + j] = s + 1e-3 * m; } return t; }));
  M.worth = (q, age, exp, m, phase) => { const t = V[phase ? 1 : exp === 0 ? 2 : 0][q], a = age < 19 ? 19 : age > 49 ? 49 : age, x = Math.min(G - 1.001, Math.max(0, m / step)), i = x | 0, w = x - i; const v = t[a * G + i] * (1 - w) + t[a * G + i + 1] * w; return A.positionTilt[q] === 1 ? v : M.w0 * (v / M.w0) ** A.positionTilt[q]; };
  { const all = []; for (let q = 0; q < 4; q++) for (let k = 0; k < M.pool[q]; k++) all.push(V[0][q][Math.round(M.ageMean[q]) * G + Math.min(G - 1, Math.round(M.curve[q][k] / step))]); all.sort((x, y) => y - x); M.w0 = all[110]; }
  M.talentFor = (v, q, a) => { const t = V[2][q]; v = M.w0 * (v / M.w0) ** (1 / A.positionTilt[q]); let lo = 0, hi = G - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[a * G + m] < v) lo = m; else hi = m; } const x = t[a * G + lo], y = t[a * G + hi]; return Math.max(0.3, step * (lo + (y > x ? Math.max(0, Math.min(1, (v - x) / (y - x))) : 0))); };
  const pc = raw.market.priceCurve, ex = pc.a[fmt], C = pc.c; M.priceOfRank = (r) => 10000 * ((r + C) / (C + 1)) ** -ex; M.rankOfPrice = (p) => (C + 1) * (p / 10000) ** (-1 / ex) - C; M.consensusOfRank = (r) => 10376 * Math.exp(-0.02343 * r);
  // picks: prices of real trades (R1)
  const pp = raw.pickPrices[fmt], known = pp.knownSlot.map((s) => s.afterNflDraft), nT = M.nTeams; M.slotPrice = Float64Array.from(known, (s) => s.marketPrice); M.rookieRank = Array.from({ length: M.classSize }, (_, k) => (k < known.length ? known[k].rank : known[known.length - 1].rank + 6 * (k - known.length + 1)));
  const at = (rd, w) => pp.nextYear[rd].find((x) => x.period.startsWith(w)).marketPrice, mult = A.nextYearRatio ? A.nextYearRatio / pp.nextYearOverThisYear[1].marketPrice : 1; M.measuredRatio = pp.nextYearOverThisYear[1].marketPrice;
  M.nextPick = [[1, 2, 3, 4].map((rd) => mult * at(rd, '10 April')), [1, 2, 3, 4].map((rd) => mult * at(rd, '10 October'))]; const oo = raw.pickPrices.originalOwner; M.ownerFactor = [oo.marchToAugust.factor, oo.duringTheSeason.factor];
  /** ahead 0 = this year's draft with its known slot (0-based), else original owner's strength rank 0 (best) to nTeams-1. */
  M.pickPrice = (phase, ahead, rd, x) => (ahead === 0 ? M.slotPrice[Math.min(M.slotPrice.length - 1, rd * nT + x)] : M.nextPick[phase][rd] * (rd === 0 ? M.ownerFactor[phase] ** (0.5 - x / (nT - 1)) : 1) * A.farPick ** (ahead - 1));
  M.faLevel = M.pool.map((n, q) => M.curve[q][Math.round(0.85 * n)]);
  const cs = raw.picks.classStrength[fmt]; M.classSd = [cs['1-12'] * A.classScale, cs['13-24'] * A.classScale]; M.rookiePos = [[0.24, 0.50, 0.90], [0.14, 0.50, 0.90], [0.12, 0.46, 0.86]];
  return M;
}
