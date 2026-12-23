// War Room, the thinking part. Line-ups, moves and win chances come from shared/brain.js, the trade, the draft order and the
// ruled-out moment from the sample itself. This file only asks the questions the screens need answered. No DOM; the tests load it in Node.
(function (root) {
  const F = root.FFCC, P = F.players, L = F.leagues, B = root.FFCC_BRAIN.make(F);
  const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0), r1 = (x) => Math.round(x * 10) / 10;

  // ---------- names ----------
  const isDef = (id) => P[id] && P[id].pos === 'DEF';
  const first = (id) => (isDef(id) ? 'Defense' : P[id].name.split(' ')[0]);
  const last = (id) => (isDef(id) ? P[id].name.split(' ')[0] : P[id].name.slice(P[id].name.indexOf(' ') + 1));
  // One word per league: the first one that no other league has.
  const DULL = /^(the|a|my|our|of|league|dynasty|redraft|keeper)$/i, words = (l) => l.name.split(/\s+/).filter((w) => !DULL.test(w)).map((w) => w.toLowerCase());
  const LABEL = Object.fromEntries(L.map((l) => [l.id, l.name.split(/\s+/).find((w) => words(l).includes(w.toLowerCase()) && !L.some((o) => o !== l && words(o).includes(w.toLowerCase()))) || l.name]));
  const short = (l) => LABEL[l.id];
  const POS_ONE = { QB: 'quarterback', RB: 'running back', WR: 'receiver', TE: 'tight end', K: 'kicker', DEF: 'defense' };
  const POS_MANY = { QB: 'quarterbacks', RB: 'running backs', WR: 'receivers', TE: 'tight ends', K: 'kickers', DEF: 'defenses' };
  const SLOT_NAME = { FLEX: 'Flex', SUPER_FLEX: 'SF' }, slotName = (s) => SLOT_NAME[s] || s, SLOT_FULL = { ...POS_ONE, FLEX: 'flex', SUPER_FLEX: 'superflex' };

  // ---------- time ----------
  const DAY = { Thu: 4, Fri: 5, Sat: 6, Sun: 7, Mon: 8, Tue: 9, Wed: 10 };
  const clock = (s) => { const m = /^(\w{3}).*?(\d+):(\d+) (AM|PM)$/.exec(s || ''); return m ? DAY[m[1]] * 1440 + (m[2] % 12 + (m[4] === 'PM' ? 12 : 0)) * 60 + +m[3] : null; };
  const EIGHT = clock(F.now.gameday), NEWS = 90; let now = EIGHT; // inactive lists come out 90 minutes before kickoff
  const hhmm = (min) => { const h = Math.floor((min % 1440) / 60), m = min % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`; };
  const windows = [...new Map(L.flatMap((l) => l.roster).filter((r) => r.kick).map((r) => [r.order, r.kick])).entries()].sort((a, b) => a[0] - b[0]).map(([order, kick]) => ({ order, kick, at: clock(kick) }));
  const firstKick = windows.find((w) => w.at > EIGHT);

  // ---------- leagues ----------
  const byId = Object.fromEntries(L.map((l) => [l.id, l])), rows = Object.fromEntries(L.map((l) => [l.id, Object.fromEntries(l.roster.map((r) => [r.id, r]))]));
  const OUT = new Set(); // ruled out in the moment being shown
  const row = (l, id) => { const r = rows[l.id][id]; return r && OUT.has(id) ? { ...r, status: 'Out', proj: 0, floor: 0, ceil: 0, plays: 0 } : r; };
  const men = (l) => l.roster.map((r) => row(l, r.id));
  const name = (l, id) => (l.roster.some((r) => r.id !== id && last(r.id) === last(id)) ? `${first(id)[0]}. ${last(id)}` : last(id)); // an initial when two men on one roster share a name
  const locked = (r) => !!r && !!r.played, newsAt = (r) => clock(r.kick) - NEWS;
  const off = (r) => r.status === 'Out' || r.status === 'Bye'; // only what the injury list and the schedule say
  const lost = (r) => !off(r) && !Number.isFinite(r.proj); // nobody has projected him, which is not a zero
  const slots = (l) => l.matchup.current.starters.map((s) => s.slot), sleeper = (l) => B.seats(l.matchup.current.starters);

  // ---------- the shared arithmetic ----------
  // A man without a projection keeps his seat, is never proposed, and counts at his season average. The brain gets one copy of the league to choose from and one to count with.
  let views = new Map(), memo = new Map(); const usual = (id) => P[id].ppg || 0, blind = (l, line) => line.filter((id) => id && lost(row(l, id)));
  function eyes(l) {
    if (l.roster.every((r) => Number.isFinite(r.proj))) return { pick: l, count: l };
    if (!views.has(l.id)) { const put = (f) => ({ ...l, roster: l.roster.map((r) => (Number.isFinite(r.proj) ? r : f(r, off(row(l, r.id))))) }); views.set(l.id, { pick: put((r, gone) => ({ ...r, proj: 0, played: r.played || !gone })), count: put((r, gone) => ({ ...r, proj: gone ? 0 : usual(r.id), sd: gone ? 0 : r.sd || 6 })) }); }
    return views.get(l.id);
  }
  const once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
  // Points and chance of a line-up. If a man who is ruled out still stands in it, nobody has looked after the team: it counts as if you did nothing.
  const chance = (l, line, out = [...OUT]) => once(`c${l.id}|${line}|${out}`, () => B.chance(eyes(l).count, line, { out, replace: !line.some((id) => out.includes(id)) }));
  const swapIn = (l, line, pairs) => B.seat(eyes(l).pick, line, [...line.filter((id) => id && !pairs.some((s) => s.sit === id)), ...pairs.map((s) => s.start)]);
  const SAME = 2; // under 2 points a week nobody can tell two men apart, so we do not push the change
  function plan(l, line) {
    return once(`p${l.id}|${line}`, () => {
      const out = [...OUT], best = B.best(eyes(l).pick, { out, from: line }) || line, all = B.changes(eyes(l).count, line, best, { out });
      const swaps = all.filter((s) => s.points >= SAME || !s.sit || off(row(l, s.sit))), same = all.filter((s) => !swaps.includes(s)), to = (same.length ? swapIn(l, line, swaps) : best) || line;
      return { l, from: line, to, swaps, same, now: chance(l, line).win, then: chance(l, to).win, points: [chance(l, line).total, chance(l, to).total] };
    });
  }
  // Too close to push, and the one a list of projections misses: a safer man for a starter who may well sit.
  function close(l, line) {
    const out = plan(l, line).same.map((s) => ({ ...s, l, why: 'same' })), k = l.matchup.risk, to = k && k.win > 0 && line.includes(k.sit) && !line.includes(k.start) && !OUT.has(k.start) && !OUT.has(k.sit) ? swapIn(l, line, [k]) : null, win = to ? r1(chance(l, to).win - chance(l, line).win) : 0;
    return win > 0 ? [...out, { ...k, l, win, why: 'safer' }] : out;
  }
  // Who goes in when a starter sits: the best man left whose game has not begun by then. The brain makes the same choice inside chance().
  function standIn(l, line, id) {
    const eye = eyes(l).pick, him = row(l, id), rest = line.filter((x) => x && x !== id);
    for (const p of eye.roster.filter((p) => !p.taxi && !p.played && p.proj > 0 && p.order >= him.order && !line.includes(p.id) && !OUT.has(p.id)).sort((x, y) => y.proj * y.plays - x.proj * x.plays)) { const to = B.seat(eye, line, [...rest, p.id]); if (to) return { id: p.id, line: to }; }
    return { id: null, line: line.map((x) => (x === id ? null : x)) };
  }
  const ifOut = (l, line, id) => { const s = standIn(l, line, id), out = [...new Set([...OUT, id])]; return { l, who: s.id, line: s.line, ignored: chance(l, line, out).win, only: chance(l, s.line, out).win }; };
  // Bench players who can take one man's spot, best first.
  const takers = (l, line, id) => men(l).filter((r) => !r.taxi && !r.played && r.proj > 0 && !line.includes(r.id)).map((r) => ({ id: r.id, d: lost(row(l, id)) ? null : r1(r.proj - row(l, id).proj), to: swapIn(l, line, [{ start: r.id, sit: id }]) })).filter((x) => x.to).sort((a, b) => row(l, b.id).proj - row(l, a.id).proj);
  const open = (r) => r.status === 'Questionable' && !r.played && newsAt(r) > now; // still waiting for the inactive list
  // What can still change today, in the order it stops being possible.
  function timeline(l, line) {
    const on = line.filter(Boolean), out = [];
    for (const w of windows) {
      if (w.at <= now) continue; const here = on.filter((id) => row(l, id).order === w.order), ask = here.filter((id) => open(row(l, id)));
      if (ask.length) out.push({ at: w.at - NEWS, list: ask.map((id) => ({ id, sub: standIn(l, line, id).id })) });
      if (here.length) out.push({ at: w.at, locks: here, open: on.filter((id) => row(l, id).order > w.order), cover: men(l).filter((r) => !r.taxi && r.order > w.order && r.proj > 0 && !on.includes(r.id)).sort((a, b) => b.proj - a.proj).map((r) => r.id) });
    }
    return out;
  }
  const due = (l, ids) => Math.min(...ids.filter((id) => id && !row(l, id).played).map((id) => clock(row(l, id).kick) || Infinity)); // a change is possible until the first of the men involved kicks off

  // ---------- the way to Sleeper ----------
  // S.base is what Sleeper has, S.lines what you decided. The rows between them are the list; one counts only when you tick it.
  const rowsTo = (l, a, b) => { const s = slots(l); return B.moves(l, a, b).filter((m) => m.in).map((m) => ({ ...m, l, key: `${l.id}.${m.at}.${m.in}`, to: m.out && b.includes(m.out) ? s[b.indexOf(m.out)] : 'BN' })); };
  const enter = (l, line, m) => { const s = slots(l), next = [...line], j = line.indexOf(m.in); if (j >= 0) next[j] = m.out && B.fits(s[j], m.out) ? m.out : null; next[m.at] = m.in; return next; }; // Sleeper swaps two starters when both fit
  const todo = (S) => L.flatMap((l) => rowsTo(l, S.base[l.id], S.lines[l.id]).map((m) => ({ ...m, done: S.done.has(m.key) })));
  const real = (S, l) => rowsTo(l, S.base[l.id], S.lines[l.id]).filter((m) => S.done.has(m.key)).reduce((line, m) => enter(l, line, m), S.base[l.id]);
  const rowSay = (m) => ({ in: name(m.l, m.in), from: m.from === 'BN' ? '' : `from ${slotName(m.from)}`, out: !m.out ? 'The spot was empty' : m.to === 'BN' ? `${name(m.l, m.out)} out` : `${name(m.l, m.out)} moves to ${slotName(m.to)}` });
  const listText = (rows) => L.filter((l) => rows.some((m) => m.l === l)).map((l) => `${l.name}\n${rows.filter((m) => m.l === l).map((m) => `${slotName(m.slot)}: ${P[m.in].name} in${m.from === 'BN' ? '' : `, ${rowSay(m).from}`}. ${rowSay(m).out}`).join('\n')}`).join('\n\n');
  // The list as it is saved. A saved list that no longer fits this week or these rosters is dropped.
  const pack = (S) => ({ week: F.week, scene: S.scene, base: S.base, lines: S.lines, done: [...S.done] });
  const unpack = (o) => (o && o.week === F.week && o.base && o.lines && L.every((l) => [o.base[l.id], o.lines[l.id]].every((a) => Array.isArray(a) && a.length === slots(l).length && a.every((id) => id === null || rows[l.id][id]))) ? { scene: o.scene, base: o.base, lines: o.lines, done: new Set(o.done || []) } : null);

  // ---------- what wants a decision, in order ----------
  // The sample's 8:31 moment: one man is on the inactive list. Nothing in the data changes, only who is out and what time it is.
  function scratch(on) { OUT.clear(); const m = F.moments.ruledOut; now = EIGHT; if (on && m) { OUT.add(m.id); now = clock(`Sun ${m.at}`); } views = new Map(); memo = new Map(); }
  function jobs(scene, lines) {
    if (scene === 'draftnight') return [{ id: 'draft', kind: 'draft', l: byId[F.draft.league], when: 'now' }, { id: 'trade', kind: 'trade', l: byId[F.trade.league], when: 'soon' }, { id: 'window', kind: 'window', l: byId[F.outlook.league], when: 'soon' }].filter((j) => j.l);
    const out = [...OUT].map((id) => ({ id: `out-${id}`, kind: 'out', when: 'now', who: id, at: L.filter((l) => lines[l.id].includes(id)).map((l) => ifOut(l, lines[l.id], id)) })).filter((j) => j.at.length).map((j) => ({ ...j, l: j.at[0].l, due: due(j.at[0].l, [j.who]) }));
    const line = (l) => { const x = out.flatMap((j) => j.at).find((a) => a.l === l); return x ? x.line : lines[l.id]; }; // the other swaps start from the repaired line-up
    const swaps = L.map((l) => plan(l, line(l))).filter((p) => p.swaps.length).map((p) => ({ id: `lineup-${p.l.id}`, kind: 'lineup', when: 'now', l: p.l, p, due: due(p.l, p.swaps.flatMap((s) => [s.start, s.sit])) })).sort((a, b) => b.p.then - b.p.now - (a.p.then - a.p.now));
    const ask = new Map(); for (const l of L) for (const id of line(l)) { const r = id && row(l, id); if (r && open(r) && r.plays < 0.9) { if (!ask.has(id)) ask.set(id, []); ask.get(id).push(l); } }
    const checks = [...ask].map(([id, ls]) => ({ id: `check-${id}`, kind: 'check', when: 'later', who: id, l: ls[0], news: newsAt(row(ls[0], id)), at: ls.map((l) => ifOut(l, line(l), id)) })).sort((a, b) => a.news - b.news);
    return [...out, ...swaps, ...checks, ...(byId[F.trade.league] ? [{ id: 'trade', kind: 'trade', l: byId[F.trade.league], when: 'soon' }] : [])];
  }

  // ---------- depth board: rows are a question, columns are positions ----------
  const POS = ['QB', 'RB', 'WR', 'TE'], AGE_LINE = { QB: 33, RB: 26, WR: 28, TE: 29 }; // rules of thumb for when value usually starts to fall
  const needs = (l) => Object.fromEntries(POS.map((pos) => { const { rank, of } = l.depth[pos]; return [pos, rank <= of / 2 ? 'Set' : rank <= (3 * of) / 4 ? 'Thin' : 'Weak']; })); // the sample's own words
  const worst = (l) => [...POS].sort((a, b) => l.depth[b].rank - l.depth[a].rank)[0];
  const starts = (l, pos) => slots(l).filter((s) => s === pos).length + (pos === 'QB' && slots(l).includes('SUPER_FLEX') ? 1 : 0);
  const LENS = {
    tiers: (l) => { const n = l.of, cut = (k) => ({ say: k ? `${n * k + 1} to ${n * (k + 1)}` : `Top ${n}`, has: (r) => P[r.id].posRank > n * k && P[r.id].posRank <= n * (k + 1) }); return [cut(0), cut(1), cut(2), { say: `${n * 3 + 1} and deeper`, has: (r) => P[r.id].posRank > n * 3 }, { say: 'Not ranked', has: (r) => !P[r.id].posRank }]; },
    age: () => { const left = (r) => AGE_LINE[P[r.id].pos] - P[r.id].age; return [{ say: 'Four years or more', has: (r) => left(r) >= 4 }, { say: 'One to four years', has: (r) => left(r) >= 1 && left(r) < 4 }, { say: 'Under a year', has: (r) => left(r) >= 0 && left(r) < 1 }, { say: 'Past it', has: (r) => left(r) < 0 }]; },
    value: () => [...[[5000, 1e9, '5,000 and up'], [2000, 5000, '2,000 to 5,000'], [500, 2000, '500 to 2,000'], [0, 500, 'Under 500']].map(([a, b, say]) => ({ say, has: (r) => Number.isFinite(r.value) && r.value >= a && r.value < b })), { say: 'No price', has: (r) => !Number.isFinite(r.value) }],
    byes: () => [{ say: 'Off this week', has: (r) => P[r.id].bye === F.week }, ...[1, 2, 3].map((k) => ({ say: `Off in week ${F.week + k}`, has: (r) => P[r.id].bye === F.week + k })), { say: 'Bye is behind him', has: (r) => P[r.id].bye < F.week }],
  };
  const lenses = (l) => ['tiers', 'age', 'value', 'byes'].filter((k) => (k === 'tiers' ? l.roster.some((r) => P[r.id].posRank) : k === 'value' ? l.roster.some((r) => Number.isFinite(r.value)) : true));
  function board(l, lens) {
    const act = men(l).filter((r) => !r.taxi), by = { tiers: (r) => P[r.id].posRank || 999, age: (r) => P[r.id].age - AGE_LINE[P[r.id].pos], value: (r) => -r.value, byes: (r) => P[r.id].posRank || 999 }[lens];
    const inRow = (list, pos) => list.filter((r) => P[r.id].pos === pos).sort((a, b) => by(a) - by(b));
    const bands = LENS[lens](l).map((b) => { const got = act.filter(b.has); return { say: b.say, cols: POS.map((pos) => ({ pos, men: inRow(got, pos) })) }; });
    if (lens === 'tiers') for (const [c, pos] of POS.entries()) { let have = 0; for (let k = 0; k < Math.min(3, starts(l, pos)); k++) { have += bands[k].cols[c].men.length; bands[k].cols[c].hole = have < k + 1; } }
    const taxi = men(l).filter((r) => r.taxi), extra = act.filter((r) => !POS.includes(P[r.id].pos));
    return { bands: bands.filter((b, i) => (lens === 'tiers' && i < 3) || b.cols.some((c) => c.men.length)), taxi: taxi.length ? POS.map((pos) => ({ pos, men: inRow(taxi, pos) })) : null, extra };
  }

  // ---------- trade: the sample's trade desk did the sums, one verdict for every screen ----------
  const T = F.trade, STEPS = ['open', 'target', 'stop', 'simple'].filter((k) => T.steps && T.steps[k]), GIVE = (T.give.find((g) => g.id) || {}).id, GET = T.get[0].id, TOP = 800;
  const cost = (k) => { const y = T.steps[k].you; return k === 'target' ? T.verdict.costPerPoint : y.later >= 0 ? 0 : Math.round(-y.later / y.points); }; // next year's value paid for each weekly point
  const verdict = (c, limit) => (c <= 0.75 * limit ? 'Offer it' : c <= 1.25 * limit ? 'Too close to call' : 'Leave it');
  const flips = (c) => [Math.round(c / 1.25), Math.round(c / 0.75)]; // below the first limit "Leave it", from the second on "Offer it"

  // ---------- rookie draft: take the top of your list ----------
  const D = F.draft, pros = Object.fromEntries(D.prospects.map((p) => [p.id, p])), ME = L[0].standings.find((s) => s.me)?.name || 'Night Shift';
  const mine = D.order.map((o, i) => (o.team === ME ? i : -1)).filter((i) => i >= 0), nextMine = (made) => mine.find((i) => i >= made);
  const lasts = (p, at) => 1 - root.FFCC_BRAIN.cdf((at - 0.5 - p.adp) / p.sd); // chance he is still there when that pick comes up, from average draft position and its spread
  const available = (taken) => D.prospects.filter((p) => !taken.has(p.id)); // in the order of your list
  function scripted(i, taken) { const id = D.script[i]; return taken.has(id) ? available(taken).sort((a, b) => a.adp - b.adp)[0].id : id; }
  function advise(made, taken) {
    const list = available(taken), at = nextMine(made); if (at === undefined || !list.length) return { up: false, done: true, list, here: () => 0, then: () => 0 };
    const up = at === made, pick = at + 1, after = mine.find((i) => i > at), next = after === undefined ? null : after + 1;
    return { up, done: false, pick, next, list, here: (p) => (up ? 1 : lasts(p, pick)), then: (p) => (next ? lasts(p, next) : 0) };
  }
  const BOSS = Object.fromEntries(L.flatMap((l) => l.standings.map((s) => [s.name, s.manager])));

  // ---------- one player across leagues ----------
  const HIS = Object.fromEntries(F.intel.map((i) => [i.id, i]));
  const roles = (id, lines) => L.map((l) => { const r = row(l, id), faced = l.matchup.oppStarters.some((s) => s.id === id); return { l, r, role: !r ? (faced ? 'faces' : null) : r.taxi ? 'taxi' : lines[l.id].includes(id) ? 'starts' : off(r) ? 'off' : 'bench' }; });
  // Men who touch the most of your games this week, for you or against you.
  function shared(lines) {
    const ids = new Set([...L.flatMap((l) => l.roster.filter((r) => !r.taxi).map((r) => r.id)), ...L.flatMap((l) => l.matchup.oppStarters.map((s) => s.id))].filter((id) => id && P[id]));
    return [...ids].map((id) => { const at = roles(id, lines); return { id, at, yours: at.filter((x) => x.r && x.role !== 'taxi').length, on: at.filter((x) => x.role === 'starts').length, against: at.filter((x) => x.role === 'faces').length }; })
      .filter((x) => x.yours && x.yours + x.against >= 2).sort((a, b) => b.yours + b.against - a.yours - a.against || b.yours - a.yours || P[a.id].posRank - P[b.id].posRank);
  }

  root.M = { F, P, L, B, byId, row, men, first, last, short, name, POS, POS_ONE, POS_MANY, get now() { return now; }, clock, hhmm, windows, firstKick, locked, off, lost, open, newsAt, slotName, SLOT_FULL, slots, sleeper, blind, usual, chance, plan, close, swapIn, standIn, ifOut, takers, timeline, due, SAME, OUT, scratch, rowsTo, enter, todo, real, rowSay, listText, pack, unpack, jobs, board, lenses, needs, worst, T, STEPS, GIVE, GET, TOP, cost, verdict, flips, D, pros, ME, mine, lasts, available, BOSS, nextMine, scripted, advise, HIS, roles, shared, sum, r1 };
})(typeof window === 'undefined' ? globalThis : window);
