// Builds demo.js: one consistent SYNTHETIC world for all three UI concepts. Every team, manager
// and player is invented; every number is computed from the synthetic rosters (nothing is a forecast).
import { writeFileSync } from 'node:fs';
import { PRESETS, startingSlots, leaguePpg, isSuperflex, tePremiumOf } from '../../shared/js/league.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { makeUniverse, makeLeague, marketValue } from '../../shared/js/fixtures.mjs';
import { rng, hashSeed, normal } from '../../shared/js/prng.mjs';

const cdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const p = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
const WEEK = 11, u = makeUniverse({ seed: 4, season: 2027 });
const TEAM_NAMES = ['Night Shift', 'Dead Money', 'Fourth and Forever', 'Cap Casualties', 'The Hold Outs', 'Punt God', 'Garbage Time', 'Hail Larry', 'Practice Squad', 'Waiver Wired', 'Red Zone Rejects', 'Two Point Stance'];
const MANAGERS = ['You', 'Dex', 'Priya', 'Marcus', 'Lena', 'Theo', 'Gwen', 'Omar', 'Sully', 'Nadia', 'Hutch', 'Bea'];
const KICK = [{ k: 'Thu 5:15 PM', o: 0 }, { k: 'Sun 10:00 AM', o: 1 }, { k: 'Sun 1:25 PM', o: 2 }, { k: 'Sun 5:20 PM', o: 3 }, { k: 'Mon 5:15 PM', o: 4 }];
const teams = [...new Set(u.players.map((p) => p.team))];
const rk = rng(hashSeed('kick')), kickOf = Object.fromEntries(teams.map((t) => { const x = rk(); return [t, KICK[x < 0.04 ? 0 : x < 0.6 ? 1 : x < 0.86 ? 2 : x < 0.93 ? 3 : 4]]; }));
const rs = rng(hashSeed('status')), wk = new Map();
for (const p of u.players) {
  const x = rs(), bye = p.bye === WEEK;
  const status = bye ? 'Bye' : p.pos === 'DEF' ? '' : x < 0.05 ? 'Out' : x < 0.15 ? 'Questionable' : '';
  wk.set(p.id, { mult: 0.87 + 0.26 * rs(), status, kick: kickOf[p.team].k, order: kickOf[p.team].o, opp: teams[Math.floor(rs() * teams.length)] });
}
const cfg = [['dynastySfTep', 3, 'contend'], ['dynastySfDeep', 8, 'bubble'], ['dynasty1QbTep', 6, 'rebuild'], ['redraftHalf', 5, 'contend'], ['redraftSf', 2, 'bubble']];
const used = new Set(), leagues = [];
const built = cfg.map(([key, seed, phase]) => {
  const L = makeLeague(key, { seed, universe: u }), n = L.teams.length, byStrength = [...L.teams].sort((a, b) => b.strength - a.strength);
  return { key, phase, L, byStrength, me: byStrength[phase === 'contend' ? 1 : phase === 'bubble' ? Math.floor(n / 2) - 1 : n - 2] };
});
// Give the portfolio screen something real to show: two players end up on three of your five teams.
const own = (id) => built.filter((b) => b.me.players.includes(id));
const shared2 = [...new Set(built.flatMap((b) => b.me.players))].filter((id) => own(id).length === 2 && u.byId.get(id).market.superflex > 2500 && !['K', 'DEF'].includes(u.byId.get(id).pos)).sort((a, b) => u.byId.get(b).market.superflex - u.byId.get(a).market.superflex).slice(0, 2);
for (const id of shared2) for (const b of built) {
  if (own(id).length >= 3 || b.me.players.includes(id)) continue;
  const p = u.byId.get(id), t = b.L.teams.find((x) => x.players.includes(id)), mineSame = b.me.players.map((x) => u.byId.get(x)).filter((x) => x.pos === p.pos && !shared2.includes(x.id)).sort((x, y) => Math.abs(x.market.superflex - p.market.superflex) - Math.abs(y.market.superflex - p.market.superflex))[0];
  if (!t || !mineSame) continue;
  const sw = (team, out, inn) => { team.players = team.players.map((x) => (x === out ? inn : x)); team.taxi = team.taxi.filter((x) => x !== out); };
  sw(b.me, mineSame.id, id); sw(t, id, mineSame.id);
}
for (const { key, phase, L, byStrength, me } of built) {
  const slots = startingSlots(L.league), n = L.teams.length;
  const r = rng(hashSeed('rec', key)), mean = byStrength.reduce((s, t) => s + t.strength, 0) / n;
  const names = TEAM_NAMES.slice(0, n), others = names.slice(1);
  L.teams.forEach((t) => { t.isMe = t === me; const i = t === me ? 0 : 1 + others.indexOf(others.shift()); t.pf = Math.round(10 * (t.strength * 10 * 1.02 + 30 * normal(r))) / 10; const p = 1 / (1 + Math.exp(-(t.strength - mean) / 8)); let w = 0; for (let g = 0; g < WEEK - 1; g++) if (r() < p) w++; t.rec = [w, WEEK - 1 - w]; });
  let k = 1; L.teams.forEach((t) => { if (t === me) { t.name = TEAM_NAMES[0]; t.manager = 'You'; } else { t.name = TEAM_NAMES[k]; t.manager = MANAGERS[k]; k++; } });
  if (phase === 'contend') me.rec = [8, 2]; if (phase === 'bubble') me.rec = [5, 5]; if (phase === 'rebuild') me.rec = [3, 7];
  const standings = [...L.teams].sort((a, b) => b.rec[0] - a.rec[0] || b.pf - a.pf);
  const proj = (p) => { const w = wk.get(p.id); if (w.status === 'Bye' || w.status === 'Out') return 0; return r1(leaguePpg(p, L.league) * w.mult * (w.status === 'Questionable' ? 0.93 : 1)); };
  const view = (p) => { const m = proj(p), w = wk.get(p.id), sd = p.sdWeek; used.add(p.id); return { id: p.id, proj: m, floor: r1(Math.max(0, m - 0.8 * sd)), ceil: r1(m ? m + 1.05 * sd : 0), sd: r1(sd), status: w.status, kick: w.status === 'Bye' ? '' : w.kick, order: w.order, opp: w.status === 'Bye' ? '' : w.opp }; };
  const roster = (t) => t.players.map((id) => u.byId.get(id));
  const active = (t) => roster(t).filter((p) => !t.taxi.includes(p.id));
  const bestOf = (t) => optimalLineup(active(t), slots, (p) => proj(p) || null);
  const opp = standings.filter((t) => t !== me)[Math.floor(r() * (n - 2))];
  const mine = bestOf(me), theirs = bestOf(opp);
  // Current lineup = best lineup with two realistic mistakes in it.
  const current = mine.starters.map((s) => ({ ...s }));
  const bench = mine.bench.filter((p) => proj(p) > 3).sort((a, b) => proj(b) - proj(a));
  let made = 0;
  for (const b of bench) { if (made >= (phase === 'rebuild' ? 1 : 2)) break; const i = current.findIndex((s) => s.player && s.player.pos === b.pos && proj(s.player) - proj(b) > 0.9 && proj(s.player) - proj(b) < 4.6 && !s.swapped); if (i >= 0) { current[i] = { slot: current[i].slot, player: b, swapped: true }; made++; } }
  const tot = (S) => S.reduce((a, s) => a + (s.player ? proj(s.player) : 0), 0), vr = (S) => S.reduce((a, s) => a + (s.player ? s.player.sdWeek ** 2 : 0), 0);
  const win = (S) => cdf((tot(S) - theirs.total) / Math.sqrt(vr(S) + vr(theirs.starters)));
  const starters = (S) => S.map((s) => ({ slot: s.slot, ...(s.player ? view(s.player) : { id: null }) }));
  const best = mine.starters, changes = [];
  const curIds = new Set(current.map((s) => s.player?.id)), bestIds = new Set(best.map((s) => s.player?.id));
  const ins = best.filter((s) => s.player && !curIds.has(s.player.id)).map((s) => s.player), outs = current.filter((s) => s.player && !bestIds.has(s.player.id)).map((s) => s.player);
  for (const a of ins) { const j = outs.findIndex((o) => o.pos === a.pos); const o = outs.splice(j < 0 ? 0 : j, 1)[0]; if (o) { const S = current.map((s) => (s.player === o ? { ...s, player: a } : s)); changes.push({ start: a.id, sit: o.id, points: r1(proj(a) - proj(o)), win: r1(100 * (win(S) - win(current))) }); } }
  let risk = null;
  for (const b of mine.bench) for (const s0 of best) { if (!s0.player || proj(b) <= 4 || b.pos !== s0.player.pos || proj(b) >= proj(s0.player)) continue; const S = best.map((x) => (x === s0 ? { ...x, player: b } : x)), d = r2(100 * (win(S) - win(best))); if (!risk || d > risk.win) risk = { start: b.id, sit: s0.player.id, points: r1(proj(b) - proj(s0.player)), win: d }; }
  const odds = { contend: [94, 17], bubble: [48, 6], rebuild: [7, 0.6] }[phase];
  const group = (t, pos, m) => active(t).filter((p) => p.pos === pos).map((p) => leaguePpg(p, L.league)).sort((a, b) => b - a).slice(0, m).reduce((a, b) => a + b, 0);
  const need = { QB: isSuperflex(L.league) ? 2 : 1, RB: 3, WR: 4, TE: 1 };
  const depth = Object.fromEntries(Object.entries(need).map(([pos, m]) => { const v = L.teams.map((t) => [t, group(t, pos, m)]).sort((a, b) => b[1] - a[1]); return [pos, { rank: 1 + v.findIndex(([t]) => t === me), of: n, points: r1(v.find(([t]) => t === me)[1]), leagueBest: r1(v[0][1]), leagueMedian: r1(v[Math.floor(n / 2)][1]) }]; }));
  const ages = active(me).filter((p) => p.age), val = active(me).reduce((s, p) => s + marketValue(p, L.league), 0);
  leagues.push({
    id: L.league.league_id, name: L.league.name, type: L.league.type, phase,
    format: `${n} teams, ${isSuperflex(L.league) ? 'Superflex' : '1 QB'}, half PPR${tePremiumOf(L.league) ? ', TE +0.5' : ''}`,
    record: me.rec.join('-'), place: 1 + standings.indexOf(me), of: n, playoffPct: odds[0], titlePct: odds[1],
    strengthRank: 1 + byStrength.indexOf(me), avgAge: r1(ages.reduce((s, p) => s + p.age, 0) / ages.length), rosterValue: Math.round(val),
    valueRank: 1 + L.teams.map((t) => active(t).reduce((s, p) => s + marketValue(p, L.league), 0)).filter((v) => v > val).length,
    standings: standings.map((t) => ({ name: t.name, manager: t.manager, w: t.rec[0], l: t.rec[1], pf: r1(t.pf), me: t === me })),
    depth, picks: me.picks.filter((p) => p.round <= 3).map((p) => ({ season: p.season + 1, round: p.round, from: p.origRosterId === me.rosterId ? 'own' : L.teams[p.origRosterId - 1].name })),
    roster: roster(me).sort((a, b) => marketValue(b, L.league) - marketValue(a, L.league)).map((p) => ({ ...view(p), value: L.league.type === 'dynasty' ? marketValue(p, L.league) : null, taxi: me.taxi.includes(p.id) })),
    matchup: { opponent: opp.name, manager: opp.manager, record: opp.rec.join('-'), oppProj: r1(theirs.total), oppSd: r1(Math.sqrt(vr(theirs.starters))), oppStarters: starters(theirs.starters), risk,
      current: { total: r1(tot(current)), win: r1(100 * win(current)), starters: starters(current) }, best: { total: r1(tot(best)), sd: r1(Math.sqrt(vr(best))), win: r1(100 * win(best)), starters: starters(best) }, changes },
  });
}
const P = Object.fromEntries([...used].map((id) => { const p = u.byId.get(id); return [id, { name: p.name, pos: p.pos, team: p.team, age: p.age, exp: p.exp, bye: p.bye, ppg: p.ppg, posRank: p.posRank, sf: p.market.superflex, oneQb: p.market.oneQb }]; }));
// Exposure across the five leagues
const exposure = Object.entries(leagues.reduce((m, L) => { for (const x of L.roster) (m[x.id] ||= []).push(L.id); return m; }, {})).filter(([, v]) => v.length >= 2).map(([id, v]) => ({ id, leagues: v })).sort((a, b) => b.leagues.length - a.leagues.length || P[b.id].sf - P[a.id].sf).slice(0, 10);

