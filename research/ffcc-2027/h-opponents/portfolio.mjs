// The same player on several of your teams: who, how many, what it means this week, and the one case in which it may decide something.
// No dependencies, runs in the browser. Rule (REPORT.md, section 6): every league is played for itself. Exposure is information. It only picks
// between players who are worth the same in this league.

export const PARAMS = {
  // REAL, results/portfolio_dynasty.json: correlation of two teams' scores in one week (each against its own league) by number of shared starters 0, 1, 2, ...
  weeklyR: [-0.07, 0.04, 0.15, 0.27, 0.39, 0.5],
  // REAL: points a team loses against its other weeks when 1, 2, 3, 4 or more regulars have their bye or are hurt. Every further one costs about as much as the first.
  regularsOut: [0, -5.4, -11.4, -17.2, -22.6],
  // SYNTHETIC, results/portfolio_sim.json: inside 3 percent a tie-break costs nothing we can measure
  tie: 0.03,
};
const WORDS = ['no team', 'one team', 'two teams', 'three teams', 'four teams', 'five teams'];
const teams_ = (n) => WORDS[n] || `${n} teams`;
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const at = (table, n) => table[Math.min(table.length - 1, Math.max(0, n))];

/** teams: [{league, players: [id], starters: [id]}] = your own team in every league. value(id, league) is optional: his value there, for the share of your value he carries. */
export function exposure(teams, { value = null } = {}) {
  const m = new Map(), total = value ? teams.map((t) => t.players.reduce((s, p) => s + Math.max(0, value(p, t.league) || 0), 0)) : null;
  teams.forEach((t, i) => { for (const id of new Set(t.players)) { const x = m.get(id) || { id, leagues: [], starts: [], shareOfValue: value ? 0 : null }; x.leagues.push(t.league); if ((t.starters || []).includes(id)) x.starts.push(t.league); if (value && total[i] > 0) x.shareOfValue += Math.max(0, value(id, t.league) || 0) / total[i] / teams.length; m.set(id, x); } });
  return [...m.values()].map((x) => ({ ...x, n: x.leagues.length, of: teams.length })).sort((a, b) => b.n - a.n || b.starts.length - a.starts.length || (b.shareOfValue || 0) - (a.shareOfValue || 0) || String(a.id).localeCompare(String(b.id)));
}

/** What you share with yourself this week. player(id): {name, bye, out} with bye = week number and out = true when he is ruled out. regulars: line-up without byes and injuries, default starters. */
export function sharedRisk(teams, week, player = () => null) {
  const nm = (id) => player(id)?.name || String(id), S = teams.map((t) => new Set((t.starters || []).filter((id) => id && id !== '0'))), reg = teams.map((t, i) => new Set((t.regulars || [...S[i]]).filter((id) => id && id !== '0')));
  const count = (sets) => { const m = new Map(); sets.forEach((s, i) => { for (const id of s) m.set(id, [...(m.get(id) || []), teams[i].league]); }); return m; };
  const shared = [...count(S)].filter(([, l]) => l.length > 1).map(([id, leagues]) => ({ id, name: nm(id), leagues })).sort((a, b) => b.leagues.length - a.leagues.length || String(a.id).localeCompare(String(b.id)));
  const pairs = []; for (let i = 0; i < teams.length; i++) for (let j = i + 1; j < teams.length; j++) { const n = [...S[i]].filter((id) => S[j].has(id)).length; pairs.push({ a: teams[i].league, b: teams[j].league, shared: n, r: at(PARAMS.weeklyR, n) }); }
  const missing = teams.map((t, i) => { const bye = [...reg[i]].filter((id) => player(id)?.bye === week), hurt = [...reg[i]].filter((id) => player(id)?.bye !== week && player(id)?.out); const n = bye.length + hurt.length; return { league: t.league, bye, hurt, points: at(PARAMS.regularsOut, n) }; });
  const hurtTwice = [...count(missing.map((m) => new Set(m.hurt)))].filter(([, l]) => l.length > 1).map(([id, leagues]) => ({ id, name: nm(id), leagues }));
  const r = pairs.length ? pairs.reduce((s, p) => s + p.r, 0) / pairs.length : 0, text = [];
  for (const h of hurtTwice) text.push(`${h.name} is out: that hits ${teams_(h.leagues.length)} (${list(h.leagues)}).`);
  for (const m of missing.filter((x) => x.bye.length >= 3)) text.push(`${m.league}: ${m.bye.length} regulars have their bye, about ${Math.abs(round(at(PARAMS.regularsOut, m.bye.length), 0))} points less than usual. Other teams have such a week too.`);
  if (shared.length) text.push(`You start ${list(shared.slice(0, 3).map((s) => `${s.name} in ${teams_(s.leagues.length)}`))}. One bad game of his hits all of them, one great game too.`.replace('of his', shared.length > 1 ? 'of theirs' : 'of his'));
  else if (teams.length > 1) text.push('No player starts for you in two leagues this week.');
  return { shared, pairs, averageR: round(r, 2), missing, hurtTwice, text };
}

/**
 * options: [{id, name, value}] with value = what he is worth to you IN THIS LEAGUE. owned: Map or object id -> number of your OTHER teams that have him.
 * The best value wins. Only when somebody else is within `tie` of the best does the one you own less often win. Never more than that.
 */
export function tieBreak(options, owned = {}, { tie = PARAMS.tie } = {}) {
  const n = (id) => (owned instanceof Map ? owned.get(id) : owned[id]) || 0, o = options.filter((x) => Number.isFinite(x.value)).sort((a, b) => b.value - a.value || n(a.id) - n(b.id));
  if (!o.length) return null;
  const best = o[0], width = Math.min(Math.max(0, tie), PARAMS.tie) * Math.abs(best.value), equal = o.filter((x) => best.value - x.value <= width), pick = equal.reduce((p, x) => (n(x.id) < n(p.id) ? x : p), best);
  const name = (x) => x.name || String(x.id), byExposure = pick !== best;
  return { pick: pick.id, best: best.id, byExposure, givesUp: round(best.value - pick.value, 2), equal: equal.map((x) => x.id),
    text: byExposure ? `${name(pick)} and ${name(best)} are worth the same here. You already have ${name(best)} on ${teams_(n(best.id))}${n(pick.id) ? `, ${name(pick)} on ${teams_(n(pick.id))}` : ''}, so take ${name(pick)}.`
      : `${name(best)} is the best choice in this league.${n(best.id) ? ` You also have him on ${teams_(n(best.id))}. That is no reason to pass.` : ''}` };
}
