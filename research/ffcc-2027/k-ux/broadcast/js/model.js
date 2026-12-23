/* Everything the screens say is derived here from window.FFCC. No drawing, no DOM.
   Line-ups, moves and chances come from the shared FFCC_BRAIN. This file decides what to ask it, what to remember, and how to say it. */
const FFCC = window.FFCC, PL = FFCC.players, B = window.FFCC_BRAIN.make(FFCC), cdf = window.FFCC_BRAIN.cdf;
const LG = Object.fromEntries(FFCC.leagues.map((l) => [l.id, l]));
const COLOR = { 'syn-d1': 'granite', 'syn-d2': 'harbor', 'syn-d3': 'summit', 'syn-r1': 'lantern', 'syn-r2': 'copper' };
/** A short name that no other league shares: the first word that is only in this league's name. */
const shortName = (() => {
  const dull = /^(the|a|an|of|and|my|our|league|dynasty|redraft)$/i, parts = (l) => l.name.split(/\s+/), out = {};
  for (const l of FFCC.leagues) { const others = FFCC.leagues.filter((o) => o !== l).flatMap(parts).map((w) => w.toLowerCase()); out[l.id] = parts(l).find((w) => !dull.test(w) && !others.includes(w.toLowerCase())) || l.name; }
  return (l) => out[l.id];
})();
const full = (id) => PL[id]?.name || 'Empty slot';
const last = (id) => { const n = full(id); return PL[id]?.pos === 'DEF' ? n : n.slice(n.indexOf(' ') + 1); };
/* Compact label. Many surnames in the sample are shared, so a bare surname is only used where it is the only one. */
const surnames = {}; for (const id in PL) (surnames[last(id)] ||= []).push(id);
const tag = (id) => (!PL[id] ? 'Empty slot' : PL[id].pos === 'DEF' ? full(id) : `${full(id)[0]}. ${last(id)}`);
const said = (id) => (PL[id] && surnames[last(id)].length === 1 ? last(id) : tag(id));
const POS_WORD = { QB: 'quarterback', RB: 'running back', WR: 'receiver', TE: 'tight end', K: 'kicker', DEF: 'defense' };
const POS_PLURAL = { QB: 'Quarterbacks', RB: 'Running backs', WR: 'Receivers', TE: 'Tight ends' };
const SLOT = { QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', FLEX: 'Flex', SUPER_FLEX: 'Superflex', K: 'K', DEF: 'DEF' };
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
const pct = (x) => (x < 1 ? 'under 1%' : x > 99 ? 'over 99%' : `about ${Math.round(x)}%`);
const signed = (x, d = 1) => (x > 0 ? '+' : x < 0 ? '\u2212' : '') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const plus = (x) => signed(Math.round(x), 0);
const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const listOf = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

/* ---------- The clock ---------- */
const minutes = (text) => { const m = /(\d+):(\d+) ([AP])M/.exec(text); return ((+m[1] % 12) + (m[3] === 'P' ? 12 : 0)) * 60 + +m[2]; };
const clock = (t, half = true) => `${((Math.floor(t / 60) + 11) % 12) + 1}:${String(t % 60).padStart(2, '0')}${half ? (t % 1440 < 720 ? ' AM' : ' PM') : ''}`;
const span = (t) => (t < 60 ? `${t} minutes` : `${Math.floor(t / 60)} h ${t % 60} min`);
/* Kickoff windows by `order`. The inactive list for a game comes out 90 minutes before it. */
const WINDOWS = [['Thursday', 0], ['Sunday', 600], ['Sunday', 805], ['Sunday', 1040], ['Monday', 2475]].map(([name, at], order) => ({ order, name, at, locked: !order, newsAt: at - 90 }));
const kickText = (o) => (o === 0 ? 'Played Thursday' : o === 4 ? `Mon ${clock(2475)}` : clock(WINDOWS[o].at));
const newsText = (o) => `${o === 4 ? 'Monday ' : ''}${clock(WINDOWS[o].newsAt, o > 1)}`;
let NOW = minutes(FFCC.now.gameday);
const minsToLock = () => WINDOWS[1].at - NOW;

/* ---------- What the page remembers ----------
   iOS reloads a web app that was in the background, and that is exactly when he comes back from Sleeper. So everything he
   decided is kept in this browser. A plan is only finished when he has ticked its moves: this app cannot write to Sleeper. */
const S = { view: 'home', moment: 'gameday', hit: false, hitAt: [], league: null, picked: false, theme: 'auto', plan: {}, set: {}, flip: {}, done: {}, did: {}, seasons: 0, player: null, story: null, tell: false, all: false };
const KEPT = ['moment', 'hit', 'hitAt', 'theme', 'plan', 'set', 'flip', 'done', 'did', 'seasons'], BOX = 'ffcc-broadcast', STAMP = `${FFCC.season}/${FFCC.week}/${FFCC.now.gameday}`;
function save() { try { localStorage.setItem(BOX, JSON.stringify({ stamp: STAMP, ...Object.fromEntries(KEPT.map((k) => [k, S[k]])) })); } catch { /* private mode: it lasts as long as the page */ } }
function recall() {
  let m = null; try { m = JSON.parse(localStorage.getItem(BOX)); } catch { return; }
  if (!m || m.stamp !== STAMP) return;
  for (const k of KEPT) if (typeof m[k] === typeof S[k] && m[k] !== null) S[k] = m[k];
  const here = (id, line) => LG[id] && Array.isArray(line) && line.every((x) => !x || B.man(LG[id], x));
  for (const id in S.plan) if (!here(id, S.plan[id].line) || !here(id, S.plan[id].base) || !Array.isArray(S.plan[id].moves)) delete S.plan[id];
  for (const id in S.set) if (!here(id, S.set[id])) delete S.set[id];
  S.hitAt = S.hitAt.filter((id) => LG[id]); ruleOut(S.hit); fold();
}

/* ---------- A starter who cannot play: the shared 8:31 moment ---------- */
const HIT = FFCC.moments.ruledOut, OUT = new Set();
function ruleOut(on) { S.hit = !!on; OUT.clear(); if (on) OUT.add(HIT.id); NOW = minutes(on ? HIT.at : FFCC.now.gameday); }
const cannot = (l, id) => { const p = B.man(l, id); return !!p && !p.played && (OUT.has(id) || p.status === 'Out' || p.status === 'Bye'); };
const outOf = (l) => l.roster.filter((p) => cannot(l, p.id)).map((p) => p.id);

/* ---------- What Sleeper has, and what is still to be set there ---------- */
/** The seats after the moves he has ticked. Sleeper swaps two starters when one takes the other's slot, and so does this. */
function partly(p) { const a = [...p.base]; for (const m of p.moves) if (m.done) { const j = a.indexOf(m.in); if (j >= 0) a[j] = a[m.at]; a[m.at] = m.in; } return a; }
const inSleeper = (l) => (S.plan[l.id] ? partly(S.plan[l.id]) : S.set[l.id] || B.seats(l.matchup.current.starters));
const leftIn = (id) => (S.plan[id] ? S.plan[id].moves.filter((m) => !m.done).length : 0);
const listed = () => RUN.gameday.filter((id) => S.plan[id]);
const toSet = () => sum(listed(), leftIn);
/** Finished plans leave the list when the next one begins. */
function fold() { for (const id in S.plan) if (!leftIn(id)) { S.set[id] = partly(S.plan[id]); delete S.plan[id]; } }
function drop(id) { const p = S.plan[id]; if (!p) return; S.set[id] = partly(p); delete S.plan[id]; delete S.did[id]; }
function plan(l, line, pairs, must = false) {
  fold(); const base = inSleeper(l), moves = B.moves(copies(l).seat, base, line).filter((m) => m.in).map((m) => ({ ...m, done: false }));
  if (moves.length) S.plan[l.id] = { base, line, moves, must, pairs: pairs.map(({ start, sit, points, must: m }) => ({ start, sit, points, must: m })), title: `Start ${listOf(pairs.map((c) => full(c.start)))}` };
  delete S.did[l.id];
}

/* ---------- One league's week, asked of the shared brain ---------- */
const SMALL = 2;  // points a week. Less than this is "about the same", and such a change starts switched off.
const GIVE = 10;  // how far off a win chance can easily be, either way. An assumption, stated on Home.
/** Missing is not zero. A starter without a projection keeps his place and is counted at his season average, because the brain needs a number. */
const gap = (p) => !!p && !num(p.proj), usual = (id) => (num(PL[id].ppg) ? PL[id].ppg : 8);
const copyCache = {}, weekCache = {};
function copies(l) {
  const key = `${l.id}|${[...OUT]}`; if (copyCache[key]) return copyCache[key]; if (!l.roster.some(gap)) return (copyCache[key] = { seat: l, calc: l });
  const start = new Set(B.seats(l.matchup.current.starters)), held = (p) => gap(p) && start.has(p.id) && !cannot(l, p.id);
  const calc = { ...l, roster: l.roster.map((p) => (held(p) ? { ...p, proj: usual(p.id), sd: num(p.sd) ? p.sd : 6, plays: num(p.plays) ? p.plays : 1 } : p)) };
  return (copyCache[key] = { calc, seat: { ...calc, roster: calc.roster.map((p, i) => (held(l.roster[i]) ? { ...p, played: true } : p)) } });
}
const chanceOf = (l, line, o = {}) => B.chance(copies(l).calc, line, { out: outOf(l), ...o });
/** The brain picks by projection. Its own chance() sees more: a man who may not play, and whom nobody could replace in time, can be worth
    less than a sure one. Where that is 2 points or more, the sure one goes in. (In Lantern the shared `risk` field names the same swap.) */
function sure(seat, calc, line, opt) {
  const shaky = line.filter((id) => { const p = id && B.man(seat, id); return p && !p.played && p.plays < 0.9 && !opt.out.includes(id); }); if (!shaky.length) return line;
  const have = B.chance(calc, line, opt).expected, can = seat.roster.filter((r) => !line.includes(r.id) && !r.taxi && !r.played && r.proj > 0 && !opt.out.includes(r.id)).sort((a, b) => b.proj * b.plays - a.proj * a.plays);
  let best = { up: SMALL - 1e-9, line };
  for (const id of shaky) { let tries = 0; for (const r of can) { const next = B.seat(seat, line, [...line.filter((x) => x && x !== id), r.id]); if (!next) continue; const up = B.chance(calc, next, opt).expected - have; if (up > best.up) best = { up, line: next }; if (++tries === 3) break; } }
  return best.line;
}
function week(l) {
  const base = inSleeper(l), flip = S.flip[l.id] || [], key = [l.id, base, flip, [...OUT]].join('|'); if (weekCache[key]) return weekCache[key];
  const { seat, calc } = copies(l), opt = { out: outOf(l) }, ask = (line, o) => B.chance(calc, line, { ...opt, ...o }), without = (line, cs) => [...line.filter((x) => x && !cs.some((c) => c.sit === x)), ...cs.map((c) => c.start)];
  const hole = base.filter((id) => !id || cannot(l, id)), best = sure(seat, calc, B.best(seat, { ...opt, from: base }) || base, opt);
  const now = ask(base, hole.length ? { replace: false } : {}), kept = hole.length ? ask(base) : now; // nobody looks after a hole until he does; for single swaps it counts as filled
  const all = B.changes(calc, base, best, opt).map((c) => {
    const must = !c.sit || cannot(l, c.sit), one = B.seat(seat, base, without(base, [c])), points = must ? B.man(calc, c.start).proj : one ? ask(one).expected - kept.expected : c.points;
    return { ...c, must, points, same: !must && points < SMALL };
  }).sort((a, b) => b.must - a.must || b.points - a.points);
  const off = all.filter((c) => !c.must && c.same !== flip.includes(c.start)), legal = all.filter((c) => !off.includes(c)), must = all.filter((c) => c.must);
  const pick = (cs) => (!cs.length ? base : cs.length === all.length ? best : B.seat(seat, base, without(base, cs)) || best), moves = (line) => B.moves(seat, base, line).filter((m) => m.in);
  const line = pick(legal), first = pick(must), bare = hole.filter((id) => id && !must.some((c) => c.sit === id));
  return (weekCache[key] = { l, base, all, off, legal, must, hole, bare, now, line, top: legal.length ? ask(line) : now, moves: moves(line), only: must.length ? { ...ask(first), line: first, moves: moves(first) } : null });
}
/** The lineup as it stands: what Sleeper has (win), what it could be (to), and how many moves are still to be ticked (left). */
function lineupState(l) {
  const w = week(l), left = leftIn(l.id), to = left ? chanceOf(l, S.plan[l.id].line) : w.top, line = left ? S.plan[l.id].line : w.line;
  return { w, left, line, hole: w.hole.length > 0, open: !left && w.legal.length > 0, win: w.now.win, to: to.win, gain: Math.round(to.win - w.now.win) };
}
/** Questionable starters of a line-up: when the news comes, and who could still go in then. */
function doubtsOf(l, line) {
  const { seat } = copies(l), out = outOf(l);
  return line.map((id) => id && B.man(l, id)).filter((p) => p && p.status === 'Questionable' && !p.played && !OUT.has(p.id)).map((p) => {
    const rest = line.map((x) => (x === p.id ? null : x)), can = l.roster.filter((b) => !b.taxi && !b.played && b.proj > 0 && !line.includes(b.id) && !out.includes(b.id) && B.seat(seat, rest, [...rest.filter(Boolean), b.id])).sort((a, b) => b.proj * b.plays - a.proj * a.plays);
    return { ...p, cover: can.find((b) => b.order >= p.order) || null, early: can.find((b) => b.order < p.order) || null, newsOut: WINDOWS[p.order].newsAt <= NOW };
  });
}

/* ---------- How a chance is said ----------
   The lab found single-game chances hardly better than a coin, so a level is rounded to five and carries its doubt. A gain is
   rounded by itself: two rounded levels can differ by five when the swap adds two. Near the ends, words. */
const win5 = (x) => Math.min(90, Math.max(10, Math.round(x / 5) * 5)), near = (x) => x >= 10 && x <= 90;
const odds = (x) => (x < 10 ? 'under 10%' : x > 90 ? 'over 90%' : `about ${win5(x)}%`), roughly = (x) => (near(x) ? `, give or take ${GIVE}` : '');
/** Height on the wall and in the field: the stretch from 15 to 90, so that a gain of five can be seen. The ends are held. */
const yp = (v) => Math.min(98, Math.max(2, 100 * (v - 15) / 75));
/** A Questionable tag in one line: how often such men play, and when it is known. */
const tagNote = (p) => `Questionable: ${Math.round(100 * p.plays)}% of such men play. ${WINDOWS[p.order].newsAt <= NOW ? 'The inactive list is out, so check his name.' : `News at ${newsText(p.order)}.`}`;

/* ---------- Running order ----------
   Everything locks at the same minute, so the tie break is how much the week matters: leagues where the playoffs are still open
   (10% to 90%) first, then the bigger gain. Taken from the sample as it came, so the bars never change places. */
const ORDER_RULE = 'Leagues where your playoff spot is still open come first, then the bigger gain.';
const inRace = (l) => l.playoffPct > 10 && l.playoffPct < 90, worth = (l) => week(l).top.win - week(l).now.win;
const RUN = { gameday: [...FFCC.leagues].sort((a, b) => inRace(b) - inRace(a) || worth(b) - worth(a)).map((l) => l.id), offseason: ['syn-d2', 'syn-d1', 'syn-d3', 'syn-r1', 'syn-r2'].filter((id) => LG[id]) };
recall();

const typicalMiss = 6; // from the sample: projections miss by about 6 points a week for a typical starter
const ACTIONS = { gameday: Object.fromEntries(FFCC.actions.gameday.map((a) => [a.id, a])), offseason: Object.fromEntries(FFCC.actions.offseason.map((a) => [a.id, a])) };
function lineupStory(id, held) {
  const l = LG[id], st = lineupState(l), p = S.plan[id];
  if (held.includes(id) && (st.hole || (st.left && p.must))) return null; // that is the first story's job
  if (!st.left && !st.open) return S.did[id] ? { id: `lineup-${id}`, league: id, kind: 'lineup', done: true, title: S.did[id], short: '', sit: '', idle: '', why: [], unknown: '', minutes: 1, due: 600, confidence: 'High' } : null;
  const pairs = st.left ? p.pairs : st.w.legal, doubt = doubtsOf(l, st.line).find((d) => pairs.some((c) => c.start === d.id)), small = Math.min(...pairs.map((c) => c.points)), n = pairs.length;
  const stake = l.playoffPct > 90 ? `You are ${l.record} and all but in the playoffs, so this is about seeding.` : l.playoffPct < 10 ? `You are ${l.record}, so the playoffs are nearly out of reach. It is still a minute of work.` : `You are ${l.record} and the playoffs are ${odds(l.playoffPct)}, so this week counts.`;
  return { id: `lineup-${id}`, league: id, kind: 'lineup', left: st.left, pairs, title: `Start ${listOf(pairs.map((c) => full(c.start)))}`, short: `${words[n][0].toUpperCase() + words[n].slice(1)} ${n > 1 ? 'swaps' : 'swap'} in ${shortName(l)}`, sit: `Sit ${listOf(pairs.map((c) => full(c.sit)))}.`,
    minutes: st.left || st.w.moves.length, due: 600, dueText: clock(600), gain: st.gain, idle: `You give away about ${st.gain} in your chance to win.`, why: [stake],
    unknown: doubt ? `${said(doubt.id)}: ${tagNote(doubt)}` : `A typical starter lands about ${typicalMiss} points away from his projection.`, confidence: doubt || small <= 3 ? 'Medium' : 'High', view: 'lineup' };
}
/** The shared "have a plan" call: a man who may well sit, in the line-ups as they should be. Nothing to do now but to look again. */
function checkStory() {
  const all = RUN.gameday.flatMap((id) => doubtsOf(LG[id], lineupState(LG[id]).line).filter((d) => !d.newsOut && d.plays < 0.9).map((d) => ({ ...d, league: id }))); if (!all.length) return null;
  const o = Math.min(...all.map((d) => d.order)), who = all.filter((d) => d.order === o), names = [...new Set(who.map((d) => d.id))], at = newsText(o);
  return { id: `check-${o}`, league: who[0].league, also: who.slice(1).map((d) => d.league), kind: 'check', at, who, title: names.length === 1 ? `Have a plan if ${full(names[0])} sits` : `Check ${listOf(names.map(said))} at ${at}`, short: `Look at ${listOf(names.map(said))} at ${at}`,
    sit: `Such men play ${Math.round(100 * who[0].plays)}% of the time. The inactive list comes out at ${at}.`, idle: `If he sits and you miss it, that spot scores zero${who.length > 1 ? ` in ${words[who.length]} leagues` : ''}.`, minutes: 2, due: WINDOWS[o].newsAt, dueText: clock(WINDOWS[o].newsAt),
    why: who.map((d) => `${shortName(LG[d.league])}: ${d.cover ? `${full(d.cover.id)} would go in, about ${Math.round(d.cover.proj)} points instead of ${Math.round(d.proj)}.` : 'nobody on your bench plays late enough to replace him.'}`), unknown: 'Whether he plays. Nobody outside the team knows more than the injury report.', confidence: 'High', view: 'lineup' };
}
/* Trade. One verdict from one rule: what a weekly point costs in next year's value, against the most you want to pay for it. */
const T = FFCC.trade, V = T.verdict, getP = T.get[0].id, they = T.partner.manager;
const costOf = (o) => (o === T.steps.target ? V.costPerPoint : Math.max(0, -o.you.later / o.you.points));
const wordAt = (o, limit) => (o === T.steps.target && limit === V.limit ? V.word : costOf(o) <= 0.75 * limit ? 'Offer it' : costOf(o) <= 1.25 * limit ? 'Too close to call' : 'Leave it');
const assetName = (a, own = 'your') => (a.pick ? `${own} ${a.pick}` : full(a.id));
function tradeStory() {
  const a = ACTIONS[S.moment].trade, open = T.steps.open.give.map((x) => assetName(x)); if (!a || !LG[T.league]) return null;
  return { id: 'trade', league: T.league, kind: 'trade', title: a.title, short: `Ask ${they} about ${said(getP)}`, sit: `${V.word}. Open with ${listOf(open)} alone.`, idle: `Your ${POS_PLURAL[T.rank.pos].toLowerCase()} stay ${nth(T.rank.before)} of ${T.rank.of}.`, minutes: a.minutes, due: S.moment === 'gameday' ? 9 * 1440 : 1440, dueText: a.due, why: T.why, unknown: T.unknown[0], confidence: T.confidence === 'Good' ? 'High' : 'Medium', view: 'trade' };
}
function draftStory() {
  const a = ACTIONS.offseason.pick; if (!a || !LG[a.league]) return null;
  return { id: 'draft', league: a.league, kind: 'draft', title: a.title, short: 'Make your first-round pick', sit: a.impact.replace('Top of your list: ', 'The top of your list is ') + '.', idle: `When the ${a.due} are gone, Sleeper picks for you.`, minutes: 2, due: 0, dueText: 'Now', why: a.why, unknown: a.unknown, confidence: a.confidence, view: 'draft' };
}
function planStory() {
  const a = ACTIONS.offseason.window; if (!a || !LG[a.league]) return null;
  return { id: 'plan', league: a.league, kind: 'plan', done: S.seasons > 0, title: a.title, short: `Decide the direction of ${shortName(LG[a.league])}`, sit: FFCC.outlook.sight[0].text, idle: 'Nothing breaks today. Trades and picks keep pulling in two directions.', minutes: a.minutes, due: 7 * 1440, dueText: a.due, why: a.why, unknown: a.unknown, confidence: a.confidence, view: 'team' };
}
/** One player out, several line-ups broken: one story, replaced once, ticked off league by league. */
function scratchStory() {
  const id = HIT.id, at = S.hitAt; if (!S.hit || !at.length) return null;
  const st = at.map((x) => lineupState(LG[x])), fills = at.map((x, i) => [x, (S.plan[x]?.must ? S.plan[x].pairs : st[i].w.must).find((c) => c.sit === id)]), left = sum(at, (x) => (S.plan[x]?.must ? leftIn(x) : 0)), done = st.every((w) => !w.hole) && !left;
  return { id: 'scratch', league: at[0], also: at.slice(1), kind: 'scratch', who: id, fills, left, done, title: `${full(id)} is out`, short: `Replace ${last(id)}`, sit: `He starts for you in ${listOf(at.map((x) => shortName(LG[x])))}.`, idle: `That spot scores zero in ${words[at.length]} ${at.length > 1 ? 'leagues' : 'league'}.`,
    minutes: at.length, due: 600, dueText: clock(600), why: fills.map(([x, c]) => (c ? `${shortName(LG[x])}: ${full(c.start)} goes in, about ${Math.round(c.points)} points.` : `${shortName(LG[x])}: nobody on your bench can take the spot.`)), unknown: 'Whether the man who replaces him gets the full workload.', confidence: 'High', view: 'lineup' };
}
function stories(moment) {
  if (moment !== 'gameday') return [draftStory(), tradeStory(), planStory()].filter(Boolean);
  const out = scratchStory(); return [out, ...RUN.gameday.map((id) => lineupStory(id, out ? S.hitAt : [])), checkStory(), tradeStory()].filter(Boolean);
}
const isDone = (s) => !!s.done || !!S.done[s.id];

/* Players who matter in more than one of your games, given the lineups as they stand. */
function watchList(lineOf) {
  const m = new Map(), add = (id, lid, side, s) => { if (!id || !s || ['DEF', 'K'].includes(PL[id].pos)) return; const e = m.get(id) || { id, order: s.order, proj: 0, at: {} }; e.at[lid] = side; e.proj = Math.max(e.proj, s.proj || 0); m.set(id, e); };
  for (const l of FFCC.leagues) { for (const id of lineOf(l)) add(id, l.id, 'for', B.man(l, id)); for (const s of l.matchup.oppStarters) if (m.get(s.id)?.at[l.id] !== 'for') add(s.id, l.id, 'against', s); }
  return [...m.values()].filter((e) => Object.keys(e.at).length > 1 && e.order > 0).sort((a, b) => Object.keys(b.at).length - Object.keys(a.at).length || b.proj - a.proj).slice(0, 7);
}

/* Rookie draft */
const D = FFCC.draft, RK = Object.fromEntries(D.prospects.map((p) => [p.id, p]));
const ME = FFCC.leagues[0].standings.find((s) => s.me).name;
const upper = (z) => (z > 6 ? 0 : 1 - cdf(z));
/** Chance that a prospect who is still there at pick `from` is also there at pick `to`. */
function lasts(p, from, to) { if (!to || to <= from) return 1; const a = upper((from - 0.5 - p.adp) / p.sd), b = upper((to - 0.5 - p.adp) / p.sd); return a <= 1e-9 ? 0 : Math.min(1, b / a); }
const nextMine = (after) => D.order.find((o) => o.pick > after && o.team === ME) || null;

const INTEL = Object.fromEntries(FFCC.intel.map((i) => [i.id, i]));
const ownedIn = (id) => FFCC.leagues.filter((l) => l.roster.some((r) => r.id === id)).map((l) => l.id);
S.league = RUN.gameday[0]; S.player = FFCC.intel[0].id;
