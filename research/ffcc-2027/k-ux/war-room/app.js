// War Room, state and events.
(function () {
  const { $, $$, calm, desk } = UI, { L, D, T, P, short, name, last } = M;
  const root = document.documentElement, board = $('#board'), bars = $('#bars'), tray = $('#tray'), ledge = $('#ledge'), toastBox = $('#toast'), side = matchMedia('(orientation: landscape) and (max-height: 500px) and (max-width: 999px)');
  const KEEP = 'war-room-lights', SAVE = 'war-room', VIEWS = ['home', 'next', 'lineup', 'team', 'trade', 'draft', 'player'];
  const fresh = () => { const log = {}; for (let i = 0; i < 8; i++) log[i] = D.script[i]; return { made: 8, log, taken: new Set(Object.values(log)), got: [], sel: null, asked: null, playing: false, t: 84 }; };
  const asIs = () => ({ base: Object.fromEntries(L.map((l) => [l.id, M.sleeper(l)])), lines: Object.fromEntries(L.map((l) => [l.id, M.sleeper(l)])), done: new Set() });

  // ---------- what survives a reload ----------
  // The list for Sleeper, your limit per league and how many seasons you count. Without storage (private mode) they last for this visit.
  const kept = (() => { try { return JSON.parse(localStorage.getItem(SAVE)) || {}; } catch { return {}; } })(), list = M.unpack(kept.list);
  const S = { view: null, back: null, scene: list ? list.scene : 'sunday', league: M.byId['syn-d2'] ? 'syn-d2' : L[0].id, player: 'p001', ...asIs(), ...(list && { base: list.base, lines: list.lines, done: list.done }), jobs: [], all: [], job: null, late: new Set(), sel: null, lens: 'tiers', noted: new Set(), step: 'target', limits: kept.limits || {}, seasons: kept.seasons || 3, draft: fresh(), scale: null, scroll: {} };
  function save() { try { localStorage.setItem(SAVE, JSON.stringify({ list: M.todo(S).length ? M.pack(S) : null, limits: S.limits, seasons: S.seasons })); S.kept = true; } catch { S.kept = false; /* the list says so */ } }

  // ---------- what needs doing ----------
  function refresh() {
    S.all = M.jobs('sunday', S.lines); S.jobs = (S.scene === 'draftnight' ? M.jobs('draftnight') : S.all).filter((j) => j.kind !== 'draft' || !X.advice(S.draft).done);
    S.jobs = [...S.jobs.filter((j) => !S.late.has(j.id)), ...S.jobs.filter((j) => S.late.has(j.id))]; if (!S.jobs.some((j) => j.id === S.job)) S.job = null;
    const v = X.span(S); if (!S.scale || v.hi > S.scale.hi || v.lo < S.scale.lo) S.scale = v; // the lines on the wall stay where they are while tags move
  }

  // ---------- frame ----------
  const TABS = [['home', 'Home'], ['next', 'Next'], ['lineup', 'Lineup'], ['team', 'Team'], ['trade', 'Trade'], ['draft', 'Draft']];
  tray.innerHTML = TABS.map(([id, t]) => `<button type="button" data-act="go" data-id="${id}">${t}${id === 'next' || id === 'home' ? '<sup></sup>' : ''}</button>`).join('');
  ledge.style.setProperty('--n', L.length); ledge.innerHTML = L.map((l) => `<button type="button" data-act="league" data-id="${l.id}"><span>${short(l)}</span><small></small></button>`).join('');
  function frame() {
    const rows = M.todo(S).filter((m) => !m.done);
    for (const [id, t, n, say] of [['home', 'Home', rows.length, 'to enter in Sleeper'], ['next', 'Next', S.jobs.filter((j) => j.when === 'now').length, 'to decide']]) { const b = $(`[data-id="${id}"]`, tray); $('sup', b).textContent = n || ''; if (n) b.setAttribute('aria-label', `${t}, ${n} ${say}`); else b.removeAttribute('aria-label'); }
    const was = $('[aria-current]', tray), to = $(`[data-id="${S.view}"]`, tray);
    if (was !== to) { if (was) was.removeAttribute('aria-current'); if (to) to.setAttribute('aria-current', 'page'); if (to && wide < 300) to.scrollIntoView({ block: 'nearest', inline: 'center' }); else UI.slide(tray, was, to); }
    const show = S.view === 'lineup' || S.view === 'team'; ledge.hidden = !show;
    if (show) for (const b of $$('button', ledge)) { const l = M.byId[b.dataset.id], n = M.plan(l, S.lines[l.id]).swaps.length, e = rows.filter((m) => m.l === l).length; b.setAttribute('aria-pressed', b.dataset.id === S.league); $('small', b).textContent = S.view === 'team' ? l.record : n ? `${n} swap${n > 1 ? 's' : ''}` : e ? `${e} to enter` : 'Set'; }
  }
  const named = () => { $('#lamp-desk').textContent = UI.dark() ? 'Lights up' : 'Lights down'; document.title = `${S.view === 'player' ? last(S.player) : (TABS.find((t) => t[0] === S.view) || [, 'War Room'])[1]}, War Room`; };
  // Room for the fixed bars and a note above them. Set on the few elements that need it: a changed variable on the root would restyle the whole page.
  let wide = innerWidth, barH = -1; const tall = () => { const d = desk.matches ? null : $('.dock', board); return d ? d.offsetHeight : 0; };
  function measure(h = tall()) {
    const b = desk.matches || side.matches ? 0 : ledge.hidden ? 53 : 106;
    if (barH !== b + h) { barH = b + h; board.style.paddingBottom = desk.matches ? '' : `calc(${b + h + 84}px + env(safe-area-inset-bottom))`; toastBox.style.setProperty('--up', `${b + h}px`); }
  }
  // Width of the main column: the one number all magnet widths follow from. Phones have it in the stylesheet.
  const size = () => { const m = $('.main, .scr > section', board); if (m && desk.matches) board.style.setProperty('--col', `${m.clientWidth || board.clientWidth - 28}px`); else board.style.removeProperty('--col'); };
  const marks = (draw) => { for (const s of $$('.stage', board)) UI.pencil(s, { draw }); };
  let raf = 0;
  // Puts the current screen on the board. `before` holds where every magnet was, so each one can travel to its new place.
  function paint(before, { hero = null, scroll = null, focus = false, draw = true, fresh = true } = {}) {
    const a = document.activeElement, mark = a && board.contains(a) && a.dataset.act ? `[data-act="${a.dataset.act}"][data-id="${a.dataset.id || ''}"]` : null;
    board.dataset.view = S.view; board.innerHTML = X[S.view](S); frame(); const h = tall(); // one layout: everything is read before anything is written
    if (scroll) measure(h); if (scroll !== null) window.scrollTo(0, scroll);
    if (before) UI.glide(board, before, { hero, fresh }); if (!scroll) measure(h);
    if (focus || mark) { const same = !focus && mark && $(mark, board); (same && (!same.checkVisibility || same.checkVisibility()) ? same : $('h1', board)).focus({ preventScroll: true }); }
    cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { marks(draw); named(); });
  }
  const here = () => { const v = location.hash.slice(1); return VIEWS.includes(v) ? v : null; };
  function go(view, { hero = null, scroll = 0, focus = false, silent = false } = {}) {
    if (!VIEWS.includes(view)) return; const before = S.view && UI.snapshot(board);
    if (S.view) S.scroll[S.view] = window.scrollY; if (view === 'player' && S.view !== 'player') S.back = S.view;
    if (S.view !== view) { toastBox.replaceChildren(); undo = null; } // a note about one screen does not follow you to the next
    if (!silent && here() !== view) try { history.pushState(null, '', `#${view}`); } catch { /* a sandboxed frame has no address of its own */ }
    S.view = view; if (view !== 'lineup') S.sel = null; if (view !== 'draft') { S.draft.playing = false; if (S.scene === 'draftnight') refresh(); } if (view === 'next' && !S.job && S.jobs[0]) S.job = S.jobs[0].id;
    paint(before, { hero, scroll, focus }); if (view === 'draft') { rail(false); run(); }
  }
  const stay = (o) => paint(UI.snapshot(board), o);

  // ---------- toast and clipboard ----------
  let undo = null, gone = 0;
  function toast(text, back) {
    clearTimeout(gone); undo = back || null; toastBox.innerHTML = `<span>${text}</span>${back ? '<button type="button" data-act="undo">Undo</button>' : '<button type="button" data-act="hush">OK</button>'}`;
    const wait = () => { gone = setTimeout(() => { if (toastBox.matches(':hover, :focus-within')) wait(); else toastBox.replaceChildren(); }, 7000); }; wait();
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* an older way, for pages without the clipboard */ }
    const a = document.activeElement, t = document.createElement('textarea'); t.value = text; t.readOnly = true; t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px'; document.body.append(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* blocked */ } t.remove(); if (a) a.focus({ preventScroll: true }); return ok;
  }

  // ---------- lineups: decided here, done in Sleeper ----------
  // Takes new line-ups as decided. What was ticked before counts as entered; what differs from Sleeper goes on the list.
  function decide(news) {
    const was = { base: S.base, lines: S.lines, done: S.done }, done = new Set(S.done); S.base = { ...was.base }; S.lines = { ...was.lines };
    for (const [l, line] of news) { S.base[l.id] = M.real(was, l); S.lines[l.id] = line; for (const key of done) if (key.startsWith(`${l.id}.`)) done.delete(key); }
    S.done = done; refresh(); save(); return () => { Object.assign(S, was); refresh(); save(); };
  }
  function take(news, { say = '' } = {}) {
    if (!news.length || news.some(([, line]) => !line)) return; const next = S.view === 'next', job = S.job, home = S.view === 'home', back = decide(news);
    if (next) S.job = S.jobs[0] ? S.jobs[0].id : null; S.sel = null; paint(UI.snapshot(board), { scroll: next || home ? 0 : null, focus: next || home });
    if (home) return toastBox.replaceChildren(); // the list stands right there, with its own way back
    const n = open(M.todo(S)).length; toast(say || `Decided. ${n} to enter in Sleeper.`, () => { back(); if (next) S.job = job; stay({ scroll: next ? 0 : null }); });
  }
  const jobOf = (id) => S.jobs.find((j) => j.id === id), only = (j, pairs) => [j.l, M.swapIn(j.l, j.p.from, pairs)];
  function put(id) { const l = M.byId[S.league], out = S.sel; if (out) take([[l, M.swapIn(l, S.lines[l.id], [{ start: id, sit: out }])]], { say: `${name(l, id)} for ${name(l, out)}. Enter it in Sleeper too.` }); }

  // ---------- trade ----------
  // Edited in place, so the slider under your finger stays the same slider.
  function judge() {
    const v = X.verdict(S), b = $('.dock [data-act="copy"]', board), r = $('#limit'), lim = S.limits[T.league] ?? T.verdict.limit; $('#verdict [data-rule-under]').textContent = v; $('#because').textContent = X.because(S); $('#limit-now').textContent = lim; UI.morph($('#zones'), X.zones(S));
    r.style.setProperty('--at', `${r.value}%`); r.setAttribute('aria-valuetext', `${lim}: ${v}`); b.textContent = v === 'Leave it' ? 'Copy the offer anyway' : 'Copy the offer'; b.classList.toggle('quiet', v !== 'Offer it'); UI.pencil($('.scr > header', board), { draw: false });
  }
  function step(id) {
    const before = UI.snapshot(board); S.step = id; $('#sides').innerHTML = X.sides(S); UI.morph($('#steps'), X.steps(S)); $('#says').textContent = X.says(S); $('#gauges').innerHTML = X.gauges(S.step); $('#listen').innerHTML = X.listen(S); $('#flips').textContent = $('#flips').textContent.replace(/^.*?(?= Kept)/, X.flips(S)); $('#note').textContent = X.note(S);
    judge(); UI.glide(board, before, {}); UI.pencil($('#sides'), { draw: false });
  }

  // ---------- draft ----------
  let tick = 0, pace = 0;
  function rail(smooth = true) { const r = $('#rail'), c = $('.chip.now', r || document); if (r && c) r.scrollTo({ left: c.offsetLeft - r.offsetLeft - (desk.matches ? 200 : 96), behavior: smooth && !calm.matches ? 'smooth' : 'instant' }); }
  function run() {
    clearInterval(tick); clearTimeout(pace); if (S.view !== 'draft' || document.hidden) return; const d = S.draft, up = D.order[d.made] && D.order[d.made].team === M.ME;
    if (up) { tick = setInterval(() => { if (S.view !== 'draft') return clearInterval(tick); d.t = Math.max(0, d.t - 1); const c = $('#count'); if (c) c.textContent = UI.mmss(d.t); }, 1000); } else if (d.playing && D.order[d.made]) pace = setTimeout(() => next(), calm.matches ? 1600 : 1050);
  }
  function make(id) { const d = S.draft, i = d.made; d.log[i] = id; d.taken.add(id); if (D.order[i].team === M.ME) d.got.push(id); d.made++; d.sel = d.asked = null; d.t = D.clockSeconds; return i; }
  // The draft board changes every second while others pick, so it is edited in place: a finger on a button keeps its button.
  function redraft(before, draw) {
    const t = document.createElement('template'); t.innerHTML = X.draft(S); for (const q of ['.scr > header', '.scr > .dock', '#rail', '.scr > .heads', 'aside .group']) { const a = $(q, board), b = $(q, t.content); if (a && b) { a.className = b.className; UI.morph(a, b.innerHTML); } }
    $('.scr > section', board).replaceWith($('.scr > section', t.content)); measure(); if (before) UI.glide(board, before); marks(draw);
  }
  function show(i, id, from, node) { const before = UI.snapshot(board); before.delete(`d-${id}`); redraft(before, S.draft.made === M.nextMine(S.draft.made)); const chip = $(`#chip-${i}`); if (from && node && chip && from.bottom > 0 && from.top < innerHeight) UI.fly(node, from, chip); rail(); run(); }
  function next() { if (S.view === 'draft' && S.draft.playing) pick(M.scripted(S.draft.made, S.draft.taken)); }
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
  const open = (rows) => rows.filter((m) => !m.done);

  const ACT = {
    go: (id) => go(id, { focus: !tray.contains(document.activeElement) }), lights,
    player: (id) => { S.player = id; go('player', { hero: `p-${id}`, focus: true }); },
    back: () => go(S.back || 'home', { hero: `p-${S.player}`, scroll: S.scroll[S.back] || 0, focus: true }),
    league: (id, b) => { S.league = id; S.sel = null; if (ledge.contains(b)) { const was = $('[aria-pressed="true"]', ledge); stay({ scroll: 0, fresh: false }); UI.slide(ledge, was, b); } else go('lineup', { focus: true }); },
    team: (id) => { S.league = id; go('team', { focus: true }); },
    job: (id) => { S.job = id; go('next', { hero: `job-${id}`, focus: true }); },
    later: (id) => pass(id, 'Put to the end of the list.'),
    note: (id) => { const say = `Noted for ${X.at(jobOf(id).news)}. This sample cannot send you a message.`, off = () => S.noted.delete(id); S.noted.add(id); if (S.jobs.length > 1) pass(id, say, off); else { stay(); toast(say, () => { off(); stay(); }); } },
    call: (id) => { const [l, sit] = id.split('.'); S.league = l; S.sel = sit; go('lineup', { focus: true }); const e = $('.spot.lit', board); if (e) e.scrollIntoView({ block: 'center' }); },
    // decisions
    take: (id) => { const j = jobOf(id); take([only(j, [j.p.swaps[0]])]); },
    takeall: () => take(S.jobs.filter((j) => j.kind === 'lineup').map((j) => [j.l, j.p.to])),
    takeline: (id) => { const l = M.byId[id]; take([[l, M.plan(l, S.lines[id]).to]]); },
    takefor: (id) => take(S.jobs.filter((j) => j.kind === 'lineup').map((j) => [j, j.p.swaps.filter((s) => s.start === id || s.sit === id)]).filter(([, a]) => a.length).map(([j, a]) => only(j, a))),
    replace: (id) => take(jobOf(id).at.map((x) => [x.l, x.line])),
    replacein: (id) => { const x = S.all.find((j) => j.kind === 'out').at.find((a) => a.l.id === id); take([[x.l, x.line]]); },
    spot: (id) => { S.sel = S.sel === id ? null : id; stay({ draw: false }); }, put,
    // the way to Sleeper
    entered: (id) => { const done = new Set(S.done); if (!done.delete(id)) done.add(id); S.done = done; save(); refresh(); stay({ draw: false }); if (!open(M.todo(S)).length) toast('All ticked. We count them as entered.', () => { done.delete(id); S.done = done; save(); refresh(); stay({ draw: false }); }); },
    // Drops what is not ticked. What is ticked stands in Sleeper and stays.
    takeback: () => { const was = { base: S.base, lines: S.lines, done: S.done }, real = Object.fromEntries(L.map((l) => [l.id, M.real(S, l)])); Object.assign(S, { base: real, lines: { ...real }, done: new Set() }); refresh(); save(); paint(UI.snapshot(board), { scroll: 0, focus: true }); toast('Taken back.', () => { Object.assign(S, was); refresh(); save(); stay({ scroll: 0 }); }); },
    copylist: async () => toast((await copy(M.listText(open(M.todo(S))))) ? 'Copied. Set it in Sleeper, then tick it here.' : 'Copying is blocked here. The list stays on this page.'),
    copy: async () => { if (await copy(X.note(S))) toast(`Copied. Send it to ${T.partner.manager} in Sleeper and make the offer there.`); else { const n = $('#note'); n.closest('details').open = true; getSelection().selectAllChildren(n); n.scrollIntoView({ block: 'center' }); toast('Copying is blocked here. Take the message below.'); } },
    copypick: async (id) => { const ok = await copy(M.pros[id].name); S.draft.asked = id; redraft(null, false); window.scrollTo(0, 0); if (ok) $('#news').textContent = `${M.pros[id].name} is copied. Pick him in Sleeper.`; else toast(`Copying is blocked here. Search for ${M.pros[id].name} in Sleeper.`); },
    landed: (id) => { toastBox.replaceChildren(); undo = null; S.draft.playing = true; pick(id); },
    // looking around
    lens: (id) => { S.lens = id; stay({ draw: false }); }, step,
    seasons: (id) => { S.seasons = +id; save(); stay({ draw: false }); },
    scene: (id) => { S.scene = id; S.late.clear(); S.noted.clear(); S.job = S.scale = null; if (id === 'draftnight') S.draft = fresh(); M.scratch(id === 'scratch'); Object.assign(S, asIs()); refresh(); save(); stay({ scroll: 0 }); },
    pro: (id) => { S.draft.sel = id; S.draft.asked = null; redraft(null, false); },
    play: () => { S.draft.playing = !S.draft.playing; redraft(null, false); run(); },
    skip: () => { const d = S.draft, to = M.nextMine(d.made), before = UI.snapshot(board); d.playing = false; while (d.made < (to === undefined ? D.order.length : to)) make(M.scripted(d.made, d.taken)); redraft(before, true); rail(); run(); },
    again: () => { S.draft = fresh(); stay({ scroll: 0 }); rail(false); run(); },
    undo: () => { const u = undo; toastBox.replaceChildren(); undo = null; if (u) u(); }, hush: () => toastBox.replaceChildren(),
  };
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled && ACT[b.dataset.act]) ACT[b.dataset.act](b.dataset.id, b); });
  document.addEventListener('input', (e) => { if (e.target.id === 'limit') { S.limits = { ...S.limits, [T.league]: X.limitAt(+e.target.value) }; judge(); } });
  document.addEventListener('change', (e) => { if (e.target.id === 'limit') save(); });
  document.addEventListener('visibilitychange', run);
  const visit = () => { const v = here() || 'home'; if (v !== S.view) go(v, { silent: true, scroll: S.scroll[v] || 0 }); }; addEventListener('popstate', visit); addEventListener('hashchange', () => { if (here()) visit(); });
  UI.night.addEventListener('change', () => { for (const b of $$('.lamp')) b.textContent = UI.dark() ? 'Lights up' : 'Lights down'; });
  addEventListener('resize', () => { if (!innerWidth || innerWidth === wide) return; wide = innerWidth; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { size(); barH = -1; measure(); marks(false); }); });

  // Every screen is laid out once out of sight while nothing else happens. A letter shape is slow the first time and free after that.
  const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 1500 }) : (f) => setTimeout(f, 80);
  const warm = ([v, ...rest]) => v && idle(() => { const b = board.cloneNode(false); b.removeAttribute('id'); b.dataset.view = v; b.className = 'warm'; b.inert = true; b.innerHTML = X[v](S); board.after(b); void b.firstElementChild.offsetHeight; b.remove(); warm(rest); });

  try { const t = localStorage.getItem(KEEP); if (t && (t === 'dark') !== UI.night.matches) root.dataset.theme = t; } catch { /* no storage */ }
  M.scratch(S.scene === 'scratch'); refresh(); window.__go = (view) => go(view); go(here() || 'home', { silent: true }); size();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { marks(false); warm(VIEWS.filter((v) => v !== S.view)); });
})();
