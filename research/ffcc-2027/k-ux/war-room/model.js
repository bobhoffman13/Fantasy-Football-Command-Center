// War Room, the thinking part. Everything here is computed from window.FFCC (synthetic sample data).
// No DOM. Loaded by the page as a plain script and by model.test.mjs in Node.
(function (root) {
  const F = root.FFCC, P = F.players;
  const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
  const cdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const p = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
  const r1 = (x) => Math.round(x * 10) / 10;

  // ---------- names ----------
  const isDef = (id) => P[id] && P[id].pos === 'DEF';
  const first = (id) => (isDef(id) ? 'Defense' : P[id].name.split(' ')[0]);
  const last = (id) => (isDef(id) ? P[id].name.split(' ')[0] : P[id].name.slice(P[id].name.indexOf(' ') + 1));
  const short = (l) => l.name.split(' ')[0];
  const POS_ONE = { QB: 'quarterback', RB: 'running back', WR: 'receiver', TE: 'tight end', K: 'kicker', DEF: 'defense' };
  const POS_MANY = { QB: 'quarterbacks', RB: 'running backs', WR: 'receivers', TE: 'tight ends', K: 'kickers', DEF: 'defenses' };

  // ---------- time ----------
  const DAY = { Thu: 4, Fri: 5, Sat: 6, Sun: 7, Mon: 8, Tue: 9, Wed: 10 };
  const clock = (s) => { const m = /^(\w{3}).*?(\d+):(\d+) (AM|PM)$/.exec(s || ''); return m ? DAY[m[1]] * 1440 + (m[2] % 12 + (m[4] === 'PM' ? 12 : 0)) * 60 + +m[3] : null; };
  const NOW = clock(F.now.gameday), NEWS = 90; // inactive lists come out 90 minutes before kickoff
  const hhmm = (min) => { const h = Math.floor((min % 1440) / 60), m = min % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`; };
  const windows = [...new Map(F.leagues.flatMap((l) => l.roster).filter((r) => r.kick).map((r) => [r.order, r.kick])).entries()].sort((a, b) => a[0] - b[0]).map(([order, kick]) => ({ order, kick, at: clock(kick) }));
  const firstKick = windows.find((w) => w.at > NOW);

  // ---------- leagues ----------
  const L = F.leagues, byId = Object.fromEntries(L.map((l) => [l.id, l]));
  const rows = Object.fromEntries(L.map((l) => [l.id, Object.fromEntries(l.roster.map((r) => [r.id, r]))]));
  const row = (l, id) => rows[l.id][id];
  // Last name, with an initial when another man on the same roster shares it.
  const name = (l, id) => (l.roster.some((r) => r.id !== id && last(r.id) === last(id)) ? `${first(id)[0]}. ${last(id)}` : last(id));
  const locked = (r) => !!r && !!r.kick && clock(r.kick) <= NOW;
  const newsAt = (r) => clock(r.kick) - NEWS;
  const pending = (r) => r.status === 'Questionable' && newsAt(r) > NOW; // still waiting for the inactive list
  const SLOT_OK = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'] };
  const eligible = (slot, id) => (SLOT_OK[slot] || [slot]).includes(P[id].pos);
  const width = (slot) => (SLOT_OK[slot] || [slot]).length;
  const SLOT_NAME = { QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', FLEX: 'Flex', SUPER_FLEX: 'SF', K: 'K', DEF: 'DEF' };

  const SLOT_FULL = { FLEX: 'flex', SUPER_FLEX: 'superflex', K: 'kicker', DEF: 'defense' };
  const startLineup = (l) => l.matchup.current.starters.map((s) => ({ slot: s.slot, id: s.id }));
  const total = (l, S) => r1(sum(S, (s) => (s.id ? row(l, s.id).proj : 0)));
  const variance = (l, S) => sum(S, (s) => (s.id ? row(l, s.id).sd ** 2 : 0));
  const plain = (l, S, shift) => 100 * cdf((sum(S, (s) => (s.id ? row(l, s.id).proj : 0)) + shift - l.matchup.oppProj) / Math.sqrt(variance(l, S) + l.matchup.oppSd ** 2));
  // Averages over the inactive lists still to come: a questionable starter plays as often as men listed that way did,
  // and when he sits the best man left takes his spot.
  function over(l, S, f, sat = new Set(), sure = new Set()) {
    const q = S.find((s) => s.id && !sure.has(s.id) && pending(row(l, s.id))); if (!q) return f(S);
    const p = plays(q.id); return p * over(l, S, f, sat, new Set([...sure, q.id])) + (1 - p) * over(l, ifSits(l, S, q.id, sat).after, f, new Set([...sat, q.id]), sure);
  }
  const win = (l, S, shift = 0) => over(l, S, (T) => plain(l, T, shift)), points = (l, S) => over(l, S, (T) => total(l, T));
  // How sure a win chance is: the gap between the two teams can be wrong by about 5 points before anyone plays (ASSUMED).
  const SHIFT = 5, band = (l, S) => [win(l, S, -SHIFT), win(l, S, SHIFT)];

  // Fill the slots with the best legal players. Slots are nested (RB inside Flex inside Superflex), so filling the
  // narrowest slot first with the best player left is exact. `keep` pins slots that can no longer change.
  function fill(l, slots, keep, pool) {
    const out = slots.map((s, i) => ({ slot: s.slot, id: keep(s, i) ? s.id : null, pinned: keep(s, i) }));
    const left = new Set(pool.filter((id) => !out.some((o) => o.id === id)));
    [...out.keys()].filter((i) => !out[i].pinned).sort((a, b) => width(out[a].slot) - width(out[b].slot) || a - b).forEach((i) => {
      let pick = null;
      for (const id of left) if (eligible(out[i].slot, id) && row(l, id).proj > 0 && (!pick || row(l, id).proj > row(l, pick).proj)) pick = id;
      out[i].id = pick; if (pick) left.delete(pick);
    });
    return out;
  }
  // Swap one man out and one in, moving as few others as possible. Null when no legal arrangement exists.
  function swap(l, S, out, inn) {
    const T = S.map((s) => ({ slot: s.slot, id: s.id })), hole = T.findIndex((s) => s.id === out); if (hole < 0) return null; T[hole].id = null;
    const via = new Map(), queue = []; // shortest chain of pushes that ends in the empty slot
    const reach = (pid, from) => { for (const j of T.keys()) if (!via.has(j) && eligible(T[j].slot, pid) && !(T[j].id && locked(row(l, T[j].id)))) { via.set(j, from); queue.push(j); } };
    reach(inn, -1); let end = -1;
    for (let k = 0; k < queue.length; k++) { const j = queue[k]; if (!T[j].id) { end = j; break; } reach(T[j].id, j); }
    if (end < 0) return null;
    while (end >= 0) { const from = via.get(end); T[end].id = from < 0 ? inn : T[from].id; end = from; }
    return T;
  }
  // Better players who can no longer be moved because their game has started.
  function tooLate(l, cur) {
    const all = fill(l, cur, () => false, l.roster.filter((r) => !r.taxi).map((r) => r.id)), have = new Set(cur.map((s) => s.id));
    return all.filter((s) => s.id && locked(row(l, s.id)) && !have.has(s.id)).map((s) => s.id);
  }
  // If a questionable starter is ruled out before his kickoff, who can still take a slot, and what does it cost?
  function ifSits(l, S, id, sat = new Set()) {
    const r = row(l, id), free = (x) => row(l, x).order >= r.order;
    const pool = l.roster.filter((x) => !x.taxi && x.id !== id && !sat.has(x.id) && x.proj > 0 && x.status !== 'Out' && x.order >= r.order).map((x) => x.id);
    const after = fill(l, S.map((s) => (s.id === id ? { slot: s.slot, id: null } : s)), (s) => s.id && !free(s.id), pool), had = new Set(S.map((s) => s.id));
    const sub = after.find((s) => s.id && !had.has(s.id));
    return { id, news: newsAt(r), sub: sub ? sub.id : null, cost: r1(total(l, S) - total(l, after)), after };
  }

  // ---------- the plan: only the swaps that matter ----------
  // REAL: share of players listed Questionable who then played, 2016 to 2024, n = 3,279 (lab: e-models/weekly/results/e5_availability.json).
  const PLAYS = { QB: 0.49, RB: 0.63, WR: 0.73, TE: 0.7 }, PLAYS_ALL = 0.68, plays = (id) => PLAYS[P[id].pos] || PLAYS_ALL;
  const COIN = 0.56, NOISE = 0.5; // a call below either of these (chance to be right, points) is not worth your time
  const edge = (l, a, b) => { const x = row(l, a), y = row(l, b); return cdf((x.proj - y.proj) / Math.hypot(x.sd, y.sd)); }; // chance `a` outscores `b`
  let memo = new WeakMap(); // a lineup is never edited in place, so its plan can be kept
  const plan = (l, cur) => { if (!memo.has(cur)) memo.set(cur, think(l, cur)); return memo.get(cur); };
  // What a man adds to this lineup: his projection, less what it costs you if he is ruled out.
  const worth = (l, S, id) => row(l, id).proj - (pending(row(l, id)) ? (1 - plays(id)) * ifSits(l, S, id).cost : 0);
  function think(l, cur) {
    let S = cur.map((s) => ({ slot: s.slot, id: s.id })); const swaps = [], left = [], no = new Set(), risky = new Map();
    for (;;) {
      const have = new Set(S.map((s) => s.id)), held = S.filter((s) => s.id && !locked(row(l, s.id))).map((s) => ({ id: s.id, v: worth(l, S, s.id) })); let best = null;
      for (const r of l.roster) {
        if (r.taxi || have.has(r.id) || locked(r) || r.proj <= 0 || no.has(r.id)) continue;
        for (const s of held) {
          if (r.proj - s.v <= 0.05 || (best && r.proj - s.v <= best.gain)) continue; // cannot beat the best so far even if he surely plays
          const to = swap(l, S, s.id, r.id); if (!to) continue; const gain = worth(l, to, r.id) - s.v;
          if (gain > 0.05 && (!best || gain > best.gain)) best = { gain, start: r.id, sit: s.id, to };
          else if (gain <= 0.05 && !risky.has(r.id)) risky.set(r.id, { start: r.id, sit: s.id, points: r1(r.proj - s.v), wait: ifSits(l, to, r.id), why: 'trap' });
        }
      }
      if (!best) break;
      const { start, sit, gain, to } = best, out = !(row(l, sit).proj > 0), sure = out ? 1 : edge(l, start, sit), wait = pending(row(l, start)) ? ifSits(l, to, start) : null;
      const call = { start, sit, points: r1(gain), sure, wait, out, to };
      if (!out && (gain < NOISE || (!wait && sure < COIN))) { left.push({ ...call, why: 'flip' }); no.add(start); continue; }
      swaps.push(call); S = to;
    }
    const on = new Set(S.map((s) => s.id)); for (const [id, x] of risky) if (!on.has(id) && !left.some((y) => y.start === id) && x.points > 1) left.push(x);
    return { l, from: cur, to: S, swaps, left, late: tooLate(l, cur), points: [points(l, cur), points(l, S)], win: [win(l, cur), win(l, S)] };
  }
  // Bench players who can take one man's spot, best first.
  function takers(l, S, id) {
    const have = new Set(S.map((s) => s.id));
    return l.roster.filter((r) => !r.taxi && !have.has(r.id) && !locked(r) && r.proj > 0).map((r) => ({ id: r.id, d: r1(r.proj - row(l, id).proj), to: swap(l, S, id, r.id) })).filter((x) => x.to).sort((a, b) => b.d - a.d);
  }
  // What can still change today, in the order it stops being possible.
  function timeline(l, S) {
    const on = S.filter((s) => s.id), out = [];
    for (const w of windows) {
      if (w.at <= NOW) continue; const here = on.filter((s) => row(l, s.id).order === w.order), ask = here.filter((s) => pending(row(l, s.id)));
      if (ask.length) out.push({ at: w.at - NEWS, list: ask.map((s) => ifSits(l, S, s.id)) });
      if (!here.length) continue;
      out.push({ at: w.at, locks: here.map((s) => s.id), open: on.filter((s) => row(l, s.id).order > w.order).map((s) => s.id), cover: l.roster.filter((r) => !r.taxi && r.kick && r.order > w.order && r.proj > 0 && !on.some((s) => s.id === r.id)).sort((a, b) => b.proj - a.proj).map((r) => r.id) });
    }
    return out;
  }
  // The last moment a swap is still possible: when the first of the men involved kicks off.
  const due = (swaps, l) => Math.min(...swaps.flatMap((s) => [s.start, s.sit]).map((id) => clock(row(l, id).kick) || Infinity));
  // For the sample's late-scratch scene: one man is ruled out everywhere. The other side finds half his points on its bench (ASSUMED).
  let hurt = null;
  function scratch(id) {
    if (hurt) for (const [r, was] of hurt) Object.assign(r, was); hurt = null; memo = new WeakMap(); if (!id) return;
    hurt = L.filter((l) => row(l, id)).map((l) => [row(l, id), { ...row(l, id) }]);
    for (const l of L) if (l.matchup.oppStarters.some((s) => s.id === id)) hurt.push([l.matchup, { oppProj: l.matchup.oppProj }]);
    for (const [r, was] of hurt) { if (was.oppProj !== undefined) r.oppProj = r1(was.oppProj - l0(id) / 2); else Object.assign(r, { status: 'Out', proj: 0, floor: 0, ceil: 0, sd: 0 }); }
  }
  const l0 = (id) => P[id].ppg;
  // How much this week's game matters: a playoff chance near 50% moves the most.
  const stakes = (l) => (l.playoffPct / 100) * (1 - l.playoffPct / 100) * 4;

  // Everything that wants a decision, most valuable first. Lineups lock at the first kickoff; the rest can wait.
  function jobs(scene, lineups) {
    if (scene === 'draftnight') return [
      { id: 'draft', kind: 'draft', l: byId[F.draft.league], when: 'now' },
      { id: 'trade', kind: 'trade', l: byId[F.trade.league], when: 'soon' },
      { id: 'window', kind: 'window', l: byId[F.outlook.league], when: 'soon' }];
    const plans = L.map((l) => plan(l, lineups[l.id])), out = [];
    for (const p of plans) if (p.swaps.length) out.push({ id: `lineup-${p.l.id}`, kind: 'lineup', l: p.l, p, worth: (p.win[1] - p.win[0]) * stakes(p.l), when: 'now', out: p.swaps.some((s) => s.out), due: due(p.swaps, p.l) });
    out.sort((a, b) => b.out - a.out || b.worth - a.worth); // a starter who cannot play comes before everything
    for (const p of plans) for (const s of p.to) if (s.id && !locked(row(p.l, s.id)) && pending(row(p.l, s.id))) out.push({ id: `check-${p.l.id}-${s.id}`, kind: 'check', l: p.l, who: s.id, x: ifSits(p.l, p.to, s.id), when: 'later' });
    out.push({ id: 'trade', kind: 'trade', l: byId[F.trade.league], when: 'soon' });
    return out;
  }

  // ---------- depth board: rows are a question, columns are positions ----------
  const POS = ['QB', 'RB', 'WR', 'TE'];
  const AGE_LINE = { QB: 33, RB: 26, WR: 28, TE: 29 }; // rules of thumb for when value usually starts to fall
  const starts = (l, pos) => startLineup(l).filter((s) => s.slot === pos).length + (pos === 'QB' && l.matchup.current.starters.some((s) => s.slot === 'SUPER_FLEX') ? 1 : 0);
  const LENS = {
    tiers: (l) => { const n = l.of, cut = (k) => ({ say: k ? `${n * k + 1} to ${n * (k + 1)}` : `Top ${n}`, has: (r) => P[r.id].posRank > n * k && P[r.id].posRank <= n * (k + 1) }); return [cut(0), cut(1), cut(2), { say: `${n * 3 + 1} and deeper`, has: (r) => P[r.id].posRank > n * 3 }]; },
    age: () => { const left = (r) => AGE_LINE[P[r.id].pos] - P[r.id].age; return [{ say: 'Four years or more', has: (r) => left(r) >= 4 }, { say: 'One to four years', has: (r) => left(r) >= 1 && left(r) < 4 }, { say: 'Under a year', has: (r) => left(r) >= 0 && left(r) < 1 }, { say: 'Past it', has: (r) => left(r) < 0, line: true }]; },
    value: () => [[5000, 1e9, '5,000 and up'], [2000, 5000, '2,000 to 5,000'], [500, 2000, '500 to 2,000'], [-1, 500, 'Under 500']].map(([a, b, say]) => ({ say, has: (r) => r.value >= a && r.value < b })),
    byes: () => [{ say: `Off this week`, has: (r) => P[r.id].bye === F.week }, ...[1, 2, 3].map((k) => ({ say: `Off in week ${F.week + k}`, has: (r) => P[r.id].bye === F.week + k })), { say: 'Bye is behind him', has: (r) => P[r.id].bye < F.week }],
  };
  function board(l, lens) {
    const act = l.roster.filter((r) => !r.taxi), by = { tiers: (r) => P[r.id].posRank, age: (r) => -(P[r.id].age - AGE_LINE[P[r.id].pos]) * -1, value: (r) => -r.value, byes: (r) => P[r.id].posRank }[lens];
    const inRow = (list, pos) => list.filter((r) => P[r.id].pos === pos).sort((a, b) => by(a) - by(b));
    const bands = LENS[lens](l).map((b) => { const got = act.filter(b.has); return { say: b.say, line: b.line, cols: POS.map((pos) => ({ pos, men: inRow(got, pos) })) }; });
    if (lens === 'tiers') for (const [c, pos] of POS.entries()) { let have = 0; for (let k = 0; k < Math.min(3, starts(l, pos)); k++) { have += bands[k].cols[c].men.length; bands[k].cols[c].hole = have < k + 1; } }
    const taxi = l.roster.filter((r) => r.taxi), extra = act.filter((r) => !POS.includes(P[r.id].pos));
    return { bands: bands.filter((b, i) => (lens === 'tiers' && i < 3) || b.cols.some((c) => c.men.length)), taxi: taxi.length ? POS.map((pos) => ({ pos, men: inRow(taxi, pos) })) : null, extra };
  }
  const holes = (l) => { const b = board(l, 'tiers'); return Object.fromEntries(POS.map((pos, c) => [pos, b.bands.slice(0, 3).filter((x) => x.cols[c].hole).length])); };
  // One word per position, read off the same board: a hole beats a poor league rank.
  const needs = (l) => { const h = holes(l); return Object.fromEntries(POS.map((pos) => [pos, h[pos] ? 'Hole' : l.depth[pos].rank > l.of * 0.7 ? 'Thin' : 'Set'])); };

  // ---------- trade ----------
  const T = F.trade, GIVE = T.give.find((g) => g.id).id, GET = T.get[0].id, SECOND = T.give.find((g) => g.pick).value; // 850
  // The sample prices one pick. The others follow the lab's curve: REAL ratios from shared/params/picks.json (superflex,
  // expected value of picks 1.06, 2.06 and 3.06: 2641, 589 and 146); 15% less for every year of waiting is ASSUMED there too.
  const CURVE = { 1: 2641 / 589, 2: 1, 3: 146 / 589 }, WAIT = 0.85, ROUND = { 1: '1st', 2: '2nd', 3: '3rd' };
  const pick = (p) => ({ ...p, from: p.from === 'own' ? '' : p.from || '', key: `${p.season}.${p.round}${p.from && p.from !== 'own' ? `.${p.from.replace(/\W/g, '')}` : ''}${p.hers ? '.hers' : ''}`, say: `${p.season} ${ROUND[p.round]}`, price: Math.round((SECOND * CURVE[p.round] * WAIT ** (p.season - F.season - 1)) / 10) * 10 });
  const PICKS = { mine: byId[T.league].picks.filter((p) => p.season <= F.season + 2).map(pick), hers: [[1, 2], [1, 3], [2, 2], [2, 3]].map(([y, round]) => pick({ season: F.season + y, round, hers: true })) };
  const OFFERS = [{ id: 'alone', step: 'Open', add: false, give: [] }, { id: 'second', step: 'Target', add: true, give: ['2028.2'] }, { id: 'first', step: 'Too far', add: true, give: ['2028.1'] }];
  const sameOffer = (t, o) => !t.get.length && t.give.length === o.give.length && t.give.every((x) => o.give.includes(x));
  // Every number in a trade is a range that holds half the outcomes.
  // Price today: REAL, one standard deviation between experts is 14.5% of a player's value (k-ux/desk/value-spread.json); a future rookie class varies by 24% in round 1 and 48% later (picks.json, classStrength).
  // Price in two years: REAL, share of value kept after two years, in twenty steps, for backs of 26 to 28 (n = 13) and receivers of 25 to 28 (n = 27), same file. Few cases, wide range.
  // Points and title chances this season: ASSUMED, no lab measurement yet.
  const PRICE_SD = 0.145, CLASS_SD = { 1: 0.236, 2: 0.477, 3: 0.477 }, HALF = 0.6745;
  const KEEP = { RB: [0, 0.01, 0.01, 0.02, 0.03, 0.05, 0.1, 0.14, 0.15, 0.18, 0.19, 0.25, 0.28, 0.3, 0.34, 0.39, 0.46, 0.54, 0.64, 0.88], WR: [0.01, 0.03, 0.04, 0.13, 0.23, 0.27, 0.32, 0.38, 0.42, 0.48, 0.52, 0.55, 0.61, 0.64, 0.72, 0.77, 0.82, 0.93, 0.99, 1.31] };
  const LATER = (() => { const d = KEEP.WR.flatMap((w) => KEEP.RB.map((r) => w * P[GET].sf - r * P[GIVE].sf)).sort((a, b) => a - b), q = (x) => d[Math.round(x * (d.length - 1))]; return [q(0.25) - q(0.5), q(0.75) - q(0.5)]; })();
  const about = (mid, lo, hi) => ({ mid, lo: mid + lo, hi: mid + hi }), flip = (g) => ({ mid: -g.mid, lo: -g.hi, hi: -g.lo });
  function deal(give, get) {
    const a = give.map((x) => PICKS.mine.find((p) => p.key === x)), b = get.map((x) => PICKS.hers.find((p) => p.key === x)), all = [...a, ...b];
    const d = SECOND - sum(a, (p) => p.price) + sum(b, (p) => p.price), f = Math.round(d * 0.9); // the sample prices a pick's two-year value at 90% of today's
    const m = HALF * Math.hypot(PRICE_SD * P[GIVE].sf, PRICE_SD * P[GET].sf, ...all.map((p) => CLASS_SD[p.round] * p.price));
    const you = { market: about(T.you.market.delta + d, -m, m), points: about(T.you.points.delta, -1.5, 1.5), title: about(T.you.title.delta, -1.2, 1.2), future: about(T.you.future.delta + f, ...LATER) };
    const them = { market: flip(you.market), points: about(T.them.points.delta, -1.5, 1.5), title: about(T.them.title.delta, -1.2, 1.2), future: flip(you.future) };
    return { you, them, now: T.blend.now, future: T.blend.future + f / 900 };
  }
  const VERDICTS = [{ min: 2, say: 'Send it' }, { min: 1, say: 'Worth asking' }, { min: 0.5, say: 'Too close' }, { min: -99, say: 'Leave it' }];
  function verdict(d, w) { const now = d.now * w, future = d.future * (1 - w), score = now + future; return { score, now, future, ...VERDICTS.find((v) => score >= v.min) }; }
  // The share of her thinking that must be about this season before the trade pays for her. Not a chance that she says yes.
  const theirBreakEven = (d) => { const now = d.them.title.mid, future = d.them.future.mid / 900; return future >= 0 ? 0 : Math.min(1, -future / (now - future)); };

  // ---------- rookie draft ----------
  const D = F.draft, pros = Object.fromEntries(D.prospects.map((p) => [p.id, p])), ME = 'Night Shift';
  const mine = D.order.map((o, i) => (o.team === ME ? i : -1)).filter((i) => i >= 0);
  const LEAN = { Hole: 1.2, Thin: 1.1, Set: 1 }, WANT = needs(byId[D.league]);
  const survive = (p, pick) => 1 - cdf((pick - 0.5 - p.adp) / p.sd); // chance he goes at `pick` or later, from average draft position and its spread
  // Chance he is still there at pick `to`, given he is on the board when pick `from` comes up.
  const stays = (p, from, to) => (to <= from ? 1 : Math.max(0, Math.min(1, survive(p, to) / Math.max(survive(p, from), 1e-6))));
  const available = (taken) => D.prospects.filter((p) => !taken.has(p.id));
  const nextMine = (made) => mine.find((i) => i >= made);
  function scripted(i, taken) { const id = D.script[i]; return taken.has(id) ? available(taken).sort((a, b) => a.adp - b.adp)[0].id : id; }
  const need = (pos, got) => { const n = got.filter((id) => pros[id].pos === pos).length, base = LEAN[WANT[pos]] || 1; return n ? 1 + (base - 1) / (1 + n * 2) : base; };
  // Expected value of the best player left at a position if you wait.
  function later(list, from, to) { let miss = 1, v = 0; for (const p of [...list].sort((a, b) => b.value - a.value)) { const s = stays(p, from, to); v += miss * s * p.value; miss *= 1 - s; } return v; }
  // Everybody in the sample knows one manager per team, and his name fits on a chip.
  const BOSS = Object.fromEntries(L.flatMap((l) => l.standings.map((s) => [s.name, s.manager])));
  function advise(made, taken, got) {
    const list = available(taken), up = D.order[made] && D.order[made].team === ME, at = nextMine(made);
    if (at === undefined || !list.length) return { up: false, done: true, list: [], by: {}, wait: {} };
    const pick = at + 1, then = mine.find((i) => i > at), next = then === undefined ? null : then + 1, now = made + 1;
    const here = (p) => (up ? 1 : stays(p, now, pick));
    const all = list.map((p) => {
      const rest = list.filter((x) => x !== p), g2 = [...got, p.id];
      const wait = next ? Math.max(...POS.map((pos) => later(rest.filter((x) => x.pos === pos), up ? now + 1 : pick + 1, next) * need(pos, g2))) : 0;
      return { p, here: here(p), next: next ? stays(p, up ? now + 1 : pick + 1, next) : 0, score: p.value * need(p.pos, got) + wait };
    });
    const ranked = [...all].sort((a, b) => b.score - a.score), wait = {};
    for (const pos of POS) { const l = list.filter((p) => p.pos === pos), top = l[0]; wait[pos] = top && next ? { now: top.value, later: later(l, up ? now + 1 : pick + 1, next) } : null; }
    return { up, pick, next, list: ranked, by: Object.fromEntries(all.map((x) => [x.p.id, x])), wait };
  }

  // ---------- one player across leagues ----------
  const HIS = Object.fromEntries(F.intel.map((i) => [i.id, i]));
  function roles(id, lineups) {
    return L.map((l) => {
      const r = row(l, id), faced = l.matchup.oppStarters.some((s) => s.id === id);
      return { l, r, role: !r ? (faced ? 'faces' : null) : r.taxi ? 'taxi' : lineups[l.id].some((s) => s.id === id) ? 'starts' : r.status === 'Out' || r.status === 'Bye' ? 'off' : 'bench' };
    });
  }
  // Men who touch the most of your five games this week, for you or against you.
  function shared(lineups) {
    const ids = new Set([...L.flatMap((l) => l.roster.filter((r) => !r.taxi).map((r) => r.id)), ...L.flatMap((l) => l.matchup.oppStarters.map((s) => s.id))].filter((id) => id && P[id]));
    return [...ids].map((id) => { const at = roles(id, lineups); return { id, at, yours: at.filter((x) => x.r && x.role !== 'taxi').length, on: at.filter((x) => x.role === 'starts').length, against: at.filter((x) => x.role === 'faces').length }; })
      .filter((x) => x.yours && x.yours + x.against >= 2).sort((a, b) => b.yours + b.against - a.yours - a.against || b.yours - a.yours || P[a.id].posRank - P[b.id].posRank);
  }
  const mean = (a, k) => sum(a, (x) => x[k]) / a.length;
  // The sample's own headlines disagree with its usage numbers, so the headline is read off the chart instead.
  function usage(intel) {
    const last4 = intel.games.slice(-4), pts = mean(last4, 'points'), exp = mean(last4, 'expected'), gap = pts - exp;
    return { pts, exp, gap, say: gap < -2 ? 'more' : gap > 2 ? 'less' : 'same' };
  }

  root.M = { F, P, L, byId, row, first, last, short, name, POS, POS_ONE, POS_MANY, NOW, clock, hhmm, windows, firstKick, locked, newsAt, pending, eligible, width, SLOT_NAME, SLOT_FULL, startLineup, total, points, variance, win, band, takers, timeline, due, scratch, fill, swap, plays, worth, COIN, NOISE, plan, jobs, starts, board, needs, T, GIVE, GET, PICKS, OFFERS, sameOffer, deal, verdict, theirBreakEven, D, pros, ME, WANT, mine, stays, available, BOSS, nextMine, scripted, need, advise, HIS, roles, shared, usage, mean, sum, r1 };
})(typeof window === 'undefined' ? globalThis : window);
