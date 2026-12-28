// The formula registry. Every derived number of world v2 is the result of one of these. `words` is the plain-language rule (CALCS.md is generated from it);
// `run(inputs, env)` is deterministic: the same inputs give the same JSON result. Ids starting with "eng." call the repository's trade engine
// (prototypes/trade, prototypes/dynasty/analysis.mjs) through engine.mjs; they take league / clock / team ids and re-open the league from source.
import { readFileSync } from 'node:fs';
import { rng, normal } from '../../test/shared/js/prng.mjs';
import { optimalLineup } from '../../test/shared/js/lineup.mjs';
import { normalCdf, third } from '../trade/c-picks/picks.mjs';
import * as A from '../dynasty/analysis.mjs';
import { buySell } from '../trade/d-trades/targets.mjs';
import { label as assetLabel } from '../trade/d-trades/trades.mjs';
import * as E from './engine.mjs';
import { SOURCE, leaguesDynasty } from './source.mjs';

const PPG = JSON.parse(readFileSync(new URL('../trade/shared/params/ppg.json', import.meta.url)));
export const rd = (x, d = 2) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : x);
const sum = (l, f = (x) => x) => l.reduce((s, x) => s + f(x), 0), mean = (l) => (l.length ? sum(l) / l.length : 0);
const sdWeek = (pos, pts) => (pos === 'K' || pos === 'DEF' ? 3.5 : PPG.pos[pos].weeklySd.intercept + PPG.pos[pos].weeklySd.slope * pts);
const strip = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' ? rd(v, 3) : v)));

export const FORMULAS = {};
// opts.since: 'v2.1' = a formula added in v2.1 (left out of the v2 documents, so v2 stays byte-identical); opts.words21: corrected wording used by the v2.1 documents
const def = (id, words, run, opts = {}) => { FORMULAS[id] = { id, words, run, ...opts }; };
export const wordsFor = (f, version) => (version === 'v2' ? f.words : f.words21 ?? f.words);
export const formulasFor = (version) => Object.values(FORMULAS).filter((f) => version !== 'v2' || !f.since);

// ================================================================== arithmetic
def('math.sub', 'a minus b.', ({ a, b }) => rd(a - b, 4));
def('math.mix', 'p times a plus (1 - p) times b: an expected value over two outcomes.', ({ p, a, b }) => rd(p * a + (1 - p) * b, 4));
def('math.mul', 'a times b.', ({ a, b }) => rd(a * b, 4));
def('math.ratio', 'a divided by b.', ({ a, b }) => rd(a / b, 4));

// ================================================================== standings and draft order
def('standings.rank', 'Teams are ranked by wins (more first), then points scored (more first). Rank 1 is the best record.', ({ teams }) => {
  const order = [...teams].sort((a, b) => b.w - a.w || b.pf - a.pf).map((t) => t.id), rank = {}; order.forEach((id, i) => { rank[id] = i + 1; });
  return { order, rank };
});
def('draft.order', 'Rookie-draft order of round 1 under the league rule. Teams outside the playoffs pick first: by record (worst first, ties: fewer points scored) or, under the Max PF rule, by fewest possible points (lowest first). Playoff teams follow in order of how far they went (earliest exit first, champion last). Result: team id -> slot.', ({ teams, playoffTeams, rule, playoffFinish }) => {
  const order = [...teams].sort((a, b) => b.w - a.w || b.pf - a.pf).map((t) => t.id), inPlay = order.slice(0, playoffTeams), out = teams.filter((t) => !inPlay.includes(t.id));
  const first = rule === 'maxPf' ? [...out].sort((a, b) => a.maxPf - b.maxPf) : [...out].sort((a, b) => a.w - b.w || a.pf - b.pf);
  const seq = [...first.map((t) => t.id), ...playoffFinish], slots = {}; seq.forEach((id, i) => { slots[id] = i + 1; });
  if (seq.length !== teams.length || new Set(seq).size !== teams.length || playoffFinish.some((id) => !inPlay.includes(id))) throw new Error('draft.order: playoff finish does not match the standings');
  return { slots };
});

