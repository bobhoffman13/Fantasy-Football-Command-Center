// Team direction: which way a team is going, in words the owner can check, and what that changes in the trade desk.
// The desk itself knows three modes (contend, middle, build: desk.mjs, profile). The seven labels are a PROPOSAL (sprint 3): finer words over the same three
// modes, so a label never invents a fourth rule. Every cut below is JUDGEMENT, not measured; the signals it reads are the engine's own.
// The owner can override the label; then the desk runs with that label's mode (createTradeDesk opts.modes). The lab's own label never changes the desk.

export const LABELS = {
  'strong contender': { mode: 'contend', text: 'among the favourites for the title this season' },
  contender: { mode: 'contend', text: 'a real title chance this season' },
  'competitive but vulnerable': { mode: 'middle', text: 'can make the playoffs, but the title chance is thin or the roster is old with little behind it' },
  retooling: { mode: 'middle', text: 'not a favourite now, but the future value is already good: fix a few spots, do not tear down' },
  rebuilding: { mode: 'build', text: 'little chance now: trade points for value that lasts' },
  'asset accumulation': { mode: 'build', text: 'rebuilding, already rich in picks and young players: collect more, hold the rest' },
  uncertain: { mode: null, text: 'the signals disagree; the desk uses its own reading of the title chance' },
};
export const CUTS = { label: 'JUDGEMENT', strong: 2, contend: 1.4, vulnerable: 0.8, rebuild: 0.5, oldAge: 27.5, agingAge: 26.5, youngAge: 25, pickRelative: 1.4, source: 'title chance as a multiple of an average team (1 = 1/teams); value-weighted age; pick capital against the league (1.4 times the median team, or top third and 1.15 times); aging looks two seasons ahead (average age within a year of the old-age line). Not measured: chosen so that the labels split the three desk modes, to be checked against the owner\'s judgement' };

const rankIn = (list, x) => 1 + list.filter((y) => y > x).length;

// D: createTradeDesk(...). Returns { label, mode, auto, signals, why: [text], effects: [text] }.
export function teamDirection(D, id = D.me, { override = null } = {}) {
  const ids = D.L.teams.map((t) => t.rosterId), n = ids.length, P = ids.map((x) => D.profile(x)), me = D.profile(id), t = D.team.get(id);
  const capital = (x) => (D.team.get(x).picks ?? []).reduce((s, a) => s + D.worth(a).price, 0), caps = ids.map(capital), picks = capital(id), median = [...caps].sort((a, b) => a - b)[Math.floor(n / 2)], signals = {
    titleTimes: me.title * n, playoffs: me.playoffs, nowRank: rankIn(P.map((p) => p.lineup ?? 0), me.lineup ?? 0), laterRank: rankIn(P.map((p) => p.later), me.later),
    valueRank: rankIn(P.map((p) => p.value), me.value), age: me.age, pickShare: me.value > 0 ? picks / me.value : 0, pickRank: rankIn(caps, picks), pickRelative: median > 0 ? picks / median : 0, teams: n, deskMode: me.mode,
  };
  const s = signals, C = CUTS, top = (r) => r <= Math.ceil(n / 3), bottom = (r) => r > n - Math.ceil(n / 3), why = [];
  const margin = Math.ceil(n / 6), rising = s.laterRank + margin <= s.nowRank, falling = s.laterRank >= s.nowRank + margin, pickRich = s.pickRelative >= C.pickRelative || (s.pickRank <= Math.ceil(n / 3) && s.pickRelative >= 1.15); // top third of the league by pick capital, and clearly above the middle team; or far above it
  const aging = s.age !== null && s.age >= C.agingAge && top(s.nowRank) && (falling || bottom(s.laterRank)); // old, strong now, and next year's value clearly lower: looks two seasons ahead, at any title chance
  let label;
  if (!D.dynasty) label = s.titleTimes >= C.strong ? 'strong contender' : s.titleTimes >= C.contend ? 'contender' : 'competitive but vulnerable';
  else if (s.titleTimes >= C.contend && aging) label = s.titleTimes >= C.strong ? 'contender' : 'competitive but vulnerable';
  else if (s.titleTimes >= C.strong) label = 'strong contender';
  else if (s.titleTimes >= C.contend) label = 'contender';
  else if (s.titleTimes >= C.vulnerable) label = top(s.laterRank) && rising ? 'retooling' : bottom(s.nowRank) && bottom(s.laterRank) ? 'uncertain' : 'competitive but vulnerable';
  else if (s.titleTimes > C.rebuild) label = top(s.laterRank) && rising ? 'retooling' : top(s.nowRank) ? 'uncertain' : 'rebuilding';
  else label = pickRich || (s.age !== null && s.age <= C.youngAge && top(s.laterRank)) ? 'asset accumulation' : 'rebuilding';
  why.push(`Title chance ${(100 * me.title).toFixed(0)}%, ${s.titleTimes.toFixed(1)} times an average team; playoffs ${(100 * (me.playoffs ?? 0)).toFixed(0)}%.`);
  if (D.dynasty) why.push(`Line-up ${ordinal(s.nowRank)} of ${n}, next-year value ${ordinal(s.laterRank)} of ${n}, average age ${s.age === null ? 'unknown' : s.age.toFixed(1)}, picks ${Math.round(100 * s.pickShare)}% of the team's value (${ordinal(s.pickRank)} of ${n} for pick capital).`);
  const auto = label, chosen = override && Object.hasOwn(LABELS, override) ? override : auto, chose = chosen === override && (LABELS[chosen].mode ?? me.mode) !== me.mode, overridden = chosen !== auto || chose; // the owner chose the lab's own label, but the desk ran with another mode than that label stands for
  const mode = overridden ? LABELS[chosen].mode ?? me.mode : me.mode; // only the owner's choice changes the desk; the lab's own label is a reading
  return { label: chosen, auto, overridden, mode, text: LABELS[chosen].text, signals, why, effects: effectsOf(D, mode) };
}

// What a mode changes in the desk's answers, from the desk's own limits (desk.mjs PARAMS: spend, perPoint, giveUp; ASSUMED, owner decisions).
export function effectsOf(D, mode) {
  const V = (k) => D.params[k].value[mode], spend = V('spend'), per = Math.round(V('perPoint')), give = V('giveUp');
  if (!D.dynasty) return ['Redraft: only this season\'s points count.'];
  return [
    spend > 0 ? `Win now: one trade may cost up to ${Math.round(100 * spend)}% of your next-year value, at most ${per} of value per weekly point.` : 'Win now: no trade that costs next-year value for points.',
    give >= 99 ? 'Build: any amount of this season\'s points may go for value that lasts, if you get at least ' + per + ' of value per point you give.' : `Build: at most ${give} points a week given up for value that lasts.`,
  ];
}
const ordinal = (k) => `${k}${k % 10 === 1 && k % 100 !== 11 ? 'st' : k % 10 === 2 && k % 100 !== 12 ? 'nd' : k % 10 === 3 && k % 100 !== 13 ? 'rd' : 'th'}`;
