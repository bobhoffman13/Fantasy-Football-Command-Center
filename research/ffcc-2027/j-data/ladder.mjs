// Which list may the app use right now, what must it say about it, and what does the substitute cost?
// `cost` = points a week lost against this week's fresh list, inactive players removed, deep and short rosters
// (REAL, results/staleness.json; the expert consensus stood in for PlayerProfiler). null = not measured.
const DAY = 864e5, HOUR = 36e5, MIN = 6e4;
export const LADDER = {
  weekly: [
    { id: 'pp-week', name: 'PlayerProfiler, this week', sameWeek: true, maxDays: 7, cost: [0, 0] },
    { id: 'experts-week', name: 'free expert list, this week', sameWeek: true, maxDays: 7, cost: [0, 0] },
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
    const why = !h ? 'missing' : !(days >= 0) ? 'dated in the future' : r.sameWeek && (h.week == null || h.week === '' || week == null) ? 'without a known week' : r.sameWeek && Number(h.week) !== Number(week) ? `for week ${h.week}` : days > limit ? `${Math.floor(days)} days old, limit ${limit}` : null;
    if (why) { skipped.push({ id: r.id, why }); continue; }
    const first = r.id === preferred, cost = first || !r.cost ? '' : r.cost[0] ? ` Costs about ${r.cost[1]} to ${r.cost[0]} points a week.` : ' As good in tests.';
    return { id: r.id, rung: i, fallback: !first, days, cost: r.cost, skipped, label: `${r.name}, ${days < 1 ? 'today' : `${Math.floor(days)} days old`}.${first ? '' : ` Substitute: ${LADDER[use].find((x) => x.id === preferred).name} is ${skipped.find((x) => x.id === preferred)?.why ?? 'not used'}.${cost}`}` };
  }
  return { id: null, rung: null, fallback: true, days: null, cost: null, skipped, label: 'No usable list. Decide in Sleeper; nothing here is fresh enough.' };
}

// What a status word means. Sleeper's list has short and long forms. A word nobody knows is "unknown", never "plays".
const word = (s) => String(s ?? '').trim().toLowerCase();
const OUT = /^(o|out|d|doubtful|inactive|na|cov.*|dnr|did not report.*|ir|ir-.*|injured reserve.*|pup|pup-.*|physically unable to perform.*|nfi|nfi-.*|non[- ]football (injury|illness).*|sus|susp|suspended.*|reserve.*|practice squad.*|exempt.*|retired)$/;
export const statusKind = (s) => (['', 'active', 'healthy', 'probable'].includes(word(s)) ? 'plays' : ['q', 'questionable', 'gtd', 'game time decision', 'day-to-day'].includes(word(s)) ? 'maybe' : OUT.test(word(s)) ? 'out' : 'unknown');
export const isOut = (s) => statusKind(s) === 'out';

// Sunday morning. Teams name their inactive players 90 minutes before kickoff. A check counts only if it was made after that.
// starters: [{ id, kickoff, status }], status as Sleeper sends it, null = no injury mark, undefined = the player is missing in the answer.
// checkedAt = time of that load, null if there was none or the time is not certain. contentAt = time of the newest player news inside the answer:
// an answer from a cache can be loaded at 8:36 and be from 7:00. clock = text of the time of the check, for the sentence.
// 'clear' says what Sleeper lists. Nobody has shown yet that Sleeper marks every healthy player who is left out.
const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
export function sitOutState(starters, { now, checkedAt = null, contentAt = null, clock = '' }) {
  const t = +new Date(now), c = checkedAt == null ? NaN : +new Date(checkedAt), news = contentAt == null ? Infinity : +new Date(contentAt), kick = (s) => (s.kickoff == null ? NaN : +new Date(s.kickoff));
  if (!starters.length) return { state: 'unknown', ids: [], text: 'No starters found. Look in Sleeper.' };
  const lost = starters.filter((s) => !Number.isFinite(kick(s))), open = starters.filter((s) => kick(s) > t), kind = (s) => (s.status === undefined ? 'missing' : statusKind(s.status));
  if (!lost.length && !open.length) return { state: 'locked', ids: [], text: 'All games have started.' };
  const due = open.filter((s) => t >= kick(s) - 90 * MIN), seen = (s) => c >= kick(s) - 85 * MIN && news >= kick(s) - 90 * MIN;
  const out = [...open, ...lost].filter((s) => kind(s) === 'out'), odd = open.filter((s) => ['unknown', 'missing'].includes(kind(s))), blind = due.filter((s) => !seen(s) && !out.includes(s) && !odd.includes(s)), maybe = due.filter((s) => seen(s) && kind(s) === 'maybe');
  const why = [lost.length > out.filter((s) => lost.includes(s)).length && `No game found for ${n(lost.length, 'starter', 'starters')}: bye week, or the schedule is missing.`,
    odd.length > 0 && (odd.some((s) => kind(s) === 'missing') ? `Sleeper's answer lacks ${n(odd.filter((s) => kind(s) === 'missing').length, 'of your starters', 'of your starters')}.` : `Unknown status "${odd[0].status}".`),
    blind.length > 0 && 'Not checked since the inactive lists came out.', maybe.length > 0 && `Still questionable after the inactive lists: ${n(maybe.length, 'starter', 'starters')}.`].filter(Boolean), rest = [...new Set([...lost, ...odd, ...blind, ...maybe])].filter((s) => !out.includes(s));
  if (out.length) return { state: 'swap', ids: out.map((s) => s.id), unsure: rest.map((s) => s.id), text: ['Ruled out or doubtful. Replace now.', ...why].join(' ') };
  if (why.length) return { state: 'unknown', ids: rest.map((s) => s.id), text: `${why.join(' ')} Look in Sleeper before kickoff.` };
  if (!due.length) return { state: 'early', ids: [], text: 'The inactive lists come 90 minutes before kickoff. Not final yet.', next: Math.min(...open.map((s) => kick(s) - 85 * MIN)) };
  return { state: 'clear', ids: [], text: `Sleeper lists none of your starters in the next games as out${clock ? ` (${clock})` : ''}.` };
}

// Times to load the player status on a game day: once per kickoff window of the own starters, 85 minutes before, at most `max` loads.
export function checkTimes(starters, { max = 2 } = {}) {
  const k = [...new Set(starters.filter((s) => s.kickoff != null).map((s) => +new Date(s.kickoff)))].filter(Number.isFinite).sort((a, b) => a - b), w = [];
  for (const x of k) if (!w.length || x - w.at(-1).at(-1) > HOUR) w.push([x]); else w.at(-1).push(x);              // 4:05 and 4:25 are one window
  const many = (g) => starters.filter((s) => g.includes(+new Date(s.kickoff))).length;
  return w.sort((a, b) => many(b) - many(a)).slice(0, max).map((g) => g.at(-1) - 85 * MIN).sort((a, b) => a - b).map((x) => new Date(x).toISOString());
}