// ================================================================== weekly lineup and win chance
def('lineup.best', 'The best legal lineup: players are taken from the highest projection down and kept only if a legal slot is still free (flex slots included). A player projected at 0 never starts. total = sum of the starters\' projections.', ({ slots, players }) => {
  const l = optimalLineup(players, slots, (p) => p.pts, { atLeast: 0.01 });
  return { total: rd(l.total, 2), starters: l.starters.map((s) => ({ slot: s.slot, id: s.player ? s.player.id : null, pts: s.player ? s.player.pts : 0, pos: s.player ? s.player.pos : null })), bench: l.bench.map((p) => p.id) };
});
def('lineup.sd', 'Spread of one weekly lineup score: the square root of the sum of squared weekly spreads of its starters. A starter\'s spread = intercept + slope x projection by position (the repository\'s public curve, ppg.json); kicker or defense 3.5.', ({ starters }) => rd(Math.sqrt(sum(starters.filter((s) => s.id), (s) => sdWeek(s.pos, s.pts) ** 2)), 2));
def('win.prob', 'Chance that team A outscores team B: the normal curve of (A projected - B projected) over the square root of (spread A squared + spread B squared).', ({ muA, muB, sdA, sdB }) => rd(normalCdf((muA - muB) / Math.sqrt(sdA ** 2 + sdB ** 2)), 3));
def('injury.playChance', 'Chance a player plays, read from his LAST practice report in an assumed table (source playOdds: Full 0.95, Limited 0.6, DNP 0.1). Not measured. A player ruled out has 0.', ({ practice, table, out }) => (out ? 0 : table[practice[practice.length - 1]]));
def('week.lineupChange', 'Your lineup as set now (a base fact) against the best lineup after a roster move. delta = best total - set total, sums of projections. A player projected at 0 (ruled out) scores 0 in the set lineup.', ({ slots, set, players, add = [] }) => {
  const byId = new Map(players.map((p) => [p.id, p])), setIds = Object.values(set).flat(), now = sum(setIds, (id) => byId.get(id).pts);
  const best = optimalLineup([...players, ...add], slots, (p) => p.pts, { atLeast: 0.01 });
  const setStarters = Object.entries(set).flatMap(([slot, ids]) => ids.map((id) => ({ slot, id, pts: byId.get(id).pts, pos: byId.get(id).pos })));
  return { setStarters, setTotal: rd(now, 2), bestTotal: rd(best.total, 2), delta: rd(best.total - now, 2), starters: best.starters.map((s) => ({ slot: s.slot, id: s.player ? s.player.id : null, pts: s.player ? s.player.pts : 0, pos: s.player ? s.player.pos : null })), bench: best.bench.map((p) => p.id) };
});

// ================================================================== redraft season simulation (the engine only handles dynasty leagues)
def('sim.season', 'Plays the rest of a redraft season 2,000 times per seed, five seeds. A team\'s weekly score is a normal draw around its points per game so far (spread 20). Opponents rotate by the circle method. Playoff teams are the top N by wins then points. 4 teams: 1v4, 2v3, final. 6 teams: seeds 1 and 2 have byes; 3v6 and 4v5; then reseeded semifinals and final. Reported for your team: playoff chance and title chance as the mean over the five seeds, with the lowest and highest seed as the range.', ({ teams, games, played, playoffTeams, me, seeds, sims, sd }) => {
  const n = teams.length, left = games - played, avgOf = teams.map((t) => t.pf / played);
  const runSeed = (seed) => {
    const r = rng(seed), g = () => normal(r); let makes = 0, titles = 0;
    for (let s = 0; s < sims; s++) {
      const wins = teams.map((t) => t.w), pts = teams.map((t) => t.pf);
      for (let wk = 0; wk < left; wk++) {
        const rot = teams.map((_, i) => i).slice(1); for (let k = 0; k < wk % (n - 1); k++) rot.unshift(rot.pop());
        const order = [0, ...rot];
        for (let i = 0; i < n / 2; i++) { const a = order[i], b = order[n - 1 - i], sa = avgOf[a] + sd * g(), sb = avgOf[b] + sd * g(); pts[a] += sa; pts[b] += sb; if (sa > sb) wins[a]++; else wins[b]++; }
      }
      const top = teams.map((_, i) => i).sort((a, b) => wins[b] - wins[a] || pts[b] - pts[a]).slice(0, playoffTeams);
      if (top.includes(me)) makes++;
      const play = (a, b) => (avgOf[a] + sd * g() > avgOf[b] + sd * g() ? a : b);
      let champ;
      if (playoffTeams === 4) champ = play(play(top[0], top[3]), play(top[1], top[2]));
      else { const a = play(top[2], top[5]), b = play(top[3], top[4]), rest = [a, b].sort((x, y) => top.indexOf(x) - top.indexOf(y)); champ = play(play(top[0], rest[1]), play(top[1], rest[0])); }
      if (champ === me) titles++;
    }
    return { playoffs: makes / sims, title: titles / sims };
  };
  const res = seeds.map(runSeed), pack = (k) => ({ p: rd(mean(res.map((x) => x[k])), 3), lo: rd(Math.min(...res.map((x) => x[k])), 3), hi: rd(Math.max(...res.map((x) => x[k])), 3) });
  return { playoffs: pack('playoffs'), title: pack('title') };
});

// ================================================================== urgency and confidence
def('clock.minutes', 'Minutes from now to a deadline: days ahead x 1440 + deadline time of day - now time of day (all in minutes).', ({ nowH, nowM, days, h, m }) => days * 1440 + h * 60 + m - (nowH * 60 + nowM));
def('urgency.order', 'Decisions are ordered by minutes left (soonest first); at the same moment the one with more projected points at stake comes first.', ({ items }) => ({ order: [...items].sort((a, b) => a.minutes - b.minutes || b.stake - a.stake).map((x) => x.id) }));
def('confidence.points', 'Confidence in a lineup call: z = |points gained| / spread of the lineup score. z under 0.1 is low, 0.1 to 0.25 medium, above 0.25 fairly high (cut-offs are a JUDGEMENT; one weekly score is noisy).', ({ delta, sd }) => { const z = Math.abs(delta) / sd; return { z: rd(z, 3), level: z < 0.1 ? 'low' : z < 0.25 ? 'medium' : 'fairly high' }; });

