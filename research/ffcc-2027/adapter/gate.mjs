// The gate in front of the engines. An engine given wrong or missing input does not fail, it answers wrongly.
// check(lab) says in plain words what is missing, what was derived, and which questions stay without an answer.
//
//   const gate = check(lab);
//   if (gate.answers.trades.ok) showTrades(); else say(gate.answers.trades.why);

export const QUESTIONS = {
  lineup: 'Whom to start this week',
  pickups: 'Whom to pick up for this week',
  scratch: 'What to do if a starter is scratched on Sunday',
  points: 'What a player or a trade adds to a line-up',
  season: 'Play-off and title chances',
  future: 'Prices today and in a year',
  picks: 'What a draft pick is worth',
  trades: 'Trade proposals',
};
const ALL = Object.keys(QUESTIONS),
  WEEK = ['lineup', 'pickups', 'scratch'],
  NOW = ['points', 'season', 'trades'];

// How often the sign of a trade was right, by the size of the gain it promised (REAL, results/ranks.json, 72,000
// drawn trades between teams drafted from real lists, 2021 to 2026). A forecast with points did no better.
const STEPS = [1, 2, 4, Infinity];
const RIGHT = { season: [0.53, 0.57, 0.68, 0.86], crowd: [0.53, 0.57, 0.68, 0.86], dynasty: [0.52, 0.55, 0.66, 0.86] };
export const CLEAR = 2; // points a game. Below this nobody should read "better" or "worse"

/** How often is a gain of this many points a game really a gain? 0.5 = a coin. */
export function howSure(points, source = 'season') {
  const x = Math.abs(points);
  return x < 0.5 ? 0.5 : (RIGHT[source] || RIGHT.season)[STEPS.findIndex((s) => x < s)];
}

const BIG_RULE = 0.5; // points a game between two positions: as much as the smallest gain the trade desk shows
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const names = (l, n = 3) => l.slice(0, n).join(', ') + (l.length > n ? ` and ${l.length - n} more` : '');