// One trade, found by search and judged on four separate quantities for BOTH teams (Granite Dynasty).
const G = leagues[0], g0 = built[0], gl = g0.L.league, gs = startingSlots(gl);
const weekly = (ids) => optimalLineup(ids.map((x) => u.byId.get(x)), gs, (p) => leaguePpg(p, gl) * p.pActive).total;
const keep2 = (p) => ({ RB: p.age < 24 ? 0.85 : p.age < 26 ? 0.6 : 0.3, WR: p.age < 25 ? 1.05 : p.age < 28 ? 0.8 : 0.45, TE: p.age < 26 ? 1.05 : 0.7, QB: p.age < 30 ? 0.95 : 0.6 }[p.pos]); // sample two-year value retention
const PICK2 = 850; let bestT = null;
for (const t of g0.L.teams) { if (t === g0.me || t.rec[0] < 6) continue; const w0 = weekly(g0.me.players), t0 = weekly(t.players);
  for (const ai of g0.me.players) for (const bi of t.players) { const a = u.byId.get(ai), b = u.byId.get(bi); if (a.pos !== 'RB' || b.pos !== 'WR' || a.market.superflex < 1500 || b.market.superflex < 1800 || b.age > 26.5) continue;
    const m = b.market.superflex - a.market.superflex - PICK2; if (Math.abs(m) > 1100) continue;
    const dMe = weekly(g0.me.players.map((x) => (x === ai ? bi : x))) - w0, dThem = weekly(t.players.map((x) => (x === bi ? ai : x))) - t0;
    const fMe = b.market.superflex * keep2(b) - a.market.superflex * keep2(a) - PICK2 * 0.9; if (dThem <= 0.3 || fMe <= 0) continue;
    const score = Math.min(dMe + fMe / 900, dThem * 1.2); if (!bestT || score > bestT.score) bestT = { score, a, b, t, m, dMe, dThem, fMe }; } }