// ================================================================== engine-backed
const open = (o) => E.openLeague(o.league, o.clock, { me: o.me ?? 1, seed: o.seed ?? 1, mode: o.mode ?? null, slots: o.slots ?? null });
const withTypes = (ctx) => { ctx.teamTypes = Object.fromEntries(leaguesDynasty[ctx.leagueId].teams.map((t) => [t.id, t.archetype])); return ctx; };
const find = (D, team, key) => D.assetsOf(D.team.get(team)).find((a) => (typeof a === 'object' && a.round !== undefined ? `${a.season}.${a.round}.${a.origRosterId}` : String(a)) === String(key));

def('eng.odds', 'The trade engine\'s season simulation (300 runs) is run with five seeds for every team of the league. The chance shown is the mean over the five seeds; the range is the lowest and highest seed. "lineup" is the engine\'s expected weekly lineup score (it counts how often each player is available).', ({ league, clock }) => {
  const ctxs = E.SEEDS.map((seed) => open({ league, clock, seed })), out = {};
  for (const t of ctxs[0].built.L.teams) {
    const rows = ctxs.map((c) => c.D.profile(t.rosterId)), pack = (k) => ({ p: rd(mean(rows.map((r) => r[k])), 3), lo: rd(Math.min(...rows.map((r) => r[k])), 3), hi: rd(Math.max(...rows.map((r) => r[k])), 3) });
    out[t.rosterId] = { title: pack('title'), playoffs: pack('playoffs'), lineup: rd(mean(rows.map((r) => r.lineup)), 2) };
  }
  return out;
});

def('eng.prices', 'For every rostered player: [market price today, expected value in a year] from the trade engine, on the engine\'s price scale (the rank of the list value turned into a price on the curve of real accepted trades; next-year value = price times the market\'s average drift, tilted by age only as far as the engine trusts it). Whole numbers.', ({ league, clock }) => {
  const c = open({ league, clock }), out = {};
  for (const t of c.built.L.teams) for (const id of t.players) { const w = c.D.worth(String(id)); out[id] = [Math.round(w.price), Math.round(w.later)]; }
  return out;
});

def('eng.assess', 'The engine\'s reading of one team: direction label and mode (contend / retool / rebuild), the title window (a JUDGEMENT text of the dynasty prototype), title-chance signals, lineup rank and bench rank, position-by-position rank and notes (thin, old, hurt), the three players expected to lose the most value in a year, and draft-capital rank. Every number is the engine\'s.', ({ league, clock, team }) => {
  const ctx = withTypes(open({ league, clock, me: team })), v = A.teamView(ctx), sig = v.sig, st = v.lineup.starters.filter((s) => s.age != null);
  return strip({
    label: v.direction.label, mode: v.mode, window: v.window.state, windowText: v.window.text,
    signals: { titleTimes: sig.titleTimes, nowRank: sig.nowRank, laterRank: sig.laterRank, avgAge: rd(sig.age, 1), picks: sig.picks, firsts: sig.firsts, capitalRank: sig.capitalRank },
    lineup: { points: rd(v.lineup.points, 1), rank: v.lineup.rank, benchRank: v.lineup.benchRank, of: v.lineup.of, starterAge: rd(sum(st, (s) => s.age) / Math.max(1, st.length), 1) },
    positions: v.positions.map((p) => ({ pos: p.pos, rank: p.rank, tag: p.tag, points: rd(p.points, 1), leader: rd(p.leader, 1), backup: rd(p.backup, 1), age: p.age == null ? null : rd(p.age, 1), notes: p.notes.map(A.invented) })),
    aging: v.aging.slice(0, 3).map((a) => ({ id: a.id, now: Math.round(a.now), later: Math.round(a.later), keeps: rd(a.keeps, 2) })),
    capital: { count: v.picks.mine.count, firsts: v.picks.mine.firsts, rank: v.picks.mine.rank, of: v.picks.ranked, state: v.picks.state },
  });
});

