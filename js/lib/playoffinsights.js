// Playoff race insights: the remaining schedule, which games matter most this week, and
// where the points tiebreaker stands. Pure functions over the season model + analysis +
// simulated odds, shared by the in-app view and the copy-paste league update.

import { buildScoreModel, winProbability, normalCdf } from './playoffsim.js';
import { DEFAULT_TIEBREAKER } from './playoffs.js';

const ALIVE = new Set(['control', 'bubble', 'hunt']);
const isAlive = (a) => Boolean(a && ALIVE.has(a.status));

export const rec = (t) => `${t.wins}-${t.losses}${t.ties ? '-' + t.ties : ''}`;

// Chance a points-for lead survives the remaining weeks, given each team's scoring model.
// gap > 0 means `ahead` currently leads. weeks = 0 -> it's final.
export function pfHoldChance(gap, ahead, behind, weeks, sm) {
  if (weeks <= 0) return gap > 0 ? 1 : gap < 0 ? 0 : 0.5;
  const pa = sm.params[ahead.rosterId];
  const pb = sm.params[behind.rosterId];
  const drift = weeks * (pa.mean - pb.mean);
  const sd = Math.sqrt(weeks * (pa.sd ** 2 + pb.sd ** 2));
  return normalCdf((gap + drift) / sd);
}

function tiebreakDetail(a, b, model, tiebreaker, sm, weeks) {
  if (tiebreaker === 'h2h') {
    const r = model.h2h[a.rosterId]?.[b.rosterId] || { w: 0, l: 0, t: 0 };
    const meetAgain = model.schedule.some((g) => (g.a === a.rosterId && g.b === b.rosterId) || (g.a === b.rosterId && g.b === a.rosterId));
    return { kind: 'h2h', record: r, meetAgain };
  }
  if (tiebreaker === 'pa') return { kind: 'pa', gap: a.pa - b.pa };
  const gap = a.pf - b.pf;
  const [ahead, behind] = gap >= 0 ? [a, b] : [b, a];
  return { kind: 'pf', gap, hold: pfHoldChance(Math.abs(gap), ahead, behind, weeks, sm), leader: ahead };
}

// Who a tie between a and b would go to, or null when it can't be called yet.
export function tieWinner(a, b, d) {
  if (!d) return null;
  if (d.kind === 'h2h') return d.record.w > d.record.l ? a : d.record.w < d.record.l ? b : null;
  return d.gap >= 0 ? a : b;
}

function edgeText(a, b, d) {
  if (d.kind === 'h2h') {
    const { w, l, t } = d.record;
    const series = `${Math.max(w, l)}-${Math.min(w, l)}${t ? '-' + t : ''}`;
    return `${w === l ? `series tied ${series}` : `won the series ${series}`}${d.meetAgain ? ', and they meet again' : ''}`;
  }
  const g = Math.abs(d.gap).toFixed(1);
  if (d.kind === 'pa') return `+${g} points against`;
  const p = Math.round(100 * d.hold);
  if (p < 50) return `+${g} PF for now — but ~${100 - p}% likely to flip`;
  return `+${g} PF, ${p >= 99 ? 'basically locked' : `~${p}% to hold`}`;
}

// Watch-list line: "a tie goes to Taco Tuesday (+91.0 PF, ~88% to hold)".
export function tieLine(a, b, d) {
  const w = tieWinner(a, b, d);
  if (!w) return `a tie is a toss-up for now (${edgeText(a, b, d)})`;
  return `a tie goes to ${w.name} (${edgeText(a, b, d)})`;
}

// From team a's point of view: "wins a tie with Chase Bank (+92.0 PF, ~97% to hold)".
export function tiebreakPhrase(a, b, d) {
  if (!d) return '';
  const w = tieWinner(a, b, d);
  if (!w) return `tie with ${b.name} is a toss-up (${edgeText(a, b, d)})`;
  if (w === a) return `wins a tie with ${b.name} (${edgeText(a, b, d)})`;
  if (d.kind === 'pf') {
    const p = Math.round(100 * d.hold);
    const flip = 100 - p;
    const tail = p >= 99 ? '' : flip >= 50 ? ` — but ~${flip}% likely to flip it 📈` : ` — ~${flip}% chance to flip it`;
    return `loses a tie to ${b.name} (down ${Math.abs(d.gap).toFixed(1)} PF${tail})`;
  }
  return `loses a tie to ${b.name} (${edgeText(a, b, d)})`;
}

