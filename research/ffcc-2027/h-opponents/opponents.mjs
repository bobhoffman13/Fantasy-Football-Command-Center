// Scouting card per rival from what Sleeper shows publicly. No dependencies, runs in the browser. Read only.
//
// Only habits that passed the test on real leagues are returned (REPORT.md, section 2): how often somebody trades and picks up players, how high his
// winning bids are, and how often he starts somebody who does not play. Every habit is "seen n times, x times the average rival", pulled toward the
// average as far as the evidence is thin, with a range that should hold the truth 8 times in 10. "Not enough evidence" is a normal answer.
// Never returned: favourite partners, favourite positions, a chance that he accepts, anything about offers he turned down (Sleeper does not show them).

export const PARAMS = { // REAL, results/opponent_params.json. k = evidence at which his own record counts half; spread = how much wider than plain luck the range must be
  trades: { k: 2, fade: 0.9, stepDays: 28, spread: 1.26 },
  pickups: { k: 1.5, fade: 0.85, stepDays: 7, spread: 2.12, lastSeason: 0.19 },
  bids: { k: 6, variance: 1.44, spread: 1 },
  neglect: { k: 7.5, variance: 0.089, spread: 1.42 },
};
export const NOT_LEARNABLE = [ // asked for often, tested, not shown
  ['positions bought or sold in trades', 'last year and this year have nothing in common'], ['favourite trade partner', 'no better than counting who trades often'],
  ['pays over or under market in trades', 'about 15 trades needed, an average manager makes 3 to 4 a year'], ['reaches in rookie drafts', 'about 25 picks needed'],
  ['likes picks, youth or bundles', '13 to 21 trades needed'], ['line-up skill', 'does not repeat next year'], ['offers that were turned down', 'Sleeper does not show rejected offers'],
];

const DAY = 864e5, Z80 = 1.2816, POS = ['QB', 'RB', 'WR', 'TE'];
const SLOT = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: POS, REC_FLEX: ['WR', 'TE'], WRRB_FLEX: ['RB', 'WR'] };
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);

// 80% range of a ratio with this mean and variance (gamma shape, Wilson-Hilferty)
function ratioRange(m, variance) {
  if (!(m > 0)) return [0, 0];
  const a = 9 * m * m / variance, q = (z) => m * Math.max(0, 1 - 1 / a + z / Math.sqrt(a)) ** 3;
  return [q(-Z80), q(Z80)];
}

function judge(h) {
  const thin = h.weight < 1 / 3;
  const level = h.low > 1 && h.times >= 1.25 ? 'more' : h.high < 1 && h.times <= 0.8 ? 'less' : thin ? 'not enough evidence' : 'about average';
  return { ...h, level, average: round(h.average), times: round(h.times), low: round(h.low), high: round(h.high), weight: round(h.weight, 2) };
}
// o, e: faded counts of the manager and of the average rival over the same time
function fromCounts(o, e, seen, average, P) {
  const times = (o + P.k) / (e + P.k), [low, high] = ratioRange(times, P.spread * times / (e + P.k));
  return judge({ seen, average, times, low, high, weight: e / (e + P.k) });
}

const people = (r) => new Set([r.owner_id, ...(r.co_owners || [])].filter(Boolean).map(String));
const done = (t) => t && t.status === 'complete';
const unique = (list) => [...new Map((list || []).filter((t) => t && t.transaction_id != null).map((t) => [String(t.transaction_id), t])).values()];

// Since when does this person act for this team? The new manager's card must not carry the old manager's habits.
// Season to season the owner_id tells; inside a season the creator of the team's own moves does.
function tenure(roster, seasons) {
  const me = people(roster), out = [];
  if (!me.size) return { spans: [], changed: false };
  let changed = false;
  for (let s = 0; s < seasons.length; s++) {
    const r = s === 0 ? roster : (seasons[s].rosters || []).find((x) => [...people(x)].some((u) => me.has(u)));
    if (!r) { changed = changed || s === 1; break; }
    const own = seasons[s].tx.filter((t) => (t.type === 'waiver' || t.type === 'free_agent') && t.creator && (t.roster_ids || []).includes(r.roster_id));
    const others = own.filter((t) => !me.has(String(t.creator))).map((t) => t.created), mine = own.filter((t) => me.has(String(t.creator))).map((t) => t.created);
    const last = others.length ? Math.max(...others) : -Infinity, handover = others.length > 0 && !mine.some((c) => c < last); // somebody else before, only he after
    const lastLeg = handover ? Math.max(...own.filter((t) => t.created <= last).map((t) => num(t.leg))) : 0;
    out.push({ season: s, rosterId: r.roster_id, from: handover ? last + 1 : -Infinity, fromLeg: handover ? lastLeg + 1 : 0 });
    if (handover) { changed = true; break; }
  }
  return { spans: out, changed };
}