// one incoming or proposed offer, as the product would show it
def('eng.offer', 'An offer evaluated by the trade engine: market price of both sides (A), value left after a year (B), weekly lineup points and title chance for you (C), the legal lineup before and after, forced cuts, how the other manager reads it, the engine\'s answer (accept / ask / counter / no) with six written answers, the same offer under the other mode, and one-piece changes that close the gap. Every number is the engine\'s.', async ({ league, clock, partner, give, get, me = 1 }) => {
  const ctx = withTypes(open({ league, clock, me })), D = ctx.D, ev = await A.evaluateOffer(ctx, { partner, give, get }, { deep: false });
  const other = ctx.mode === 'contend' ? 'build' : 'contend', teamName = (id) => ctx.built.L.teams.find((t) => t.rosterId === id)?.name ?? `team ${id}`;
  const ord = { 1: '1st', 2: '2nd', 3: '3rd' }, lab = (k) => (typeof k === 'string' ? (D.who(k)?.name ?? k) : `${k.season} ${ord[k.round]} (${teamName(k.origRosterId)})`);
  const say = (v) => (v.kind === 'add' ? (v.side === 'theirs' ? `ask for ${lab(v.a)} as well` : `add ${lab(v.a)} from your side`) : v.kind === 'remove' ? (v.side === 'theirs' ? `leave them ${lab(v.out)}` : `keep ${lab(v.out)}`) : `ask for ${lab(v.a)} instead of ${lab(v.out)}`);
  const ch = (v) => (v ? { text: say(v), points: v.points, later: Math.round(v.later), level: v.level, works: v.works, price: Math.round(v.price) } : null);
  if (!ev.change || !ev.change.legal) return strip({ say: 'impossible', legal: { ok: false, problems: ev.change?.problems ?? ev.lines } });
  const ev2 = await A.evaluateOffer(withTypes(open({ league, clock, me, mode: other })), { partner, give, get }, { deep: false });
  const cs = A.counterSearch(ctx, ev.offer), col = ev.columns, acc = col.accept, nm = (x) => (x ? x.name : null);
  return strip({
    say: ev.say, partnerName: ev.partnerName, give: ev.give, get: ev.get, mode: ctx.mode,
    hold: { points: 0, title: col.hold.title, nextYear: Math.round(col.hold.nextYear) },
    accept: { points: acc.points, title: acc.title, titleBefore: acc.titleBefore, wins: acc.wins, nextYear: Math.round(acc.nextYear), marketGive: Math.round(acc.marketGive), marketGet: Math.round(acc.marketGet), cuts: acc.cuts.length },
    legal: { ok: true, totalBefore: ev.change.before.total, totalAfter: ev.change.after.total, rows: ev.change.rows.filter((r) => r.changed).map((r) => ({ slot: r.slot, before: nm(r.before), after: nm(r.after), beforePpg: r.before?.ppg ?? 0, afterPpg: r.after?.ppg ?? 0 })), cuts: ev.change.cuts.length, activeAfter: ev.change.activeAfter, limit: ev.change.limit },
    values: { market: { give: Math.round(ev.values.market.give), get: Math.round(ev.values.market.get), net: Math.round(ev.values.market.net) }, nextYearNet: Math.round(ev.values.nextYear.net), points: ev.values.yours.points },
    plausibility: { level: ev.plausibility.level, words: ev.plausibility.words, plus: ev.plausibility.plus.map((x) => x.text), minus: ev.plausibility.minus.map((x) => x.text) },
    sender: { ok: ev.sender.ok, level: ev.sender.level, why: ev.sender.why }, partnerView: { label: ev.partnerView.label, mode: ev.partnerView.mode, reasons: ev.partnerView.reasons },
    answers: { do: ev.answers.do, why: ev.answers.why, theyAgree: ev.answers.theyAgree, givingUp: ev.answers.givingUp, couldChange: ev.answers.couldChange, confidence: { level: ev.answers.confidence.level, text: ev.answers.confidence.text, decider: ev.answers.confidence.decider } },
    flip: { mode: other, say: ev2.say, points: ev2.columns?.accept?.points ?? null, nextYear: ev2.columns?.accept ? Math.round(ev2.columns.accept.nextYear) : null },
    counter: { works: cs.works.map(ch), cover: ch(cs.cover), near: ch(cs.near), checked: cs.checked },
  });
});

// a bundle of trades (one or several partners) evaluated together
def('eng.scenario', 'A bundle of trades (legs with one or several partners) evaluated together by the engine for your team: weekly lineup points, title chance before and after, value left after a year, and the market price of your draft capital before and after (sum of the engine\'s price of each pick you hold).', ({ league, clock, legs, me = 1 }) => {
  const ctx = open({ league, clock, me }), D = ctx.D;
  const trade = { legs: legs.flatMap((l) => [{ from: me, to: l.partner, assets: l.give.map((k) => find(D, me, k)) }, { from: l.partner, to: me, assets: l.get.map((k) => find(D, l.partner, k)) }]) };
  const problems = D.problems(trade); if (problems.length) return { ok: false, problems: problems.map((p) => p.text) };
  const e = D.evaluate(trade)[me], u = e.utility, held = (ids) => sum((D.team.get(me).picks ?? []).filter((p) => !ids.includes(`${p.season}.${p.round}.${p.origRosterId}`)), (p) => D.worth(p).price);
  const isPick = (k) => /^\d{4}\.\d\.\d+$/.test(k), gone = legs.flatMap((l) => l.give).filter(isPick), got = legs.flatMap((l) => l.get).filter(isPick), gainPrice = sum(got, (k) => D.worth(find(D, legs.find((l) => l.get.includes(k)).partner, k)).price);
  return strip({ ok: true, points: u.lineupPerWeek, title: u.title, titleBefore: u.titleBefore, wins: u.wins, nextYear: Math.round(e.longTerm.price12), marketGive: Math.round(e.market.give), marketGet: Math.round(e.market.get), capital: { before: Math.round(held([])), after: Math.round(held(gone) + gainPrice) }, mode: ctx.mode });
});

