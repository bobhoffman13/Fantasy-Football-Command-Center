// The Desk: painting, the draft rehearsal, and the movement of the dots. Nothing here computes a football number or claims that Sleeper has changed.
(function () {
  const C = window.Calc, V = window.Views, { D } = C, $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const DEST = [['home', 'Home'], ['next', 'Next'], ['lineup', 'Lineup'], ['team', 'Team'], ['trade', 'Trade'], ['draft', 'Draft'], ['player', 'Player']];
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), night = matchMedia('(prefers-color-scheme: dark)'), html = document.documentElement;
  let store = null; try { store = localStorage; } catch { /* no storage: the list lives until the page closes */ }

  /* ---------- state: decisions and the Sleeper list live in plan.js, the rest is what is on screen ---------- */
  const S = Object.assign(window.Book(store), { screen: 'home', lg: D.draft.league, tm: D.trade.league, who: D.intel[0].id, pl: 0, tr: { key: 'target', side: 'you', limit: C.LIMIT, copied: null }, dr: null, copied: false, note: '', w: 350, wide: false });

  /* ---------- the draft room ---------- */
  const mineAll = D.draft.order.filter((o) => o.team === C.ME).map((o) => o.pick), teamAt = Object.fromEntries(D.draft.order.map((o) => [o.pick, o.team])), FIRST = mineAll[0]; let timer = 0;
  function redraft() { clearTimeout(timer); const gone = D.draft.script.slice(0, FIRST - 1); S.dr = { c: FIRST, taken: new Set(gone), at: FIRST - 1, log: gone.map((id, i) => ({ pick: i + 1, team: teamAt[i + 1], p: C.PR[id] })).slice(-2), sel: null, copied: null, run: false, end: 0 }; }
  S.board = () => { const d = S.dr, key = `${d.c}|${d.taken.size}`; if (d.key !== key) { d.key = key; d.seen = board(d); } return d.seen; };
  const board = (d) => { const c = d.c; if (c > mineAll[mineAll.length - 1]) return { over: true }; return { left: D.draft.prospects.filter((p) => !d.taken.has(p.id)), c, n: mineAll.find((x) => x > c) || null, on: mineAll.includes(c), mine: mineAll }; };
  S.clock = () => { const t = S.dr.end ? Math.max(0, Math.ceil((S.dr.end - Date.now()) / 1000)) : D.draft.clockSeconds; return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  function onePick() { const d = S.dr; let id; while (d.at < D.draft.script.length && d.taken.has(id = D.draft.script[d.at])) d.at++; id = D.draft.script[d.at++] ?? D.draft.prospects.find((p) => !d.taken.has(p.id)).id; d.taken.add(id); d.log.push({ pick: d.c, team: teamAt[d.c], p: C.PR[id] }); d.c++; if (mineAll.includes(d.c)) { d.run = false; d.sel = d.copied = null; d.end = Date.now() + 1000 * D.draft.clockSeconds; } }
  function tick() { clearTimeout(timer); if (S.screen !== 'draft' || !S.dr.run) return; timer = setTimeout(() => { if (!S.dr.run || S.screen !== 'draft') return; move(() => { onePick(); paint(); }); tick(); }, 1500); }
  setInterval(() => { const el = S.screen === 'draft' && $('.clock b'); if (el) { if (!S.dr.end) S.dr.end = Date.now() + 1000 * D.draft.clockSeconds; el.textContent = S.clock(); } }, 1000);

  /* ---------- frame ---------- */
  const icon = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="M12 3.8a8.2 8.2 0 0 1 0 16.4z"/></svg>';
  $('#app').innerHTML = `<aside class="rail"><p class="mast"><b>The Desk</b><span>Five teams, one book</span></p><nav aria-label="Contents">${DEST.map(([k, n]) => `<button data-go="${k}"><b>${n}</b><span data-line="${k}"></span></button>`).join('')}</nav></aside>
    <main class="page" id="page"><header class="top"><p id="ctx"></p><button class="sun" data-do="theme">${icon}</button></header><div id="lead"></div><h1 class="say" id="say" tabindex="-1"></h1><p class="lede" id="lede"></p><div id="ex"></div><div id="ctl"></div><div class="act" id="act"></div><div id="more"></div></main>
    <aside class="margin" id="margin" aria-label="Notes"></aside><nav class="index" aria-label="Screens">${DEST.map(([k, n]) => `<button data-go="${k}">${n}${k === 'next' ? '<i class="bdg" aria-hidden="true"></i><span class="vh" id="bdg"></span>' : ''}</button>`).join('')}</nav><p class="vh" role="status" id="status"></p>`;
  const PARTS = ['ctx', 'lead', 'say', 'lede', 'ex', 'ctl', 'act', 'more', 'margin'], box = Object.fromEntries(PARTS.map((k) => [k, document.getElementById(k)])), had = {}, stage = $('#app');
  // What is on screen first, the notes one frame later
  const FIRST_PARTS = PARTS.slice(0, 7), REST = PARTS.slice(7); let last = null;
  function paint(only, v = V[S.screen](S)) {
    last = v;
    for (const k of only || PARTS) { const t = v[k] || ''; if (had[k] !== t) { had[k] = t; box[k].innerHTML = t; } }
    html.dataset.screen = S.screen;
    if (!only || only === FIRST_PARTS) {
      const lines = S.wide ? V.lines(S) : null, on = S.screen === 'list' ? 'next' : S.screen, n = S.open(); // the bar always shows how many moves Sleeper still lacks
      for (const b of $$('nav [data-go]', stage)) b.dataset.go === on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
      $('.bdg').textContent = n || ''; $('#bdg').textContent = n ? `, ${n} to set in Sleeper` : ''; if (lines) for (const e of $$('[data-line]')) e.textContent = lines[e.dataset.line];
    }
  }
  function measure() { S.wide = innerWidth >= 1000; S.w = Math.round(box.ex.getBoundingClientRect().width) || Math.min(innerWidth - 40, 720); }

  // what the thumb touched answers at once, the notes below follow when it rests
  let settle = 0; const rest = (v) => { clearTimeout(settle); settle = setTimeout(() => { if (last === v) paint(REST, v); }, 140); };
  const swift = () => { const v = V[S.screen](S); move(() => paint(FIRST_PARTS, v)); rest(v); };
  function slid() { const v = V.trade(S), r = $('.row.sum'); if (!r) return swift(); const from = calm.matches ? null : grab('k', r); paint(['say', 'lede', 'act'], v); r.outerHTML = v.sum; had.ex = v.ex; for (const b of $$('.slide [data-do]')) b.setAttribute('aria-pressed', b.dataset.do === `w:${S.tr.limit}`); if (from) play(from, 'k', 240, $('.row.sum'), true); rest(v); } // only the last row moves with the thumb

  /* ---------- movement: marks keep their identity, inside a screen and between two screens ---------- */
  const grab = (attr, root) => { const m = new Map(); for (const e of $$(`[data-${attr}]`, root)) { const r = e.getBoundingClientRect(); if (r.bottom > -60 && r.top < innerHeight + 60) m.set(e.dataset[attr], r); } return m; };
  let landing = 0;
  function play(from, attr, ms, root, flat) { stage.classList.add('fly'); clearTimeout(landing); landing = setTimeout(() => stage.classList.remove('fly'), ms + 160); // a dot in flight must not widen the page
    const els = $$(`[data-${attr}]`, root), to = els.map((e) => e.getBoundingClientRect());
    els.forEach((e, i) => { const a = from.get(e.dataset[attr]), b = to[i]; if (!a || !b.width || b.top > innerHeight + 200) return; const dx = a.left + a.width / 2 - b.left - b.width / 2, dy = flat ? 0 : a.top + a.height / 2 - b.top - b.height / 2, k = e.tagName === 'I' ? a.width / b.width : 1;
      if (Math.abs(dx) + Math.abs(dy) < 0.6 && Math.abs(k - 1) < 0.03) return; e.animate([{ transform: `translate(${dx}px,${dy}px) scale(${k})` }, { transform: 'none' }], { duration: ms, delay: attr === 'c' ? (i % 20) * 5 : 0, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }); });
  }
  function move(change, attr = 'k', ms = 420) { if (calm.matches) return change(); const from = grab(attr, stage); change(); requestAnimationFrame(() => play(from, attr, ms, stage)); } // the frame after the change starts from the old places
  const tell = (t) => { $('#status').textContent = t; };       // for screen readers. What the eye needs stands in the page itself, nothing floats over the text.

  /* ---------- ways through the app: #screen in the address, and the phone's own back gesture ---------- */
  const mark = (how) => { try { history[how]({ lg: S.lg, tm: S.tm, who: S.who }, '', `#${S.screen}`); } catch { /* some viewers forbid it */ } };
  function go(name, focus, back) {
    if (!V[name] || !DEST.concat([['list']]).some(([k]) => k === name)) name = 'home'; if (S.dr.run && name !== 'draft') S.dr.run = false; S.copied = false;
    if (name === S.screen && !focus && !back) { paint(); scrollTo(0, 0); return; }
    move(() => { S.screen = name; scrollTo(0, 0); paint(FIRST_PARTS); const v = last; requestAnimationFrame(() => setTimeout(() => { if (S.screen === name && last === v) paint(REST, v); })); }, 'c', 440);
    if (!back) mark('pushState'); if (focus) box.say.focus({ preventScroll: true });
  }
  window.__go = (name) => go(name);
  const asked = () => { const n = location.hash.slice(1); return n === 'list' || DEST.some(([k]) => k === n) ? n : null; };
  addEventListener('popstate', (e) => { if (e.state) for (const k of ['lg', 'tm', 'who']) if (e.state[k]) S[k] = e.state[k]; if (e.state || asked()) go(asked() || 'home', false, true); });

  /* ---------- what a tap does ---------- */
  const redo = (attr, ms) => move(() => paint(), attr, ms), first = () => scrollTo({ top: 0 }), focus = (q) => $(q)?.focus({ preventScroll: true });
  const DO = {
    theme() { const sys = night.matches ? 'dark' : 'light', to = (html.dataset.theme || sys) === 'dark' ? 'light' : 'dark', own = to !== sys; // back to the phone's own setting means follow the phone again
      if (own) html.dataset.theme = to; else delete html.dataset.theme; try { own ? localStorage.setItem('desk-theme', to) : localStorage.removeItem('desk-theme'); } catch { /* fine */ } theme(); },
    open(id) { S.lg = id; go('lineup', true); }, 'open-team'(id) { S.tm = id; go('team', true); }, man(id) { S.who = id; go('player', true); }, lg(id) { S.lg = id; redo('c', 380); }, tm(id) { S.tm = id; redo('c', 380); }, who(id) { S.who = id; redo('c', 380); }, pl(i) { S.pl = +i; move(() => paint(['margin'])); },
    news() { S.news(); if (S.screen !== 'home') S.screen = 'home'; move(() => { scrollTo(0, 0); paint(); }); box.say.focus({ preventScroll: true }); }, unnews() { S.unnews(); move(() => { scrollTo(0, 0); paint(); }); },
    cover(only) { go(S.cover(only), true); },                 // the decision leads to the list, because only Sleeper can carry it out
    accept() { S.accept(S.queue()[0]); S.note = S.queue().length ? 'On the Sleeper list.' : ''; redo('c'); first(); tell(`On the Sleeper list. ${S.queue().length} to decide.`); }, skip() { S.skip(S.queue()[0][0].start); S.note = 'Set aside.'; redo('c'); first(); tell('Set aside. You find it below.'); },
    front(id) { S.front(id); if (S.screen === 'next') { redo('c'); first(); } else go('next', true); }, undo() { S.undo(); redo('c'); first(); }, tick(key) { S.tick(key); S.copied = false; redo(); focus(`[data-do="tick:${CSS.escape(key)}"]`); },
    toggle(a, b) { const l = C.byId[S.lg]; S.plan(l).includes(a) ? S.drop(l, a, b) : S.accept([{ league: l.id, start: a, sit: b || null }]); redo(); focus(`[data-do="toggle:${a}:${b}"]`); }, useall() { S.all(C.byId[S.lg]); redo(); tell('On the Sleeper list.'); }, flex() { S.reorder(C.byId[S.lg]); redo(); tell('On the Sleeper list.'); },
    of(k) { S.tr.key = k; swift(); focus(`[data-do="of:${k}"]`); }, side(x) { S.tr.side = x; swift(); focus(`[data-do="side:${x}"]`); }, w(x) { S.tr.limit = +x; const r = $('#w'); r.value = x; r.setAttribute('aria-valuetext', V.weighed(S.tr.limit)); slid(); },
    sel(id) { S.dr.sel = id; S.dr.copied = null; paint(); focus(`[data-do="sel:${id}"]`); }, take() { const d = S.dr, id = (d.sel ? C.PR[d.sel] : C.listed(S.board().left)[0]).id; copy(V.copy(S, 'pick'), 'Copied. Pick him in Sleeper.'); d.sel = d.copied = id; paint(); first(); },
    seen() { const d = S.dr, p = C.PR[d.copied]; if (!p) return; move(() => { d.taken.add(p.id); d.log.push({ pick: d.c, team: C.ME, me: true, p }); d.c++; d.sel = d.copied = null; d.run = true; d.end = 0; paint(); }); scrollTo(0, 0); tick(); }, // rehearsal: the pick shows up in Sleeper's draft
    hold() { S.dr.run = !S.dr.run; paint(['act']); tick(); }, jump() { move(() => { do onePick(); while (!mineAll.includes(S.dr.c)); paint(); }); clearTimeout(timer); }, redraft() { redraft(); redo('c'); },
    copy(what) { copy(V.copy(S, what), what === 'offer' ? 'Copied, not sent. Propose it in Sleeper.' : 'Copied. Now set it in Sleeper.'); if (what === 'offer') S.tr.copied = S.tr.key; else S.copied = true; paint(FIRST_PARTS); },
  };
  function copy(t, done) { const ok = () => tell(done), no = () => { S.note = `Copying failed.`; paint(['ctx']); tell(`Copying failed. ${t}`); }; (navigator.clipboard?.writeText ? navigator.clipboard.writeText(t) : Promise.reject()).then(ok, () => { const a = Object.assign(document.createElement('textarea'), { value: t }); a.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px'; document.body.append(a); a.select(); let good = false; try { good = document.execCommand('copy'); } catch { /* shown instead */ } a.remove(); good ? ok() : no(); }); }
  function theme() { const dark = (html.dataset.theme || (night.matches ? 'dark' : 'light')) === 'dark'; $('.sun').setAttribute('aria-label', dark ? 'Switch to light' : 'Switch to dark'); for (const m of $$('meta[name="theme-color"]')) m.content = html.dataset.theme ? (dark ? '#17291f' : '#e3eedf') : m.media.includes('dark') ? '#17291f' : '#e3eedf'; }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-go],[data-do]'); if (!b) return; S.note = ''; if (b.dataset.go) return go(b.dataset.go, true); const [a, ...r] = b.dataset.do.split(':'); DO[a](...r); });
  document.addEventListener('input', (e) => { if (e.target.id !== 'w') return; S.tr.limit = +e.target.value; e.target.setAttribute('aria-valuetext', V.weighed(S.tr.limit)); slid(); });

  redraft(); theme(); night.addEventListener('change', theme); S.wide = innerWidth >= 1000; S.screen = asked() || 'home'; measure(); paint(); mark('replaceState');
  let rs; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => { measure(); paint(); }, 120); }); document.fonts?.ready.then(() => { measure(); paint(); });
  // Warm up out of sight, one screen at a time, so the first visit is as quick as the second (text shaping is the slow part)
  const ghost = Object.assign(document.createElement('div'), { className: 'page ghost', ariaHidden: 'true', inert: true }), cold = DEST.map(([k]) => k);
  (function warm() { const k = cold.shift(); if (!k) return ghost.remove(); const v = V[k](S); ghost.innerHTML = `<h1 class="say">${v.say}</h1>${FIRST_PARTS.filter((p) => p !== 'say').map((p) => `<div class="${p}">${(v[p] || '').replace(/ (id|for)="w"/g, '')}</div>`).join('')}`; if (!ghost.isConnected) document.body.append(ghost); ghost.offsetHeight; setTimeout(warm, 12); })();
})();