// Exact best line-up: best value first, keep a player when a legal seating still exists.
function bestLineup(players, slots) {
  const at = new Array(slots.length).fill(null), ok = (s, p) => (SLOT[s] || [s]).includes(p.pos);
  const seat = (p, seen) => slots.some((s, i) => { if (seen[i] || !ok(s, p)) return false; seen[i] = true; if (!at[i] || seat(at[i], seen)) { at[i] = p; return true; } return false; });
  for (const p of [...players].sort((a, b) => b.value - a.value)) if (p.value > 0) seat(p, []);
  return at.filter(Boolean);
}

function rosterFacts(rosters, league, player) {
  const slots = (league.roster_positions || []).filter((s) => !['BN', 'IR', 'TAXI'].includes(s) && (SLOT[s] || POS.includes(s)));
  const T = rosters.map((r) => (r.players || []).map((id) => ({ id, ...(player(String(id)) || {}) })).filter((p) => POS.includes(p.pos) && Number.isFinite(p.value)));
  const L = T.map((t) => bestLineup(t, slots)), n = Object.fromEntries(POS.map((p) => [p, Math.max(1, Math.round(mean(L.map((l) => l.filter((x) => x.pos === p).length))))]));
  const top = (t, p) => t.filter((x) => x.pos === p).sort((a, b) => b.value - a.value), S = {}, last = {};
  for (const p of POS) { S[p] = T.map((t) => top(t, p).slice(0, n[p]).reduce((s, x) => s + x.value, 0)); last[p] = median(T.map((t) => top(t, p)[n[p] - 1]?.value || 0)); }
  const strength = L.map((l) => l.reduce((s, x) => s + x.value, 0)), rank = (a, i) => 1 + a.filter((x) => x > a[i] + 1e-9).length, q = Math.max(2, Math.round(rosters.length / 4));
  return rosters.map((_, i) => ({
    strengthRank: rank(strength, i), starterAge: L[i].some((x) => x.age) ? round(mean(L[i].filter((x) => x.age).map((x) => x.age))) : null,
    needs: POS.map((p) => ({ pos: p, rank: rank(S[p], i), behindMedian: round(median(S[p]) - S[p][i]) })).filter((x) => x.rank > rosters.length - q && x.behindMedian > 0).sort((a, b) => b.behindMedian - a.behindMedian),
    spare: POS.map((p) => ({ pos: p, value: round(top(T[i], p)[n[p]]?.value || 0), aboveMedianStarter: round((top(T[i], p)[n[p]]?.value || 0) - last[p]) })).filter((x) => x.aboveMedianStarter > 0),
  }));
}

/**
 * league, rosters: Sleeper objects of the current season. transactions: all weeks of the season in one list.
 * previous: [{rosters, transactions, seasonStart}] of older seasons, newest first (follow previous_league_id). matchups: [{week, rows}] with Sleeper's `starters`.
 * dynasty: false hides the timeline advice (default: Sleeper's settings.type === 2).
 * didNotPlay(week, playerId): true when he had no snap, null when unknown. player(id): {pos, age, value}, value = projected points per game.
 */
