/* Everything the screens say is derived here from window.FFCC. No drawing, no DOM.
   Where a sentence in the sample data disagrees with the sample's own numbers, the numbers win (see NOTES.md). */
const FFCC = window.FFCC, PL = FFCC.players;
const LG = Object.fromEntries(FFCC.leagues.map((l) => [l.id, l]));
const COLOR = { 'syn-d1': 'granite', 'syn-d2': 'harbor', 'syn-d3': 'summit', 'syn-r1': 'lantern', 'syn-r2': 'copper' };
const shortName = (l) => l.name.split(' ')[0];
const full = (id) => PL[id]?.name || 'Empty slot';
const last = (id) => { const n = full(id); return PL[id]?.pos === 'DEF' ? n : n.slice(n.indexOf(' ') + 1); };
/* Compact label. 39 of the 48 surnames in the sample are shared, so a bare surname would be ambiguous. */
const surnames = {}; for (const id in PL) (surnames[last(id)] ||= []).push(id);
const tag = (id) => (!PL[id] ? 'Empty slot' : PL[id].pos === 'DEF' ? full(id) : `${full(id)[0]}. ${last(id)}`);
const said = (id) => (PL[id] && surnames[last(id)].length === 1 ? last(id) : tag(id));
const POS_WORD = { QB: 'quarterback', RB: 'running back', WR: 'receiver', TE: 'tight end', K: 'kicker', DEF: 'defense' };
const POS_PLURAL = { QB: 'Quarterbacks', RB: 'Running backs', WR: 'Receivers', TE: 'Tight ends' };
const SLOT = { QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', FLEX: 'Flex', SUPER_FLEX: 'Superflex', K: 'K', DEF: 'DEF' };
const FITS = { QB: ['QB'], RB: ['RB'], WR: ['WR'], TE: ['TE'], K: ['K'], DEF: ['DEF'], FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'] };
const eligible = (slot, id) => FITS[slot].includes(PL[id].pos);
const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
const pct = (x) => (x < 1 ? 'under 1%' : x > 99 ? 'over 99%' : `${Math.round(x)}%`);
const signed = (x, d = 1) => (x > 0 ? '+' : x < 0 ? '\u2212' : '') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const listOf = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

/* The clock. The sample moment is Sunday 9:12 AM: Thursday is over, nothing else has kicked off. */
const NOW = 9 * 60 + 12;
const WINDOWS = [
  { order: 0, name: 'Thursday', time: '', locked: true },
  { order: 1, name: 'Sunday', time: '10:00 AM', at: 600, news: '8:30 AM', newsAt: 510 },
  { order: 2, name: 'Sunday', time: '1:25 PM', at: 805, news: '11:55 AM', newsAt: 715 },
  { order: 3, name: 'Sunday', time: '5:20 PM', at: 1040, news: '3:50 PM', newsAt: 950 },
  { order: 4, name: 'Monday', time: '5:15 PM', at: 2475, news: 'Monday, 3:45 PM', newsAt: 2385 },
];
const kickText = (o) => (o === 0 ? 'Played Thursday' : o === 4 ? 'Mon 5:15 PM' : WINDOWS[o].time);
const MINUTES_TO_LOCK = WINDOWS[1].at - NOW;

/* Win chance: same normal model that made the sample data, so any lineup can be scored live. */
const cdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
const points = (S) => sum(S, (s) => s.proj || 0);
const spread = (S) => Math.sqrt(sum(S, (s) => (s.sd || 0) ** 2));
const winOf = (S, l) => 100 * cdf((points(S) - l.matchup.oppProj) / Math.hypot(spread(S), l.matchup.oppSd));

/* Put the latest kickoffs in the widest slots. Same players, same points, more room if someone is ruled out. */
function keepLateFlex(S) {
  const out = S.map((s) => ({ ...s })), moves = [];
  for (let again = true; again;) {
    again = false;
    for (const f of out) for (const s of out) {
      if (FITS[f.slot].length <= FITS[s.slot].length || !f.id || !s.id || f.order === 0 || s.order === 0) continue;
      if (s.order > f.order && eligible(s.slot, f.id) && eligible(f.slot, s.id)) {
        const a = { ...f }, b = { ...s }; Object.assign(f, b, { slot: a.slot }); Object.assign(s, a, { slot: b.slot });
        moves.push({ up: b.id, down: a.id, slot: f.slot }); again = true;
      }
    }
  }
  return { S: out, moves };
}

/* One league's week: what is set, what can still be done now, and what a locked game already took off the table. */
const weekCache = {};
function week(l, off = '') { // off: ids of incoming players the owner chose to leave out
  const key = `${l.id}|${off}`; if (weekCache[key]) return weekCache[key];
  const m = l.matchup, R = Object.fromEntries(l.roster.map((r) => [r.id, r]));
  const open = (id) => R[id].order > 0;
  const all = m.changes.filter((c) => open(c.start) && open(c.sit)).sort((a, b) => b.points - a.points), legal = all.filter((c) => !off.includes(c.start));
  const gone = m.changes.filter((c) => !open(c.start) || !open(c.sit));
  const cur = m.current.starters;
  const swapped = cur.map((s) => { const c = legal.find((x) => x.sit === s.id); return c ? { slot: s.slot, ...R[c.start] } : { ...s }; });
  const flex = keepLateFlex(swapped), inLineup = new Set(flex.S.map((s) => s.id));
  const bench = l.roster.filter((r) => !inLineup.has(r.id) && !r.taxi);
  // Questionable starters: who could still replace them once the news is out, and is waiting worth it?
  const doubts = flex.S.filter((s) => s.status === 'Questionable' && s.order > 0).map((s) => {
    const can = bench.filter((b) => b.proj > 0 && b.order > 0 && eligible(s.slot, b.id)).sort((a, b) => b.proj - a.proj);
    const cover = can.find((b) => b.order >= s.order) || null, safe = can[0] || null, w = WINDOWS[s.order];
    const plays = s.proj / 0.93, c = cover ? cover.proj : 0; // the projection already carries a 7% discount for the tag
    const breakEven = safe && plays > c ? Math.max(0, Math.min(1, (plays - safe.proj) / (plays - c))) : 1;
    return { ...s, cover, safe, tooEarly: can.filter((b) => b.order < s.order && (!cover || b.proj > cover.proj)), news: w.news, newsOut: w.newsAt <= NOW, breakEven };
  });
  const win0 = winOf(cur, l), win1 = winOf(flex.S, l);
  return (weekCache[key] = { l, m, R, all, legal, gone, cur, best: flex.S, moves: flex.moves, bench, doubts, now: { total: points(cur), win: win0 }, top: { total: points(flex.S), win: win1 },
    swing: Math.hypot(spread(flex.S), m.oppSd) });
}
/* Which of two in three, one in five ... is nearest. Avoids percentages we cannot support. */
const oddsWords = (p) => [[0.1, 'one in ten'], [0.2, 'one in five'], [0.25, 'one in four'], [1 / 3, 'one in three'], [0.5, 'even'], [2 / 3, 'two in three'], [0.75, 'three in four'], [0.8, 'four in five'], [0.9, 'nine in ten']].sort((a, b) => Math.abs(a[0] - p) - Math.abs(b[0] - p))[0][1];

/* Running order for game day. Everything locks at the same minute, so the tie break is how much the week matters:
   leagues where the playoffs are still open (10% to 90%) first, then the bigger gain. */
const ORDER_RULE = 'Leagues where your playoff spot is still open come first, then the bigger gain.';
const inRace = (l) => l.playoffPct > 10 && l.playoffPct < 90;
const byStakes = (a, b) => inRace(b) - inRace(a) || (week(b).top.win - week(b).now.win) - (week(a).top.win - week(a).now.win);
const RUN = { gameday: [...FFCC.leagues].sort(byStakes).map((l) => l.id), offseason: ['syn-d2', 'syn-d1', 'syn-d3', 'syn-r1', 'syn-r2'] };

const typicalMiss = 6; // from the sample: projections miss by about 6 points a week for a typical starter
function lineupStory(id) {
  const l = LG[id], w = week(l), names = w.legal.map((c) => full(c.start)), out = w.legal.map((c) => full(c.sit));
  const doubt = w.doubts.find((d) => w.legal.some((c) => c.start === d.id));
  const stake = l.playoffPct > 90 ? `You are ${l.record} and all but in the playoffs, so this is about seeding.` : l.playoffPct < 10 ? `You are ${l.record} with a ${pct(l.playoffPct)} shot at the playoffs. It is still one minute of work.` : `You are ${l.record} with a ${pct(l.playoffPct)} shot at the playoffs, so this week counts.`;
  const small = Math.min(...w.legal.map((c) => c.points));
  return {
    id: `lineup-${id}`, league: id, kind: 'lineup', title: `Start ${listOf(names)}`, short: `${words[w.legal.length][0].toUpperCase() + words[w.legal.length].slice(1)} lineup ${w.legal.length > 1 ? 'swaps' : 'swap'}`,
    sit: `Sit ${listOf(out)}.`, minutes: w.legal.length, due: 600, dueText: '10:00 AM', from: w.now.win, to: w.top.win,
    why: [...w.legal.map((c) => `${said(c.start)} projects ${c.points.toFixed(1)} points above ${said(c.sit)} in this league's scoring.`), stake],
    unknown: doubt ? `${said(doubt.id)} is listed Questionable. ${doubt.newsOut ? 'The inactive list for his game came out at 8:30 and this sample does not include it, so check his name first.' : `His status is public at ${doubt.news}.`}` : `A typical starter lands about ${typicalMiss} points away from his projection.`,
    confidence: doubt || small <= 3 ? 'Medium' : 'High', view: 'lineup',
  };
}
/** Is it right to wait for a Questionable player? Compares him, his late cover and the safe early option. */
const waitWords = (d) => (d.breakEven > 0.95 ? 'no risk in waiting, you will know before his game locks.' : d.cover ? `wait for him, unless you think he is more likely than ${oddsWords(d.breakEven)} to sit.` : `a gamble. Start him only if you are better than ${oddsWords(1 - d.breakEven)} sure he plays.${d.safe ? ` Otherwise keep ${said(d.safe.id)}.` : ''}`);
function checkStory() {
  const who = RUN.gameday.flatMap((id) => week(LG[id]).doubts.filter((d) => !d.newsOut).map((d) => ({ ...d, league: id })));
  if (!who.length) return null;
  return { id: 'check', league: who[0].league, also: who.slice(1).map((d) => d.league), kind: 'check', title: `Check ${listOf(who.map((d) => said(d.id)))} at 11:55`, short: 'Two names to check',
    sit: 'Inactive lists for the 1:25 games come out then.', minutes: who.length, due: 715, dueText: '11:55 AM', who,
    why: who.map((d) => `${said(d.id)}: ${waitWords(d)}`),
    unknown: 'Whether either one plays. A Questionable tag says little on its own.', confidence: 'High', view: 'lineup' };
}
const T = FFCC.trade, giveP = T.give[0].id, getP = T.get[0].id, PICK = T.give[1];
function tradeStory(season) {
  const g = LG[T.league];
  return { id: 'trade', league: T.league, kind: 'trade', title: `Ask ${T.partner.manager} about ${full(getP)}`, short: `Offer ${T.partner.manager} a trade`, sit: `Offer ${full(giveP)} and your ${PICK.pick}.`, minutes: 5,
    due: season === 'gameday' ? 9 * 1440 : 1440, dueText: season === 'gameday' ? 'Deadline in 9 days' : 'Before the rookie draft', why: [`Your running backs rank ${g.depth.RB.rank} of ${g.of}. Your receivers rank ${g.depth.WR.rank} of ${g.of}.`, `${T.partner.manager} gains about ${T.them.points.delta} points a week now, so there is a reason to say yes.`], unknown: T.unknown[0], confidence: T.confidence, view: 'trade' };
}
/** What passing on a back costs: how many good ones are left, and how many should reach the turn after next. */
function backsLeft() {
  const n = nextMine(pickNo() - 1), after = n && nextMine(n.pick), good = pool().filter((p) => p.pos === 'RB' && p.tier <= 4); if (!after || !good.length) return '';
  const e = sum(good, (p) => lasts(p, pickNo(), after.pick));
  return `${Cap(words[good.length])} good running back${good.length > 1 ? 's are' : ' is'} left. Expect ${e < 0.75 ? 'almost none' : `about ${words[Math.round(e)]}`} to last until ${after.label}.`;
}
function draftStory() { // live: DR is the draft room in views.js
  const o = onClock(), n = nextMine(pickNo() - 1), away = n ? n.pick - pickNo() : 0;
  const title = !o ? 'The Harbor draft is over' : isMine() ? `You are on the clock at ${o.label}` : !n ? 'You have no picks left' : away === 1 ? `You pick next, at ${n.label}` : `You pick in ${away}, at ${n.label}`;
  return { id: 'draft', league: FFCC.draft.league, kind: 'draft', title, short: 'Make your rookie pick', sit: 'Running back is thin and tight end is weak on your roster.', minutes: 2, due: 0, dueText: 'Now', why: [backsLeft(), runNote()].filter(Boolean), unknown: 'Rookies vary widely. About half the picks in this range never become starters.', confidence: 'Medium', view: 'draft' };
}
function planStory() {
  const l = LG[FFCC.outlook.league], S = l.matchup.best.starters.map((s) => PL[s.id].age).filter(Boolean);
  return { id: 'plan', league: l.id, kind: 'plan', title: 'Commit to the rebuild', short: 'Choose a three-year plan', sit: 'It costs you next season and gives the best third year.', minutes: 10, due: 7 * 1440, dueText: 'This week',
    why: [`The roster ranked ${nth(l.strengthRank)} of ${l.of} in strength and went ${l.record} through week ${FFCC.week - 1}.`, `Your best lineup averages ${(sum(S) / S.length).toFixed(1)} years old, so the core can still be there in 2029.`], unknown: 'The ranges overlap in every year after the first. Read them as direction, not odds.', confidence: 'Medium', view: 'team' };
}
const STORIES = {
  gameday: [...RUN.gameday.filter((id) => week(LG[id]).legal.length).map(lineupStory), checkStory(), tradeStory('gameday')].filter(Boolean),
  get offseason() { return [draftStory(), tradeStory('offseason'), planStory()]; },
};

/* Players who matter in more than one of your games, given the lineups as they stand. */
function watchList(lineupFor) {
  const m = new Map(), add = (id, lid, side, s) => { if (!id || PL[id].pos === 'DEF' || PL[id].pos === 'K') return; const e = m.get(id) || { id, order: s.order, proj: 0, at: {} }; e.at[lid] = side; e.proj = Math.max(e.proj, s.proj); m.set(id, e); };
  for (const l of FFCC.leagues) { for (const s of lineupFor(l)) add(s.id, l.id, 'for', s); for (const s of l.matchup.oppStarters) if (m.get(s.id)?.at[l.id] !== 'for') add(s.id, l.id, 'against', s); }
  return [...m.values()].filter((e) => Object.keys(e.at).length > 1 && e.order > 0).sort((a, b) => Object.keys(b.at).length - Object.keys(a.at).length || b.proj - a.proj).slice(0, 7);
}

/* Trade: the four quantities stay separate. Dropping the pick changes two of them, by the sample's own pick rule
   (850 today, 90% of that in two years). */
const PICK_LATER = PICK.value * 0.9;
const STEPS = [
  { key: 'open', name: 'Open with', text: `${full(giveP)} straight up`, pick: false },
  { key: 'target', name: 'Settle at', text: `Add your ${PICK.pick}`, pick: true },
];
function tradeAt(step) {
  const plus = step === 'open' ? 1 : 0, you = { market: T.you.market.delta + plus * PICK.value, points: T.you.points.delta, title: T.you.title.delta, future: Math.round(T.you.future.delta + plus * PICK_LATER) };
  const them = { market: -you.market, points: T.them.points.delta, title: T.them.title.delta, future: -you.future };
  const blend = { now: T.blend.now, future: Math.round((T.blend.future + plus * PICK_LATER / 900) * 100) / 100 };
  return { you, them, blend };
}
/* The verdict weighs two things only: this season's title chance and value in two years. One "point" is one point of
   title chance, or 900 of value in two years. Below one point the gain is too small to act on. */
function verdict(w, blend) {
  const now = w * blend.now, later = (1 - w) * blend.future, v = now + later;
  return { now, later, v, level: v >= 2 ? 2 : v >= 1 ? 1 : 0 };
}
const flipAt = (blend) => (blend.future - 1) / (blend.future - blend.now);        // your weight on this season where it stops being worth it
const themFrom = (t) => -t.them.future / 900 / (t.them.title - t.them.future / 900); // their weight on this season from which they gain

/* Rookie draft */
const D = FFCC.draft, RK = Object.fromEntries(D.prospects.map((p) => [p.id, p]));
const ME = 'Night Shift';
const NEED = { Thin: 1.15, Weak: 1.1, Set: 1 };
const upper = (z) => (z > 6 ? 0 : 1 - cdf(z));
/** Chance that a prospect who is still there at pick `from` is also there at pick `to`. */
function lasts(p, from, to) { if (!to || to <= from) return 1; const a = upper((from - 0.5 - p.adp) / p.sd), b = upper((to - 0.5 - p.adp) / p.sd); return a <= 1e-9 ? 0 : Math.min(1, b / a); }
const chanceWords = (c) => (c < 0.05 ? 'under 5%' : c > 0.95 ? 'over 95%' : `about ${Math.round(c * 20) * 5}%`);
const nextMine = (after) => D.order.find((o) => o.pick > after && o.team === ME) || null;
/** Two-pick look-ahead: value now, plus the best value we can expect at our next pick. Needs nudge value by at most 15%. */
function advise(pool, pick) {
  const next = nextMine(pick), u = (p) => p.value * NEED[D.needs[p.pos]];
  const later = (skip) => { if (!next) return 0; let miss = 1, e = 0; for (const p of [...pool].sort((a, b) => u(b) - u(a))) { if (p.id === skip) continue; const c = lasts(p, pick + 1, next.pick); e += u(p) * c * miss; miss *= 1 - c; if (miss < 0.01) break; } return e; };
  return [...pool].sort((a, b) => u(b) - u(a)).slice(0, 10).map((p) => ({ p, score: u(p) + later(p.id), last: next ? lasts(p, pick + 1, next.pick) : 0 })).sort((a, b) => b.score - a.score);
}

/** Before our turn there is no single answer, only a list: the best players with at least a one in ten chance to reach us. */
function wishList(pool, now, n = 3) {
  const next = nextMine(now - 1); if (!next) return [];
  return pool.map((p) => ({ p, c: lasts(p, now, next.pick) })).filter((x) => x.c >= 0.1).sort((a, b) => b.p.value * NEED[D.needs[b.p.pos]] - a.p.value * NEED[D.needs[a.p.pos]]).slice(0, n);
}

/* Player pages. The sample headlines contradict the sample games, so the read is computed. */
const INTEL = Object.fromEntries(FFCC.intel.map((i) => [i.id, i]));
function usageRead(i) {
  const avg = (a, k) => sum(a, (g) => g[k]) / a.length, all = avg(i.games, 'points') - avg(i.games, 'expected'), l4 = i.games.slice(-4), four = avg(l4, 'points') - avg(l4, 'expected');
  return { all, four, points: avg(i.games, 'points'), expected: avg(i.games, 'expected'), inside: i.games.filter((g) => g.points >= i.range.floor && g.points <= i.range.ceil).length };
}
const ownedIn = (id) => FFCC.leagues.filter((l) => l.roster.some((r) => r.id === id)).map((l) => l.id);
