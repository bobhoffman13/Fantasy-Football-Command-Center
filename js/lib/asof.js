// How old is what the screen shows, in words. Pure: callers pass the facts and `now`.
//
// Three different things, never mixed: when something is DUE (a club must name its inactive players 90 minutes before kick-off),
// when this phone last READ it from Sleeper, and what Sleeper then said. The app can only vouch for the second, so it never says
// "the inactive lists are out"; it says when they were due and that the injuries here are from before or after that.

const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
export const INACTIVES_BEFORE_MS = 90 * MIN;
export const ROSTERS_OLD_MS = 20 * MIN;   // the screens ask again after 5 to 10 minutes: older means Sleeper did not answer
export const INJURIES_OLD_MS = 26 * HOUR; // the list is loaded once a day
export const GAMEDAY_OLD_MS = 6 * HOUR;   // with a kick-off within a day, this morning's list counts and yesterday's does not

// "8:10 AM", "yesterday 8:10 AM", "Thu 8:10 AM", "Dec 28, 8:10 AM".
export function clockTime(ms, now = Date.now(), locale) {
  const d = new Date(ms), time = d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  const midnight = (x) => new Date(x).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(ms)) / DAY);
  if (days === 0) return time;
  if (days === 1) return `yesterday ${time}`;
  if (days > 1 && days < 7) return `${d.toLocaleDateString(locale, { weekday: 'short' })} ${time}`;
  return `${d.toLocaleDateString(locale, { month: 'short', day: 'numeric' })}, ${time}`;
}

// "at 8:10 AM", "yesterday 8:10 AM": how it reads after "read".
export const readAt = (ms, now = Date.now(), locale) => { const t = clockTime(ms, now, locale); return /^\d/.test(t) ? `at ${t}` : t; };

// The line at the bottom of every screen, or null when everything on it is Sleeper's latest answer.
// { tone: 'busy' | 'warn', text, retry }
export function stripFor({ online = true, notSaved = '', since = null, asking = false, injuriesSince = null, injuriesAsking = false, gamesSince = null, gamesAsking = false } = {}, now = Date.now()) {
  const at = (t) => clockTime(t, now);
  const line = !online ? { tone: 'warn', text: since != null ? `⚠ No connection. Leagues and rosters are from ${at(since)}.` : '⚠ No connection. What you see can be out of date.', retry: false }
    : since != null ? (asking ? { tone: 'busy', text: `Asking Sleeper… Leagues and rosters are from ${at(since)}.`, retry: false }
      : { tone: 'warn', text: `⚠ Sleeper does not answer. Leagues and rosters are from ${at(since)}.`, retry: true })
      : injuriesSince != null ? (injuriesAsking ? { tone: 'busy', text: `Loading the newest injuries… These are from ${at(injuriesSince)}.`, retry: false }
        : { tone: 'warn', text: `⚠ The newest injuries could not be loaded. These are from ${at(injuriesSince)}.`, retry: true })
      : gamesSince != null ? (gamesAsking ? { tone: 'busy', text: `Asking Sleeper… Kick-off times and scores are from ${at(gamesSince)}.`, retry: false }
        : { tone: 'warn', text: `⚠ Kick-off times and scores could not be loaded. These are from ${at(gamesSince)}.`, retry: true }) : null;
  if (!notSaved) return line;
  return { tone: 'warn', text: [line?.text, `⚠ ${notSaved}`].filter(Boolean).join(' '), retry: !!line?.retry };
}

// When an open screen with advice should ask Sleeper for the rosters again, so that a change made in Sleeper meanwhile is known.
export const asksAgainAt = (rostersAt, builtAt) => Math.max(rostersAt, builtAt) + ROSTERS_OLD_MS;

// Were the injuries read before the inactive players for the next kick-off were due, and are those due by now?
export const injuriesMissInactives = ({ injuriesAt = 0, nextKickoff = null, now = Date.now() } = {}) =>
  !!injuriesAt && nextKickoff != null && nextKickoff > now && now >= nextKickoff - INACTIVES_BEFORE_MS && injuriesAt < nextKickoff - INACTIVES_BEFORE_MS;

// What to say above lineup and pickup advice. Empty: nothing to add, the advice rests on current facts.
// nextKickoff: ms of the earliest kick-off still ahead among the players concerned, or null. kickoffsKnown: false when there is no
// usable list of games; today can then be a game day, so yesterday's injuries do not pass without a word.
// { notes: [sentences], unsure: short words for one line of advice, or null }
export function adviceNotes({ rostersAt = 0, injuriesAt = 0, nextKickoff = null, kickoffsKnown = true, now = Date.now() } = {}) {
  const at = (t) => clockTime(t, now), notes = [];
  let unsure = null;
  if (injuriesAt) {
    const age = now - injuriesAt, gameDay = nextKickoff != null ? nextKickoff - now < DAY : !kickoffsKnown;
    if (injuriesMissInactives({ injuriesAt, nextKickoff, now })) {
      notes.push(`Inactive players for the ${clockTime(nextKickoff, now)} kick-off were due at ${at(nextKickoff - INACTIVES_BEFORE_MS)}. The injuries here were read before that, at ${at(injuriesAt)}: refresh, or check Sleeper.`);
      unsure = `injuries read at ${at(injuriesAt)}, before the inactive players were due`;
    } else if (age > INJURIES_OLD_MS || (gameDay && age > GAMEDAY_OLD_MS)) {
      notes.push(`Injuries were last read ${readAt(injuriesAt, now)}. Refresh before you set your lineup.`);
      unsure = `injuries from ${at(injuriesAt)}`;
    }
  }
  if (rostersAt && now - rostersAt > ROSTERS_OLD_MS) {
    notes.push(`Rosters and your lineup were last read ${readAt(rostersAt, now)}. Anything changed in Sleeper since then is not in here.`);
    unsure = unsure || `rosters from ${at(rostersAt)}`;
  }
  return { notes, unsure };
}
