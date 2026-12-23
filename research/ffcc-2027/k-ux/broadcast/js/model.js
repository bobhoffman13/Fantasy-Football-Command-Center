/* Everything the screens say is derived here from window.FFCC. No drawing, no DOM.
   Where a sentence in the sample data disagrees with the sample's own numbers, the numbers win (see REPORT.md). */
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
let NOW = 9 * 60 + 12;
const WINDOWS = [
  { order: 0, name: 'Thursday', time: '', locked: true },
  { order: 1, name: 'Sunday', time: '10:00 AM', at: 600, news: '8:30 AM', newsAt: 510 },
  { order: 2, name: 'Sunday', time: '1:25 PM', at: 805, news: '11:55 AM', newsAt: 715 },
  { order: 3, name: 'Sunday', time: '5:20 PM', at: 1040, news: '3:50 PM', newsAt: 950 },
  { order: 4, name: 'Monday', time: '5:15 PM', at: 2475, news: 'Monday, 3:45 PM', newsAt: 2385 },
];
const kickText = (o) => (o === 0 ? 'Played Thursday' : o === 4 ? 'Mon 5:15 PM' : WINDOWS[o].time);
const minsToLock = () => WINDOWS[1].at - NOW;

/* Win chance: same normal model that made the sample data, so any lineup can be scored live. */
const cdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
const points = (S) => sum(S, (s) => s.proj || 0);
const spread = (S) => Math.sqrt(sum(S, (s) => (s.sd || 0) ** 2));
const winOf = (S, l) => 100 * cdf((points(S) - l.matchup.oppProj) / Math.hypot(spread(S), l.matchup.oppSd));

/* A win chance is a rough number. The lab found single-game chances hardly better than a coin (Brier 0.236 against 0.250), so
   the app rounds to the nearest five and always says how sure it is. The width of "give or take" is ASSUMED: it is what
   happens to the chance when a whole team's projection is off by 7 points. */
const DOUBT = 7, GIVE = 10;
/** Height on the wall. Every chance in play sits between 15 and 90, so the field shows that stretch and no empty ends. */
const yp = (v) => Math.min(98, Math.max(2, 100 * (v - 15) / 75));
const win5 = (x) => Math.min(95, Math.max(5, Math.round(x / 5) * 5));
const odds = (x) => (x < 10 ? 'under 10%' : x > 90 ? 'over 90%' : `about ${win5(x)}%`), roughly = (x) => (x < 10 || x > 90 ? '' : `, give or take ${GIVE}`);
const reach = (S, l) => [-DOUBT, DOUBT].map((e) => 100 * cdf((points(S) - l.matchup.oppProj + e) / Math.hypot(spread(S), l.matchup.oppSd)));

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

/* How often would this swap turn out right? Both scores are uncertain, so a small edge in projection is a coin flip.
   Coin flips are shown but never counted: they start switched off and the yellow line ignores them. */
const rightOdds = (a, b) => cdf((a.proj - b.proj) / Math.hypot(a.sd, b.sd));
const FLIP = 0.58;
/** Odds in words a person uses. Nothing here deserves a decimal. */
const lean = (p) => (p < FLIP ? 'Coin flip' : p < 0.71 ? 'Right 2 in 3' : p < 0.78 ? 'Right 3 in 4' : p < 0.86 ? 'Right 4 in 5' : 'Right 9 in 10');
const flipsOf = (l) => week(l).all.filter((c) => c.p < FLIP).map((c) => c.start);
const plan = (l) => week(l, flipsOf(l).join());