export function buildInsights({ model, ranked, analysis, odds, tiebreaker = DEFAULT_TIEBREAKER }) {
  const teams = model.teams;
  const byId = new Map(teams.map((t) => [t.rosterId, t]));
  const sm = buildScoreModel(model);
  const weeks = model.remainingWeeks.length;
  const week = model.remainingWeeks[0] ?? null;
  const a = (id) => analysis?.get(id) || null;
  const o = (id) => odds?.byRoster?.[id] || null;

  // --- remaining schedule + strength of schedule ---
  const schedule = new Map(teams.map((t) => [t.rosterId, []]));
  for (const g of model.schedule) {
    if (!byId.has(g.a) || !byId.has(g.b)) continue;
    schedule.get(g.a).push({ week: g.week, opp: byId.get(g.b) });
    schedule.get(g.b).push({ week: g.week, opp: byId.get(g.a) });
  }
  const winPct = (t) => { const gp = t.wins + t.losses + t.ties; return gp ? (t.wins + t.ties / 2) / gp : 0.5; };
  const sosList = [];
  for (const [id, games] of schedule) {
    if (!games.length) continue;
    const oppMean = games.reduce((s, g) => s + sm.params[g.opp.rosterId].mean, 0) / games.length;
    const oppWinPct = games.reduce((s, g) => s + winPct(g.opp), 0) / games.length;
    sosList.push({ id, oppMean, oppWinPct });
  }
  sosList.sort((x, y) => y.oppMean - x.oppMean);
  const sos = new Map(sosList.map((s, i) => [s.id, { ...s, rank: i + 1, of: sosList.length }]));

  // --- this week's games, ranked by how much they swing the race ---
  const swing = (id) => {
    const x = o(id);
    return x && x.ifWinPct != null && x.ifLosePct != null ? x.ifWinPct - x.ifLosePct : 0;
  };
  const stakesFor = (t) => {
    const an = a(t.rosterId);
    const out = [];
    if (an?.pivotal?.winIn) out.push({ team: t, kind: 'win-in' });
    else if (an?.pivotal?.winInTB) out.push({ team: t, kind: 'win-in-tb' });
    if (an?.pivotal?.loseOut) out.push({ team: t, kind: 'lose-out' });
    return out;
  };
  const games = model.schedule
    .filter((g) => g.week === week && byId.has(g.a) && byId.has(g.b))
    .map((g) => {
      const A = byId.get(g.a);
      const B = byId.get(g.b);
      const aa = a(A.rosterId);
      const ab = a(B.rosterId);
      const byeLive = (t) => model.byes > 0 && o(t.rosterId)?.byePct != null
        && o(t.rosterId).byePct > 3 && o(t.rosterId).byePct < 97;
      let kind = 'other';
      if (isAlive(aa) && isAlive(ab)) kind = 'bubble';
      else if ((isAlive(aa) && ab?.status === 'eliminated') || (isAlive(ab) && aa?.status === 'eliminated')) kind = 'spoiler';
      else if (isAlive(aa) || isAlive(ab)) kind = 'contender';
      else if (byeLive(A) || byeLive(B)) kind = 'bye';
      return {
        week, a: A, b: B, kind,
        leverage: Math.abs(swing(A.rosterId)) + Math.abs(swing(B.rosterId)),
        swingA: o(A.rosterId), swingB: o(B.rosterId),
        winProbA: winProbability(sm.params[A.rosterId], sm.params[B.rosterId]),
        stakes: [...stakesFor(A), ...stakesFor(B)],
      };
    })
    .sort((x, y) => y.leverage - x.leverage);
  const gameOfWeek = games.length && (games[0].leverage >= 5 || games[0].stakes.length) ? games[0] : null;

  // Division leagues: a 👑 leader's real fight is with its own division, and the playoff
  // line is between WILDCARDS (division leaders are in regardless of where they're seeded).
  const leaders = new Set(model.divisions ? teams.filter((t) => a(t.rosterId)?.divLeader).map((t) => t.rosterId) : []);
  const wild = ranked.filter((t) => !leaders.has(t.rosterId));
  const wildSpots = Math.max(0, model.spots - leaders.size);
  const lastIn = model.divisions ? wild[wildSpots - 1] : ranked[model.spots - 1];
  const firstOut = model.divisions ? wild[wildSpots] : ranked[model.spots];
  const divisionRival = (t) => ranked
    .filter((x) => x.rosterId !== t.rosterId && x.division === t.division)
    .sort((x, y) => y.wp - x.wp || y.pf - x.pf)[0] || null;

  // --- tiebreaker watch: the teams on either side of the playoff (and bye) line ---
  const tbWatch = [];
  const pairs = [{ label: 'playoff', inside: lastIn, outside: firstOut }];
  if (model.byes) pairs.push({ label: 'bye', inside: ranked[model.byes - 1], outside: ranked[model.byes] });
  if (model.divisions) {
    for (const id of leaders) {
      const t = byId.get(id);
      pairs.push({ label: 'division', inside: t, outside: divisionRival(t) });
    }
  }
  for (const { label, inside, outside } of pairs) {
    if (!inside || !outside) continue;
    if (Math.abs(inside.wp - outside.wp) > 2 * model.gamesPerWeek) continue; // more than a week apart
    tbWatch.push({ line: label, inside, outside, detail: tiebreakDetail(inside, outside, model, tiebreaker, sm, weeks) });
  }

  // --- per-team tiebreaker note: vs the team it's actually fighting ---
  const tbNote = (rosterId) => {
    const t = byId.get(rosterId);
    const an = a(rosterId);
    if (!t || !an) return null;
    let rival;
    let context = 'playoff';
    if (leaders.has(rosterId)) {
      rival = divisionRival(t);
      context = 'division';
    } else if (an.status === 'clinched_bye' || (model.byes && ranked.findIndex((x) => x.rosterId === rosterId) < model.byes)) {
      const idx = ranked.findIndex((x) => x.rosterId === rosterId);
      rival = idx < model.byes ? ranked[model.byes] : ranked[model.byes - 1];
      context = 'bye';
    } else {
      const pool = model.divisions ? wild : ranked;
      const line = model.divisions ? wildSpots : model.spots;
      const idx = pool.findIndex((x) => x.rosterId === rosterId);
      rival = idx < line ? pool[line] : pool[line - 1];
    }
    if (!rival || rival.rosterId === rosterId) return null;
    return { rival, context, detail: tiebreakDetail(t, rival, model, tiebreaker, sm, weeks) };
  };

  return { week, weeks, schedule, sos, games, gameOfWeek, tbWatch, tbNote, scoreModel: sm };
}

// "vs Hangover Crew (10-1), vs Chase Bank (5-6)"
export function scheduleText(insights, rosterId) {
  const games = insights.schedule.get(rosterId) || [];
  return games.map((g) => `${g.opp.name} (${rec(g.opp)})`).join(', ');
}

// 🧗 / 🍰 tag for the hardest and easiest remaining schedules among teams still playing.
export function sosTag(insights, rosterId) {
  const s = insights.sos.get(rosterId);
  if (!s || s.of < 4) return '';
  if (s.rank === 1) return '🧗 toughest schedule left';
  if (s.rank <= Math.ceil(s.of / 4)) return '🧗 tough road';
  if (s.rank === s.of) return '🍰 easiest schedule left';
  if (s.rank > s.of - Math.ceil(s.of / 4)) return '🍰 soft schedule';
  return '';
}

// First-round matchups once seeding is final: #3 v #6, #4 v #5 in a 6-team bracket.
export function firstRound(ranked, spots, byes) {
  const out = [];
  for (let s = byes + 1, t = spots; s < t; s++, t--) out.push([ranked[s - 1], ranked[t - 1], s, t]);
  return out;
}
