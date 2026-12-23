// A dynasty league of real players for the football review: start-up draft two years ago, two rookie drafts, free agents by today's list, some picks traded.
// Input: world_YYYY.json from world.py (real names, stays in /tmp). SYNTHETIC rosters, REAL players, ranks, prices and points. Nothing with a name is written here.
import { readFileSync } from 'node:fs';
import { toLab, check } from '../../adapter/adapter.mjs';
import { params } from '../../adapter/run.mjs';
import { PRESETS, startingSlots, leaguePpg } from '../../shared/js/league.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { rng, hashSeed, normal } from '../../shared/js/prng.mjs';
import { picks } from '../../b-valuation/params.mjs';
import { createPicks } from '../../c-picks/picks.mjs';
import { deskFor } from '../../d-trades/node.mjs';
export * from '../../d-trades/trades.mjs';

export const world = (y, dir = process.env.REV2 || '/tmp/rev2') => JSON.parse(readFileSync(`${dir}/world_${y}.json`));
const CAP = { QB: 4, RB: 10, WR: 13, TE: 4 }, BASE = params.base;
const STYLE = ['win', 'win', 'win', 'market', 'market', 'market', 'market', 'market', 'youth', 'youth', 'youth', 'own'];
const age = (p, date) => (p.birth ? (Date.parse(date) - Date.parse(p.birth)) / 31557600000 : p.drafted ? Number(date.slice(0, 4)) - p.drafted + 22.5 : 26);