/* A starter who cannot play. The sample has none, so the page offers a moment in which one is ruled out at 9:31. */
const OUT = new Set();
const hit = (s) => (OUT.has(s.id) ? { ...s, proj: 0, floor: 0, ceil: 0, sd: 0, status: 'Out' } : s);
const startsHim = (id) => FFCC.leagues.filter((l) => l.matchup.current.starters.some((s) => s.id === id && s.order > 0));
const SCRATCH = [...new Set(FFCC.leagues.flatMap((l) => l.matchup.current.starters.map((s) => s.id)))].filter((id) => PL[id] && !['K', 'DEF', 'QB'].includes(PL[id].pos)).sort((a, b) => startsHim(b).length - startsHim(a).length || PL[b].ppg - PL[a].ppg)[0];
function ruleOut(id) { OUT.clear(); if (id) OUT.add(id); NOW = 9 * 60 + (id ? 31 : 12); }
/** Best way to fill his spot: a bench player who fits it, or one who fits the spot of a starter who can move over. */
function fillHole(l, R, cur, hole, swaps) {
  const inn = new Set(cur.map((s) => s.id)), going = new Set(swaps.map((c) => c.sit)); let best = null, top = -1;
  for (const b of Object.values(R)) {
    if (inn.has(b.id) || b.taxi || !(b.order > 0) || !(b.proj > 0)) continue;
    const via = eligible(hole.slot, b.id) ? null : cur.find((y) => y.order > 0 && y.id !== hole.id && !going.has(y.id) && eligible(hole.slot, y.id) && eligible(y.slot, b.id));
    const worth = b.proj - (swaps.find((c) => c.start === b.id)?.points || 0); // he may already be planned for another spot
    if (via !== undefined && worth > top) { top = worth; best = { start: b.id, sit: hole.id, points: b.proj, must: true, via: via?.id }; }
  }
  return best;
}

/* One league's week: what is set, what can still be done now, and what a locked game already took off the table. */
const weekCache = {};
function week(l, off = '') { // off: ids of incoming players the owner chose to leave out
  const key = `${l.id}|${off}|${[...OUT]}`; if (weekCache[key]) return weekCache[key];
  const m = l.matchup, R = Object.fromEntries(l.roster.map((r) => [r.id, hit(r)])), cur = m.current.starters.map(hit);
  const open = (id) => R[id].order > 0;
  const swaps = m.changes.filter((c) => open(c.start) && open(c.sit) && !OUT.has(c.start)).map((c) => (OUT.has(c.sit) ? { ...c, points: R[c.start].proj, must: true } : c));
  const hole = cur.find((s) => OUT.has(s.id) && s.order > 0 && !swaps.some((c) => c.sit === s.id)), fill = hole && fillHole(l, R, cur, hole, swaps); if (fill) { const k = swaps.findIndex((c) => c.start === fill.start); if (k >= 0) swaps.splice(k, 1); swaps.push(fill); }
  const all = swaps.map((c) => ({ ...c, p: c.must ? 1 : rightOdds(R[c.start], R[c.sit]) })).sort((a, b) => !!b.must - !!a.must || b.points - a.points), legal = all.filter((c) => c.must || !off.includes(c.start));
  const gone = m.changes.filter((c) => !open(c.start) || !open(c.sit));
  const swapped = cur.map((s) => { const c = legal.find((x) => x.sit === s.id); return c ? { slot: s.slot, ...R[c.via || c.start] } : { ...s }; });
  for (const c of legal) if (c.via) { const k = swapped.findIndex((s, i) => s.id === c.via && cur[i].id === c.via); swapped[k] = { slot: swapped[k].slot, ...R[c.start] }; }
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
  return (weekCache[key] = { l, m, R, all, legal, gone, cur, best: flex.S, moves: flex.moves, bench, doubts, now: { total: points(cur), win: win0, reach: reach(cur, l) }, top: { total: points(flex.S), win: win1, reach: reach(flex.S, l) },
    swing: Math.hypot(spread(flex.S), m.oppSd) });
}
/* Which of two in three, one in five ... is nearest. Avoids percentages we cannot support. */
const oddsWords = (p) => [[0.1, 'one in ten'], [0.2, 'one in five'], [0.25, 'one in four'], [1 / 3, 'one in three'], [0.5, 'even'], [2 / 3, 'two in three'], [0.75, 'three in four'], [0.8, 'four in five'], [0.9, 'nine in ten']].sort((a, b) => Math.abs(a[0] - p) - Math.abs(b[0] - p))[0][1];

/* Running order for game day. Everything locks at the same minute, so the tie break is how much the week matters:
   leagues where the playoffs are still open (10% to 90%) first, then the bigger gain. */