export function scoutLeague({ league, rosters, transactions, previous = [], matchups = [], didNotPlay = null, player = () => null, tradedPicks = [], now = Date.now(), seasonStart = -Infinity, myRosterId = null, dynasty = league.settings?.type === 2 }) {
  const P = PARAMS, N = rosters.length, seasons = [{ rosters, transactions, seasonStart }, ...previous].map((s) => ({ ...s, tx: unique(s.transactions).filter((t) => t.created <= now) }));
  const facts = rosterFacts(rosters, league, player), budget = num(league.settings?.waiver_budget) || 100;
  const pf = rosters.map((r) => num(r.settings?.fpts) + num(r.settings?.fpts_decimal) / 100), games = rosters.map((r) => num(r.settings?.wins) + num(r.settings?.losses) + num(r.settings?.ties));
  const isTrade = (t) => done(t) && t.type === 'trade', isAdd = (t) => done(t) && (t.type === 'waiver' || t.type === 'free_agent') && t.adds, has = (t, id) => (t.roster_ids || []).includes(id);
  const weekOf = (t) => num(t.leg), bidX = (t) => Math.log1p(100 * num(t.settings.waiver_bid) / budget);

  // faded count of one kind of event for team `id` and for the average other team, in one season's list and time span
  const tally = (tx, id, from, Q, use) => {
    let o = 0, e = 0, seen = 0, all = 0;
    for (const t of tx) if (use(t) && t.created >= from) {
      const w = Q.fade ** Math.floor((now - t.created) / (Q.stepDays * DAY)), inIt = (t.roster_ids || []).length;
      if (has(t, id)) { o += w; seen++; e += w * (inIt - 1) / (N - 1); all += (inIt - 1) / (N - 1); } else { e += w * inIt / (N - 1); all += inIt / (N - 1); }
    }
    return { o, e, seen, all };
  };
  const bidWeeks = (id, from) => { const m = new Map(); for (const t of seasons[0].tx) if (done(t) && t.type === 'waiver' && t.settings?.waiver_bid != null && has(t, id) && t.created >= Math.max(from, seasonStart)) m.set(weekOf(t), [...(m.get(weekOf(t)) || []), bidX(t)]); return [...m.values()].map(mean); };
  const neglectWeeks = (id, fromLeg) => (didNotPlay ? matchups : []).filter((m) => m.week >= fromLeg).map((m) => { const st = (m.rows || []).find((x) => x.roster_id === id)?.starters; if (!st) return null; const f = st.map((p) => (p === '0' || p === 0 ? true : didNotPlay(m.week, String(p)))); return f.some((x) => x == null) ? null : +f.some(Boolean); }).filter((x) => x != null); // a week counts only when we know it about every starter

  const cards = rosters.map((r, i) => {
    const { spans, changed } = tenure(r, seasons), card = { rosterId: r.roster_id, ownerId: r.owner_id || null, mine: r.roster_id === myRosterId, changed, ...facts[i] };
    const played = games[i] >= 4, pfRank = 1 + pf.filter((x) => x > pf[i]).length, standing = played ? (pfRank + facts[i].strengthRank) / 2 : facts[i].strengthRank;
    card.timeline = { level: standing <= N / 3 ? 'plays for now' : standing > N * 2 / 3 ? 'plays for later' : 'in between', pointsRank: played ? pfRank : null, extraFirsts: (tradedPicks || []).filter((k) => num(k.round) === 1).reduce((s, k) => s + (k.owner_id === r.roster_id) - (k.roster_id === r.roster_id), 0) };
    // own first-rounders sold and bought back cancel out: a pick that is back home has owner_id === roster_id
    card.habits = {}; card.lostClaims = null;
    if (!spans.length) { card.text = ['Nobody manages this team at the moment.']; return card; }
    const t = spans.map((s) => tally(seasons[s.season].tx, s.rosterId, s.from, P.trades, isTrade)), sum = (a, k) => a.reduce((x, y) => x + y[k], 0);
    card.habits.trades = fromCounts(sum(t, 'o'), sum(t, 'e'), sum(t, 'seen'), sum(t, 'all'), P.trades);
    const a = tally(seasons[0].tx, r.roster_id, Math.max(spans[0].from, seasonStart), P.pickups, isAdd); let { o, e } = a; const old = spans[1];
    if (old && Number.isFinite(seasonStart)) { const b = tally(seasons[old.season].tx, old.rosterId, Math.max(old.from, seasons[old.season].seasonStart ?? -Infinity), { fade: 1, stepDays: 1 }, isAdd), w = P.pickups.lastSeason * P.pickups.fade ** Math.max(0, Math.floor((now - seasonStart) / (7 * DAY))); o += w * b.o; e += w * b.e; }
    card.habits.pickups = fromCounts(o, e, a.seen, a.all, P.pickups);
    const own = bidWeeks(r.roster_id, spans[0].from), rest = rosters.filter((x) => x !== r).flatMap((x) => bidWeeks(x.roster_id, -Infinity));
    if (rest.length >= 10) { const n = own.length, d = n ? n * (mean(own) - mean(rest)) / (n + P.bids.k) : 0, s = Z80 * Math.sqrt(P.bids.spread * P.bids.variance / (n + P.bids.k)); card.habits.bids = judge({ seen: n, average: rest.length / (N - 1), times: Math.exp(d), low: Math.exp(d - s), high: Math.exp(d + s), weight: n / (n + P.bids.k) }); }
    const g = neglectWeeks(r.roster_id, spans[0].fromLeg), G = rosters.filter((x) => x !== r).flatMap((x) => neglectWeeks(x.roster_id, 0)), base = G.length ? mean(G) : 0;
    if (G.length >= 20 && base > 0.01) { const n = g.length, est = ((n ? mean(g) * n : 0) + P.neglect.k * base) / (n + P.neglect.k), [low, high] = ratioRange(est / base, P.neglect.spread * P.neglect.variance / (n + P.neglect.k) / base ** 2); card.habits.neglect = judge({ seen: g.filter(Boolean).length, weeks: n, average: base * n, times: est / base, low, high, weight: n / (n + P.neglect.k) }); }
    const lost = seasons[0].tx.filter((x) => x.type === 'waiver' && x.status === 'failed' && has(x, r.roster_id) && x.created >= spans[0].from && /claimed by another/i.test(x.metadata?.notes || ''));
    card.lostClaims = { n: lost.length, highestBid: lost.length ? Math.max(...lost.map((x) => num(x.settings?.waiver_bid))) : null };
    card.text = sentences(card, N, dynasty); return card;
  });
  const rivals = cards.filter((c) => !c.mine && c.habits.trades), left = rosters.filter((r) => r.roster_id !== myRosterId).map((r) => Math.max(0, 1 - num(r.settings?.waiver_budget_used) / budget)), bids = rosters.flatMap((r) => bidWeeks(r.roster_id, -Infinity));
  return { asOf: now, cards, approachOrder: [...rivals].sort((a, b) => b.habits.trades.times - a.habits.trades.times || b.habits.pickups.times - a.habits.pickups.times).map((c) => c.rosterId),
    leagueBids: { typicalWinningBid: bids.length >= 10 ? round(Math.expm1(mean(bids)) * budget / 100) : null, rivalsMoneyLeft: round(mean(left), 2), richestThree: round(mean([...left].sort((a, b) => b - a).slice(0, 3)), 2) } };
}

