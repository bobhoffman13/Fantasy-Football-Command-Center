// Builds demo.js: one consistent SYNTHETIC world for all three designs. Every team, manager and player is invented. Every number is
// calculated from the invented rosters by the lab's own engines, and every sentence that states a fact is written from those numbers.
//   node k-ux/shared/make-demo.mjs        checked by demo.test.mjs; --check compares only, --show prints a summary
import { readFileSync, writeFileSync } from 'node:fs';
import { startingSlots, leaguePpg, isSuperflex, tePremiumOf } from '../../shared/js/league.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { marketValue } from '../../shared/js/fixtures.mjs';
import { rng, hashSeed, normal } from '../../shared/js/prng.mjs';
import { engineFor, aging } from '../../b-valuation/params.mjs';
import { world, WEEK, r1 } from './world.mjs';
import { sampleTrade } from './trade.mjs';
import { sampleOutlook } from './outlook.mjs';
import './brain.js';

const W = world(), { u, P, built, wk, news, TEAM_NAMES } = W, used = new Set(), players = {}, leagues = [], D = { players, leagues }, B = globalThis.FFCC_BRAIN.make(D);
const nth = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`, spell = (n) => ['none', 'one', 'two', 'three', 'four', 'five'][n] ?? String(n), whole = (x) => Math.round(x).toLocaleString('en-US'), signed = (x, f = whole) => `${x >= 0 ? '+' : '-'}${f(Math.abs(x))}`;
const card = (p) => { players[p.id] ||= { name: p.name, pos: p.pos, team: p.team, age: p.age, exp: p.exp, bye: p.bye, ppg: p.ppg, posRank: p.posRank, sf: p.market.superflex, oneQb: p.market.oneQb }; return p.id; };

// ---------------------------------------------------------------- five leagues, Sunday morning
for (const { key, phase, L, byStrength, me, standings, proj, active, r } of built) {
  const slots = startingSlots(L.league), n = L.teams.length, sf = isSuperflex(L.league), dynasty = L.league.type === 'dynasty';
  const view = (p) => { card(p); const w = wk.get(p.id), m = proj(p), sd = w.played ? 0 : p.sdWeek; return { id: p.id, proj: m, floor: r1(Math.max(0, m - 0.8 * sd)), ceil: r1(m ? m + 1.05 * sd : 0), sd: r1(sd), status: w.status, practice: w.practice, plays: w.plays, played: w.played, kick: w.status === 'Bye' ? '' : w.kick, order: w.order, opp: w.status === 'Bye' ? '' : w.opp }; };
  const before = (p) => (wk.get(p.id).played ? leaguePpg(p, L.league) * wk.get(p.id).mult : proj(p)); // Thursday's men were chosen before they played
  const bestOf = (t) => optimalLineup(active(t), slots, (p) => before(p) || null);
  const full = standings.filter((t) => t !== me && bestOf(t).starters.every((s) => s.player)), opp = full[Math.floor(r() * (full.length - 1))], theirs = bestOf(opp).starters.map((s) => s.player), pl = (p) => wk.get(p.id).plays;
  const league = {
    id: L.league.league_id, name: L.league.name, type: L.league.type, phase, format: `${n} teams, ${sf ? 'Superflex' : '1 QB'}, half PPR${tePremiumOf(L.league) ? ', TE +0.5' : ''}`,
    roster: me.players.map(P).sort((a, b) => marketValue(b, L.league) - marketValue(a, L.league)).map((p) => ({ ...view(p), value: dynasty ? marketValue(p, L.league) : null, taxi: me.taxi.includes(p.id) })),
    matchup: { opponent: opp.name, manager: opp.manager, record: `${opp.record.wins}-${opp.record.losses}`, oppProj: r1(theirs.reduce((s, p) => s + proj(p), 0)),
      // A questionable man of his: half of the points are lost when he sits, because he has a bench too.
      oppExpected: r1(theirs.reduce((s, p) => s + proj(p) * (wk.get(p.id).played ? 1 : (1 + pl(p)) / 2), 0)), oppSd: r1(Math.sqrt(theirs.reduce((s, p) => s + (wk.get(p.id).played ? 0 : p.sdWeek ** 2 + pl(p) * (1 - pl(p)) * (proj(p) / 2) ** 2), 0))),
      oppStarters: slots.map((slot, i) => ({ slot, ...view(theirs[i]) })), current: { starters: bestOf(me).starters.map((s) => ({ slot: s.slot, id: s.player?.id ?? null })) } },
  };
  leagues.push(league); const M = league.matchup, line = (seats) => slots.map((slot, i) => ({ slot, ...(league.roster.find((p) => p.id === seats[i]) ?? { id: null }) }));
  // The line-up as it stands in Sleeper: the best one with two ordinary mistakes, one in the rebuilding team, none in Lantern Redraft.
  const best = B.best(league), wanted = { rebuild: 1 }[phase] ?? (key === 'redraftHalf' ? 0 : 2); let now = best.slice(), made = 0;
  for (const b of league.roster.filter((p) => !p.taxi && !p.played && p.proj > 3 && p.id !== news && !best.includes(p.id)).sort((x, y) => y.proj - x.proj)) {
    if (made >= wanted) break; const i = best.findIndex((id, j) => { const s = id && B.man(league, id); return s && !s.played && id !== news && now[j] === id && players[id].pos === players[b.id].pos && s.proj - b.proj > 0.9 && s.proj - b.proj < 4.6; });
    if (i >= 0) { now[i] = b.id; made++; }
  }
  M.current = { ...B.chance(league, now), starters: line(now) }; const better = B.best(league); M.best = { ...B.chance(league, better), starters: line(better) };
  M.changes = B.changes(league, now, better); M.moves = B.moves(league, now, better); let risk = null;
  for (const b of league.roster.filter((p) => !p.taxi && !p.played && p.proj > 4 && !better.includes(p.id))) for (const id of better) { const s = id && B.man(league, id); if (!s || s.played || players[id].pos !== players[b.id].pos || b.proj >= s.proj) continue; const w = B.chance(league, better.map((x) => (x === id ? b.id : x))).win, d = r1(w - M.best.win); if (!risk || d > risk.win) risk = { start: b.id, sit: id, points: r1(b.proj - s.proj), win: d }; }
  M.risk = risk;
  // Chances for the season: 4,000 simulated ends of the season from today's records (b-valuation/engine.mjs).
  const eng = engineFor({ ...L, season: 2027 }, { week: WEEK, sims: 4000, useRecords: true }), odds = eng.baseline()[me.rosterId], pct = (x) => (100 * x < 1 ? r1(100 * x) : Math.min(99, Math.round(100 * x))); // a simulation never proves 100%
  const need = { QB: sf ? 2 : 1, RB: 3, WR: 4, TE: 1 }, group = (t, pos, m) => active(t).filter((p) => p.pos === pos).map((p) => leaguePpg(p, L.league)).sort((a, b) => b - a).slice(0, m).reduce((a, b) => a + b, 0);
  const ages = active(me).filter((p) => p.age), worth = (t) => active(t).reduce((s, p) => s + marketValue(p, L.league), 0);
  Object.assign(league, {
    record: `${me.record.wins}-${me.record.losses}`, place: 1 + standings.indexOf(me), of: n, playoffSpots: L.league.settings.playoff_teams, playoffPct: pct(odds.playoffs), titlePct: pct(odds.title),
    strengthRank: 1 + byStrength.indexOf(me), avgAge: r1(ages.reduce((s, p) => s + p.age, 0) / ages.length), starterAge: r1(me.starterAge), starterAgeRank: 1 + L.teams.filter((t) => t.starterAge > me.starterAge).length,
    rosterValue: Math.round(worth(me)), valueRank: 1 + L.teams.filter((t) => worth(t) > worth(me)).length,
    standings: standings.map((t) => ({ name: t.name, manager: t.manager, w: t.record.wins, l: t.record.losses, pf: r1(t.pf), me: t === me })),
    depth: Object.fromEntries(Object.entries(need).map(([pos, m]) => { const v = L.teams.map((t) => group(t, pos, m)).sort((a, b) => b - a), mine = group(me, pos, m); return [pos, { rank: 1 + v.filter((x) => x > mine).length, of: n, points: r1(mine), leagueBest: r1(v[0]), leagueMedian: r1(v[Math.floor(n / 2)]) }]; })),
    picks: me.picks.filter((p) => p.round <= 3).map((p) => ({ season: p.season, round: p.round, from: p.origRosterId === me.rosterId ? 'own' : L.teams[p.origRosterId - 1].name })),
  });
}
const exposure = Object.entries(leagues.reduce((m, L) => { for (const x of L.roster) (m[x.id] ||= []).push(L.id); return m; }, {})).filter(([, v]) => v.length >= 2).map(([id, v]) => ({ id, leagues: v })).sort((a, b) => b.leagues.length - a.leagues.length || players[b.id].sf - players[a.id].sf).slice(0, 10);

// ---------------------------------------------------------------- 8:31: a starter in several leagues is on the inactive list
const hit = leagues.filter((L) => L.matchup.current.starters.some((s) => s.id === news));
const ruledOut = { id: news, at: '8:31 AM', kick: 'Sun 10:00 AM', source: 'Inactive list, out 90 minutes before kickoff', leagues: Object.fromEntries(hit.map((L) => {
  const from = B.seats(L.matchup.current.starters), out = [news], to = B.best(L, { out, from }), alone = B.best(L, { out, from: from.map((id) => (id === news ? null : id)) });
  // "alone": only his seat is filled, everything else stays as it is in Sleeper
  const rest = from.filter((id) => id && id !== news), fill = L.roster.filter((p) => !p.taxi && !p.played && p.proj > 0 && !from.includes(p.id)).sort((a, b) => b.proj * b.plays - a.proj * a.plays).find((p) => B.seat(L, from, [...rest, p.id])), only = fill ? B.seat(L, from, [...rest, fill.id]) : from.map((id) => (id === news ? null : id));
  return [L.id, { ignored: B.chance(L, from, { out, replace: false }), replacement: fill?.id ?? null, only: { ...B.chance(L, only, { out }), moves: B.moves(L, from, only) }, all: { ...B.chance(L, to, { out }), moves: B.moves(L, from, to) } }];
})) };

// ---------------------------------------------------------------- one trade, judged by the trade desk for both teams
const G = leagues[0], trade = sampleTrade(W, card);

// ---------------------------------------------------------------- rookie draft: 12 teams, 4 rounds. Values and chances are those of the pick table (REAL classes 2020 to 2025)
const picks = JSON.parse(readFileSync(new URL('../../shared/params/picks.json', import.meta.url))), H = leagues[1], table = picks[isSuperflex(built[1].L.league) ? 'superflex' : 'oneQb'], rd = rng(hashSeed('rookies', 3));
const FIRST = 'Ansel Brio Cato Dario Eamon Finch Garrick Hollis Idris Jonty Kelso Lucan Mercer Niall Otis Percy Quill Rafferty Stellan Tycho Ulric Viggo Wilder Yorick Zev Abel Boden Cyril Dov Ewan Fitz Griffin Hale Ivo Jarek Kit Lorne Magnus Nils Orson Pike Reeve Sten Tully'.split(' ');
const posSeq = 'QB RB WR WR QB RB TE WR RB WR QB WR RB WR TE RB WR WR RB QB WR RB TE WR RB WR WR RB QB WR RB WR TE RB WR WR RB WR QB TE WR RB WR WR RB WR TE WR'.split(' '), tierEnd = [3, 7, 12, 19, 30, 48], clubs = teamsOf(u);
function teamsOf(x) { return [...new Set(x.players.map((p) => p.team))]; }
const prospects = posSeq.map((pos, i) => { const t = table[i]; return { id: `r${i + 1}`, name: `${FIRST[(i * 7 + 3) % FIRST.length]} ${W.rookieNames[i]}`, pos, rank: i + 1, tier: 1 + tierEnd.findIndex((e) => i < e), adp: r1(Math.max(1, i + 1 + (1 + i * 0.12) * normal(rd))), sd: r1(1.2 + i * 0.16), value: t.expectedValue, age: r1(21 + 2.2 * rd()), team: clubs[Math.floor(rd() * clubs.length)], capital: i < 6 ? 'Round 1' : i < 14 ? 'Rounds 1-2' : i < 24 ? 'Rounds 2-3' : 'Day 3', starter: Math.round(100 * (t.pElite + t.pStarter)), bust: Math.round(100 * t.pBust) }; });
const order = Array.from({ length: 48 }, (_, i) => ({ pick: i + 1, label: `${Math.floor(i / 12) + 1}.${String((i % 12) + 1).padStart(2, '0')}`, team: TEAM_NAMES[(i % 12 + 4) % 12] }));
for (const o of order) if (o.team === TEAM_NAMES[0]) o.team = TEAM_NAMES[(o.pick * 5) % 11 + 1]; // your own slot was traded
order[8].team = TEAM_NAMES[0]; order[8].via = 'Punt God'; order[20].team = TEAM_NAMES[0]; order[20].via = 'own';
const drafted = [], pool = prospects.slice();
for (let i = 0; i < 48; i++) { const w = pool.slice(0, 9).map((p, k) => Math.exp(-(Math.abs(p.adp - (i + 1)) * 0.12 + k * 0.55) + 0.5 * normal(rd))); let x = rd() * w.reduce((a, b) => a + b, 0), j = 0; while (x > w[j]) x -= w[j++]; drafted.push(pool.splice(Math.min(j, pool.length - 1), 1)[0].id); }
const word = ({ rank, of }) => (rank <= of / 2 ? 'Set' : rank <= (3 * of) / 4 ? 'Thin' : 'Weak'), needs = Object.fromEntries(Object.entries(H.depth).map(([pos, d]) => [pos, word(d)]));
const left = prospects.filter((p) => !drafted.slice(0, 8).includes(p.id)), top = left[0], lasts = (p, at) => 1 - globalThis.FFCC_BRAIN.cdf((at - 0.5 - p.adp) / p.sd);
const draft = { league: H.id, name: 'Harbor Dynasty rookie draft', type: 'linear', rounds: 4, teams: 12, clockSeconds: 90, startAt: 7, order, script: drafted, prospects, needs, top: top.id, rule: 'Take the top of your list. In real drafts, need and position never beat that.', source: 'Values and chances: rookies picked at this place, 2020 to 2025.', note: 'The script is what happens if you only watch. When you pick someone else, skip him later in the script.' };

// ---------------------------------------------------------------- two players in detail
const rankIn = (id, f) => 1 + u.players.filter((p) => p.market[f] > P(id).market[f]).length, star = G.roster.find((x) => players[x.id].pos !== 'QB' && players[x.id].age < 26 && x.proj > 0 && x.id !== news), vet = G.roster.find((x) => players[x.id].pos === 'QB');
const intel = [star, vet].map((x, k) => {
  const p = players[x.id], ri = rng(hashSeed('intel', x.id)), market = rankIn(x.id, 'superflex'), yours = Math.max(1, k ? market + 2 : market - 8), kept = aging.pos[p.pos].valueRetention, a = Math.floor(p.age); let v = x.value * (k ? 1.12 : 0.62);
  const valueHistory = Array.from({ length: 24 }, (_, m) => { v += (x.value - v) / (24 - m) + x.value * 0.035 * normal(ri); return Math.round(m === 23 ? x.value : v); });
  const games = Array.from({ length: WEEK - 1 }, (_, w) => { const e = Math.max(2, p.ppg * (0.82 + 0.36 * ri())); return { week: w + 1, points: r1(Math.max(0, e + x.sd * 0.8 * normal(ri))), expected: r1(e), snaps: Math.round(100 * Math.min(0.99, 0.78 + 0.16 * ri())) }; });
  const last = games.slice(-4), over = r1(last.reduce((s, g) => s + g.points - g.expected, 0) / 4), plural = { QB: 'Quarterbacks', RB: 'Backs', WR: 'Receivers', TE: 'Tight ends' }[p.pos];
  return { id: x.id, headline: yours < market ? `You rank him ${nth(yours)}. The market has him ${nth(market)}.` : `The market has him ${nth(market)}. You rank him ${nth(yours)}.`, form: `${signed(over, (y) => y.toFixed(1))} points a game against expectation in the last four games. Such a stretch says little about the next four.`, yours, market, valueHistory, games, range: { floor: x.floor, mid: x.proj, ceil: x.ceil }, leagues: leagues.filter((L) => L.roster.some((y) => y.id === x.id)).map((L) => L.id),
    ageCurve: `${plural} of ${a} keep ${Math.round(100 * kept[a])}% of their price over a year, at ${a + 3} it is ${Math.round(100 * (kept[a + 3] ?? kept[Math.max(...Object.keys(kept))]))}%.`, changeMind: yours < market ? ['He loses his starting job', 'The experts move him past your own rank'] : ['An injury that costs him more than a month', 'A new contract for his backup'], unknown: 'Nobody outside the team knows more than the public injury report.' };
});

// ---------------------------------------------------------------- next best actions: every fact in a sentence is calculated
const N = (id) => players[id].name, last = (id) => N(id).split(' ').slice(1).join(' '), swaps = leagues.map((L) => (L.matchup.changes[0] ? { ...L.matchup.changes[0], L } : null)).filter(Boolean).sort((a, b) => b.win - a.win).slice(0, 3);
const state = (L, id) => { const m = B.man(L, id); return m.status === 'Questionable' ? `${last(id)} is questionable (${{ full: 'full practice', limited: 'limited practice', none: 'no practice' }[m.practice]} on Friday). Such starters play ${Math.round(100 * m.plays)}% of the time.` : null; };
const why = ({ L, start, sit, points }) => { const a = B.man(L, start), b = B.man(L, sit), notes = [state(L, start), state(L, sit)].filter(Boolean); return [`Projected ${points} points higher in this league's scoring.`, ...(notes.length ? notes : [a.order === b.order ? 'Both are healthy and play in the same window.' : `Both are healthy. ${last(a.order < b.order ? start : sit)} plays first.`])]; };
const q = hit.length ? hit : [], T = trade.you, deal = { id: 'trade', league: G.id, kind: 'Trade', title: `Ask ${trade.partner.manager} about ${N(trade.get[0].id)}`, minutes: 5, confidence: 'Medium', why: trade.why.slice(0, 2), unknown: trade.unknown[0], view: 'trade' };
const actions = {
  gameday: [
    ...swaps.map((c, i) => ({ id: `lineup${i}`, league: c.L.id, kind: 'Lineup', title: `Start ${N(c.start)} over ${N(c.sit)}`, impact: `+${c.points} points, ${signed(c.win, (x) => x.toFixed(1))} win chance`, due: [B.man(c.L, c.start), B.man(c.L, c.sit)].sort((a, b) => a.order - b.order)[0].kick, minutes: 1, confidence: c.points > 3 && !state(c.L, c.start) ? 'High' : 'Medium', why: why(c), unknown: 'A starter misses his projection by about 6 points in a normal week.', view: 'lineup' })),
    { id: 'swap', league: q[0].id, kind: 'Contingency', title: `Have a plan if ${N(news)} sits`, impact: `He starts in ${spell(q.length)} of your leagues`, due: 'Sun 8:30 AM', minutes: 2, confidence: 'Medium', why: [state(q[0], news), `Best replacement on hand in ${spell(q.filter((L) => ruledOut.leagues[L.id].replacement).length)} of them.`], unknown: 'The inactive list comes out 90 minutes before kickoff.', view: 'lineup' },
    { ...deal, impact: `${signed(T.points.delta, (x) => x.toFixed(1))} points a week, ${signed(T.future.delta)} value next year`, due: 'Deadline in 9 days' },
    { id: 'nothing', league: leagues[3].id, kind: 'All clear', title: `${leagues[3].name} is set`, impact: 'No change beats what you have', due: '', minutes: 0, confidence: 'High', why: ['The best legal lineup is already in.'], unknown: '', view: 'team' },
  ],
  offseason: [
    { id: 'pick', league: H.id, kind: 'Draft', title: `You are on the clock at ${order[8].label}`, impact: `Top of your list: ${top.name}, ${top.pos}`, due: '90 seconds', minutes: 1, confidence: 'Medium', why: [`He leads your list, tier ${top.tier}. Taking the top of the list beat every other rule we tried on real drafts.`, `Chance that he lasts until your next pick at ${order[20].label}: ${lasts(top, 21) < 0.05 ? 'under 5' : Math.round(100 * lasts(top, 21))}%.`], unknown: `Of players picked here, ${top.starter}% became starters and ${table[8].pBust ? Math.round(100 * table[8].pBust) : '?'}% never helped anybody.`, view: 'draft' },
    { ...deal, impact: `${signed(T.points.delta, (x) => x.toFixed(1))} points a week, ${signed(T.future.delta)} value next year`, due: 'Before the rookie draft' },
    { id: 'window', league: leagues[2].id, kind: 'Strategy', title: `Decide the direction of ${leagues[2].name}`, impact: `Playoffs ${leagues[2].playoffPct}%, title ${leagues[2].titlePct < 1 ? 'under 1' : leagues[2].titlePct}%`, due: 'This week', minutes: 10, confidence: 'Medium', why: [`${leagues[2].starterAgeRank === 1 ? 'Oldest' : `${nth(leagues[2].starterAgeRank)} oldest`} starters in the league and ${nth(leagues[2].strengthRank)} of ${leagues[2].of} in strength.`, 'Older starters lose the most value between two seasons.'], unknown: 'Only one year ahead was ever checked on real leagues. Everything after that is a guess.', view: 'team' },
  ],
};
const outlook = sampleOutlook(leagues[2]);
const demo = { synthetic: true, notice: 'Sample data. Every player, team and number is invented.', week: WEEK, season: 2027, now: { gameday: 'Sunday, November 21, 8:12 AM', offseason: 'Tuesday, May 11, 8:04 PM' }, leagues, players, exposure, moments: { ruledOut }, actions, trade, draft, intel, outlook,
  records: { decided: 41, followed: 29, note: 'Of 29 followed calls, 17 beat the alternative. That is not yet enough to tell skill from luck.' } };
