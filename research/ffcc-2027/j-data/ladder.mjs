// Which list may the app use right now, what must it say about it, and what does the substitute cost?
// `cost` = points a week lost against this week's fresh list, inactive players removed, deep and short rosters
// (REAL, results/staleness.json; the expert consensus stood in for PlayerProfiler). null = not measured.
const DAY = 864e5, HOUR = 36e5, MIN = 6e4;
export const LADDER = {
  weekly: [
    { id: 'pp-week', name: 'PlayerProfiler, this week', sameWeek: true, maxDays: 4, cost: [0, 0] },
    { id: 'experts-week', name: 'free expert list, this week', sameWeek: true, maxDays: 4, cost: [0, 0] },
    { id: 'season', name: 'season list, absent players and byes removed', maxDays: 10, cost: [0.4, 0.3] },
    { id: 'last-week-filled', name: "last week's list, gaps filled from the season list", maxDays: 9, cost: [1.4, 1.1] },
    { id: 'recent-games', name: 'average of the last four games', maxDays: 9, cost: [2, 1.5] }],
  dynasty: [
    { id: 'pp-dynasty', name: 'PlayerProfiler dynasty list', cost: null },
    { id: 'fantasycalc', name: 'FantasyCalc trade values', cost: null },
    { id: 'second-price', name: 'second price from real trades', cost: null }],
  rookies: [
    { id: 'nfl-draft', name: 'NFL draft position and rookie market price', maxDays: 400, cost: null },
    { id: 'pp-rookies', name: 'PlayerProfiler rookie list (breaks ties only)', maxDays: 30, cost: null }],
  redraft: [
    { id: 'experts-draft', name: 'expert draft list of this week', maxDays: 7, cost: null },
    { id: 'pp-season', name: 'PlayerProfiler season list', maxDays: 7, cost: null },
    { id: 'adp', name: 'average draft position', maxDays: 7, cost: null }],
};
// Days until about one in six of the top 200 players has moved 12 or more places (REAL). September to February it is more after one week.
export const dynastyDays = (d) => { const m = new Date(d).getUTCMonth() + 1; return m >= 6 && m <= 8 ? 28 : m >= 3 && m <= 5 ? 14 : 7; };

// have: { id: { at, week } } (at = when we got it). Returns the first usable rung, never silently: `label` must be shown.
export function chooseList(use, have, { now, week = null, preferred = LADDER[use][0].id }) {
  const t = +new Date(now), skipped = [];
  for (const [i, r] of LADDER[use].entries()) {
    const h = have[r.id], limit = r.maxDays ?? dynastyDays(now), days = h && (t - +new Date(h.at)) / DAY;
    const why = !h ? 'missing' : !(days >= 0) ? 'dated in the future' : r.sameWeek && h.week !== week ? `for week ${h.week}` : days > limit ? `${Math.floor(days)} days old, limit ${limit}` : null;
    if (why) { skipped.push({ id: r.id, why }); continue; }
    const first = r.id === preferred, cost = first || !r.cost ? '' : r.cost[0] ? ` Costs about ${r.cost[1]} to ${r.cost[0]} points a week.` : ' As good in tests.';
    return { id: r.id, rung: i, fallback: !first, days, cost: r.cost, skipped, label: `${r.name}, ${days < 1 ? 'today' : `${Math.floor(days)} days old`}.${first ? '' : ` Substitute: ${LADDER[use].find((x) => x.id === preferred).name} is ${skipped.find((x) => x.id === preferred)?.why ?? 'not used'}.${cost}`}` };
  }
  return { id: null, rung: null, fallback: true, days: null, cost: null, skipped, label: 'No usable list. Decide in Sleeper; nothing here is fresh enough.' };
}

// Sunday morning. Teams name their inactive players 90 minutes before kickoff. A check counts only if it was made after that.
// starters: [{ id, kickoff, status }] with the status of the newest successful load; checkedAt: time of that load, null if none.
export const OUT = new Set(['Out', 'IR', 'PUP', 'NFI', 'Sus', 'Suspended', 'DNR', 'NA', 'COV', 'Doubtful', 'Inactive']);
export function sitOutState(starters, { now, checkedAt = null }) {
  const t = +new Date(now), c = checkedAt == null ? NaN : +new Date(checkedAt), open = starters.filter((s) => +new Date(s.kickoff) > t);
  const out = open.filter((s) => OUT.has(s.status)), due = open.filter((s) => t >= +new Date(s.kickoff) - 90 * MIN), blind = due.filter((s) => !(c >= +new Date(s.kickoff) - 85 * MIN));
  if (out.length) return { state: 'swap', ids: out.map((s) => s.id), text: 'Ruled out or doubtful. Replace now.' };
  if (blind.length) return { state: 'unknown', ids: blind.map((s) => s.id), text: 'Not checked since the inactive lists came out. Look in Sleeper before kickoff.' };
  if (!open.length) return { state: 'locked', ids: [], text: 'All games have started.' };
  if (!due.length) return { state: 'early', ids: [], text: 'The inactive lists come 90 minutes before kickoff. Not final yet.', next: Math.min(...open.map((s) => +new Date(s.kickoff) - 85 * MIN)) };
  return { state: 'clear', ids: [], text: 'Checked after the inactive lists: everybody in the next games plays.' };
}

// Times to load the player status on a game day: once per kickoff window of the own starters, 85 minutes before, at most `max` loads.
export function checkTimes(starters, { max = 2 } = {}) {
  const k = [...new Set(starters.map((s) => +new Date(s.kickoff)))].sort((a, b) => a - b), w = [];
  for (const x of k) if (!w.length || x - w.at(-1).at(-1) > HOUR) w.push([x]); else w.at(-1).push(x);              // 4:05 and 4:25 are one window
  const n = (g) => starters.filter((s) => g.includes(+new Date(s.kickoff))).length;
  return w.sort((a, b) => n(b) - n(a)).slice(0, max).map((g) => g.at(-1) - 85 * MIN).sort((a, b) => a - b).map((x) => new Date(x).toISOString());
}
