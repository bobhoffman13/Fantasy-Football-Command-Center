// War Room, state and events.
(function () {
  const { $, $$, calm, desk, word } = UI, { L, D, P, short, name, last } = M;
  const root = document.documentElement, board = $('#board'), bars = $('#bars'), tray = $('#tray'), ledge = $('#ledge'), toastBox = $('#toast');
  const HURT = 'p053', KEEP = 'war-room-lights';
  const fresh = () => { const log = {}; for (let i = 0; i < 8; i++) log[i] = D.script[i]; return { made: 8, log, taken: new Set(Object.values(log)), got: [], sel: null, playing: false, t: 84 }; };
  const S = { view: 'home', back: null, scene: 'sunday', league: 'syn-d2', player: 'p008', lineups: Object.fromEntries(L.map((l) => [l.id, M.startLineup(l)])), jobs: [], job: null, late: new Set(), sel: null, lens: 'tiers', bell: new Set(), trade: { give: ['2028.2'], get: [], w: 0.35 }, draft: fresh(), todo: [], scale: null, scroll: {} };

  // ---------- what needs doing ----------
  function refresh() { S.all = M.jobs('sunday', S.lineups); S.jobs = (S.scene === 'draftnight' ? M.jobs('draftnight') : S.all).filter((j) => j.kind !== 'draft' || !X.advice(S.draft).done); S.jobs = [...S.jobs.filter((j) => !S.late.has(j.id)), ...S.jobs.filter((j) => S.late.has(j.id))]; if (!S.jobs.some((j) => j.id === S.job)) S.job = null; }
  // The wall's scale is set once per scene: tags move, the lines do not.
  function rescale() { let hi = 60, lo = 40; for (const l of L) { const p = M.plan(l, S.lineups[l.id]), a = M.band(l, p.from), b = M.band(l, p.to); hi = Math.max(hi, a[1] + 6.5, b[1] + 0.5); lo = Math.min(lo, a[0] - 1.5); } S.scale = { hi, lo }; }

  // ---------- frame ----------
  const TABS = [['home', 'Home'], ['next', 'Next'], ['lineup', 'Lineup'], ['team', 'Team'], ['trade', 'Trade'], ['draft', 'Draft']];
  tray.innerHTML = TABS.map(([id, t]) => `<button type="button" data-act="go" data-id="${id}">${t}${id === 'next' ? '<sup></sup>' : ''}</button>`).join('');
  ledge.innerHTML = L.map((l) => `<button type="button" data-act="league" data-id="${l.id}">${short(l)}<small></small></button>`).join('');
  function frame() {
    const now = S.jobs.filter((j) => j.when === 'now').length, sup = $('sup', tray); sup.textContent = now || ''; sup.parentNode.setAttribute('aria-label', now ? `Next, ${now} to do` : 'Next');
    const was = $('[aria-current]', tray), to = $(`[data-id="${S.view}"]`, tray);
    if (was !== to) { if (was) was.removeAttribute('aria-current'); if (to) to.setAttribute('aria-current', 'page'); UI.slide(tray, was, to); }
    const show = S.view === 'lineup' || S.view === 'team'; ledge.hidden = !show;
    if (show) for (const b of $$('button', ledge)) { const l = M.byId[b.dataset.id]; b.setAttribute('aria-pressed', b.dataset.id === S.league); const j = S.all.find((x) => x.l === l && x.kind === 'lineup'), n = j ? j.p.swaps.length : 0; $('small', b).textContent = S.view === 'team' ? l.record : n ? `${n} swap${n > 1 ? 's' : ''}` : 'Set'; }
  }
  const named = () => { $('#lamp-desk').textContent = UI.dark() ? 'Lights up' : 'Lights down'; document.title = `${S.view === 'player' ? last(S.player) : (TABS.find((t) => t[0] === S.view) || [, 'War Room'])[1]}, War Room`; };
  // Room for the fixed bars. Set on the few elements that need it: a changed variable on the root would restyle the whole page.
  let barH = 0; const tall = () => { const d = desk.matches ? null : $('.dock', board); return d ? d.offsetHeight : 0; };
  function measure(h = tall()) {
    const b = desk.matches ? 0 : ledge.hidden ? 53 : 106;
    if (barH !== b + h) { barH = b + h; board.style.paddingBottom = desk.matches ? '' : `calc(${b + h + 28}px + env(safe-area-inset-bottom))`; toastBox.style.setProperty('--dock', `${b + h - 60}px`); }
  }
  // Width of the main column: the one number all magnet widths follow from.
  const size = () => { const m = $('.main, .scr > section', board); if (m) board.style.setProperty('--col', `${m.clientWidth || board.clientWidth - 28}px`); };
  const marks = (draw) => { for (const s of $$('.stage', board)) UI.pencil(s, { draw }); };
  let raf = 0;
  // Puts the current screen on the board. `before` holds where every magnet was, so each one can travel to its new place.
  function paint(before, { hero = null, scroll = null, focus = false, draw = true, fresh = true } = {}) {
    const a = document.activeElement, mark = a && board.contains(a) && a.dataset.act ? `[data-act="${a.dataset.act}"][data-id="${a.dataset.id || ''}"]` : null;
    board.dataset.view = S.view; board.innerHTML = X[S.view](S); frame(); const h = tall(); // one layout: everything is read before anything is written
    if (scroll) measure(h); if (scroll !== null) window.scrollTo(0, scroll);
    if (before) UI.glide(board, before, { hero, fresh }); if (!scroll) measure(h);
    if (focus || mark) { const same = !focus && mark && $(mark, board); (same || $('h1', board)).focus({ preventScroll: true }); }
    cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { marks(draw); named(); });
  }
  function go(view, { hero = null, scroll = 0, focus = false } = {}) {
    if (!X[view]) return; const before = UI.snapshot(board);
    S.scroll[S.view] = window.scrollY; if (view === 'player' && S.view !== 'player') S.back = S.view;
    if (S.view !== view) { toastBox.replaceChildren(); undo = null; } // a note about one screen does not follow you to the next
    S.view = view; S.sel = null; if (view !== 'draft') { S.draft.playing = false; if (S.scene === 'draftnight') refresh(); } if (view === 'next' && !S.job && S.jobs[0]) S.job = S.jobs[0].id;
    paint(before, { hero, scroll, focus }); if (view === 'draft') { rail(false); run(); }
  }
  const stay = (o) => paint(UI.snapshot(board), o);

  // ---------- toast ----------
  let undo = null, gone = 0;
  function toast(text, back) {
    clearTimeout(gone); undo = back || null; toastBox.innerHTML = `<span>${text}</span>${back ? '<button type="button" data-act="undo">Undo</button>' : '<button type="button" data-act="hush">OK</button>'}`;
    const wait = () => { gone = setTimeout(() => { if (toastBox.matches(':hover, :focus-within')) wait(); else toastBox.replaceChildren(); }, 7000); }; wait();
  }

  // ---------- lineups ----------
  // Takes the first `n` swaps of each job; all of them when `n` is left out.
  function take(jobs, n) {
    if (!jobs.length) return; const was = { ...S.lineups }, list = S.todo, next = S.view === 'next', set = jobs.flatMap((j) => j.p.swaps.slice(0, n).map((s) => ({ l: j.l, start: s.start, sit: s.sit, done: false })));
    for (const j of jobs) S.lineups[j.l.id] = j.p.swaps.slice(0, n).pop().to; S.todo = [...S.todo, ...set];
    if (next) S.job = null; refresh(); if (next && S.jobs[0]) S.job = S.jobs[0].id;
    paint(UI.snapshot(board), { scroll: next || S.view === 'home' ? 0 : null, focus: next });
    toast(set.length > 1 ? `${word(set.length)} swaps are set here. Sleeper still needs them.` : `${name(set[0].l, set[0].start)} is in, ${name(set[0].l, set[0].sit)} is out. Enter it in Sleeper too.`, () => { S.lineups = was; S.todo = list; refresh(); if (next) S.job = jobs[0].id; stay({ scroll: next ? 0 : null }); });
  }
  function put(id) {
    const l = M.byId[S.league], cur = S.lineups[l.id], out = S.sel, to = M.swap(l, cur, out, id); if (!to) return; const d = M.row(l, id).proj - M.row(l, out).proj;
    const list = S.todo; S.lineups[l.id] = to; S.todo = [...S.todo, { l, start: id, sit: out, done: false }]; S.sel = null; refresh(); stay();
    toast(`${name(l, id)} is in for ${name(l, out)}: ${UI.signed(d, 1)} points. Enter it in Sleeper too.`, () => { S.lineups[l.id] = cur; S.todo = list; refresh(); stay(); });
  }

  // ---------- trade ----------
  function retrade(change) {
    const before = UI.snapshot(board); change(S.trade); const d = M.deal(S.trade.give, S.trade.get);
    $('#sides').innerHTML = X.sides(S); $('#shelf').innerHTML = X.shelf(S); UI.morph($('#steps'), X.steps(S)); UI.morph($('#gauges'), X.gauges(d)); $('#note').textContent = X.note(S); weigh(d); measure();
    UI.glide(board, before, {}); UI.pencil($('#sides'), { draw: false });
  }
  function weigh(d = M.deal(S.trade.give, S.trade.get)) {
    const { v, zones } = X.dial(d, S.trade.w), r = $('#weight'); r.style.setProperty('--at', `${r.value}%`); r.setAttribute('aria-valuetext', X.weightSay(S.trade.w));
    UI.morph($('#zones'), zones); UI.morph($('#verdict'), `<b class="red">${v.say}</b><span>${X.reason(d, S.trade.w, v)}</span>`); $('[data-act="copy"]', board).classList.toggle('quiet', v.score < 1);
  }

  // ---------- draft ----------
  let tick = 0, pace = 0;
  function rail(smooth = true) { const r = $('#rail'), c = $('.chip.now', r || document); if (r && c) r.scrollTo({ left: c.offsetLeft - r.offsetLeft - (desk.matches ? 200 : 96), behavior: smooth && !calm.matches ? 'smooth' : 'instant' }); }
  function run() {
    clearInterval(tick); clearTimeout(pace); if (S.view !== 'draft' || document.hidden) return; const d = S.draft, up = D.order[d.made] && D.order[d.made].team === M.ME;
    if (up) { tick = setInterval(() => { if (S.view !== 'draft') return clearInterval(tick); d.t = Math.max(0, d.t - 1); const c = $('#count'); if (c) c.textContent = UI.mmss(d.t); }, 1000); } else if (d.playing && D.order[d.made]) pace = setTimeout(() => step(), calm.matches ? 1600 : 1050);
  }
  function make(id) { const d = S.draft, i = d.made; d.log[i] = id; d.taken.add(id); if (D.order[i].team === M.ME) d.got.push(id); d.made++; d.sel = null; d.t = D.clockSeconds; return i; }
  // The draft board changes every second while others pick, so it is edited in place: a finger on a button keeps its button.
  function redraft(before, draw) {
    const t = document.createElement('template'); t.innerHTML = X.draft(S); for (const q of ['.live', '.dock', 'aside .group']) { const a = $(q, board), b = $(q, t.content); if (a && b) UI.morph(a, b.innerHTML); }
    $('.scr > section', board).replaceWith($('.scr > section', t.content)); measure(); if (before) UI.glide(board, before); marks(draw);
  }
  function show(i, id, from, node) { const before = UI.snapshot(board); before.delete(`d-${id}`); redraft(before, S.draft.made === M.nextMine(S.draft.made)); const chip = $(`#chip-${i}`); if (from && node && chip && from.bottom > 0 && from.top < innerHeight) UI.fly(node, from, chip); rail(); run(); }
  function step() { if (S.view !== 'draft' || !S.draft.playing) return; const id = M.scripted(S.draft.made, S.draft.taken); pick(id); }
  function pick(id) { const e = $(`#board .stack [data-k="d-${id}"]`), from = e && e.getBoundingClientRect(), node = e && e.cloneNode(true), i = make(id); $('#news').textContent = `${D.order[i].label}: ${M.pros[id].name}, ${D.order[i].team === M.ME ? 'your pick' : D.order[i].team}`;
    if (D.order[S.draft.made] && D.order[S.draft.made].team === M.ME) S.draft.playing = false; show(i, id, from, node); }

  // ---------- light ----------
  function lights() {
    const to = UI.dark() ? 'light' : 'dark', flip = () => { if ((to === 'dark') === UI.night.matches) delete root.dataset.theme; else root.dataset.theme = to; for (const b of $$('.lamp')) b.textContent = UI.dark() ? 'Lights up' : 'Lights down'; for (const m of $$('meta[name="theme-color"]')) m.content = UI.dark() ? '#232C32' : '#CDD5D2'; };
    try { localStorage.setItem(KEEP, to); } catch { /* private mode: the choice lasts for this visit */ }
    if (document.startViewTransition && !calm.matches) document.startViewTransition(flip); else flip();
  }

  // Done with this one for now: it goes to the end of the list and the next one comes up.
  function pass(id, say, undone) {
    const i = S.jobs.findIndex((j) => j.id === id), nx = (S.jobs[i + 1] || S.jobs[0]).id, show = (to, o) => { refresh(); S.job = to; stay({ scroll: 0, ...o }); };
    S.late.delete(id); S.late.add(id); show(nx, { focus: true, hero: `job-${nx}` }); toast(say, () => { S.late.delete(id); if (undone) undone(); show(id); });
  }

  const ACT = {
    go: (id) => go(id, { focus: !tray.contains(document.activeElement) }), lights,
    player: (id) => { S.player = id; go('player', { hero: `p-${id}`, focus: true }); },
    back: () => go(S.back || 'home', { hero: `p-${S.player}`, scroll: S.scroll[S.back] || 0, focus: true }),
    league: (id, b) => { S.league = id; S.sel = null; if (ledge.contains(b)) { const was = $('[aria-pressed="true"]', ledge); stay({ scroll: 0, fresh: false }); UI.slide(ledge, was, b); } else go('lineup', { focus: true }); },
    team: (id) => { S.league = id; go('team', { focus: true }); },
    job: (id) => { S.job = id; go('next', { hero: `job-${id}`, focus: true }); },
    later: (id) => pass(id, 'Put to the end of the list.'),
    take: (id, b) => take(S.all.filter((j) => j.id === (b.dataset.job || id)), S.view === 'next' ? 1 : +b.dataset.n || undefined),
    takeall: () => take(S.jobs.filter((j) => j.kind === 'lineup')),
    takefor: (id) => { const has = (j) => j.p.swaps.findIndex((s) => s.start === id || s.sit === id) + 1, js = S.jobs.filter((j) => j.kind === 'lineup' && has(j)); take(js, Math.max(...js.map(has))); },
    entered: (id) => { S.todo[id].done = !S.todo[id].done; stay({ draw: false }); }, allin: () => { for (const t of S.todo) t.done = true; stay({ scroll: 0 }); },
    sleeper: () => toast('In the real app this opens your lineup in Sleeper.'),
    bell: (id) => { const say = `Reminder set for ${X.at(S.jobs.find((j) => j.id === id).x.news)}.`, off = () => S.bell.delete(id); S.bell.add(id); if (S.jobs.length > 1) pass(id, say, off); else { stay(); toast(say, () => { off(); stay(); }); } },
    spot: (id) => { S.sel = S.sel === id ? null : id; stay({ draw: false }); }, put,
    lens: (id) => { S.lens = id; stay({ draw: false }); },
    offer: (id) => retrade((t) => { t.give = [...M.OFFERS.find((o) => o.id === id).give]; t.get = []; }),
    pickon: (id, b) => retrade((t) => { t[b.dataset.side] = [...t[b.dataset.side], id]; }),
    pickoff: (id) => retrade((t) => { t.give = t.give.filter((x) => x !== id); t.get = t.get.filter((x) => x !== id); }),
    copy: async () => { try { await navigator.clipboard.writeText(X.note(S)); toast(`Copied. Paste it to ${M.T.partner.manager} in Sleeper.`); } catch { const n = $('#note'); n.closest('details').open = true; getSelection().selectAllChildren(n); n.scrollIntoView({ block: 'center' }); toast('Select and copy the message below.'); } },
    scene: (id) => { S.scene = id; S.late.clear(); S.job = null; S.todo = []; if (id === 'draftnight') S.draft = fresh(); M.scratch(id === 'scratch' ? HURT : null); S.lineups = Object.fromEntries(L.map((l) => [l.id, M.startLineup(l)])); refresh(); rescale(); stay({ scroll: 0 }); },
    pro: (id) => { S.draft.sel = id; redraft(null, false); },
    draftpick: (id) => { S.draft.playing = true; pick(id); },
    play: () => { S.draft.playing = !S.draft.playing; redraft(null, false); run(); },
    skip: () => { const d = S.draft, to = M.nextMine(d.made), before = UI.snapshot(board); d.playing = false; while (d.made < (to === undefined ? D.order.length : to)) make(M.scripted(d.made, d.taken)); redraft(before, true); rail(); run(); },
    again: () => { S.draft = fresh(); stay({ scroll: 0 }); rail(false); run(); },
    undo: () => { const u = undo; toastBox.replaceChildren(); undo = null; if (u) u(); }, hush: () => toastBox.replaceChildren(),
  };
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled && ACT[b.dataset.act]) ACT[b.dataset.act](b.dataset.id, b); });
  document.addEventListener('input', (e) => { if (e.target.id === 'weight') { S.trade.w = e.target.value / 100; weigh(); } });
  document.addEventListener('visibilitychange', run);
  UI.night.addEventListener('change', () => { for (const b of $$('.lamp')) b.textContent = UI.dark() ? 'Lights up' : 'Lights down'; });
  let wide = innerWidth; addEventListener('resize', () => { if (!innerWidth || innerWidth === wide) return; wide = innerWidth; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { size(); barH = 0; measure(); marks(false); }); });

  // Every screen is laid out once out of sight while nothing else happens. A letter shape is slow the first time and free after that.
  const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 1500 }) : (f) => setTimeout(f, 80);
  const warm = ([v, ...rest]) => v && idle(() => { const b = board.cloneNode(false); b.dataset.view = v; b.inert = true; b.style.cssText += ';position:absolute;inset:0 0 auto;visibility:hidden;contain:strict'; b.innerHTML = X[v](S); board.after(b); void b.firstElementChild.offsetHeight; b.remove(); warm(rest); });

  try { const t = localStorage.getItem(KEEP); if (t && (t === 'dark') !== UI.night.matches) root.dataset.theme = t; } catch { /* no storage */ }
  refresh(); rescale(); window.__go = (view) => go(view); go('home'); size();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { marks(false); warm(['next', 'lineup', 'team', 'draft', 'trade', 'player']); });
})();