// One entry per reason to refuse: which questions it stops, when, and what to say. Add new reasons here.
// f = facts of adapter.mjs, w = this week, c = the calendar.
const REASONS = [
  // ---- the league itself
  {
    stops: ALL,
    when: ({ f }) => f.twice.length,
    say: ({ f }) => `On two rosters: ${names(f.twice)}. Load the rosters again.`,
  },
  { stops: ALL, when: ({ c }) => c.old, say: () => 'This season is over. Open the league of the new season.' },
  {
    stops: ALL,
    when: ({ f }) => f.teams.empty === f.teams.is,
    say: () => 'The rosters are empty: the draft is still to come.',
  },
  {
    stops: ALL,
    when: ({ f }) => !f.type,
    say: () => 'Is this a redraft or a dynasty league? Sleeper does not say. Choose it in Setup.',
  },
  {
    stops: ['future', 'picks', 'trades'],
    when: ({ f }) => f.type === 'keeper',
    say: () => 'In a keeper league only some players stay. We have no numbers for that.',
  },
  {
    stops: ['future', 'picks'],
    when: ({ f }) => f.type === 'redraft',
    say: () => 'A redraft league has no next year.',
  },
  { stops: [...WEEK, ...NOW], when: ({ f }) => f.bestBall, say: () => 'In a best-ball league nobody sets a line-up.' },
  {
    stops: [...WEEK, ...NOW],
    when: ({ f }) => f.slots.length,
    say: ({ f }) => `This league starts ${names([...new Set(f.slots)])}. We have no numbers for these slots.`,
  },
  { stops: [...WEEK, 'trades'], when: ({ f }) => !f.me, say: () => 'You have no team in this league.' },
  // ---- scoring rules the engines do not read
  {
    stops: NOW,
    when: ({ f }) => f.rules.unknown.length,
    say: ({ f }) => `Scoring rules we cannot turn into points: ${names(f.rules.unknown)}.`,
  },
  {
    stops: ['lineup', 'pickups'],
    when: ({ f, w }) => f.rules.spread >= BIG_RULE && w.any && !w.own,
    say: () => 'Your weekly file was not made for the scoring of this league. Assign one that was.',
  },
  // ---- time
  {
    stops: NOW,
    when: ({ c }) => c.over && !c.old,
    say: () => 'The regular season is over. The engines would let beaten teams play again.',
  },
  { stops: ['season'], when: ({ c }) => !c.playoffs, say: () => 'This league has no play-offs.' },
  {
    stops: ['season'],
    when: ({ f, c }) => !c.over && f.schedule.missing.length && (c.inSeason || f.schedule.drawn),
    say: ({ f }) => `No schedule for week ${names(f.schedule.missing)}.`,
  },
  {
    stops: ['trades'],
    when: ({ f, c }) => f.tradesOff || (c.inSeason && f.deadline > 0 && c.week > f.deadline),
    say: ({ f }) =>
      f.tradesOff ? 'Trading is switched off in this league.' : `The trade deadline was week ${f.deadline}.`,
  },
  { stops: ['picks'], when: ({ f }) => f.draft.running, say: () => 'The rookie draft is running. Use the draft page.' },
  // ---- the owner's list and the market
  {
    stops: NOW,
    when: ({ f }) => f.unknown.length,
    say: ({ f }) => `Not in the player list: ${names(f.unknown)}. Load the player list again.`,
  },
  { stops: NOW, when: ({ f }) => !f.list.source, say: () => 'There is no ranking, so nobody has points.' },
  {
    stops: NOW,
    when: ({ f }) => f.list.source && f.list.thin.length,
    say: ({ f }) =>
      `Your ranking has too few ${f.list.thin.map((p) => `${p} (${f.list.count[p] || 0})`).join(' and ')} for this league.`,
  },
  {
    stops: NOW,
    when: ({ f }) => f.list.lost.length > 8,
    say: ({ f }) =>
      `${f.list.lost.length} expensive players are not on your ranking (${names(f.list.lost)}). The names do not match.`,
  },
  {
    stops: ['future', 'trades'],
    when: ({ f }) => f.type === 'dynasty' && !f.prices,
    say: () => 'No market prices: FantasyCalc did not answer. Your own ranking is not what others pay.',
  },
  // ---- this week
  { stops: WEEK, when: ({ w }) => !w.any, say: () => 'There is no file for this week.' },
  {
    stops: WEEK,
    when: ({ w }) => w.mixed,
    say: ({ w }) => `Your files are for different weeks (${w.mixed.join(' and ')}).`,
  },
  {
    stops: WEEK,
    when: ({ w }) => w.any && !w.mixed && w.fileWeek !== w.week,
    say: ({ w }) =>
      w.fileWeek == null
        ? 'Your weekly file does not say which week it is for.'
        : `Your file is for week ${w.fileWeek}. The next line-up is for week ${w.week}.`,
  },
  {
    stops: WEEK,
    when: ({ w }) => w.any && w.blank.length,
    say: ({ w }) =>
      `This week's files have no ${w.blank.join(' and no ')}: a star without a number would sit behind a backup.`,
  },
  { stops: ['scratch'], when: ({ f }) => !f.kickoffs, say: () => 'The app does not know when the games start.' },
];

/** { ok, answers: { trades: { ok, question, why: [] }, ... }, missing: [], derived: [], careful: [] } */
export function check(lab) {
  const f = lab.facts,
    blank = f.startable.filter((p) => !lab.weekly.kinds.includes(p)),
    kick = (p) => p === 'K' || p === 'DEF';
  const w = { ...lab.weekly, blank: blank.filter((p) => !kick(p)), special: blank.filter(kick) },
    all = { f, w, c: f.cal };
  const found = REASONS.filter((r) => r.when(all)).map((r) => ({ stops: r.stops, text: r.say(all) }));
  const answers = {};
  for (const q of ALL) {
    const why = found.filter((r) => r.stops.includes(q)).map((r) => r.text);
    answers[q] = { ok: !why.length, question: QUESTIONS[q], why };
  }
  return {
    ok: !found.length,
    answers,
    missing: found.map((r) => r.text),
    derived: derived(f),
    careful: careful(f, answers, w),
  };
}

