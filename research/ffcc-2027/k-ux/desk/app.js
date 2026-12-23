// The Desk: state, painting, and the movement of the dots. Nothing here computes a football number.
(function () {
  const C = window.Calc, V = window.Views, { D, LG } = C, $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const DEST = [['home', 'Home'], ['next', 'Next'], ['lineup', 'Lineup'], ['team', 'Team'], ['trade', 'Trade'], ['draft', 'Draft'], ['player', 'Player']], NEWS = 'p053';
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), night = matchMedia('(prefers-color-scheme: dark)'), html = document.documentElement;

  /* ---------- state ---------- */
  const S = { screen: 'home', lg: 'syn-d2', tm: 'syn-d1', who: 'p008', man: null, pl: 2, on: new Set(), aside: new Set(), order: [], flexed: new Set(), news: null, covered: null, plan: {}, tr: { w: 0.5, side: 'you', picks: new Set(['2028-2']) }, dr: null, w: 350, wide: false };
  function build() { // lineups follow from the accepted changes, so any of them can be taken back in any order
    for (const l of LG) { let ids = C.current(l); for (const c of C.worth) if (c.league === l.id && S.on.has(c.key) && ids.includes(c.sit)) ids = C.swap(ids, c.sit, c.start); S.plan[l.id] = ids; }
    if (S.covered) for (const h of S.covered = C.holes(S.plan)) S.plan[h.l.id] = h.ids;
    for (const id of S.flexed) S.plan[id] = C.flexMoves(C.byId[id], S.plan[id]).ids;
  }
  S.holes = () => C.holes(S.plan).filter((h) => h.man);
  S.todo = (l) => C.worth.filter((c) => (!l || c.league === l.id) && !S.on.has(c.key) && S.plan[c.league].includes(c.sit) && !S.plan[c.league].includes(c.start));
  S.best = (l) => S.todo(l).reduce((ids, c) => (ids.includes(c.sit) ? C.swap(ids, c.sit, c.start) : ids), S.plan[l.id]);
  const groups = () => C.grouped(S.todo()).sort((a, b) => S.order.indexOf(b[0].start) - S.order.indexOf(a[0].start));
  S.queue = () => groups().filter((g) => !S.aside.has(g[0].start)); S.skipped = () => groups().filter((g) => S.aside.has(g[0].start));

  /* ---------- the draft room ---------- */
  const mineAll = D.draft.order.filter((o) => o.team === C.ME).map((o) => o.pick), teamAt = Object.fromEntries(D.draft.order.map((o) => [o.pick, o.team])), FIRST = mineAll[0]; let timer = 0;
  function redraft() { clearTimeout(timer); const gone = D.draft.script.slice(0, FIRST - 1); S.dr = { c: FIRST, taken: new Set(gone), at: FIRST - 1, log: gone.map((id, i) => ({ pick: i + 1, team: teamAt[i + 1], p: C.PR[id] })).slice(-2), sel: null, run: false, needs: { ...D.draft.needs }, end: 0 }; }
  S.board = () => { const d = S.dr, key = `${d.c}|${d.taken.size}`; if (d.key !== key) { d.key = key; d.seen = board(d); } return d.seen; };
  const board = (d) => { const c = d.c, on = mineAll.includes(c), n = mineAll.find((x) => x > c) || null; if (c > mineAll[mineAll.length - 1]) return { over: true }; const left = D.draft.prospects.filter((p) => !d.taken.has(p.id)); return { left, c, n, on, needs: d.needs, mine: mineAll, choice: on ? C.choose(left, c, n, d.needs) : [] }; };
  S.clock = () => { const t = S.dr.end ? Math.max(0, Math.ceil((S.dr.end - Date.now()) / 1000)) : D.draft.clockSeconds; return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  function onePick() { const d = S.dr; let id; while (d.at < D.draft.script.length && d.taken.has(id = D.draft.script[d.at])) d.at++; id = D.draft.script[d.at++] ?? D.draft.prospects.find((p) => !d.taken.has(p.id)).id; d.taken.add(id); d.log.push({ pick: d.c, team: teamAt[d.c], p: C.PR[id] }); d.c++; if (mineAll.includes(d.c)) { d.run = false; d.sel = null; d.end = Date.now() + 1000 * D.draft.clockSeconds; } }
  function tick() { clearTimeout(timer); if (S.screen !== 'draft' || !S.dr.run) return; timer = setTimeout(() => { if (!S.dr.run || S.screen !== 'draft') return; move(() => { onePick(); paint(); }); tick(); }, 1500); }
  setInterval(() => { const el = S.screen === 'draft' && $('.clock b'); if (el) { if (!S.dr.end) S.dr.end = Date.now() + 1000 * D.draft.clockSeconds; el.textContent = S.clock(); } }, 1000);

  /* ---------- frame ---------- */
  const icon = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="M12 3.8a8.2 8.2 0 0 1 0 16.4z"/></svg>';
  $('#app').innerHTML = `<aside class="rail"><p class="mast"><b>The Desk</b><span>Five teams, one book</span></p><nav aria-label="Contents">${DEST.map(([k, n]) => `<button data-go="${k}"><b>${n}</b><span data-line="${k}"></span></button>`).join('')}</nav></aside>
    <main class="page" id="page"><header class="top"><p id="ctx"></p><button class="sun" data-do="theme">${icon}</button></header><div id="lead"></div><h1 class="say" id="say" tabindex="-1"></h1><p class="lede" id="lede"></p><div id="ex"></div><div id="ctl"></div><div class="act" id="act"></div><div id="more"></div></main>
    <aside class="margin" id="margin" aria-label="Notes"></aside><nav class="index" aria-label="Screens">${DEST.map(([k, n]) => `<button data-go="${k}">${n}</button>`).join('')}</nav><div class="peek" hidden aria-hidden="true"><b></b><span></span></div><p class="toast" role="status"></p>`;
  const PARTS = ['ctx', 'lead', 'say', 'lede', 'ex', 'ctl', 'act', 'more', 'margin'], box = Object.fromEntries(PARTS.map((k) => [k, document.getElementById(k)])), had = {}, stage = $('#app');
  // What is on screen first, the notes one frame later
  const FIRST_PARTS = PARTS.slice(0, 7), REST = PARTS.slice(7); let last = null;
  function paint(only, v = V[S.screen](S)) {
    last = v;
    for (const k of only || PARTS) { const t = v[k] || ''; if (had[k] === t) continue; had[k] = t; if (k === 'say' || k === 'lede' || k === 'ctx') box[k].innerHTML = t; else box[k].innerHTML = t; }
    html.dataset.screen = S.screen;
    if (!only || only === FIRST_PARTS) { const lines = S.wide ? V.lines(S) : null; for (const b of $$('[data-go]', stage)) if (b.closest('nav')) (b.dataset.go === S.screen ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); if (lines) for (const e of $$('[data-line]')) e.textContent = lines[e.dataset.line]; }
  }
  function measure() { S.wide = innerWidth >= 1000; S.w = Math.round(box.ex.getBoundingClientRect().width) || Math.min(innerWidth - 40, 720); }

  // what the thumb touched answers at once, the notes below follow when it rests
  let settle = 0; const rest = (v) => { clearTimeout(settle); settle = setTimeout(() => { if (last === v) paint(REST, v); }, 140); };
  const swift = () => { const v = V[S.screen](S); move(() => paint(FIRST_PARTS, v)); rest(v); };
  function slid() { const v = V.trade(S), r = $('.row.sum'); if (!r) return swift(); move(() => { paint(['say', 'lede', 'act'], v); r.outerHTML = v.sum; had.ex = v.ex; }, 'k', 240, true, $('.field.trade')); rest(v); } // only the weighed row moves with the thumb

  /* ---------- movement: marks keep their identity, inside a screen and between two screens ---------- */
  const grab = (attr, root) => { const m = new Map(); for (const e of $$(`[data-${attr}]`, root)) { const r = e.getBoundingClientRect(); if (r.bottom > -60 && r.top < innerHeight + 60) m.set(e.dataset[attr], r); } return m; };
  let landing = 0;
  function play(from, attr, ms, root) { stage.classList.add('fly'); clearTimeout(landing); landing = setTimeout(() => stage.classList.remove('fly'), ms + 160); // a dot in flight must not widen the page
    const els = $$(`[data-${attr}]`, root), to = els.map((e) => e.getBoundingClientRect());
    els.forEach((e, i) => { const a = from.get(e.dataset[attr]), b = to[i]; if (!a || !b.width || b.top > innerHeight + 200) return; const dx = a.left + a.width / 2 - b.left - b.width / 2, dy = a.top + a.height / 2 - b.top - b.height / 2, k = e.tagName === 'I' ? a.width / b.width : 1;
      if (Math.abs(dx) + Math.abs(dy) < 0.6 && Math.abs(k - 1) < 0.03) return; e.animate([{ transform: `translate(${dx}px,${dy}px) scale(${k})` }, { transform: 'none' }], { duration: ms, delay: attr === 'c' ? (i % 20) * 5 : 0, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }); });
  }
  function move(change, attr = 'k', ms = 420, now = false, root = stage) { if (calm.matches) return change(); const from = grab(attr, root); change(); now ? play(from, attr, ms, root) : requestAnimationFrame(() => play(from, attr, ms, root)); } // the frame after the change starts from the old places
  const say = (t) => { const e = $('.toast'); e.textContent = t; e.classList.add('up'); clearTimeout(say.t); say.t = setTimeout(() => e.classList.remove('up'), 2600); };

  function go(name, focus) {
    if (!V[name]) name = 'home'; if (S.dr.run && name !== 'draft') S.dr.run = false;
    if (name === S.screen && !focus) { paint(); scrollTo(0, 0); return; }
    move(() => { S.screen = name; scrollTo(0, 0); paint(FIRST_PARTS); const v = last; requestAnimationFrame(() => setTimeout(() => { if (S.screen === name && last === v) paint(REST, v); })); }, 'c', 440);
    if (focus) box.say.focus({ preventScroll: true });
  }
  window.__go = (name) => go(name);

  /* ---------- what a tap does ---------- */
  const DO = {
    theme() { const sys = night.matches ? 'dark' : 'light', to = (html.dataset.theme || sys) === 'dark' ? 'light' : 'dark', own = to !== sys; // back to the phone's own setting means follow the phone again
      if (own) html.dataset.theme = to; else delete html.dataset.theme; try { own ? localStorage.setItem('desk-theme', to) : localStorage.removeItem('desk-theme'); } catch {} theme(); },
    open(id) { S.lg = id; go('lineup', true); }, 'open-team'(id) { S.tm = id; S.man = null; go('team', true); }, lg(id) { S.lg = id; move(() => paint(), 'c', 380); }, tm(id) { S.tm = id; S.man = null; move(() => paint(), 'c', 380); }, who(id) { S.who = id; move(() => paint(), 'c', 380); }, pl(i) { S.pl = +i; move(() => paint(['margin'])); },
    news() { S.back = C.ruleOut(NEWS); S.news = NEWS; S.covered = null; build(); if (S.screen !== 'home') S.screen = 'home'; move(() => { scrollTo(0, 0); paint(); }); box.say.focus({ preventScroll: true }); },
    unnews() { S.back(); S.news = null; S.covered = null; build(); move(() => { scrollTo(0, 0); paint(); }); },
    cover() { S.covered = C.holes(S.plan); build(); move(() => paint()); },
    accept() { const g = S.queue()[0]; g.forEach((c) => S.on.add(c.key)); build(); move(() => paint(), 'c'); scrollTo({ top: 0 }); say(S.queue().length ? `Done. ${S.queue().length} left.` : 'All decided.'); },
    skip() { const g = S.queue()[0]; S.aside.add(g[0].start); move(() => paint(), 'c'); scrollTo({ top: 0 }); say('Set aside. You find it below.'); },
    front(id) { S.aside.delete(id); S.order.push(id); if (S.screen === 'next') { move(() => paint(), 'c'); scrollTo({ top: 0 }); } else go('next', true); },
    undo() { S.on.clear(); S.aside.clear(); S.flexed.clear(); S.covered = null; build(); move(() => paint(), 'c'); }, sheet() { go('next', true); },
    toggle(a, b) { const key = `${a}:${b}`; S.on.has(key) ? S.on.delete(key) : S.on.add(key); build(); move(() => paint()); $(`[data-do="toggle:${key}"]`)?.focus({ preventScroll: true }); },
    useall() { C.worth.filter((c) => c.league === S.lg).forEach((c) => S.on.add(c.key)); build(); move(() => paint()); }, flex() { S.flexed.add(S.lg); build(); move(() => paint()); },
    pk(key) { const p = S.tr.picks; p.has(key) ? p.delete(key) : p.add(key); swift(); $(`[data-do="pk:${key}"]`)?.focus({ preventScroll: true }); }, side(x) { S.tr.side = x; swift(); $(`[data-do="side:${x}"]`)?.focus({ preventScroll: true }); },
    w(x) { S.tr.w = x / 100; const r = $('#w'); r.value = x; r.setAttribute('aria-valuetext', V.weighed(S.tr.w)); slid(); },
    sel(id) { S.dr.sel = id; paint(); $(`[data-do="sel:${id}"]`)?.focus({ preventScroll: true }); }, take() { const d = S.dr, b = S.board(), p = b.left.find((x) => x.id === d.sel) || b.choice[0].p; move(() => { d.taken.add(p.id); d.log.push({ pick: d.c, team: C.ME, me: true, p }); d.needs[p.pos] = C.fill[d.needs[p.pos]]; d.c++; d.sel = null; d.run = true; d.end = 0; paint(); }); scrollTo(0, 0); say(`${p.name} is yours.`); tick(); },
    hold() { S.dr.run = !S.dr.run; paint(['act']); tick(); }, jump() { move(() => { do onePick(); while (!mineAll.includes(S.dr.c)); paint(); }); clearTimeout(timer); }, redraft() { redraft(); move(() => paint(), 'c'); },
    copy(what) { const t = V.copy(S, what), ok = () => say('Copied. Paste it in Sleeper.'); (navigator.clipboard?.writeText ? navigator.clipboard.writeText(t) : Promise.reject()).then(ok, () => { const a = Object.assign(document.createElement('textarea'), { value: t }); a.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px'; document.body.append(a); a.select(); let done = false; try { done = document.execCommand('copy'); } catch {} a.remove(); done ? ok() : say(t); }); },
  };
  function theme() { const dark = (html.dataset.theme || (night.matches ? 'dark' : 'light')) === 'dark'; $('.sun').setAttribute('aria-label', dark ? 'Switch to light' : 'Switch to dark'); for (const m of $$('meta[name="theme-color"]')) m.content = html.dataset.theme ? (dark ? '#17291f' : '#e3eedf') : m.media.includes('dark') ? '#17291f' : '#e3eedf'; }
  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go, true);
    const d = e.target.closest('[data-do]'); if (d) { const [a, ...r] = d.dataset.do.split(':'); return DO[a](...r); }
    const lane = e.target.closest('[data-lane]'); if (lane) { let best = null, far = 60; for (const m of $$('.man', lane)) { const r = m.getBoundingClientRect(), x = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); if (x < far) { far = x; best = m.dataset.man; } } if (best) { S.man = best; paint(['ex']); } }
  });
  document.addEventListener('input', (e) => { if (e.target.id !== 'w') return; S.tr.w = e.target.value / 100; e.target.setAttribute('aria-valuetext', V.weighed(S.tr.w)); slid(); });

  /* ---------- thumb index: slide along the bar to read each screen's answer, let go to open it ---------- */
  const nav = $('.index'), peek = $('.peek'); let x0 = null, at = null, deaf = 0;
  nav.addEventListener('click', (e) => { if (performance.now() < deaf) { e.stopPropagation(); e.preventDefault(); } }, true); // the tap that ends a slide is not a second tap
  const under = (x) => { const b = $$('button', nav), r = nav.getBoundingClientRect(); return b[Math.max(0, Math.min(b.length - 1, Math.floor((x - r.left) / r.width * b.length)))]; };
  nav.addEventListener('pointerdown', (e) => { x0 = e.clientX; at = null; });
  nav.addEventListener('pointermove', (e) => { if (x0 === null || (at === null && Math.abs(e.clientX - x0) < 14)) return; if (!at) { peek._l = V.lines(S); nav.setPointerCapture(e.pointerId); } const b = under(e.clientX); if (b === at) return; at = b; peek.hidden = false; peek.children[0].textContent = b.textContent; peek.children[1].textContent = peek._l[b.dataset.go]; const r = b.getBoundingClientRect(); peek.style.left = `${Math.max(116, Math.min(innerWidth - 116, r.left + r.width / 2))}px`; $$('button', nav).forEach((o) => o.classList.toggle('hot', o === b)); });
  const stop = (open) => { if (at && open) { const to = at.dataset.go; deaf = performance.now() + 300; setTimeout(() => go(to, true)); } x0 = at = null; peek.hidden = true; $$('button', nav).forEach((o) => o.classList.remove('hot')); };
  nav.addEventListener('pointerup', () => stop(true)); nav.addEventListener('pointercancel', () => stop(false));

  build(); redraft(); theme(); night.addEventListener('change', theme); S.wide = innerWidth >= 1000; measure(); paint();
  let rs; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => { measure(); paint(); }, 120); }); document.fonts?.ready.then(() => { measure(); paint(); });
  // Warm up out of sight, one screen at a time, so the first visit is as quick as the second (text shaping is the slow part)
  const ghost = Object.assign(document.createElement('div'), { className: 'page ghost', ariaHidden: 'true', inert: true }), cold = DEST.map(([k]) => k);
  (function warm() { const k = cold.shift(); if (!k) return ghost.remove(); const v = V[k](S); ghost.innerHTML = `<h1 class="say">${v.say}</h1>${FIRST_PARTS.filter((p) => p !== 'say').map((p) => `<div class="${p}">${(v[p] || '').replace(/ id="w"/, '')}</div>`).join('')}`; if (!ghost.isConnected) document.body.append(ghost); ghost.offsetHeight; setTimeout(warm, 12); })();
})();