const ORDER_RULE = 'Leagues where your playoff spot is still open come first, then the bigger gain.';
const inRace = (l) => l.playoffPct > 10 && l.playoffPct < 90;
const byStakes = (a, b) => inRace(b) - inRace(a) || (plan(b).top.win - plan(b).now.win) - (plan(a).top.win - plan(a).now.win);
const RUN = { gameday: [...FFCC.leagues].sort(byStakes).map((l) => l.id), offseason: ['syn-d2', 'syn-d1', 'syn-d3', 'syn-r1', 'syn-r2'] };

const typicalMiss = 6; // from the sample: projections miss by about 6 points a week for a typical starter
function lineupStory(id) {
  const l = LG[id], w = plan(l), names = w.legal.map((c) => full(c.start)), out = w.legal.map((c) => full(c.sit));
  const doubt = w.doubts.find((d) => w.legal.some((c) => c.start === d.id));
  const stake = l.playoffPct > 90 ? `You are ${l.record} and all but in the playoffs, so this is about seeding.` : l.playoffPct < 10 ? `You are ${l.record}, so the playoffs are nearly out of reach. It is still one minute of work.` : `You are ${l.record} and the playoffs are ${odds(l.playoffPct)}, so this week counts.`;
  const small = Math.min(...w.legal.map((c) => c.points));
  return {
    id: `lineup-${id}`, league: id, kind: 'lineup', title: `Start ${listOf(names)}`, short: `${words[w.legal.length][0].toUpperCase() + words[w.legal.length].slice(1)} lineup ${w.legal.length > 1 ? 'swaps' : 'swap'}`,
    sit: `Sit ${listOf(out)}.`, minutes: w.legal.length, due: 600, dueText: '10:00 AM', from: w.now.win, to: w.top.win,
    idle: `You go in at ${odds(w.now.win)} instead of ${odds(w.top.win)}.`,
    why: [stake],
    unknown: doubt ? `${said(doubt.id)} is listed Questionable. ${doubt.newsOut ? 'The inactive list for his game came out at 8:30 and this sample does not include it, so check his name first.' : `His status is public at ${doubt.news}.`}` : `A typical starter lands about ${typicalMiss} points away from his projection.`,
    confidence: doubt || small <= 3 ? 'Medium' : 'High', view: 'lineup',
  };
}
function checkStory() {
  const who = RUN.gameday.flatMap((id) => plan(LG[id]).doubts.filter((d) => !d.newsOut).map((d) => ({ ...d, league: id })));
  if (!who.length) return null;
  return { id: 'check', league: who[0].league, also: who.slice(1).map((d) => d.league), kind: 'check', title: `Check ${listOf(who.map((d) => said(d.id)))} at 11:55`, short: 'Two names to check',
    sit: 'Inactive lists for the 1:25 games come out then.', idle: who.length > 1 ? 'If one of them sits, his spot scores zero.' : 'If he sits and you miss it, his spot scores zero.', minutes: who.length, due: 715, dueText: '11:55 AM', who,
    why: who.map((d) => (d.cover ? `${shortName(LG[d.league])}: if ${said(d.id)} is out, start ${said(d.cover.id)}. He plays in the same window.` : `${shortName(LG[d.league])}: if ${said(d.id)} is out, nobody on your bench plays late enough to replace him.`)),
    unknown: 'Whether either one plays. A Questionable tag says little on its own.', confidence: 'High', view: 'lineup' };
}
const T = FFCC.trade, giveP = T.give[0].id, getP = T.get[0].id, PICK = T.give[1];
function tradeStory(season) {
  const g = LG[T.league];
  return { id: 'trade', league: T.league, kind: 'trade', title: `Ask ${T.partner.manager} about ${full(getP)}`, short: `Offer ${T.partner.manager} a trade`, sit: `Offer ${full(giveP)} and your ${PICK.pick}.`, idle: `Your receivers stay ${nth(g.depth.WR.rank)} of ${g.of}, and ${last(giveP)} turns ${Math.floor(PL[giveP].age) + 1} before next season.`, minutes: 5,
    due: season === 'gameday' ? 9 * 1440 : 1440, dueText: season === 'gameday' ? 'Deadline in 9 days' : 'Before the rookie draft', why: [`Your running backs rank ${g.depth.RB.rank} of ${g.of}. Your receivers rank ${g.depth.WR.rank} of ${g.of}.`, `${T.partner.manager}'s backs rank 10th. This makes her stronger now.`], unknown: T.unknown[0], confidence: T.confidence, view: 'trade' };
}
function draftStory() {
  return { id: 'draft', league: FFCC.draft.league, kind: 'draft', title: 'You are on the clock at 1.09', idle: 'When the 90 seconds are gone, Sleeper picks for you.', short: 'Make your first-round pick', sit: 'Your running backs are thin and a Tier 2 back is still there.', minutes: 2, due: 0, dueText: 'Now', why: ['Running back is thin and tight end is weak on your roster.', 'The best back is very unlikely to last until your next pick at 2.09.'], unknown: 'Rookies vary widely. About half the picks in this range never become starters.', confidence: 'Medium', view: 'draft' };
}
function planStory() {
  const l = LG[FFCC.outlook.league], S = l.matchup.best.starters.map((s) => PL[s.id].age).filter(Boolean);
  return { id: 'plan', league: l.id, kind: 'plan', title: 'Commit to the rebuild', short: 'Choose a three-year plan', sit: 'It costs you next season and gives the best third year.', idle: 'Nothing breaks today. Picks and trades keep pulling in two directions.', minutes: 10, due: 7 * 1440, dueText: 'This week',
    why: [`The roster ranked ${nth(l.strengthRank)} of ${l.of} in strength and went ${l.record} through week ${FFCC.week - 1}.`, `Your best lineup averages ${(sum(S) / S.length).toFixed(1)} years old, so the core can still be there in 2029.`], unknown: 'The ranges overlap in every year after the first. Read them as direction, not odds.', confidence: 'Medium', view: 'team' };
}
/** One player out, several lineups broken: one story, fixed once. */
function scratchStory() {
  const id = [...OUT][0]; if (!id) return null;
  const at = RUN.gameday.filter((x) => week(LG[x]).cur.some((s) => s.id === id)), fills = at.map((x) => [x, plan(LG[x]).legal.find((c) => c.sit === id)]);
  return { id: 'scratch', league: at[0], also: at.slice(1), kind: 'scratch', who: id, fills, title: `${full(id)} is out`, short: `${last(id)} is out`, sit: `He starts for you in ${listOf(at.map((x) => shortName(LG[x])))}.`, idle: `That spot scores zero in ${words[at.length]} ${at.length > 1 ? 'leagues' : 'league'}.`,
    minutes: at.length, due: 600, dueText: '10:00 AM', why: fills.map(([x, c]) => (c ? `${shortName(LG[x])}: ${full(c.start)} goes in, about ${c.points.toFixed(0)} points.` : `${shortName(LG[x])}: nobody on your bench can take the spot.`)), unknown: 'Whether his replacement gets the full workload.', confidence: 'High', view: 'lineup' };
}
const storyCache = {};
function stories(moment) {
  const key = moment + [...OUT]; if (storyCache[key]) return storyCache[key];
  if (moment !== 'gameday') return (storyCache[key] = [draftStory(), tradeStory('offseason'), planStory()]);
  const out = scratchStory(), held = out ? [out.league, ...out.also] : [];
  return (storyCache[key] = [out, ...RUN.gameday.filter((id) => !held.includes(id) && plan(LG[id]).legal.length).map(lineupStory), checkStory(), tradeStory('gameday')].filter(Boolean));
}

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

/* Player pages. The sample headlines contradict the sample games, so the read is computed. */
const INTEL = Object.fromEntries(FFCC.intel.map((i) => [i.id, i]));
function usageRead(i) {
  const avg = (a, k) => sum(a, (g) => g[k]) / a.length, all = avg(i.games, 'points') - avg(i.games, 'expected'), l4 = i.games.slice(-4), four = avg(l4, 'points') - avg(l4, 'expected');
  return { all, four, points: avg(i.games, 'points'), expected: avg(i.games, 'expected'), inside: i.games.filter((g) => g.points >= i.range.floor && g.points <= i.range.ceil).length };
}
const ownedIn = (id) => FFCC.leagues.filter((l) => l.roster.some((r) => r.id === id)).map((l) => l.id);