// What we made ourselves because the app does not have it.
function derived(f) {
  const from = {
    season: `the position ranks in ${f.list.name ? `"${f.list.name}"` : 'your season list'}`,
    crowd: "the position ranks in FantasyCalc's order for this season",
    dynasty: `the position ranks in ${f.list.name?.startsWith('FantasyCalc') ? "FantasyCalc's dynasty order" : 'your dynasty list'}, corrected for age`,
  }[f.list.source];
  return [
    f.after &&
      `The ${f.playing == null ? '' : 'regular '}season of ${f.after} is over. This is your league as it goes into ${f.after + 1}, before its rookie draft: no games, no injuries, everybody a year older.` +
        (f.playing == null ? '' : ` Your play-offs still run${f.playing ? `, and the deadline was week ${f.playing}: Sleeper may take no trade until they are over` : ''}.`),
    from &&
      `Points per game: ${from}, through what players at these ranks scored in 2020 to 2025${f.scored ? ', mixed with what they have scored this season' : ''}.`,
    f.own &&
      `Your list${f.own.name ? ` "${f.own.name}"` : ''} counts as an opinion: 15% of the way from the market's order to yours, in trades only and only for you.`,
    from && 'Catches, weekly spread, season risk and games played: averages for position and rank.',
    f.rules.odd.length > 0 &&
      `Your league's own scoring rules (${names(f.rules.odd, 12)}): averages for position and level, for a good starter ` +
        `${Object.entries(f.rules.effect).map(([pos, x]) => `${pos} ${x < 0 ? '-' : '+'}${Math.abs(x).toFixed(1)}`).join(', ')} a game.`,
    f.startable.some((p) => p === 'K' || p === 'DEF') &&
      'Kickers and defences: all the same, the average of 2020 to 2026.',
    f.hurt &&
      `Injuries (${count(f.hurt, 'player')}): "Out" counts as 2 weeks, injured reserve as 9, "Questionable" as none, other marks as 1.`,
    f.prices &&
      `Prices: the order of FantasyCalc's list on the lab's scale${f.prices.raised ? ', tight ends raised for your premium' : ''}.`,
    f.pickSource && f.type === 'dynasty' && `Prices of picks: ${f.pickSource}.`,
    !f.byes && 'Bye weeks: unknown, every week counts as a full week.',
    f.schedule.missing.length &&
      !f.cal.inSeason &&
      !f.schedule.drawn &&
      'Schedule: not drawn yet, opponents are random.',
  ].filter(Boolean);
}

// Allowed, but the owner should know.
function careful(f, answers, w) {
  return [
    (answers.points.ok || answers.trades.ok) &&
      `A gain below ${CLEAR} points a game is close to a coin toss: the sign was right in 53 to 57 of 100 trades.`,
    f.list.source === 'dynasty' &&
      !f.scored &&
      'You have no list for this season. A dynasty list was right a little less often, even corrected for age.',
    f.own && 'If your list is itself an average of many experts, let it count fully (ownListIs: "truth").',
    f.list.name?.startsWith('FantasyCalc') &&
      !f.own &&
      "FantasyCalc's order stands in for a list of yours. How good it is has not been tested.",
    f.unused && `"${f.unused}" is a dynasty list and counts nowhere here: points need a list for this season, prices are what others pay.`,
    f.list.source === 'season' &&
      !f.own &&
      !f.listIsTruth &&
      answers.trades.ok &&
      "FantasyCalc's order for this season is missing, so your own list counts fully, for you and for the partner. Expect less than a trade promises.",
    f.own?.days > 28 && !f.scored && `Your list is ${Math.round(f.own.days / 7)} weeks old.`,
    f.cal.inSeason &&
      !f.scored &&
      f.list.days > 28 &&
      `Your list is ${Math.round(f.list.days / 7)} weeks old and the games since are missing: about 10% further off than a fresh list.`,
    f.list.lost.length > 0 &&
      f.list.lost.length <= 8 &&
      `Expensive but not on your ranking: ${names(f.list.lost, 8)}. They count as bench players.`,
    f.list.mine.length > 0 && `Your own players without a rank count as bench players: ${names(f.list.mine, 6)}.`,
    f.moved.length > 0 && `More players on taxi or injured reserve than this league has spots for, the rest counts as active: ${names(f.moved, 12)}.`,
    f.noAge && `Without an age, counted as 26: ${count(f.noAge, 'player')}.`,
    f.draft.used && `Already used and left out: ${count(f.draft.used, 'traded pick')}.`,
    answers.lineup.ok &&
      w.special.length &&
      `This week's files have no ${w.special.join(' and no ')}: kept as they are.`,
    f.teams.should &&
      f.teams.is !== f.teams.should &&
      `Sleeper says ${f.teams.should} teams, there are ${f.teams.is} rosters.`,
  ].filter(Boolean);
}