const { a: tg, b: tw, t: tt } = bestT, tn = tt.name, tm = tt.manager;
for (const p of [tg, tw]) { P[p.id] ||= { name: p.name, pos: p.pos, team: p.team, age: p.age, exp: p.exp, bye: p.bye, ppg: p.ppg, posRank: p.posRank, sf: p.market.superflex, oneQb: p.market.oneQb }; }
const rbRank = (t) => 1 + g0.L.teams.map((x) => x.players.map((i) => u.byId.get(i)).filter((p) => p.pos === 'RB').map((p) => p.ppg).sort((x, y) => y - x).slice(0, 3).reduce((x, y) => x + y, 0)).filter((v, _, arr) => v > t.players.map((i) => u.byId.get(i)).filter((p) => p.pos === 'RB').map((p) => p.ppg).sort((x, y) => y - x).slice(0, 3).reduce((x, y) => x + y, 0)).length;
const side = (m, d, f) => ({ market: { delta: Math.round(m), unit: 'market value today' }, points: { delta: r1(d), unit: 'points a week' }, title: { delta: r1(d * 1.1), unit: 'title chance, in points' }, future: { delta: Math.round(f), unit: 'value in two years' } });
const trade = {
  league: G.id, partner: { team: tn, manager: tm, record: tt.rec.join('-'), stance: `${tt.rec[0] > 5 ? 'In the title race' : 'On the bubble'}, running backs rank ${rbRank(tt)} of 12` },
  give: [{ id: tg.id }, { pick: '2028 2nd', from: 'own', value: PICK2 }], get: [{ id: tw.id }], cut: null,
  you: side(bestT.m, bestT.dMe, bestT.fMe), them: side(-bestT.m, bestT.dThem, -bestT.fMe),
  range: { open: `${tg.name} straight up`, target: 'Add your 2028 2nd', walkAway: 'Stop before adding a 1st' },
  why: [`Your running backs rank ${G.depth.RB.rank} of 12 and your receivers ${G.depth.WR.rank} of 12.`, `${tm} gains ${r1(bestT.dThem)} points a week, so there is a reason to say yes.`, `${tg.name} is ${tg.age}. Backs usually lose value faster than receivers from here.`],
  unknown: [`Sleeper never shows offers ${tm} turned down, so any interest is a guess from the roster, not a percentage.`], confidence: 'Medium',
  // Scenario slider: how much you care about this season (0 to 1). verdict = now*w + future*(1-w), both in "worth it" points.
  blend: { now: r2(bestT.dMe * 1.1), future: r2(bestT.fMe / 900) },
};
// Rookie draft room: 12 teams, 4 rounds, linear order with traded picks. Pre-draft prospects are invented.
const rd = rng(hashSeed('rookies', 3)), PRE = 'Ansel Brio Cato Dario Eamon Finch Garrick Hollis Idris Jonty Kelso Lucan Mercer Niall Otis Percy Quill Rafferty Stellan Tycho Ulric Viggo Wilder Yorick Zev Abel Boden Cyril Dov Ewan Fitz Griffin Hale Ivo Jarek Kit Lorne Magnus Nils Orson Pike Reeve Sten Tully'.split(' '), SUR = 'Amberley Blackmere Carrowmore Dashwood Elderkin Foxcroft Grimaldine Hawksmoor Innisfree Jernigane Kilbride-Moss Lonergale Merriwick Nethercott Ormondroyd Pendragon-Hill Quarrington Ridgemount Sorrelle Tamsworth Umbridge-Cole Valcourt Whitlocke Yellowstan Zephyrine Ashcombe Bellweather Coldstream Dunleavey Everglade'.split(' ');
const posSeq = 'QB RB WR WR QB RB TE WR RB WR QB WR RB WR TE RB WR WR RB QB WR RB TE WR RB WR WR RB QB WR RB WR TE RB WR WR RB WR QB TE WR RB WR WR RB WR TE WR'.split(' ');
const tierEnd = [3, 7, 12, 19, 30, 48], seen = new Set();
const prospects = posSeq.map((pos, i) => { let nm; do { nm = `${PRE[Math.floor(rd() * PRE.length)]} ${SUR[Math.floor(rd() * SUR.length)]}`; } while (seen.has(nm)); seen.add(nm); const tier = 1 + tierEnd.findIndex((e) => i < e); return { id: `r${i + 1}`, name: nm, pos, rank: i + 1, tier, adp: r1(Math.max(1, i + 1 + (1 + i * 0.12) * normal(rd))), sd: r1(1.2 + i * 0.16), value: Math.round(7200 * Math.exp(-0.062 * i)), age: r1(21 + 2.2 * rd()), team: teams[Math.floor(rd() * 32)], capital: i < 6 ? 'Round 1' : i < 14 ? 'Rounds 1-2' : i < 24 ? 'Rounds 2-3' : 'Day 3', starter: Math.round(100 * Math.max(0.04, 0.72 * Math.exp(-0.055 * i))), bust: Math.round(100 * Math.min(0.9, 0.16 + 0.021 * i)) }; });
const order = Array.from({ length: 48 }, (_, i) => ({ pick: i + 1, label: `${Math.floor(i / 12) + 1}.${String((i % 12) + 1).padStart(2, '0')}`, team: TEAM_NAMES[(i % 12 + 4) % 12] }));
order[8].team = 'Night Shift'; order[8].via = 'Punt God'; order[20].team = 'Night Shift'; order[20].via = 'own';
const drafted = [], pool = prospects.slice();
for (let i = 0; i < 48; i++) { const w = pool.slice(0, 9).map((p, k) => Math.exp(-(Math.abs(p.adp - (i + 1)) * 0.12 + k * 0.55) + 0.5 * normal(rd))); let x = rd() * w.reduce((a, b) => a + b, 0), j = 0; while (x > w[j]) x -= w[j++]; drafted.push(pool.splice(Math.min(j, pool.length - 1), 1)[0].id); }
const draft = { league: leagues[1].id, name: 'Harbor Dynasty rookie draft', type: 'linear', rounds: 4, teams: 12, clockSeconds: 90, startAt: 7, order, script: drafted, prospects, needs: { QB: 'Set', RB: 'Thin', WR: 'Set', TE: 'Weak' }, note: 'The script is what happens if you only watch. When you pick someone else, skip him later in the script.' };

