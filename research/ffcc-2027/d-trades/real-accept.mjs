// REAL test of the plausibility reasons: features of every accepted trade and of matched fakes from the same league and week.
// Usage: node research/ffcc-2027/d-trades/real-accept.mjs 6 [record]   (after real_accept_data.py; about 5 minutes; writes $FFCC_TRADES_TMP/accept_features.jsonl)
// record: a team counts as a contender or rebuilder by its record so far (all-play wins 60% or more, 40% or less) instead of by simulated title odds.
// Fakes   random   same two teams, same number of players, any value              -> what does price balance alone explain?
//         swap     same two teams, other players of the same total price           -> do line-up need and timeline explain WHICH players move?
//         partner  one package stays, another team answers at the same total price -> do they explain WHO the partner is? (this ranks partners)
// Receivers (no fake packages at all): would the same package have helped another team of the league more than the team that got it?
import { readFileSync, createWriteStream } from 'node:fs';
import { deskFor } from './node.mjs';
import { isPick, keyOf } from './desk.mjs';
import { rng, hashSeed } from '../shared/js/prng.mjs';

const TMP = process.env.FFCC_TRADES_TMP || '/tmp/d-trades', K = Number(process.argv[2] || 6), BY_RECORD = process.argv[3] === 'record', LIMIT = Number(process.argv[4] || 1e9);
const tables = JSON.parse(readFileSync(`${TMP}/accept_players.json`)), rows = readFileSync(`${TMP}/accept.jsonl`, 'utf8').trim().split('\n').slice(0, LIMIT).map((x) => JSON.parse(x));
const skipped = {}, out = createWriteStream(`${TMP}/accept_features${BY_RECORD ? '_record' : ''}.jsonl`), sd = { QB: 7.2, RB: 7, WR: 7, TE: 6 }, t0 = Date.now(); let done = 0;

function build(r) { // one league as it stood before the deal, in the lab's league shape
  const T = tables[r.day], slots = Object.entries({ QB: r.slots.QB, RB: r.slots.RB, WR: r.slots.WR, TE: r.slots.TE, FLEX: r.slots.FLEX, SUPER_FLEX: r.slots.SF }).flatMap(([s, n]) => Array(Math.max(0, n)).fill(s));
  const player = (id, x) => ({ id, name: id, pos: x[0], positions: [x[0]], team: '', age: x[5] ?? 26, exp: 3, ppg: x[1], recPerGame: x[2], sdWeek: sd[x[0]], seasonSd: 3, pActive: x[6], market: { oneQb: x[3], superflex: x[4] } }), players = Object.entries(T).map(([id, x]) => player(id, x)), byId = new Map(players.map((p) => [p.id, p]));
  const extra = r.legs.flatMap(([, a]) => a.filter((q) => q[0] === 'p' && !byId.has(q[1]))); for (const [, id] of extra) { const p = player(id, ['WR', 2, 0.4, 0, 0, 26, 0.5]); players.push(p); byId.set(id, p); }
  const teams = r.rosters.map((ids, i) => ({ rosterId: i + 1, name: `T${i + 1}`, players: ids.filter((x) => byId.has(x)), taxi: [], reserve: [], picks: [], record: { wins: r.wins[i] }, strength: r.wins[i] })), owned = new Set(teams.flatMap((t) => t.players));
  const legs = r.legs.map(([g, a]) => ({ from: g, assets: a.map((q) => (q[0] === 'p' ? q[1] : { season: q[1], round: q[2], origRosterId: q[3] || g })) })), size = Math.max(...teams.map((t) => t.players.length)) + 6;
  const league = { type: 'dynasty', total_rosters: r.rosters.length, roster_positions: [...slots, ...Array(Math.max(1, size - slots.length)).fill('BN')], scoring_settings: { rec: 1, bonus_rec_te: r.tep ? 0.5 : 0 }, settings: { playoff_teams: 6, playoff_week_start: 14, taxi_slots: 0, reserve_slots: 0 } };
  return { L: { league, universe: { players, byId }, teams, freeAgents: players.filter((p) => !owned.has(p.id)).map((p) => p.id), season: 2021 }, legs };
}

