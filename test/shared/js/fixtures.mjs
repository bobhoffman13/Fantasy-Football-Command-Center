// Synthetic player universe and leagues. Every name, team and league here is invented.
// Production curves come from params/base.json (real but aggregated); ages, talent, market
// noise and rosters are simulated. Each player carries `truth` (hidden from the "user") so
// experiments can score decisions against what was really true.
import { readFileSync } from 'node:fs';
import { rng, hashSeed, normal, pick, shuffle } from './prng.mjs';
import { PRESETS, startingSlots, activeRosterLimit, isSuperflex, leaguePpg } from './league.mjs';
import { optimalLineup } from './lineup.mjs';

const BASE = JSON.parse(readFileSync(new URL('../params/base.json', import.meta.url)));
export const PRO_TEAMS = 'ASH BRV CDR DLT EMB FRG GRN HLW IRW JNP KST LRK MSN NTH OKH PNE QRY RVN SBL TMR ULM VLE WLD XEN YRK ZPH ALT BSN CRG DUN ELK FOX'.split(' ');
const FIRST = 'Tavo Jorell Kesh Dray Marlo Quade Zeke Ronan Silas Bram Cade Ovie Teague Lior Nico Dash Ellis Rook Amari Jules Kade Brix Tobin Wells Orin Pax Knox Remy Soren Vance Ty Malik Deshan Corin Halden Jax Luca Emery Rafe Boone'.split(' ');
const LAST = 'Okonrae Vandermeel Castellory Brightmoor Tolliverson Hargrave-Lowe Pemberwick Ashgrove Dunmarrow Fenwicke Galbreathe Holloway-Reyes Iverdale Jessamine Kettleburn Lockridge-Vale Marchbanks-Ito Northrupe Oyelarin Pellegrave Quillfeather Ravensholt Standish-Cole Thackerley Umberfield Vostrikova Wintersmere Yarborne Zellwinger Abernale Birchwood-Osei Cobblestone Drumheller-Fox Eastmarch Farrowgate Greymantle Hollinswood Inglefort Juniperro Kingsbarrow Larkspurr Mossgrove Nightwell Oakenshaw Pinecroft Rookwoode Silverlake Thornbury-Amadi Underhall Wrenfield'.split(' ');

// Yearly production multipliers at the age a player is ABOUT to play. PLACEHOLDER shape used only
// to build a plausible world; the measured curves are workstream B's params/aging.json.
export function placeholderAgeStep(pos, age) {
  const T = {
    RB: [[22, 1.08], [24, 1.03], [26, 0.99], [27, 0.93], [28, 0.89], [99, 0.82]],
    WR: [[22, 1.12], [24, 1.06], [28, 1.0], [30, 0.95], [99, 0.89]],
    TE: [[23, 1.14], [25, 1.07], [29, 1.0], [31, 0.94], [99, 0.88]],
    QB: [[24, 1.07], [27, 1.02], [34, 1.0], [37, 0.95], [99, 0.88]],
  }[pos] || [[99, 1]];
  return T.find(([a]) => age <= a)[1];
}

const AGE = { QB: [27.8, 4.3, 21, 40], RB: [24.6, 2.3, 21, 32], WR: [25.4, 2.8, 21, 34], TE: [26.1, 2.9, 21, 35] };
const COUNT = { QB: 52, RB: 110, WR: 140, TE: 58 };