def('eng.targets', 'The engine\'s buy and sell lists for your team in its mode: for each player, A (market price), B (expected value in a year, and the share of an average player\'s value he keeps), C (weekly lineup points he adds to or takes from your best lineup). A low price alone never makes a buy.', ({ league, clock, me = 1, top = 2 }) => {
  const D = open({ league, clock, me }).D, b = buySell(D, { top }), row = (r) => ({ id: r.id, name: r.name, pos: r.pos, age: r.age, team: r.team, A: Math.round(r.A), B: Math.round(r.B), keeps: rd(r.keeps, 2), C: rd(r.C, 1), why: r.why });
  return strip({ mode: b.mode, sell: b.sell.map(row), buy: b.buy.map(row) });
});

def('eng.player', 'One player from your team\'s point of view. A market price, B expected value in a year, C weekly lineup points he adds. Your utility U = B + (value of one weekly point in your mode) x C, the value of a point being the engine\'s perPoint parameter (contend 560, middle 320, build 170). Acquisition ceiling = min(U, B); selling floor = max(U, B). A JUDGEMENT mirroring the pick rules: you do not pay above what he is worth to you or what he is expected to be worth, and you do not sell below either.', ({ league, clock, me = 1, id }) => {
  const ctx = open({ league, clock, me }), D = ctx.D, w = D.worth(id), mine = D.team.get(me), ids = D.active(mine).map(String), own = ids.includes(id);
  const total = (l) => optimalLineup(l.map((x) => D.who(x)).filter(Boolean), D.slots, (p) => D.pointsOf(p.id, me)).total, C = own ? total(ids) - total(ids.filter((x) => x !== id)) : total([...ids, id]) - total(ids);
  const per = D.params.perPoint.value[ctx.mode], U = w.later + per * C;
  return strip({ id, A: Math.round(w.price), B: Math.round(w.later), C: rd(C, 1), perPoint: per, mode: ctx.mode, U: Math.round(U), ceiling: Math.round(Math.min(U, w.later)), floor: Math.round(Math.max(U, w.later)), onMyTeam: own });
}, { words21: 'One player from your team\'s point of view. A market price, B expected value in a year, C weekly lineup points he adds (0 when he would not start). Your utility U = B + perPoint x C. perPoint (a result field) is the engine\'s value of one weekly point in your mode: the paper values contend 560, middle 320, build 170 (desk.mjs PARAMS.perPoint) multiplied by the league\'s price-scale factor, because the engine converts them to its own price scale; for Andre Kessler in L3 (build) the result is 77.249. Acquisition ceiling = min(U, B); selling floor = max(U, B): each always equals B or U, and the two coincide (no hold zone) when C is 0. A JUDGEMENT mirroring the pick rules: you do not pay above what he is worth to you or what he is expected to be worth, and you do not sell below either.' });

