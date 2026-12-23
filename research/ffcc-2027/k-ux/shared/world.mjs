// The invented world behind all three designs: players, five leagues, one Sunday morning. Same seeds, same world, for every script.
import { startingSlots, leaguePpg } from '../../shared/js/league.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { makeUniverse, makeLeague } from '../../shared/js/fixtures.mjs';
import { rng, hashSeed, normal, shuffle } from '../../shared/js/prng.mjs';
import { SHORT, MEDIUM, LONG } from './names.mjs';

export const WEEK = 11, r1 = (x) => Math.round(x * 10) / 10;
// 90 minutes before kickoff the lists of inactive players come out: 8:30 for the first Sunday games.
const KICK = [{ k: 'Thu 5:15 PM', o: 0 }, { k: 'Sun 10:00 AM', o: 1 }, { k: 'Sun 1:25 PM', o: 2 }, { k: 'Sun 5:20 PM', o: 3 }, { k: 'Mon 5:15 PM', o: 4 }];
// How often a questionable starter plays, by Friday's practice. REAL: e-models/weekly/REPORT.md, 1,668 cases.
export const PLAYS = { full: 0.94, limited: 0.76, none: 0.53 };
const TEAM_NAMES = ['Night Shift', 'Dead Money', 'Fourth and Forever', 'Cap Casualties', 'The Hold Outs', 'Punt God', 'Garbage Time', 'Hail Larry', 'Practice Squad', 'Waiver Wired', 'Red Zone Rejects', 'Two Point Stance'];
const MANAGERS = ['You', 'Dex', 'Priya', 'Marcus', 'Lena', 'Theo', 'Gwen', 'Omar', 'Sully', 'Nadia', 'Hutch', 'Bea'];
const CFG = [['dynastySfTep', 3, 'contend'], ['dynastySfDeep', 8, 'bubble'], ['dynasty1QbTep', 6, 'rebuild'], ['redraftHalf', 5, 'contend'], ['redraftSf', 2, 'bubble']];
const RECORD = { contend: 8, bubble: 5, rebuild: 3 };