// Player intelligence for two players you own.
const star = G.roster.find((x) => P[x.id].pos !== 'QB' && P[x.id].age < 26 && x.proj > 0), vet = G.roster.find((x) => P[x.id].pos === 'QB');
const intel = [star, vet].map((x, k) => { const p = P[x.id], r = rng(hashSeed('intel', x.id)); let v = x.value * (k ? 1.12 : 0.62); const hist = Array.from({ length: 24 }, (_, m) => { v += (x.value - v) / (24 - m) + x.value * 0.035 * normal(r); return Math.round(m === 23 ? x.value : v); }); const base = G.roster.find((y) => y.id === x.id); const games = Array.from({ length: 10 }, (_, w) => { const e = Math.max(2, p.ppg * (0.82 + 0.36 * r())); return { week: w + 1, points: r1(Math.max(0, e + base.sd * 0.8 * normal(r))), expected: r1(e), snaps: Math.round(100 * Math.min(0.99, 0.78 + 0.16 * r())) }; });
  return { id: x.id, headline: k ? 'Points are ahead of his usage. Expect a little less.' : 'Usage says the last month was not luck.', yours: k ? 9 : 14, market: k ? 7 : 22, valueHistory: hist, games, range: { floor: base.floor, mid: base.proj, ceil: base.ceil }, leagues: leagues.filter((L) => L.roster.some((y) => y.id === x.id)).map((L) => L.id), ageCurve: { QB: 'Quarterbacks usually hold value into their early 30s', RB: 'Backs usually lose value from about 26', WR: 'Receivers usually peak from 24 to 28', TE: 'Tight ends usually peak from 25 to 29' }[p.pos], changeMind: k ? ['Two straight games under 30 pass attempts', 'A new play caller'] : ['Snap share under 70% for two weeks', 'The market moving past your own rank'], unknown: 'No injury report detail beyond the public designation' }; });

