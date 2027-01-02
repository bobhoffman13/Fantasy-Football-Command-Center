// This week in all leagues at once. One player can start in three leagues: when he is ruled out, that is one thing to know and up to
// three things to do, each with its own replacement, drop and deadline. Pure: takes the answers of lib/advice.js and only groups them.
//
// Nothing is ticked off by hand. A row disappears when Sleeper's own lineup shows the change, and is then listed as done
// (doneMoves): a tick in this app could be wrong, Sleeper's lineup cannot.

import { MIN_GAP } from './rosterrank.js';
import { parkedIds, lateKey } from './advice.js';

const first = (...times) => { const known = times.filter((t) => t != null); return known.length ? Math.min(...known) : null; };
const ms = (date) => date?.getTime() ?? null;

// leagues: [{ id, name, view, advice }] with view = adviceContext(facts) and advice = leagueAdvice(view)
// hidden(leagueId, key): snoozed on that league's plan
// -> { groups: [{ key, kind, player, must, deadline, gain, rows, fine }], todo, next, small, late }
//   kind   'out' cannot play · 'unknown' no projection · 'ifOut' questionable · 'empty' slots · 'add' a free player · 'better' on the bench
//   rows   [{ id, name, type: 'change'|'hole'|'ifOut'|'add', job, fill, now, must, deadline }]   now: something to do already
//   fine   [{ id, name, where: 'bench'|'starts'|'parked' }]   also on that roster, nothing to do there
//   todo   how many rows ask for something now, next: the first deadline among them; small: changes worth less than a claim, by league;
//          one that an "if he is out" answer builds on is named, or that answer would speak of a lineup nobody has
//   late   [{ id, name, players: [names] }]   would have moved, but their games have started: said, so that it is not taken for done
export function acrossLeagues(leagues, { hidden = () => false } = {}) {
  const groups = new Map(), small = [];
  const add = (key, kind, player, row) => {
    const g = groups.get(key) || { key, kind, player, rows: [] };
    if (RANK[kind] < RANK[g.kind]) Object.assign(g, { kind, player }); // ruled out in one file, no projection in another: the harder fact counts
    g.rows.push(row);
    groups.set(key, g);
  };
  for (const { id, name, view, advice } of leagues) {
    const base = { id, name, fill: null }, show = (key) => !hidden(id, key);
    const spare = advice.pickups.filter((u) => !u.out && show(u.key)); // who could fill a hole, best first
    const minor = [], plans = advice.ifOut.filter((j) => !j.newsRead && show(j.key)).flatMap((j) => [...j.steps, ...j.bothSteps]).map((x) => x.player.playerId);
    for (const job of advice.changes) {
      if (!show(job.key)) continue;
      const row = { ...base, type: 'change', job, now: true, must: job.insist, deadline: ms(job.clock.deadline), gain: job.gain ?? 0 };
      if (job.reason === 'empty') add('empty', 'empty', null, row);
      else if (job.reason !== 'better') add(`who:${job.out.playerId}`, job.reason === 'unknown' ? 'unknown' : 'out', job.out, row);
      else if (job.insist || (job.compare === 'rank' && job.gain >= MIN_GAP)
        || plans.includes(job.in.playerId) || plans.includes(job.out.playerId)) add('better', 'better', null, row);
      else minor.push(job);
    }
    if (minor.length) small.push({ id, name, count: minor.length });
    for (const job of advice.holes) {
      if (!show(job.key)) continue;
      const fill = spare.find((u) => u.slot === job.slot) || null;
      if (fill) spare.splice(spare.indexOf(fill), 1);
      const row = { ...base, type: 'hole', job, fill, now: true, must: job.reason === 'empty' || job.reason === 'idle', deadline: ms(fill?.clock.deadline), gain: fill?.gain ?? 0 };
      if (job.player) add(`who:${job.player.playerId}`, job.reason === 'unknown' ? 'unknown' : 'out', job.player, row);
      else add('empty', 'empty', null, row);
    }
    for (const job of advice.ifOut) {
      if (job.newsRead || !show(job.key)) continue;
      const acting = !!(job.acquire || job.prepare);
      add(`who:${job.player.playerId}`, 'ifOut', job.player, { ...base, type: 'ifOut', job, now: acting, must: false,
        deadline: first(ms(job.acquire?.clock.deadline), job.prepare?.by), gain: job.player.weekly?.proj ?? 0 });
    }
  }
  // A free player worth a claim somewhere: then in every league where he is.
  const used = new Set([...groups.values()].flatMap((g) => g.rows.map((r) => r.fill && `${r.id}:${r.fill.key}`)).filter(Boolean));
  // Two free players for the same slot are a choice, not two things to do: the better one.
  const worth = ({ id, advice }) => advice.pickups.filter((u) => u.insist && u.out && !hidden(id, u.key) && !used.has(`${id}:${u.key}`))
    .filter((u, i, all) => all.findIndex((x) => x.out.playerId === u.out.playerId) === i);
  const wanted = new Set(leagues.map((l) => worth(l)[0]?.player.playerId).filter(Boolean));
  for (const l of leagues) for (const u of worth(l)) {
    if (wanted.has(u.player.playerId)) add(`add:${u.player.playerId}`, 'add', u.player, { id: l.id, name: l.name, fill: null, type: 'add', job: u, now: true, must: true, deadline: ms(u.clock.deadline), gain: u.gain });
  }

  const list = [...groups.values()].map((g) => ({ ...g, fine: g.key.startsWith('who:') ? elsewhere(leagues, g) : [],
    must: g.rows.some((r) => r.must), deadline: first(...g.rows.filter((r) => r.now).map((r) => r.deadline)), gain: Math.max(...g.rows.map((r) => r.gain)) }));
  list.sort((a, b) => b.must - a.must || (a.deadline ?? Infinity) - (b.deadline ?? Infinity) || RANK[a.kind] - RANK[b.kind] || b.gain - a.gain);
  const doing = list.flatMap((g) => g.rows).filter((r) => r.now);
  const late = leagues.filter(({ id, view, advice }) => advice.late.size && !hidden(id, lateKey(view.lineupWeek, advice.late))).map(({ id, name, advice }) => ({ id, name, players: [...advice.late.values()] }));
  return { groups: list, todo: doing.length, next: first(...doing.map((r) => r.deadline)), small, late };
}
const RANK = { out: 0, empty: 1, unknown: 2, ifOut: 3, add: 4, better: 5 };