export function makeUniverse({ seed = 1, season = 2027, withKDef = true } = {}) {
  const r = rng(hashSeed('universe', seed));
  const names = new Set();
  const name = () => { for (;;) { const n = `${pick(r, FIRST)} ${pick(r, LAST)}`; if (!names.has(n)) { names.add(n); return n; } } };
  const players = [];
  let id = 1;
  for (const pos of ['QB', 'RB', 'WR', 'TE']) {
    const c = BASE.pos[pos], curve = c.ppgByPreseasonRank;
    for (let rank = 1; rank <= COUNT[pos]; rank++) {
      const last = curve[curve.length - 1];
      const ppg = rank <= curve.length ? curve[rank - 1] : Math.max(0.8, last * Math.exp(-0.03 * (rank - curve.length)));
      const [m, s, lo, hi] = AGE[pos];
      const age = Math.round(Math.max(lo, Math.min(hi, m + s * normal(r))) * 10) / 10;
      const recRate = c.recPerPoint * Math.exp(0.18 * normal(r));
      const avail = c.gamesPlayedRate[rank <= 12 ? 'top12' : rank <= 36 ? '13to36' : 'rest'];
      const uncertainty = c.seasonPpgSd * (age < 23.5 ? 1.25 : 1);
      players.push({
        id: `p${String(id++).padStart(3, '0')}`, name: name(), pos, positions: [pos], team: pick(r, PRO_TEAMS),
        age, exp: Math.max(0, Math.round(age - 21.8)), posRank: rank,
        ppg: Math.round(ppg * 100) / 100, recPerGame: Math.round(ppg * recRate * 100) / 100,
        sdWeek: Math.round((c.weeklySd.intercept + c.weeklySd.slope * ppg) * 100) / 100,
        seasonSd: Math.round(uncertainty * 100) / 100, pActive: avail,
        truth: { ppg: Math.max(0.3, Math.round((ppg + uncertainty * normal(r)) * 100) / 100) },
      });
    }
  }
  if (withKDef) {
    for (let i = 0; i < 32; i++) {
      players.push({ id: `k${i + 1}`, name: name(), pos: 'K', positions: ['K'], team: PRO_TEAMS[i], age: 28, exp: 5, posRank: i + 1, ppg: Math.round((9 - i * 0.08) * 100) / 100, recPerGame: 0, sdWeek: 4.2, seasonSd: 0.8, pActive: 0.98, truth: { ppg: Math.max(4, 8.2 + 0.8 * normal(r)) } });
      players.push({ id: `d${i + 1}`, name: `${PRO_TEAMS[i]} Defense`, pos: 'DEF', positions: ['DEF'], team: PRO_TEAMS[i], age: null, exp: null, posRank: i + 1, ppg: Math.round((8.6 - i * 0.1) * 100) / 100, recPerGame: 0, sdWeek: 5.8, seasonSd: 1.2, pActive: 1, truth: { ppg: Math.max(3, 7 + 1.2 * normal(r)) } });
    }
  }
  const byeOf = Object.fromEntries(shuffle(r, PRO_TEAMS).map((t, i) => [t, 5 + (i % 10)]));
  for (const p of players) p.bye = byeOf[p.team];
  setMarket(players, r);
  return { season, seed, players, byId: new Map(players.map((p) => [p.id, p])), byeOf };
}

// Market value: rank everyone by a crude discounted multi-year surplus, map the rank to the
// empirical consensus curve (value = 10376*exp(-0.02343*rank)), add trader noise.
function setMarket(players, r) {
  const repl = { oneQb: { QB: 17.5, RB: 9, WR: 9.6, TE: 7.4 }, superflex: { QB: 12.2, RB: 9, WR: 9.6, TE: 7.4 } };
  for (const fmt of ['oneQb', 'superflex']) {
    const raw = players.filter((p) => AGE[p.pos]).map((p) => {
      let ppg = p.ppg, s = 0;
      for (let h = 0; h < 7; h++) { if (h) ppg *= placeholderAgeStep(p.pos, p.age + h); const v = ppg - repl[fmt][p.pos]; s += Math.pow(0.8, h) * Math.log1p(Math.exp(v)); }
      return [p, s * Math.exp(0.1 * normal(r))];
    }).sort((a, b) => b[1] - a[1]);
    raw.forEach(([p], i) => { (p.market ||= {})[fmt] = Math.round(10376 * Math.exp(-0.02343 * (i + 1))); });
  }
  for (const p of players) p.market ||= { oneQb: 0, superflex: 0 };
}