// ---- draft picks: A generic market, B projected slot, C blend, D market-consistent, with ceiling and floor (prototypes/trade/c-picks/valuation.mjs)
def('eng.picks', 'Your draft picks valued by the four pick methods of valuation.mjs: A generic market price of the round and year; B projected slot (chance of each slot from the ORIGINAL team\'s strength times the provider\'s Early / Mid / Late price); C blend = A + confidence x (B - A); D market-consistent (the lowest the pick can become plus the upside above it, paid in the market\'s share). B is the primary projected worth, A the market reference, D the negotiation figure; C is kept for comparison. Ceiling = most to pay, floor = least to accept, in your mode. The slot status is confirmed (a draft order exists), configured (the league rule fixes it from final data), projected (depends on games or draws still to come) or unknown (no original team or no order rule decided: valued as a generic pick).', ({ league, clock, me = 1, also = [] }) => {
  const lg = leaguesDynasty[league], slotsFor = (() => {
    const made = lg.draft.slots?.[clock]; if (made) return { status: 'confirmed', map: made };
    if (clock !== 'sunday-urgent' && lg.leagueRules.maxPf) { const teams = lg.teams.map((t) => ({ id: t.id, w: t.w[1], pf: t.pf[1], maxPf: t.maxPf })); return { status: 'configured', map: FORMULAS['draft.order'].run({ teams, playoffTeams: lg.playoffTeams, rule: 'maxPf', playoffFinish: lg.playoffFinish }).slots }; }
    if (clock !== 'sunday-urgent') return { status: 'unknown', map: null };
    return { status: 'projected', map: null };
  })();
  const ctx = open({ league, clock, me, slots: slotsFor.map }), L = ctx.built.L, n = L.teams.length, market = ctx.mods.valuation.readMarket(ctx.rows, { n }), nextDraft = ctx.mods.leagueMod.nextDraftOf(L), teamIds = L.teams.map((t) => t.rosterId);
  const board = ctx.mods.picksMod.createPicks({ params: ctx.params.picks, league: L.league, teams: L.teams, nextDraft, weeksPlayed: E.weeksPlayedOf(ctx.built, ctx.mods.leagueMod) }), strengths = L.teams.map((t) => ({ rosterId: t.rosterId, strength: t.strength })), proj = new Map();
  const projection = (ahead) => { if (!proj.has(ahead)) proj.set(ahead, ctx.mods.valuation.projectLeague(strengths, { r: board.correlationAt(ahead), n })); return proj.get(ahead); };
  const mine = (ctx.D.team.get(me).picks ?? []).map((p) => ({ season: p.season, round: p.round, orig: p.origRosterId, holder: me }));
  const wanted = [...mine, ...also.map((a) => ({ season: a.season, round: a.round, orig: a.orig ?? null, holder: a.holder }))].sort((a, b) => a.season - b.season || a.round - b.round || (a.orig ?? 99) - (b.orig ?? 99));
  const rows = wanted.map((p) => {
    const first = p.season === nextDraft, known = first && slotsFor.map && p.orig != null ? slotsFor.map[p.orig] : null;
    const status = p.orig == null ? 'unknown' : first && slotsFor.status === 'unknown' ? 'unknown' : known ? slotsFor.status : 'projected';
    const pick = status === 'unknown' ? { season: p.season, round: p.round } : { season: p.season, round: p.round, origRosterId: p.orig, ...(known && p.round >= 1 ? { slot: known } : {}) };
    const v = ctx.mods.valuation.valuePick({ market, pick, n, nextDraft, projection: projection(Math.max(0, p.season - nextDraft)), mode: ctx.mode, teamIds });
    const dist = status === 'projected' && p.orig != null ? projection(Math.max(0, p.season - nextDraft)).get(p.orig) : null, tiers = dist ? ['early', 'mid', 'late'].map((t) => [t, sum(dist.filter((_, i) => third(i + 1, n) === t))]) : null;
    return { season: p.season, round: p.round, orig: p.orig, holder: p.holder, status, slot: known ?? null, chances: tiers ? Object.fromEntries(tiers.map(([t, x]) => [t, rd(x, 2)])) : null, A: v.methods?.A ?? null, B: v.methods?.B ?? null, C: v.methods?.C ?? null, D: v.methods?.D ?? null, confidence: v.confidence ?? null, ceiling: v.ceiling?.value ?? null, floor: v.floor?.value ?? null, expectedSlot: v.expectedSlot ?? null, mode: ctx.mode, notes: v.status === 'open' ? v.reasons.map(A.invented) : v.reasons };
  });
  return strip(rows.map((r) => ({ ...r, A: r.A == null ? null : Math.round(r.A), B: r.B == null ? null : Math.round(r.B), C: r.C == null ? null : Math.round(r.C), D: r.D == null ? null : Math.round(r.D), ceiling: r.ceiling == null ? null : Math.round(r.ceiling), floor: r.floor == null ? null : Math.round(r.floor) })));
});