const file = new URL('./demo.js', import.meta.url), text = `// Generated by make-demo.mjs. SYNTHETIC: every player, team, manager and number is invented.\nwindow.FFCC = ${JSON.stringify(demo)};\n`;
if (process.argv.includes('--check')) { if (readFileSync(file, 'utf8') !== text) { console.error('demo.js is not what the generator makes today: run node k-ux/shared/make-demo.mjs'); process.exit(1); } } else writeFileSync(file, text);
if (process.argv.includes('--show')) {
  console.log('players', Object.keys(players).length, 'bytes', JSON.stringify(demo).length);
  for (const L of leagues) console.log(L.name, L.record, `${L.place}/${L.of}`, `play-offs ${L.playoffPct}% title ${L.titlePct}%`, 'win', L.matchup.current.win, '->', L.matchup.best.win, 'total', L.matchup.current.total, '->', L.matchup.best.total, 'vs', L.matchup.oppProj, 'changes', L.matchup.changes.map((c) => `${N(c.start)}/${c.sit && N(c.sit)} +${c.points} +${c.win}`).join('; '), 'depth', Object.entries(L.depth).map(([p, d]) => p + d.rank).join(' '));
  for (const [id, x] of Object.entries(ruledOut.leagues)) console.log('ruled out', N(news), leagues.find((L) => L.id === id).name, 'ignored', x.ignored.win, 'only him', x.only.win, JSON.stringify(x.only.moves.map((m) => `${m.slot}: ${m.in && N(m.in)} from ${m.from} for ${m.out && N(m.out)}`)), 'everything', x.all.win, JSON.stringify(x.all.moves.map((m) => `${m.slot}: ${m.in && N(m.in)} from ${m.from} for ${m.out && N(m.out)}`)));
  console.log(JSON.stringify(needs), JSON.stringify(trade)); for (const a of [...actions.gameday, ...actions.offseason]) console.log(`${a.title} | ${a.impact} | ${a.due} | ${a.why.join(' ')} | ${a.unknown}`); for (const i of intel) console.log(N(i.id), i.headline, i.form, i.ageCurve);
}