export const marketValue = (p, league) => p.market[isSuperflex(league) ? 'superflex' : 'oneQb'];

// Manager archetypes: how a synthetic manager's valuation departs from the market.
export const ARCHETYPES = {
  balanced: { now: 0.5, youth: 0, noise: 0.12 },
  contender: { now: 0.9, youth: -0.25, noise: 0.12 },
  rebuilder: { now: 0.15, youth: 0.35, noise: 0.15 },
  qbHoarder: { now: 0.5, youth: 0, noise: 0.12, pos: { QB: 1.3 } },
  rbLover: { now: 0.7, youth: 0, noise: 0.15, pos: { RB: 1.25 } },
  starChaser: { now: 0.6, youth: 0, noise: 0.1, star: 0.3 },
  casual: { now: 0.7, youth: -0.05, noise: 0.35 },
};
const ARCH_ORDER = ['balanced', 'contender', 'rebuilder', 'casual', 'qbHoarder', 'balanced', 'starChaser', 'rbLover', 'contender', 'rebuilder', 'casual', 'balanced', 'balanced', 'contender'];

// Startup draft -> legal rosters, future picks (some already traded), and a record.
export function makeLeague(presetKey, { seed = 1, universe = null, pickYears = 3, pickRounds = 4 } = {}) {
  const league = typeof presetKey === 'string' ? structuredClone(PRESETS[presetKey]) : structuredClone(presetKey);
  const u = universe || makeUniverse({ seed });
  const r = rng(hashSeed('league', league.league_id, seed));
  const n = league.total_rosters, dyn = league.type === 'dynasty';
  const slots = startingSlots(league), limit = activeRosterLimit(league), taxi = dyn ? league.settings.taxi_slots : 0;
  const pool = u.players.filter((p) => slots.includes(p.pos) || ['QB', 'RB', 'WR', 'TE'].includes(p.pos));
  const teams = Array.from({ length: n }, (_, i) => ({ rosterId: i + 1, name: `Team ${String.fromCharCode(65 + i)}`, archetype: ARCH_ORDER[i % ARCH_ORDER.length], players: [], taxi: [], reserve: [], picks: [] }));
  const sf = isSuperflex(league);
  const cap = { QB: sf ? (n > 10 ? 4 : 5) : 3, TE: 4, K: 1, DEF: 1, RB: 11, WR: 13 };
  const redraftRepl = { QB: sf ? 13.5 : 17, RB: 9.5, WR: 10, TE: 7.2, K: 8.3, DEF: 7.8 };
  const maxNow = Math.max(...pool.map((p) => leaguePpg(p, league)));
  const wish = (t, p) => {
    const a = ARCHETYPES[t.archetype];
    const now = Math.max(0, leaguePpg(p, league) - redraftRepl[p.pos] + 3) / maxNow * 9000;
    let v = dyn ? (1 - a.now * 0.45) * marketValue(p, league) + a.now * 0.45 * now : now;
    if (dyn && p.age) v *= 1 + a.youth * Math.max(-1, Math.min(1, (26 - p.age) / 5));
    v *= a.pos?.[p.pos] || 1;
    if (a.star && marketValue(p, league) > 5000) v *= 1 + a.star;
    return v * Math.exp(a.noise * normal(r));
  };
  const free = new Set(pool.map((p) => p.id));
  const rounds = limit + taxi;
  for (let rd = 0; rd < rounds; rd++) {
    const order = rd % 2 ? [...teams].reverse() : teams;
    for (const t of order) {
      const mine = t.players.map((x) => u.byId.get(x));
      const count = (pos) => mine.filter((p) => p.pos === pos).length;
      const left = rounds - rd;
      const need = {};
      for (const s of new Set(slots)) if (['QB', 'RB', 'WR', 'TE', 'K', 'DEF'].includes(s)) need[s] = Math.max(0, slots.filter((x) => x === s).length - count(s));
      const mustFill = Object.values(need).reduce((a, b) => a + b, 0) >= left;
      let best = null, bestV = -Infinity;
      for (const pid of free) {
        const p = u.byId.get(pid);
        if (count(p.pos) >= (cap[p.pos] ?? 0)) continue;
        if (mustFill && !(need[p.pos] > 0)) continue;
        if ((p.pos === 'K' || p.pos === 'DEF') && left > 3) continue;
        let v = wish(t, p);
        if (need[p.pos] > 0) v = v * 1.12 + 50;
        if (v > bestV) { bestV = v; best = p; }
      }
      if (!best) continue;
      t.players.push(best.id); free.delete(best.id);
    }
  }
  if (taxi) for (const t of teams) {
    const young = t.players.map((x) => u.byId.get(x)).filter((p) => p.exp <= 2).sort((a, b) => a.ppg - b.ppg).slice(0, taxi);
    t.taxi = young.map((p) => p.id);
  }
  for (const t of teams) { // over the active limit after taxi moves? drop the least valuable
    while (t.players.length - t.taxi.length > limit) {
      const drop = t.players.filter((x) => !t.taxi.includes(x)).map((x) => u.byId.get(x)).sort((a, b) => marketValue(a, league) - marketValue(b, league))[0];
      t.players = t.players.filter((x) => x !== drop.id); free.add(drop.id);
    }
  }
  if (dyn) {
    const picks = [];
    for (let y = 0; y < pickYears; y++) for (let rd = 1; rd <= pickRounds; rd++) for (const t of teams) picks.push({ season: u.season + y, round: rd, origRosterId: t.rosterId, ownerRosterId: t.rosterId });
    for (const pk of picks) if (r() < 0.12) pk.ownerRosterId = 1 + Math.floor(r() * n);
    for (const pk of picks) teams[pk.ownerRosterId - 1].picks.push(pk);
  }
  const strength = teams.map((t) => optimalLineup(t.players.map((x) => u.byId.get(x)), slots, (p) => leaguePpg(p, league) * p.pActive).total);
  const mean = strength.reduce((a, b) => a + b, 0) / n;
  teams.forEach((t, i) => {
    const pWin = 1 / (1 + Math.exp(-(strength[i] - mean) / 9));
    let w = 0; for (let g = 0; g < 14; g++) if (r() < pWin) w++;
    t.record = { wins: w, losses: 14 - w, ties: 0 }; t.strength = Math.round(strength[i] * 10) / 10;
  });
  return { league, universe: u, teams, freeAgents: [...free], season: u.season };
}