// ---- live draft
def('tags.fromAssess', 'Your team\'s strength at each position from the engine\'s assessment: strength (top third of the league), average, or weakness (bottom third).', ({ positions }) => Object.fromEntries(positions.map((p) => [p.pos, p.tag])));
def('draft.mySlots', 'The round-1 slots you hold in the next draft, lowest first: every confirmed or configured pick of round 1 of the draft year.', ({ rows, season }) => rows.filter((r) => r.round === 1 && r.season === season && r.slot).map((r) => r.slot).sort((a, b) => a - b));
def('draft.board', 'Live-draft assistance. Each prospect is scored for you: score = list value x need factor, where the need factor comes from your team\'s strength at his position (strength / average / weakness, source assumptions.needFactors, a JUDGEMENT like the pick mode factors). Rule for the other managers (ASSUMED): the team on the clock takes the best remaining prospect by list value. "ifGone": for each of the three best remaining prospects by list value, what you would take if only he is gone when you pick. "take" is your best score among those left after the team on the clock picks.', ({ prospects, made, slots, mySlots, tags, factors }) => {
  const taken = new Set(Object.values(made)), left = prospects.filter((p) => !taken.has(p.id)), score = (p) => Math.round(p.value * factors[tags[p.pos] ?? 'average']);
  const nextSlot = Math.max(...Object.keys(made).map(Number)) + 1, onClock = Number(Object.keys(slots).find((k) => slots[k] === nextSlot)), mine = mySlots.find((s) => s >= nextSlot);
  const rows = prospects.map((p) => ({ id: p.id, value: p.value, rank: p.rank, tag: tags[p.pos] ?? 'average', score: score(p), taken: taken.has(p.id) }));
  const best = (gone) => left.filter((p) => !gone.includes(p.id)).sort((a, b) => score(b) - score(a) || a.rank - b.rank);
  const byValue = [...left].sort((a, b) => b.value - a.value), clockPick = byValue[0], after = best([clockPick.id]);
  const ifGone = byValue.slice(0, 3).map((p) => { const t = best([p.id])[0]; return { ifTaken: p.id, youTake: t.id, score: score(t) }; });
  return { nextSlot, onClock, mySlot: mine, picksBefore: mine - nextSlot, rows, expectedClockPick: clockPick.id, take: after[0].id, takeScore: score(after[0]), runnerUp: after[1].id, margin: score(after[0]) - score(after[1]), ifGone };
});
def('eng.tradeDown', 'A pick-for-picks swap on draft night valued with the pick methods: what you give (your slot) against what you get (their slot and a future pick), each by A (market), B (projected / tier price), D (market-consistent). net = get - give.', ({ league, clock, me, giveSlot, getSlot, future }) => {
  const ctx = open({ league, clock, me, slots: leaguesDynasty[league].draft.slots[clock] }), L = ctx.built.L, n = L.teams.length, market = ctx.mods.valuation.readMarket(ctx.rows, { n }), nextDraft = ctx.mods.leagueMod.nextDraftOf(L);
  const board = ctx.mods.picksMod.createPicks({ params: ctx.params.picks, league: L.league, teams: L.teams, nextDraft, weeksPlayed: E.weeksPlayedOf(ctx.built, ctx.mods.leagueMod) }), strengths = L.teams.map((t) => ({ rosterId: t.rosterId, strength: t.strength })), teamIds = L.teams.map((t) => t.rosterId);
  const val = (pick, ahead = 0) => ctx.mods.valuation.valuePick({ market, pick, n, nextDraft, projection: ctx.mods.valuation.projectLeague(strengths, { r: board.correlationAt(ahead), n }), mode: ctx.mode, teamIds }).methods;
  const g = val({ season: nextDraft, round: 1, slot: giveSlot }), t = val({ season: nextDraft, round: 1, slot: getSlot }), f = val({ season: future.season, round: future.round, origRosterId: future.orig }, future.season - nextDraft);
  const pack = (m) => ({ A: Math.round(m.A), B: Math.round(m.B), D: Math.round(m.D) });
  const give = pack(g), a = pack(t), b = pack(f);
  return { give, slot: a, future: b, net: { A: a.A + b.A - give.A, B: a.B + b.B - give.B, D: a.D + b.D - give.D } };
});


// ================================================================== text and derived confidence
def('text.fmt', 'A sentence built from a template and values, so that every number in prose is traceable: {0} is the value as it is, {0%} a share shown as a whole percent, {0,} a whole number with thousands separators, {0+} a signed number with one decimal.', ({ tpl, args }) => tpl.replace(/\{(\d+)([%,+a]?)\}/g, (_, i, f) => { const x = args[Number(i)]; return f === 'a' ? `${/^[aeiou]/i.test(String(x)) ? 'an' : 'a'} ${x}` : f === '%' ? `${Math.round(x * 100)}%` : f === ',' ? Math.round(x).toLocaleString('en-US') : f === '+' ? `${x >= 0 ? '+' : ''}${(Math.round(x * 10) / 10).toFixed(1)}` : String(x); }), { words21: 'A sentence built from a template and values, so that every number in prose is traceable: {0} is the value as it is, {0%} a share shown as a whole percent, {0,} a whole number with thousands separators, {0+} a signed number with one decimal, {0a} the value after the article "a" or "an".' });
def('confidence.gap', 'Confidence in a price comparison: gap = |A - B| / the larger of the two (how far the market and the projected worth disagree). Under 0.15 high, under 0.4 medium, else low (cut-offs are a JUDGEMENT). When the two measures disagree a lot, a single price is not trustworthy.', ({ a, b }) => { const g = Math.abs(a - b) / Math.max(1, Math.abs(a), Math.abs(b)); return { gap: rd(g, 3), level: g < 0.15 ? 'high' : g < 0.4 ? 'medium' : 'low' }; });
def('confidence.scenario', 'Confidence in a plan: it counts how many of the three measures (market price net, value left after a year, weekly points) have the same sign as the largest of them, ignoring measures that are zero. All agree: fairly high. Two of three: medium. Otherwise low (a JUDGEMENT; the measures come from different scales, so disagreement is a warning).', ({ market, nextYear, points }) => { const m = [market, nextYear, points].filter((x) => Math.abs(x) > 0), big = m.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0), agree = m.filter((x) => Math.sign(x) === Math.sign(big)).length; return { agree, of: m.length, level: m.length && agree === m.length && m.length >= 2 ? 'fairly high' : agree >= 2 ? 'medium' : 'low' }; });
def('player.stance', 'Stance on a player from three prices: if the market price A is above your selling floor (the larger of B and your value U) it is a sell; if A is below your acquisition ceiling (the smaller of B and U) it is a buy; in between, hold. A low price alone is never a buy.', ({ A, ceiling, floor }) => ({ stance: A > floor ? 'sell' : A < ceiling ? 'buy' : 'hold' }));