/** stage: 'spring' (April, rookie draft open), 'august' (rosters set) or 'week9'. distort: (rank, player, id) => new place on the OWNER'S season list. */
export function build(W, { seed = 1, stage = 'august', me = 1, distort = null, crowd = null, status = null } = {}) {
  const r = rng(hashSeed('rev2', seed, W.season)), P = W.players, plan = structuredClone(PRESETS.dynastySfTep), Y = W.season, n = 12, slots = startingSlots(plan);
  const at = (k) => new Map(W.dynasty[k].filter((i) => P[i]).map((i, x) => [i, x + 1])), rows = Array.from({ length: n }, (_, i) => ({ id: i + 1, style: STYLE[i], players: [] }));
  const order = rows.map((t) => t).sort(() => r() - 0.5), taken = new Set(), seasonal = new Map((W.seasonal.startup.all || []).map((i, x) => [i, x + 1]));
  const taste = new Map(rows.map((t) => [t.id, new Map()]));
  const eye = (t, i, rank, date) => { const m = taste.get(t.id); if (!m.has(i)) m.set(i, Math.exp((t.style === 'own' ? 0.45 : 0.13) * normal(r))); const a = age(P[i], date), sr = seasonal.get(i) ?? 260; return (t.style === 'win' ? 0.6 * rank + 0.4 * sr : t.style === 'youth' ? rank * Math.exp(0.05 * Math.max(-4, Math.min(8, a - 25))) : rank) * m.get(i); };
  const count = (t, pos) => t.players.filter((i) => P[i].pos === pos).length;
  const pick = (t, pool, date, left) => { // left: how many picks this team still has; two quarterbacks and a tight end early enough
    let best = null, b = Infinity; for (const [i, rank] of pool) { if (taken.has(i)) continue; const p = P[i]; if (count(t, p.pos) >= CAP[p.pos]) continue; let v = eye(t, i, rank, date); if (p.pos === 'QB' && count(t, 'QB') < 2) v *= 0.85; if (left < 8 && p.pos === 'QB' && count(t, 'QB') < 3) v *= 0.5; if (v < b) { b = v; best = i; } } if (best) { taken.add(best); t.players.push(best); } };
  const start = [...at('startup')].slice(0, 420); for (let k = 0; k < 27; k++) for (const t of k % 2 ? [...order].reverse() : order) pick(t, start, W.dates.startup, 27 - k);
  const strength = (t, k) => { const m = at(k); return t.players.map((i) => 1000 * Math.exp(-0.02 * (m.get(i) ?? 400))).sort((a, b) => b - a).slice(0, 12).reduce((a, b) => a + b, 0); };
  const trim = (t, k, size) => { const m = at(k); while (t.players.length > size) { const worst = [...t.players].sort((a, b) => (m.get(b) ?? 999) - (m.get(a) ?? 999)).find((i) => P[i].pos !== 'QB' || count(t, 'QB') > 2); t.players.splice(t.players.indexOf(worst), 1); taken.delete(worst); } };
  const rookies = (k, year, summer) => { const pool = [...at(k)].filter(([i]) => P[i].drafted === year), line = [...rows].sort((a, b) => strength(a, k) - strength(b, k)); for (let q = 0; q < 4; q++) for (const t of line) pick(t, pool, W.dates[k], 9); if (summer) { for (const t of rows) trim(t, summer, 25); const free = [...at(summer)].slice(0, 400); for (let q = 0; q < 4; q++) for (const t of line) pick(t, free, W.dates[summer], 9); } };
  rookies('rookies1', Y - 1, 'summer1'); if (stage !== 'spring') rookies('rookies2', Y, 'august');
  const today = { spring: 'spring', august: 'august', week9: 'week9' }[stage], dyn = at(today), list = W.seasonal[today === 'spring' ? 'spring' : today];
  if (stage === 'week9') { for (const t of rows) trim(t, 'week9', 25); const free = [...dyn].slice(0, 400); for (let q = 0; q < 4; q++) for (const t of [...rows].sort((a, b) => strength(a, 'week9') - strength(b, 'week9'))) pick(t, free, W.dates.week9, 9); }
  // ---- Sleeper's shape
  const players = {}, week = stage === 'week9' ? 9 : null, draftOpen = stage === 'spring', now = Date.parse(W.dates[today]);
  for (const [i, p] of Object.entries(P)) players[i] = { player_id: i, full_name: p.name, position: p.pos, fantasy_positions: [p.pos], team: p.team, active: true, status: 'Active', injury_status: status ? status(i, p) : stage === 'week9' ? p.status : null, birth_date: p.birth, age: Math.floor(age(p, W.dates[today])), years_exp: p.drafted ? Y - p.drafted : null };
  const lines = (byPos, f) => { const out = []; for (const pos of ['QB', 'RB', 'WR', 'TE']) byPos[pos].filter((i) => P[i]).forEach((i, x) => out.push({ i, pos, v: f ? f(x + 1, P[i], i) : x + 1 })); out.sort((a, b) => a.v - b.v); const rs = out.map((o, x) => ({ rank: x + 1, name: P[o.i].name, pos: o.pos, team: P[o.i].team, i: o.i })); return { rows: rs, byPlayerId: new Map(rs.map((q) => [q.i, q])) }; };
  const own = lines(list, distort), ppg = (i, l) => { const c = BASE.pos[P[i].pos].ppgByPreseasonRank, k = l.get(i); return k ? (c[Math.min(c.length, k) - 1] ?? 2) : 1.5; }, posRank = (byPos) => new Map(Object.values(byPos).filter(Array.isArray).flatMap((l) => l.filter((i) => P[i]).map((i, x) => [i, x + 1])));
  const aug = posRank({ QB: W.seasonal.august.QB, RB: W.seasonal.august.RB, WR: W.seasonal.august.WR, TE: W.seasonal.august.TE });
  const scored = (i, w) => { const x = P[i].weeks[w]; return x ? x[0] + (P[i].pos === 'TE' ? 0.5 * x[1] : 0) : null; }, taxiOf = (t) => t.players.filter((i) => P[i].drafted >= Y - 1).sort((a, b) => (dyn.get(b) ?? 999) - (dyn.get(a) ?? 999)).slice(0, 4);
  const real = (ids, w, l = aug) => { const can = ids.filter((i) => scored(i, w) !== null).map((i) => ({ id: i, pos: P[i].pos, positions: [P[i].pos], v: ppg(i, l) })); return optimalLineup(can, slots, (p) => p.v).starters.reduce((s, x) => s + (x.player ? scored(x.player.id, w) : 0), 0); };
  const pairs = (w) => { const k = w % (n - 1), q = [1, ...Array.from({ length: 11 }, (_, i) => i + 2).slice(k), ...Array.from({ length: 11 }, (_, i) => i + 2).slice(0, k)]; return Array.from({ length: 6 }, (_, i) => [q[i], q[11 - i]]); };
  const rec = new Map(rows.map((t) => [t.id, { wins: 0, losses: 0, pts: 0 }])), matchups = {};
  for (let w = 1; w <= 14; w++) { const g = pairs(w), past = week && w < week, pts = past ? new Map(rows.map((t) => [t.id, real(t.players.filter((i) => !taxiOf(t).includes(i)), w)])) : null; if (past) for (const [a, b] of g) { const [x, y] = pts.get(a) >= pts.get(b) ? [a, b] : [b, a]; rec.get(x).wins++; rec.get(y).losses++; } if (past) for (const t of rows) rec.get(t.id).pts += pts.get(t.id);
    matchups[w] = rows.map((t) => ({ roster_id: t.id, matchup_id: g.findIndex((q) => q.includes(t.id)) + 1, starters: [], players: t.players, points: past ? pts.get(t.id) : 0, players_points: Object.fromEntries(t.players.map((i) => [i, past ? scored(i, w) ?? 0 : 0])) })); }
  const rosters = rows.map((t) => { const taxi = taxiOf(t), hurt = t.players.filter((i) => players[i].injury_status === 'IR' && !taxi.includes(i)).slice(0, 3), s = rec.get(t.id); return { roster_id: t.id, owner_id: `u${t.id}`, players: t.players, starters: slots.map(() => '0'), reserve: hurt.length ? hurt : null, taxi: taxi.length ? taxi : null, settings: { wins: s.wins, losses: s.losses, ties: 0, fpts: Math.floor(s.pts), fpts_decimal: 0 } }; });
  const next = Y + (draftOpen ? 0 : 1), line = [...rows].sort((a, b) => strength(b, today) - strength(a, today)).map((t) => t.id), tradedPicks = [];
  for (const id of line.slice(0, 4)) for (const [round, chance] of [[1, 0.5], [2, 0.5]]) if (r() < chance) tradedPicks.push({ season: String(next), round, roster_id: id, previous_owner_id: id, owner_id: line[8 + Math.floor(4 * r())] });
  const market = (byRank) => new Map([...byRank].map(([i, k]) => [i, { value: Math.round(10300 * ((k + 12) / 13) ** -0.8), overallRank: k }]));
  const app = { league: { ...plan, type: undefined, league_id: 'rev2', name: 'review league', season: String(Y), status: draftOpen ? 'pre_draft' : 'in_season', total_rosters: n, settings: { ...plan.settings, type: 2, trade_deadline: 12, draft_rounds: 4 } }, leagueType: 'dynasty', rosters, users: [], usersById: Object.fromEntries(rows.map((t) => [`u${t.id}`, { user_id: `u${t.id}`, display_name: `team ${t.id} (${t.style})` }])), tradedPicks,
    drafts: [{ draft_id: 'd', season: String(Y), type: 'linear', status: draftOpen ? 'pre_draft' : 'complete', settings: { rounds: 4, teams: n }, draft_order: null }], matchups, pickRows: [], nflState: { season: String(Y), season_type: week ? 'regular' : 'pre', week: week || 1, display_week: week || 1 }, players, now, riskMode: 'balanced',
    ranking: { id: 'x', name: 'my dynasty list', type: 'dynasty', rows: [...dyn].map(([i, k]) => ({ rank: k, name: P[i].name, pos: P[i].pos, team: P[i].team })) }, rankingLookup: new Map([...dyn].map(([i, k]) => [i, { rank: k }])), diagnostic: null, season: { name: 'my season list', type: 'redraft', uploadedAt: now, diagnostic: null, ...own }, weekly: null, consensus: market(dyn), crowd };
  app.draft = app.drafts[0]; app.myRoster = rosters.find((x) => x.roster_id === me);
  const posNow = posRank({ QB: list.QB, RB: list.RB, WR: list.WR, TE: list.TE }), value = (k) => { const m = at(k); return (i) => 10000 * (((m.get(i) ?? 400) + 12) / 13) ** -1.333; };
  return { W, app, P, slots, scored, posNow, posRank: posNow, dyn, value, line, me, stage, week: week || 1, age: (i) => age(P[i], W.dates[today]), rows, rec, ppg, taste };
}
const keyOfPick = (a) => `${a.season}.${a.round}.${a.origRosterId}`;
export function desk(B, { me = B.me, sims = 300, ...over } = {}) {
  B.app.myRoster = B.app.rosters.find((x) => x.roster_id === me); const lab = toLab(B.app, params); if (process.env.IR) for (const p of lab.universe.players) if (B.app.players[p.id]?.injury_status === 'IR' && !(p.pActive > 0)) p.pActive = Number(process.env.IR); // IR=0.3: a man on injured reserve comes back for that share of the weeks that are left (reserve.mjs)
  const gate = check(lab), board = createPicks({ params: picks, ...lab.board }), rank = (v) => Math.max(1, Math.min(400, Math.log(10376 / v) / 0.02343)), curve = (v) => (rank(v) + 12) ** -1.333;
  // FIX=2 (the growth of a pick measured on the rank curve) is part of the engine since December 23. FIX=3: whose pick is it? The desk halves everything the board says about a pick,
  // also the difference between the first of a weak and of a strong team. Here only the average growth of a round stays halved; the difference between its owners counts in full. No new number.
  let pickValue = board.pickValue; if (process.env.FIX === '3') { const D0 = deskFor(lab, { ...lab.desk, sims: 20, pickValue, ...over }), on = curve, groups = new Map(), fixed = new Map(); for (const t of D0.L.teams) for (const a of t.picks) { const k = `${a.season}.${a.round}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); }
    for (const l of groups.values()) { const rows = l.map((a) => { const v = board.pickValue(a), w = D0.worth(a), r = on(v.price12) / on(v.price); return { a, v, r, price: w.price, later: w.later, keep: (2 * w.later) / w.price - r }; }), mean = (f) => rows.reduce((s, q) => s + f(q), 0) / rows.length, L = mean((q) => q.later), X = mean((q) => on(q.v.price12)); for (const q of rows) { const want = (L * on(q.v.price12)) / X, x = Math.max(1e-9, ((2 * want) / q.price - q.keep) * on(q.v.price)), k = Math.max(1, Math.min(400, x ** (-1 / 1.333) - 12)); fixed.set(keyOfPick(q.a), { ...q.v, price12: 10376 * Math.exp(-0.02343 * k) }); } }
    pickValue = (a) => fixed.get(keyOfPick(a)) ?? board.pickValue(a); }
  return { lab, gate, board, D: deskFor(lab, { ...lab.desk, sims, pickValue, ...over }) };
}
// What really happened (REAL points): every week the line-up with the best season rank among those who played; mean points a week from week a to b.
export function truth(B, ids, a, b) { let s = 0; for (let w = a; w <= b; w++) { const can = ids.filter((i) => B.scored(i, w) !== null).map((i) => ({ id: i, positions: [B.P[i].pos], pos: B.P[i].pos, v: B.ppg(i, B.posNow) + (B.P[i].pos === 'TE' ? 1.5 : 0) })); s += optimalLineup(can, B.slots, (p) => p.v).starters.reduce((t, x) => t + (x.player ? B.scored(x.player.id, w) : 0), 0); } return s / (b - a + 1); }