// Integrity checks used by tests and by every engine that mutates rosters.
export function validateLeague({ league, teams, universe }) {
  const problems = [], owner = new Map(), limit = activeRosterLimit(league);
  for (const t of teams) {
    for (const pid of t.players) {
      if (owner.has(pid)) problems.push(`${pid} owned by ${owner.get(pid)} and ${t.rosterId}`);
      owner.set(pid, t.rosterId);
      if (!universe.byId.has(pid)) problems.push(`unknown player ${pid}`);
    }
    if (t.taxi.length > (league.settings.taxi_slots || 0)) problems.push(`team ${t.rosterId}: ${t.taxi.length} on taxi`);
    const off = new Set([...t.taxi, ...t.reserve]);
    if ([...off].some((x) => !t.players.includes(x))) problems.push(`team ${t.rosterId}: taxi/reserve player not on roster`);
    const active = t.players.filter((x) => !off.has(x)).length;
    if (active > limit) problems.push(`team ${t.rosterId}: ${active} active > ${limit}`);
  }
  const seen = new Set();
  for (const t of teams) for (const k of t.picks) {
    const key = `${k.season}-${k.round}-${k.origRosterId}`;
    if (seen.has(key)) problems.push(`pick ${key} owned twice`);
    if (k.ownerRosterId !== t.rosterId) problems.push(`pick ${key} listed under the wrong team`);
    seen.add(key);
  }
  return problems;
}