// ================================================================== added in v2.1 (left out of the v2 documents)
const V21 = { since: 'v2.1' };
const isPickKey = (k) => /^\d{4}\.\d\.\d+$/.test(k);
const legsTrade = (D, me, legs) => ({ legs: legs.flatMap((l) => [{ from: me, to: l.partner, assets: l.give.map((k) => find(D, me, k)) }, { from: l.partner, to: me, assets: l.get.map((k) => find(D, l.partner, k)) }]) });
def('lineup.diff', 'Who enters and who leaves a lineup: "in" lists the starters of the second lineup who do not start in the first, "out" the reverse (ids, in slot order).', ({ before, after }) => {
  const b = new Set(before.map((s) => s.id).filter(Boolean)), a = new Set(after.map((s) => s.id).filter(Boolean));
  return { in: after.map((s) => s.id).filter((id) => id && !b.has(id)), out: before.map((s) => s.id).filter((id) => id && !a.has(id)) };
}, V21);
def('roster.dropCandidate', 'ASSUMED: a redraft roster is full, so an added player needs a drop. The candidate is the bench player with the lowest list value who is not injured (ties: the lower projection, then the id).', ({ bench }) => {
  const ok = bench.filter((p) => !p.injured).sort((a, b) => a.value - b.value || a.pts - b.pts || (a.id < b.id ? -1 : 1));
  return { id: ok.length ? ok[0].id : null };
}, V21);
def('eng.title', 'Title chance for your team before and after a bundle of trades (legs as in eng.scenario), on the same basis as eng.odds: the trade engine\'s season simulation (300 runs) with each of the five seeds; p is the mean over the seeds, lo and hi the lowest and highest seed. "before" is therefore exactly the eng.odds figure of the team. change = after.p - before.p (a difference of two chances, so it can be negative; before and after are chances).', ({ league, clock, legs, me = 1 }) => {
  const rows = E.SEEDS.map((seed) => { const D = open({ league, clock, me, seed }).D, before = D.profile(me).title, u = D.evaluate(legsTrade(D, me, legs))[me].utility; return { before, after: u.titleBefore + u.title }; });
  const pack = (k) => ({ p: rd(mean(rows.map((r) => r[k])), 3), lo: rd(Math.min(...rows.map((r) => r[k])), 3), hi: rd(Math.max(...rows.map((r) => r[k])), 3) }), before = pack('before'), after = pack('after');
  return { before, after, change: rd(after.p - before.p, 3) };
}, V21);
def('eng.rosterAfter', 'Your roster after a two-team trade as the trade engine fills it: the free agents it picks up to refill an open roster spot (pickups). Player ids.', ({ league, clock, give, get, me = 1 }) => {
  const D = open({ league, clock, me }).D, players = (l) => l.filter((k) => !isPickKey(k)), a = D.engine.rosterAfter(me, { add: players(get), drop: players(give) });
  return { pickups: [...(a.pickups ?? [])].map(String) };
}, V21);
def('text.agree', 'The other manager\'s side of an offer in words: the engine\'s own opening (for example "Sun Kings (a contender)") followed by the reasons of the engine\'s plausibility check of THIS offer (plausibility.plus). For a "counter" answer the engine\'s own sentence lists the reasons of its internal counter, which the world does not show, so v2.1 rebuilds the sentence from the offer\'s own check.', ({ line, plus }) => {
  const lead = line.slice(0, line.indexOf(': '));
  return `${lead}: ${plus.length ? plus.join('; ') : 'the engine finds no strong reason on their side, so it may be a probing offer'}.`;
}, V21);
def('eng.pickPrices', 'The engine\'s market price (its own price scale, the figure eng.scenario adds up as draft capital) of each pick your team holds before a bundle of trades and after it. Not the A/B/C/D of eng.picks: those are the pick-valuation methods on the provider\'s scale, and eng.picks runs in its own clock.', ({ league, clock, legs, me = 1 }) => {
  const D = open({ league, clock, me }).D, key = (p) => `${p.season}.${p.round}.${p.origRosterId}`, mine = (D.team.get(me).picks ?? []).map((p) => ({ key: key(p), price: D.worth(p).price }));
  const gone = new Set(legs.flatMap((l) => l.give)), got = legs.flatMap((l) => l.get.filter(isPickKey).map((k) => ({ key: k, price: D.worth(find(D, l.partner, k)).price })));
  const order = (a, b) => (a.key < b.key ? -1 : 1), whole = (l) => l.map((p) => ({ key: p.key, price: Math.round(p.price) })).sort(order);
  return { before: whole(mine), after: whole([...mine.filter((p) => !gone.has(p.key)), ...got]) };
}, V21);

export { assetLabel, SOURCE };