const N = (id) => P[id].name, c0 = leagues.map((L) => L.matchup.changes[0]).map((c, i) => c && { ...c, L: leagues[i] }).filter(Boolean).sort((a, b) => b.win - a.win);
const monday = leagues.flatMap((L) => L.matchup.best.starters.filter((s) => s.status === 'Questionable').map((s) => ({ L, s })))[0];
const actions = {
  gameday: [
    ...c0.slice(0, 3).map((c, i) => ({ id: `lineup${i}`, league: c.L.id, kind: 'Lineup', title: `Start ${N(c.start)} over ${N(c.sit)}`, impact: `+${c.points} points, +${c.win} win chance`, due: 'Sun 10:00 AM', minutes: 1, confidence: c.points > 3 ? 'High' : 'Medium', why: [`Projected ${c.points} points higher in this league's scoring.`, 'Both are healthy and play in the same window.'], unknown: 'Projections miss by about 6 points a week for a typical starter.', view: 'lineup' })),
    ...(monday ? [{ id: 'swap', league: monday.L.id, kind: 'Contingency', title: `Have a plan if ${N(monday.s.id)} sits`, impact: 'Protects a starting slot', due: monday.s.kick, minutes: 2, confidence: 'Medium', why: ['Listed Questionable and his game is not in the first window.', 'Keep a later player in your flex so you still have a replacement.'], unknown: 'Inactives come out 90 minutes before kickoff.', view: 'lineup' }] : []),
    { id: 'trade', league: G.id, kind: 'Trade', title: `Ask ${tm} about ${N(tw.id)}`, impact: `${r1(bestT.dMe) >= 0 ? '+' : ''}${r1(bestT.dMe)} points a week, ${Math.round(bestT.fMe) > 0 ? '+' : ''}${Math.round(bestT.fMe).toLocaleString('en-US')} value in two years`, due: 'Deadline in 9 days', minutes: 5, confidence: 'Medium', why: trade.why.slice(0, 2), unknown: trade.unknown[0], view: 'trade' },
    { id: 'nothing', league: leagues[3].id, kind: 'All clear', title: 'Lantern Redraft is set', impact: 'No change beats what you have', due: '', minutes: 0, confidence: 'High', why: ['Best legal lineup is already in.'], unknown: '', view: 'team' },
  ],
  offseason: [
    { id: 'pick', league: leagues[1].id, kind: 'Draft', title: 'You are on the clock at 1.09', impact: 'Tier 2 back is still here', due: '90 seconds', minutes: 1, confidence: 'Medium', why: ['Your running backs are thin.', 'He is unlikely to last until 2.09.'], unknown: 'Rookie outcomes vary widely; about half of picks here never become starters.', view: 'draft' },
    { id: 'trade', league: G.id, kind: 'Trade', title: `Ask ${tm} about ${N(tw.id)}`, impact: `${Math.round(bestT.fMe) > 0 ? '+' : ''}${Math.round(bestT.fMe).toLocaleString('en-US')} value in two years`, due: 'Before the rookie draft', minutes: 5, confidence: 'Medium', why: trade.why.slice(0, 2), unknown: trade.unknown[0], view: 'trade' },
    { id: 'window', league: leagues[2].id, kind: 'Strategy', title: 'Commit to the rebuild in Summit Dynasty', impact: 'Playoffs 7%, title under 1%', due: 'This week', minutes: 10, confidence: 'High', why: ['Oldest starting lineup in the league and 9th of 10 in strength.', 'Older starters lose value fastest between now and September.'], unknown: 'Three-year outlooks are wide. Treat them as direction, not odds.', view: 'team' },
  ],
};
const outlook = { league: leagues[2].id, years: [2027, 2028, 2029], plans: [{ name: 'Compete now', title: [2.1, 1.6, 1.0], low: [0.8, 0.4, 0.2], high: [4.2, 4.0, 3.4] }, { name: 'Balanced', title: [0.9, 2.6, 3.4], low: [0.2, 0.9, 0.9], high: [2.2, 5.6, 7.4] }, { name: 'Rebuild', title: [0.2, 2.4, 5.6], low: [0, 0.6, 1.4], high: [0.8, 5.9, 11.8] }], note: 'Ranges overlap in every year after the first.' };
const demo = { synthetic: true, notice: 'Sample data. Every player, team and number is invented.', week: WEEK, season: 2027, now: { gameday: 'Sunday, November 21, 9:12 AM', offseason: 'Tuesday, May 11, 8:04 PM' }, leagues, players: P, exposure, actions, trade, draft, intel, outlook,
  records: { decided: 41, followed: 29, note: 'Of 29 followed calls, 17 beat the alternative. That is not yet enough to tell skill from luck.' } };
writeFileSync(new URL('./demo.js', import.meta.url), `// Generated by make-demo.mjs. SYNTHETIC: every player, team, manager and number is invented.\nwindow.FFCC = ${JSON.stringify(demo)};\n`);
console.log('players', Object.keys(P).length, 'bytes', JSON.stringify(demo).length);
for (const L of leagues) console.log(L.name, L.record, `${L.place}/${L.of}`, 'win', L.matchup.current.win, '->', L.matchup.best.win, 'proj', L.matchup.current.total, 'vs', L.matchup.oppProj, 'changes', L.matchup.changes.map((c) => `${N(c.start)}/${N(c.sit)} +${c.points} +${c.win}`).join('; '), 'depth', Object.entries(L.depth).map(([p, d]) => p + d.rank).join(' '));
console.log('trade', JSON.stringify(trade, null, 0)); console.log('risk', leagues.map((L) => L.matchup.risk && `${L.name} ${L.matchup.risk.points} pts ${L.matchup.risk.win} win`)); console.log('exposure', exposure.map((e) => N(e.id) + e.leagues.length).join(', ')); console.log(actions.gameday.map((a) => a.title + ' | ' + a.impact)); console.log('intel', intel.map((i) => N(i.id)));