const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1), n1 = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function sentences(c, N, dynasty) {
  const out = []; if (c.changed) out.push('New manager. Everything the previous one did is left out.');
  if (dynasty) out.push({ 'plays for now': 'Strong team now: offer points for this season.', 'plays for later': 'Weak team now: offer youth and picks.', 'in between': 'In between: ask what they want before you guess.' }[c.timeline.level]);
  if (c.needs.length) out.push(`Weak at ${c.needs.map((n) => `${n.pos} (${n.rank} of ${N}, ${n.behindMedian} points a week behind the middle team)`).join(' and ')}.`);
  if (c.spare.length) out.push(`Has a spare starter at ${c.spare.map((s) => s.pos).join(' and ')}.`);
  const say = (head, seen, h, avg) => out.push(h.level === 'not enough evidence' ? `${head}: ${seen}. Not enough evidence, treat as average.`
    : `${head}: ${seen}${avg}. ${h.level === 'about average' ? 'About average' : `Counts as ${f1(h.times)} times the average`} (range ${f1(h.low)} to ${f1(h.high)}).`);
  const { trades: t, pickups: p, bids: b, neglect: g } = c.habits;
  if (t) say('Trades', `${t.seen} seen`, t, `, the average rival has ${f1(t.average)}`);
  if (p) say('Pick-ups', `${p.seen} seen`, p, `, the average rival has ${f1(p.average)}`);
  if (b) say('Size of winning bids', `won something in ${n1(b.seen, 'week', 'weeks')}`, b, '');
  if (g) say('Line-up care', `started somebody who did not play in ${g.seen} of ${n1(g.weeks, 'week', 'weeks')}`, g, `, the average rival in ${f1(g.average)}`);
  if (c.lostClaims?.n) out.push(`Lost ${n1(c.lostClaims.n, 'waiver claim', 'waiver claims')} to higher bids; the highest losing bid was ${c.lostClaims.highestBid}.`);
  return out;
}
