// One set of rules for all three designs: best line-up, moves slot by slot, chance to win. Plain script, no dependencies.
// The designs show the answers in their own way; none of them calculates its own. In Node: import './brain.js' and use globalThis.FFCC_BRAIN.
(function (root) {
  const FITS = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'] };
  const cdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
  const make = (D) => {
    const pos = (id) => D.players[id].pos, fits = (slot, id) => (FITS[slot] || [slot]).includes(pos(id));
    const man = (L, id) => L.roster.find((p) => p.id === id);
    const slotsOf = (L) => L.matchup.current.starters.map((s) => s.slot), seats = (list) => list.map((s) => s.id ?? null);
    const fixed = (L) => L.matchup.current.starters.map((s) => !!(s.id && man(L, s.id).played)); // his game is over: seat and points stay

    // Puts new men into a line-up and moves as few others as possible. Returns the seats, or null if they do not fit.
    function seat(L, from, wanted) {
      const slots = slotsOf(L), lock = fixed(L), out = from.map((id, i) => (lock[i] || (id && wanted.includes(id)) ? id : null));
      for (const id of wanted) {
        if (out.includes(id)) continue;
        const queue = slots.flatMap((s, i) => (!lock[i] && fits(s, id) ? [[i]] : [])), seen = new Set(queue.map(([i]) => i)); let path = null;
        while (queue.length && !path) { const way = queue.shift(), sits = out[way[way.length - 1]]; if (sits === null) path = way; else slots.forEach((s, j) => { if (!seen.has(j) && !lock[j] && fits(s, sits)) { seen.add(j); queue.push([...way, j]); } }); }
        if (!path) return null;
        for (let k = path.length - 1; k > 0; k--) out[path[k]] = out[path[k - 1]];
        out[path[0]] = id;
      }
      return out;
    }
    // Best line-up: by projection, then by the chance to win wherever a starter may not play. out: players who are known to miss the game.
    function best(L, { out = [], from = seats(L.matchup.current.starters) } = {}) {
      const lock = fixed(L), kept = from.filter((id, i) => lock[i]), can = L.roster.filter((p) => !p.taxi && !p.played && p.proj > 0 && !out.includes(p.id)).sort((a, b) => b.proj - a.proj);
      let take = [], now = from.map((id, i) => (lock[i] ? id : null));
      for (const p of can) { const next = seat(L, now, [...kept, ...take, p.id]); if (next) { take.push(p.id); now = next; } }
      return safer(L, seat(L, from, [...kept, ...take]), out);
    }
    // A man who may not play: does somebody certain win more often? The projection alone does not see that. One swap at a time, best first.
    function safer(L, line, out) {
      for (let win = chance(L, line, { out }).win; ;) {
        let top = null;
        for (const s of line) {
          const sits = s && man(L, s); if (!sits || sits.played || out.includes(s) || !(sits.plays < 1)) continue;
          for (const p of L.roster) { if (p.taxi || p.played || !(p.proj > 0) || !(p.plays > sits.plays) || out.includes(p.id) || line.includes(p.id)) continue; const next = seat(L, line, [...line.filter((x) => x && x !== s), p.id]), w = next ? chance(L, next, { out }).win : 0; if (w > win + 0.05 && w > (top ? top.w : 0)) top = { next, w }; }
        }
        if (!top) return line; line = top.next; win = top.w;
      }
    }
    // What to do in Sleeper to get from one line-up to another, slot by slot. from: where the new man comes from ('BN' = bench).
    function moves(L, a, b) {
      const slots = slotsOf(L);
      return slots.flatMap((slot, i) => (a[i] === b[i] ? [] : [{ slot, at: i, out: a[i], in: b[i], from: b[i] && a.includes(b[i]) ? slots[a.indexOf(b[i])] : 'BN' }]));
    }
    // Points as projected, and the chance to win. A questionable man is replaced by the best man who has not started yet, as you would do.
    // replace: false = nobody looks after him, his slot scores zero.
    function chance(L, line, { out = [], replace = true } = {}) {
      const men = line.map((id) => (id ? man(L, id) : null)), plays = (p) => (out.includes(p.id) ? 0 : p.played ? 1 : p.plays), open = men.filter((p) => p && plays(p) < 1), M = L.matchup; let win = 0, mean = 0;
      for (let k = 0; k < 1 << open.length; k++) {
        const gone = open.filter((_, i) => (k >> i) & 1), share = open.reduce((s, p, i) => s * ((k >> i) & 1 ? 1 - plays(p) : plays(p)), 1); if (!share) continue;
        let now = line.map((id) => (gone.some((g) => g.id === id) ? null : id));
        if (replace) for (const g of gone) { const next = L.roster.filter((p) => !p.taxi && !p.played && p.proj > 0 && p.order >= g.order && !now.includes(p.id) && !gone.includes(p) && !out.includes(p.id)).sort((x, y) => y.proj * y.plays - x.proj * x.plays); for (const p of next) { const s = seat(L, now, [...now.filter(Boolean), p.id]); if (s) { now = s; break; } } }
        const team = now.filter(Boolean).map((id) => man(L, id)), sum = team.reduce((s, p) => s + p.proj * (line.includes(p.id) ? 1 : p.plays), 0), v = team.reduce((s, p) => s + (p.played ? 0 : p.sd ** 2), 0);
        win += share * cdf((sum - M.oppExpected) / Math.sqrt(v + M.oppSd ** 2)); mean += share * sum;
      }
      const shown = men.reduce((s, p) => s + (p && !out.includes(p.id) ? p.proj : 0), 0);
      return { total: Math.round(shown * 10) / 10, expected: Math.round(mean * 10) / 10, win: Math.round(1000 * win) / 10 };
    }
    // The changes between two line-ups as pairs, the largest first. Points and chance are those of the single change.
    function changes(L, a, b, opts = {}) {
      const ins = b.filter((id) => id && !a.includes(id)), outs = a.filter((id) => id && !b.includes(id)), base = chance(L, a, opts).win;
      return ins.sort((x, y) => man(L, y).proj - man(L, x).proj).map((id) => {
        const same = outs.findIndex((o) => pos(o) === pos(id)), sit = outs.splice(same < 0 ? 0 : same, 1)[0] ?? null, line = seat(L, a, [...a.filter((x) => x && x !== sit), id]);
        return { start: id, sit, points: Math.round(10 * (man(L, id).proj - (sit && !(opts.out || []).includes(sit) ? man(L, sit).proj : 0))) / 10, win: line ? Math.round(10 * (chance(L, line, opts).win - base)) / 10 : null };
      }).sort((x, y) => y.points - x.points);
    }
    return { best, moves, chance, changes, seat, seats, fits, man };
  };
  root.FFCC_BRAIN = { make, cdf };
})(typeof window === 'undefined' ? globalThis : window);