for (const [ix, r] of rows.entries()) {
  const { L, legs } = build(r), all = L.teams.flatMap((t) => t.players); if (new Set(all).size !== all.length) { skipped.sharedPlayers = (skipped.sharedPlayers ?? 0) + 1; continue; } // some leagues allow two copies of a player
  const D = deskFor(L, { me: 1, week: Math.min(r.week, 13), sims: 200, seed: 1, keep: 0.85, modes: BY_RECORD ? Object.fromEntries(r.wins.map((w, i) => [i + 1, w / Math.max(1, r.week - 1)]).map(([i, w]) => [i, w >= 0.6 ? 'contend' : w <= 0.4 ? 'build' : 'middle'])) : {} }), rand = rng(hashSeed('fake', ix)), price = (a) => D.worth(a).price, tot = (l) => l.reduce((s, a) => s + price(a), 0), [A, B] = legs;
  // n random players of one roster whose total price is close to the target
  const match = (id, n, target, any, not = []) => {
    const pool = L.teams[id - 1].players.filter((x) => !not.includes(x)), tol = Math.max(80, 0.15 * target); if (!n) return []; if (pool.length < n) return null;
    for (let k = 0; k < 60; k++) {
      const pick = []; while (pick.length < n - (any ? 0 : 1)) { const x = pool[Math.floor(rand() * pool.length)]; if (!pick.includes(x)) pick.push(x); } if (any) return pick;
      const need = target - tot(pick), last = pool.filter((x) => !pick.includes(x) && Math.abs(price(x) - need) <= tol); if (last.length) return [...pick, last[Math.floor(rand() * last.length)]];
    }
    return null;
  };
  const players = (l) => l.filter((a) => !isPick(a)), future = (l) => l.filter(isPick), own = (l, id) => l.map((k) => ({ ...k, origRosterId: id }));
  const feature = (a, b, ga, gb) => {
    const e = D.evaluate({ legs: [{ from: a, to: b, assets: ga }, { from: b, to: a, assets: gb }] }, { method: 'linear' }), f = (id, give, get) => {
      const s = e[id], p = D.plausibility(s), pr = D.profile(id), v = (l, h) => l.reduce((x, y) => x + h(y), 0), ageOf = (l) => { const q = players(l), w = v(q, price); return w ? v(q, (x) => price(x) * D.who(x).age) / w : null; }, x = ageOf(get), y = ageOf(give), size = Math.max(1, tot(get), tot(give));
      return { edge: Math.log((tot(get) + 25) / (tot(give) + 25)), now: s.utility.lineupPerWeek, later: s.longTerm.price12 / size, level: p.level, plus: p.plus.length, minus: p.minus.length, title: pr.title, lineup: pr.lineup, mode: pr.mode, wins: r.wins[id - 1] / Math.max(1, r.week - 1), age: x !== null && y !== null ? x - y : 0, picks: (tot(future(get)) - tot(future(give))) / size, best: s.getsBest ? 1 : -1, n: get.length - give.length };
    };
    return [f(a, ga, gb), f(b, gb, ga)];
  };
  const list = [['real', ...feature(A.from, B.from, A.assets, B.assets)]], same = (x, y) => x.map(keyOf).sort().join() === y.map(keyOf).sort().join(), pa = players(A.assets), pb = players(B.assets), fa = future(A.assets), fb = future(B.assets);
  for (let k = 0; k < K; k++) {
    for (const [kind, any] of [['random', true], ['swap', false]]) {
      const x = match(A.from, pa.length, tot(pa), any), y = match(B.from, pb.length, tot(pb), any); if (x && y && !(same(x, pa) && same(y, pb))) list.push([kind, ...feature(A.from, B.from, [...x, ...fa], [...y, ...fb])]);
    }
    const c = 1 + Math.floor(rand() * L.teams.length); if (c === A.from || c === B.from) continue;
    if (k % 2) { const y = match(c, pb.length, tot(pb), false); if (y) list.push(['partner', ...feature(A.from, c, A.assets, [...y, ...own(fb, c)])]); } else { const x = match(c, pa.length, tot(pa), false); if (x) list.push(['partner', ...feature(B.from, c, B.assets, [...x, ...own(fa, c)])]); }
  }
  const recv = BY_RECORD ? [] : [[A, B.from], [B, A.from]].filter(([l]) => players(l.assets).length).map(([l, to]) => {
    const pk = players(l.assets), v = tot(pk) || 1;
    return { price: Math.round(tot(pk)), age: +(pk.reduce((x, y) => x + price(y) * D.who(y).age, 0) / v).toFixed(2), teams: L.teams.filter((t) => t.rosterId !== l.from).map((t) => { const u = D.engine.utility({ [t.rosterId]: { add: pk, drop: [] } }, { method: 'linear' })[t.rosterId], pr = D.profile(t.rosterId); return [t.rosterId === to ? 1 : 0, +u.lineupPerWeek.toFixed(3), +(r.wins[t.rosterId - 1] / Math.max(1, r.week - 1)).toFixed(3), +pr.lineup.toFixed(1), +pr.title.toFixed(3)]; }) };
  });
  out.write(JSON.stringify({ recv, id: ix, league: r.league, sf: r.sf, tep: r.tep, week: r.week, players: pa.length + pb.length, picks: fa.length + fb.length, value: Math.round(tot(A.assets) + tot(B.assets)), faded: true, list }) + '\n');
  if (++done % 500 === 0) console.log(done, `${((Date.now() - t0) / done).toFixed(0)} ms each`);
}
out.end(() => console.log('done', done, skipped, `${((Date.now() - t0) / 1000).toFixed(0)} s`));
