// What Sleeper has and what you decided: two lineups per league and the moves between them. No DOM.
// The app can only read Sleeper. So a decision is a row on a list, saved in this browser, until you tick it; "now" always means Sleeper.
(function (root) {
  const C = root.Calc, { D, LG, B, byId } = C, KEY = 'desk-list', NEWS = D.moments.ruledOut.id;
  const sign = [D.season, D.week, ...LG.map((l) => C.now(l).join())].join('|');                 // a saved list belongs to these lineups and no others

  root.Book = function book(store = null) {
    const S = { out: [], want: {}, ticked: [], late: new Set(), aside: new Set(), order: [], before: null }; let seen = new Map();
    const keep = (k, f) => { if (!seen.has(k)) seen.set(k, f()); return seen.get(k); }, start = () => { S.want = Object.fromEntries(LG.map((l) => [l.id, C.now(l)])); };
    const touch = () => { seen = new Map(); try { store && store.setItem(KEY, JSON.stringify({ sign, out: S.out, want: S.want, ticked: S.ticked, late: [...S.late], aside: [...S.aside], before: S.before })); } catch { /* private mode: the list lives until the page closes */ } };
    start(); try { const x = store && JSON.parse(store.getItem(KEY)); if (x && x.sign === sign) Object.assign(S, { out: x.out, want: x.want, ticked: x.ticked, late: new Set(x.late), aside: new Set(x.aside), before: x.before }); } catch { start(); }

    /* what Sleeper has: the lineup as read, plus the rows you ticked. What you want: the same men seated with as few moves as possible. */
    S.there = (l) => keep(`t${l.id}`, () => S.ticked.filter((m) => m.league === l.id).reduce((line, m) => C.done(l, line, m), C.now(l)));
    S.plan = (l) => keep(`p${l.id}`, () => { const p = C.arrange(l, S.there(l), S.want[l.id]); return S.late.has(l.id) ? C.flexMoves(l, p).line : p; });
    // Somebody in the plan can't play: who comes in, and the lineup after that
    S.hole = (l) => keep(`h${l.id}`, () => { let line = S.plan(l), first = null; for (const id of line.slice()) if (id && C.cannot(C.man(l, id), S.out)) { const h = C.standIn(l, line, id, S.out); first ||= h; line = h.line; } return first && { ...first, line }; });
    S.holes = () => LG.map(S.hole).filter(Boolean);
    S.zero = (l) => S.there(l).find((id) => id && C.cannot(C.man(l, id), S.out)) || null;         // Sleeper still starts a man who can't play
    const base = (l) => (S.hole(l) || { line: S.plan(l) }).line;
    // Changes still open for a decision, from the plan to the best lineup
    S.calls = (l) => C.calls(l, base(l), S.out); S.todo = (l) => (l ? [l] : LG).flatMap((x) => S.calls(x).filter((c) => !c.small));
    S.goal = (l) => keep(`g${l.id}`, () => S.todo(l).reduce((line, c) => (line.includes(c.sit) || !c.sit ? C.put(l, line, c.start, c.sit) : line), base(l)));
    const groups = () => C.grouped(S.todo()).sort((a, b) => S.order.indexOf(b[0].start) - S.order.indexOf(a[0].start));
    S.queue = () => groups().filter((g) => !S.aside.has(g[0].start)); S.skipped = () => groups().filter((g) => S.aside.has(g[0].start));

    /* the list for Sleeper: always the difference, slot by slot */
    S.moves = (l) => keep(`m${l.id}`, () => B.moves(l, S.there(l), S.plan(l)).map((m) => ({ ...m, league: l.id, key: `${l.id}|${m.at}|${m.in}` })));
    S.rows = (l) => [...S.moves(l), ...S.ticked.filter((m) => m.league === l.id).map((m) => ({ ...m, done: true }))].sort((a, b) => a.at - b.at || !!b.done - !!a.done);
    S.open = () => C.sum(LG.map((l) => S.moves(l).length));
    S.tick = (key) => { const i = S.ticked.findIndex((m) => m.key === key); if (i >= 0) S.ticked.splice(i, 1); else { const m = LG.flatMap(S.moves).find((x) => x.key === key); if (m) S.ticked.push(m); } touch(); };

    /* decisions. None of them claims that anything happened in Sleeper. */
    const set = (l, line) => { S.want[l.id] = line.slice(); seen = new Map(); };
    S.accept = (list) => { for (const c of list) { const l = byId[c.league]; set(l, C.put(l, S.plan(l), c.start, c.sit)); } touch(); };
    S.drop = (l, start, sit) => { set(l, C.put(l, S.plan(l), sit, start)); touch(); };
    S.cover = (only) => { for (const h of S.holes()) if (h.man && (!only || h.l.id === only)) set(h.l, h.line); touch(); return 'list'; }; // where the button leads
    S.all = (l) => { const h = S.hole(l); if (h) set(l, h.line); S.accept(S.todo(l)); };
    S.reorder = (l) => { S.late.add(l.id); touch(); };
    S.skip = (id) => { S.aside.add(id); touch(); }; S.front = (id) => { S.aside.delete(id); S.order.push(id); touch(); };
    S.undo = () => { for (const l of LG) S.want[l.id] = S.there(l).slice(); S.late.clear(); S.aside.clear(); touch(); };
    /* the rehearsal: a starter is ruled out. Taking the news back returns to the list as it was. */
    S.news = () => { S.before = { want: { ...S.want }, ticked: S.ticked.slice(), late: [...S.late] }; S.out = [NEWS]; touch(); };
    S.unnews = () => { const b = S.before; if (b) Object.assign(S, { want: b.want, ticked: b.ticked, late: new Set(b.late) }); S.before = null; S.out = []; touch(); };
    return S;
  };
})(typeof window === 'undefined' ? globalThis : window);
