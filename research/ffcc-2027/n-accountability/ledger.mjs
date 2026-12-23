// Recommendation ledger: record what was advised, settle it later, and say honestly what the
// record can and cannot prove. Pure functions, no dependencies, works in the browser.
//
// Record: { id, at, league, kind, engine, inputs, options: [{ id, expected, sd }], pick, alt,
//           pWin?, followed: true|false|null, shadow: bool, settled?: { pick, alt } }
//   pick / alt  option ids: what was advised and what it was compared with
//   shadow      true when the engine had an opinion that was never shown (most evidence comes from these)
//   inputs      hash or version of the data used, so a later backtest can replay the decision

export const makeRecord = (r) => {
  for (const k of ['id', 'at', 'league', 'kind', 'engine', 'inputs', 'options', 'pick', 'alt']) if (r[k] == null) throw new Error(`ledger record needs ${k}`);
  const ids = r.options.map((o) => o.id);
  if (!ids.includes(r.pick) || !ids.includes(r.alt) || r.pick === r.alt) throw new Error('pick and alt must be two different options');
  return Object.freeze({ followed: null, shadow: false, pWin: null, settled: null, ...r });
};

// Append-only: settling creates a new record version, the advice itself can never be edited.
export const settle = (rec, outcomes) => {
  if (rec.settled) throw new Error('already settled');
  const p = outcomes[rec.pick], a = outcomes[rec.alt];
  return p == null || a == null ? rec : Object.freeze({ ...rec, settled: { pick: p, alt: a } });
};

const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length;
const cdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const p = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };

// Edge per decision, shrunk toward "no edge". priorSd = how big a real edge could plausibly be
// (0.75 points for start/sit; expert favourites within three spots are worth 0.63, REAL data).
// clusterOf groups decisions that share luck (same week, same player) so evidence is not overcounted.
export function verdict(records, { priorSd = 0.75, defaultSd = 9.85, clusterOf = (r) => r.at.slice(0, 10) } = {}) {
  const s = records.filter((r) => r.settled);
  const edges = s.map((r) => r.settled.pick - r.settled.alt);
  const n = edges.length;
  if (!n) return { n: 0, edge: null, low: null, high: null, pPositive: 0.5, decisionsFor1Point: Math.round((2.8 * defaultSd) ** 2), text: 'Nothing settled yet.' };
  const m = mean(edges), groups = new Map();
  s.forEach((r, i) => { const k = clusterOf(r); groups.set(k, (groups.get(k) || 0) + edges[i] - m); });
  const sd = n > 20 ? Math.sqrt(edges.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1)) : defaultSd;
  const clustered = groups.size > 10 ? Math.sqrt([...groups.values()].reduce((a, x) => a + x * x, 0) * groups.size / (groups.size - 1)) / n : 0;
  const se = Math.max(sd / Math.sqrt(n), clustered);
  const w = priorSd ** 2 / (priorSd ** 2 + se ** 2), edge = w * m, post = Math.sqrt(w) * se;
  const low = edge - 1.2816 * post, high = edge + 1.2816 * post, pPositive = cdf(edge / post);
  const need = Math.round((2.8 * sd) ** 2);
  const wins = edges.filter((x) => x > 0).length;
  const text = low > 0 ? `The advice has helped: about ${edge.toFixed(1)} per decision (80% range ${low.toFixed(1)} to ${high.toFixed(1)}).`
    : high < 0 ? `The advice has hurt: about ${edge.toFixed(1)} per decision (80% range ${low.toFixed(1)} to ${high.toFixed(1)}). Stop using this rule.`
      : `Too early to tell. ${wins} of ${n} calls beat the alternative, but luck explains that. Seeing a 1-point edge takes about ${need.toLocaleString('en-US')} decisions.`;
  return { n, rawEdge: m, edge, low, high, pPositive, decisionsFor1Point: need, wins, text };
}

// Were stated win chances honest? Brier score against always saying 50%, plus reliability bins.
export function calibration(records, bins = [0, 0.4, 0.5, 0.6, 0.7, 1.0001]) {
  const s = records.filter((r) => r.settled && r.pWin != null && r.settled.pick !== r.settled.alt).map((r) => [r.pWin, r.settled.pick > r.settled.alt ? 1 : 0]);
  if (!s.length) return { n: 0, brier: null, skill: null, bins: [] };
  const brier = mean(s.map(([p, y]) => (p - y) ** 2));
  return { n: s.length, brier, skill: 1 - brier / 0.25, bins: bins.slice(0, -1).map((lo, i) => { const g = s.filter(([p]) => p >= lo && p < bins[i + 1]); return g.length ? { from: lo, to: Math.min(1, bins[i + 1]), n: g.length, said: mean(g.map((x) => x[0])), happened: mean(g.map((x) => x[1])) } : null; }).filter(Boolean) };
}