export function world() {
  const u = makeUniverse({ seed: 4, season: 2027 }), P = (id) => u.byId.get(id), sf = (id) => P(id).market.superflex;
  const age = (L, t) => { const s = optimalLineup(t.players.map(P), startingSlots(L.league), (p) => leaguePpg(p, L.league)).starters.map((x) => x.player).filter((p) => p?.age); return s.reduce((a, p) => a + p.age, 0) / s.length; };
  const built = CFG.map(([key, seed, phase]) => {
    const L = makeLeague(key, { seed, universe: u }), n = L.teams.length; L.league.settings.trade_deadline = 12; L.league.settings.league_average_match = 0; // one game a week, or the records below would be wrong
   
    for (const t of L.teams) for (const p of t.picks) p.season++; // it is November 2027: the next draft is that of 2028
    const byStrength = [...L.teams].sort((a, b) => b.strength - a.strength);
    // Your team: second best, just above the middle, or the oldest of the four weakest.
    const me = phase === 'contend' ? byStrength[1] : phase === 'bubble' ? byStrength[Math.floor(n / 2) - 1] : byStrength.slice(-4).sort((a, b) => age(L, b) - age(L, a))[0];
    return { key, phase, L, byStrength, me };
  });
  // Two players end up on three of the five teams, so that one piece of news matters in several leagues.
  const own = (id) => built.filter((b) => b.me.players.includes(id));
  const often = [...new Set(built.flatMap((b) => b.me.players))].filter((id) => own(id).length >= 2 && sf(id) > 1200 && !['K', 'DEF'].includes(P(id).pos)).sort((a, b) => own(b).length - own(a).length || sf(b) - sf(a));
  const news = often.find((id) => P(id).pos === 'RB') ?? often.find((id) => P(id).pos !== 'QB'), twice = [news, often.find((id) => id !== news)]; // the first will be ruled out at 8:31
  for (const id of twice) for (const b of built) {
    if (own(id).length >= 3 || b.me.players.includes(id)) continue;
    const t = b.L.teams.find((x) => x.players.includes(id)), same = b.me.players.filter((x) => P(x).pos === P(id).pos && !twice.includes(x)).sort((x, y) => Math.abs(sf(x) - sf(id)) - Math.abs(sf(y) - sf(id)))[0];
    if (!t || !same) continue;
    const sw = (team, out, inn) => { team.players = team.players.map((x) => (x === out ? inn : x)); team.taxi = team.taxi.filter((x) => x !== out); };
    sw(b.me, same, id); sw(t, id, same);
  }
  // Names: a surname of his own for everybody you may see, your players first.
  const rn = rng(hashSeed('names')), bag = [shuffle(rn, SHORT), shuffle(rn, MEDIUM), shuffle(rn, LONG)];
  const next = () => { const x = rn(), k = x < 0.45 ? 0 : x < 0.92 ? 1 : 2; return [bag[k], bag[1], bag[0], bag[2]].find((l) => l.length)?.pop(); };
  const rookieNames = Array.from({ length: 48 }, next), mine = new Set(built.flatMap((b) => b.me.players));
  for (const p of u.players.filter((x) => x.pos !== 'DEF').sort((a, b) => mine.has(b.id) - mine.has(a.id) || b.ppg - a.ppg)) { const s = next(); if (s) p.name = `${p.name.split(' ')[0]} ${s}`; }
  // Sunday, 8:12 in the morning. Thursday's game is over.
  const teams = [...new Set(u.players.map((p) => p.team))], rk = rng(hashSeed('kick')), rs = rng(hashSeed('status')), rf = rng(hashSeed('friday')), wk = new Map();
  const kickOf = Object.fromEntries(teams.map((t) => { const x = rk(); return [t, KICK[x < 0.04 ? 0 : x < 0.6 ? 1 : x < 0.86 ? 2 : x < 0.93 ? 3 : 4]]; }));
  for (const id of twice) kickOf[P(id).team] = KICK[1];
  for (const p of u.players) {
    const x = rs(), y = rf(), bye = p.bye === WEEK, played = !bye && kickOf[p.team].o === 0;
    const status = bye ? 'Bye' : p.pos === 'DEF' || played ? '' : p.id === news ? 'Questionable' : x < 0.05 ? 'Out' : x < 0.15 ? 'Questionable' : '';
    const practice = status === 'Questionable' ? (p.id === news || y < 0.65 ? 'limited' : y < 0.82 ? 'full' : 'none') : '';
    wk.set(p.id, { mult: 0.87 + 0.26 * rs(), status, practice, plays: status === 'Bye' || status === 'Out' ? 0 : practice ? PLAYS[practice] : 1, played, luck: normal(rf), kick: kickOf[p.team].k, order: kickOf[p.team].o, opp: teams[Math.floor(rs() * teams.length)] });
  }
  for (const b of built) {
    const { L, me, phase, key } = b, r = rng(hashSeed('rec', key)), n = L.teams.length, mean = L.teams.reduce((s, t) => s + t.strength, 0) / n; let k = 1;
    for (const t of L.teams) {
      t.isMe = t === me; if (t === me) { t.name = TEAM_NAMES[0]; t.manager = 'You'; } else { t.name = TEAM_NAMES[k]; t.manager = MANAGERS[k]; k++; }
      t.pf = Math.round(10 * (t.strength * 10 * 1.02 + 30 * normal(r))) / 10; const p = 1 / (1 + Math.exp(-(t.strength - mean) / 8)); let w = 0; for (let g = 0; g < WEEK - 1; g++) if (r() < p) w++;
      if (t === me) w = RECORD[phase]; t.record = { wins: w }; t.starterAge = age(L, t); t.luck = w - p * (WEEK - 1);
    }
    // Every game has one winner: the luckiest team gives a win back, or the unluckiest gets one, until the wins add up.
    for (let off; (off = L.teams.reduce((s, t) => s + t.record.wins, 0) - n * (WEEK - 1) / 2); ) { const s = Math.sign(off), t = L.teams.filter((x) => x !== me && x.record.wins - s >= 0 && x.record.wins - s < WEEK).sort((x, y) => s * (y.luck - x.luck))[0]; t.record.wins -= s; t.luck -= s; }
    for (const t of L.teams) t.record.losses = WEEK - 1 - t.record.wins;
    b.standings = [...L.teams].sort((x, y) => y.record.wins - x.record.wins || y.pf - x.pf); b.r = r;
    b.proj = (p) => { const w = wk.get(p.id); if (!w.plays) return 0; const m = leaguePpg(p, L.league) * w.mult * (w.practice ? 0.93 : 1); return r1(w.played ? Math.max(0, m + p.sdWeek * w.luck) : m); };
    b.active = (t) => t.players.map(P).filter((p) => !t.taxi.includes(p.id));
  }
  return { u, P, built, wk, news, rookieNames, TEAM_NAMES };
}