// The other leagues where he is on the roster: nothing to do there, and that is worth knowing.
function elsewhere(leagues, { player, rows }) {
  const named = new Set(rows.map((r) => r.id)), id = player.playerId;
  return leagues.filter((l) => !named.has(l.id) && l.view.myPlayers.some((p) => p.playerId === id)).map((l) => ({ id: l.id, name: l.name,
    where: parkedIds(l.view.myRoster).has(id) ? 'parked' : (l.view.myRoster?.starters || []).includes(id) ? 'starts' : 'bench' }));
}

// Who plays next at his position, by Sleeper's depth chart: a fact to weigh, never a projection. Receivers have no single order there.
// -> { player: {playerId, name, team}, spots: [{ id, name, has: 'you'|'free'|'other' }] } or null. everybody: Sleeper's list, leagues with rostered: Set
export function nextInLine(q, everybody, leagues) {
  const raw = everybody?.[q.playerId], pos = raw?.depth_chart_position, order = Number(raw?.depth_chart_order);
  if (!raw?.team || !['QB', 'RB', 'TE'].includes(pos) || !(order >= 1)) return null;
  let next = null;
  for (const id in everybody) {
    const p = everybody[id];
    if (p?.team === raw.team && p.depth_chart_position === pos && Number(p.depth_chart_order) > order && p.active !== false
      && (!next || Number(p.depth_chart_order) < Number(everybody[next].depth_chart_order))) next = id;
  }
  if (!next) return null;
  const p = everybody[next];
  return { player: { playerId: next, name: p.full_name || [p.first_name, p.last_name].filter(Boolean).join(' ') || next, team: p.team },
    spots: leagues.map((l) => ({ id: l.id, name: l.name, has: l.view.myPlayers.some((x) => x.playerId === next) ? 'you' : l.rostered.has(next) ? 'other' : 'free' })) };
}

// --- already done ---
// What a row asks for, in a form that Sleeper's rosters can confirm. null: nothing they could show (a player moved between two slots).
export function moveOf({ id, name, type, job, fill }) {
  const add = type === 'add' ? job.player : fill?.player || (type === 'ifOut' ? job.acquire?.player : null) || null;
  const start = type === 'change' ? job.in : type === 'ifOut' ? null : add, sit = type === 'change' || type === 'add' ? job.out : null;
  if (!add && !start) return null;
  const text = start ? `${add ? 'added and started' : 'started'} ${start.name}${sit ? ` over ${sit.name}` : ''}` : `added ${add.name}`;
  return { key: [id, start?.playerId, sit?.playerId, add?.playerId].join(':'), id, name, text, start: start?.playerId ?? null, sit: sit?.playerId ?? null, add: add?.playerId ?? null };
}
const showsIn = (m, roster) => (!m.start || (roster?.starters || []).includes(m.start)) && (!m.sit || !(roster?.starters || []).includes(m.sit)) && (!m.add || (roster?.players || []).includes(m.add));

// moves: what was asked for earlier this week; asked: what is asked for now -> { moves (to remember), done: the ones Sleeper shows }.
// A change taken back in Sleeper is no longer done; if it is still the right one, it is asked for again.
export function doneMoves(moves, asked, leagues) {
  const all = new Map([...moves, ...asked].map((m) => [m.key, m])), open = new Set(asked.map((m) => m.key));
  const rosters = new Map(leagues.map((l) => [l.id, l.view.myRoster]));
  return { moves: [...all.values()], done: [...all.values()].filter((m) => !open.has(m.key) && rosters.has(m.id) && showsIn(m, rosters.get(m.id))) };
}
