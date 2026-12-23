/* Navigation and events. The state itself (S) lives in model.js, next to what is remembered of it. */
const $ = (q, r = document) => r.querySelector(q), viewEl = $('#view'), deskEl = $('#desk'), strapEl = $('#strap'), liveEl = $('#live'), veilEl = $('#veil');
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const isDark = () => (S.theme === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : S.theme === 'dark');

const TABS = [['home', 'Home'], ['next', 'Next'], ['lineup', 'Lineup'], ['trade', 'Trade'], ['team', 'Team'], ['draft', 'Draft'], ['player', 'Player']];
function cellState(l) {
  if (S.moment === 'gameday') { const st = lineupState(l), hole = st.hole && !st.left; return { v: near(st.win) ? `${win5(st.win)}<small>±${GIVE}</small>` : st.win > 90 ? '90<small>+</small>' : '&lt;10', sub: st.left ? `${st.left} to set` : hole ? 'Starter out' : st.open ? `${plus(st.gain)} is there` : S.did[l.id] || S.set[l.id] ? 'Set' : 'No change', flag: st.open || st.left > 0, say: `${odds(st.win)} to win${roughly(st.win)}${st.left ? `, ${st.left} to set in Sleeper` : hole ? ', a starter is out' : st.open ? ', a better lineup is waiting' : ''}` }; }
  if (l.id === D.league) return draftCell();
  if (l.id === T.league) return { v: 'Offer', sub: V.word, flag: V.word === 'Offer it' && !S.done.trade, say: 'a trade to look at' };
  if (l.id === FFCC.outlook.league) return { v: 'Plan', sub: S.seasons ? `${Cap(words[S.seasons])} seasons` : 'Your choice', flag: !S.seasons, say: S.seasons ? `planned for ${words[S.seasons]} seasons` : 'a direction to choose' };
  return { v: 'Aug', sub: 'Drafts in August', dim: true, say: 'nothing until the August draft' };
}
function renderDesk() {
  const focus = document.activeElement?.closest?.('#desk [data-k]')?.dataset.k, home = S.view === 'home', many = S.view === 'set', left = stories(S.moment).filter((s) => !isDone(s)).length;
  deskEl.className = `desk ${home || many ? 'home' : ''}`;
  deskEl.innerHTML = `<nav class="bug" aria-label="Your ${words[RUN[S.moment].length]} leagues">${RUN[S.moment].map((id) => { const l = LG[id], c = cellState(l), on = !home && !many && id === S.league; return `<button class="cell ${on ? 'on' : ''} ${c.dim ? 'dim' : ''}" data-l="${COLOR[id]}" data-act="cell" data-id="${id}" data-k="c-${id}" ${on ? 'aria-current="true"' : ''} aria-label="${h(l.name)}, ${c.say}">${mark(COLOR[id])}<span class="cell-name">${h(shortName(l))}</span><span class="cell-sub">${c.sub}</span><b>${c.v}</b>${c.flag ? '<i class="flag"></i>' : ''}</button>`; }).join('')}</nav>
    <nav class="tabs" aria-label="Screens">${TABS.map(([k, t]) => `<button class="tab" data-act="go" data-to="${k}" data-k="t-${k}" ${S.view === k ? 'aria-current="page"' : ''}>${t}${k === 'next' && left ? `<sup aria-label="${left} open">${left}</sup>` : ''}</button>`).join('')}</nav>`;
  if (focus) $(`[data-k="${focus}"]`, deskEl)?.focus({ preventScroll: true });
}

let shown = null;
function render({ top = false, pen = true, rise = false } = {}) {
  measure(); const key = document.activeElement?.closest?.('#view [data-k], #strap [data-k]')?.dataset.k, v = VIEW[S.view], was = rise && !still() ? [...viewEl.querySelectorAll('[data-rise]')].map((e) => [e.dataset.rise, e.getBoundingClientRect().top]) : [];
  waiting = ''; lazy = shown !== v && !wide() && !land(); const out = v.html(); lazy = false;
  if (shown && shown !== v) shown.off?.();
  shown = v; if (out.league) S.league = out.league;
  viewEl.innerHTML = out.html; strapEl.innerHTML = out.l3 || ''; document.body.dataset.l = COLOR[S.league]; document.body.dataset.view = S.view;
  renderDesk(); if (top) scrollTo(0, 0);
  $('meta[name=theme-color]').content = S.view === 'set' ? (isDark() ? '#000000' : '#ffffff') : SKY[COLOR[S.view === 'home' ? RUN[S.moment][0] : S.league]][isDark() ? 1 : 0];
  if (key) $(`#view [data-k="${key}"], #strap [data-k="${key}"]`)?.focus({ preventScroll: true });
  if (waiting) requestAnimationFrame(() => setTimeout(fillDetail));
  for (const [k, y] of was) { const e = $(`[data-rise="${k}"]`, viewEl), d = e ? y - e.getBoundingClientRect().top : 0; if (Math.abs(d) > 1) e.animate([{ transform: `translateY(${d}px)`, zIndex: 4 }, { transform: 'none', zIndex: 4 }], { duration: 650, easing: 'cubic-bezier(.22,.8,.2,1)' }); }
  v.on?.(); pens(pen); save();
}
/** The pen measures the page, so it waits for the frame that shows it. */
const pens = (animate = true) => requestAnimationFrame(() => drawPen(viewEl, animate && !still()));
const renderStrap = () => { fillDetail(); const f = document.activeElement?.closest?.('#strap [data-act]')?.dataset.act; strapEl.innerHTML = VIEW[S.view].html(true).l3 || ''; if (f) $(`[data-act="${f}"]`, strapEl)?.focus({ preventScroll: true }); save(); };

/** Cut by default. A wipe only when something coloured was tapped: the new screen opens out of it. */
function go(view, { league, from, player } = {}) {
  if (!VIEW[view]) return;
  if (view === 'draft') { S.moment = 'offseason'; league = D.league; }
  if (view === 'lineup' || view === 'set') S.moment = 'gameday';
  if (view === 'trade') league = T.league;
  if (view === 'team' && !league && !S.picked) league = T.league; // no team chosen yet: open the one with the biggest hole
  if (league) S.league = league;
  if (player) S.player = player;
  wipe(() => { S.view = view; render({ top: true }); if (from) viewEl.focus({ preventScroll: true }); }, from);
  try { history.replaceState(null, '', `#${view}`); } catch { /* some viewers do not allow it */ }
}
/** The new screen is there at once and takes every tap. Only a cloth in the old colours draws away from the place that was tapped. */
function wipe(change, from) {
  const r = from && !still() ? from.getBoundingClientRect() : null, old = r && (S.view === 'home' ? `linear-gradient(90deg, ${RUN[S.moment].map((id, i, a) => `var(--${COLOR[id]}) ${100 * i / a.length}% ${100 * (i + 1) / a.length}%`).join(', ')})` : getComputedStyle(document.body).getPropertyValue('--l'));
  change(); if (!r || !r.width) return;
  const low = innerHeight - DESK, bar = r.bottom > low || r.height > innerHeight * 0.4, hole = (l, t, x, b) => `polygon(evenodd, 0px 0px, 100% 0px, 100% 100%, 0px 100%, 0px 0px, ${l}px ${t}px, ${x}px ${t}px, ${x}px ${b}px, ${l}px ${b}px, ${l}px ${t}px)`;
  veilEl.style.background = old; veilEl.getAnimations().forEach((a) => a.cancel());
  veilEl.animate([{ clipPath: bar ? hole(r.left, 0, r.right, innerHeight) : hole(0, r.top, innerWidth, r.bottom), visibility: 'visible' }, { clipPath: hole(0, 0, innerWidth, innerHeight), visibility: 'visible' }], { duration: 260, easing: 'cubic-bezier(.22,.8,.2,1)' });
}
window.__go = (name) => go(name);

const homeOf = (id) => (S.moment === 'gameday' ? 'lineup' : id === D.league ? 'draft' : id === T.league ? 'trade' : 'team');
const say = (text) => { liveEl.textContent = ''; requestAnimationFrame(() => (liveEl.textContent = text)); };
/** Copies, and says on the button itself whether that worked. */
async function copy(text, el) {
  let ok = false; try { await navigator.clipboard.writeText(text); ok = true; } catch { const t = Object.assign(document.createElement('textarea'), { value: text, readOnly: true }); t.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.append(t); t.select(); try { ok = document.execCommand('copy'); } catch { /* told below */ } t.remove(); }
  if (el?.isConnected) { const was = el.dataset.was || el.innerHTML; el.dataset.was = was; el.textContent = ok ? 'Copied' : 'Copying failed'; clearTimeout(el.back); el.back = setTimeout(() => { el.innerHTML = was; }, 1800); }
  say(ok ? 'Copied.' : 'Copying failed.'); return ok;
}
/* The three sample moments. "scratch" is Sunday again, nineteen minutes later, with one of his starters ruled out. */
const MOMENTS = [['gameday', `Sunday ${clock(minutes(FFCC.now.gameday))}`], ['scratch', `Sunday ${clock(minutes(HIT.at))}`], ['offseason', 'Draft night']];
const momentKey = () => (S.moment === 'gameday' && S.hit ? 'scratch' : S.moment);
function setMoment(v) {
  S.story = null; S.moment = v === 'offseason' ? 'offseason' : 'gameday';
  if (v === 'gameday') { S.plan = {}; S.set = {}; S.flip = {}; S.did = {}; S.done = {}; S.hitAt = []; ruleOut(false); } // the sample starts again
  if (v === 'scratch' && !S.hit) { S.hitAt = RUN.gameday.filter((id) => (S.plan[id]?.line || inSleeper(LG[id])).includes(HIT.id)); for (const id of S.hitAt) drop(id); ruleOut(true); } // a plan with him in it is void
  S.league = RUN[S.moment][0]; render({ top: true }); say(MOMENTS.find((m) => m[0] === v)[1]);
}
const look = () => { const r = document.documentElement; S.theme === 'auto' ? r.removeAttribute('data-theme') : r.setAttribute('data-theme', S.theme); };
function setTheme(v) { S.theme = v; look(); render({ pen: false }); }

Object.assign(ACT, {
  go: (el) => go(el.dataset.to, { from: el.closest('.tabs, .l3') ? null : el }),
  open: (el) => { S.picked = true; go(homeOf(el.dataset.id), { league: el.dataset.id, from: el }); },
  cell: (el) => { const id = el.dataset.id, keep = ['lineup', 'team'].includes(S.view); S.picked = true; go(keep ? S.view : homeOf(id), { league: id, from: el }); },
  player: (el) => go('player', { player: el.dataset.id, from: el }),
  moment: (el) => { const all = MOMENTS.map((m) => m[0]); setMoment(el.dataset.v || all[(all.indexOf(momentKey()) + 1) % all.length]); },
  theme: (el) => setTheme(el.dataset.v || (isDark() ? 'light' : 'dark')),
});
for (const v of Object.values(VIEW)) { Object.assign(ACT, v.act); v.listen?.(); }
document.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (el && ACT[el.dataset.act]) ACT[el.dataset.act](el, e); });
for (const type of ['input', 'change']) document.addEventListener(type, (e) => VIEW[S.view][type]?.(e.target));
document.addEventListener('visibilitychange', () => (document.hidden ? VIEW[S.view].off?.() : VIEW[S.view].on?.()));
addEventListener('hashchange', () => { const v = location.hash.slice(1); if (VIEW[v] && v !== S.view) go(v); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => render({ pen: false }));
/* Every letter width is its own font instance, and Chrome builds it on first use. So each screen is laid out once, unseen,
   right after the first paint; after that a change of screen costs layout only. */
function warm(left) {
  const k = left.shift(); if (!k) return;
  const keep = { league: S.league, waiting }, box = document.createElement('div'); box.className = 'warm'; box.setAttribute('aria-hidden', 'true'); box.inert = true;
  try { if (k === 'draft') S.league = D.league; if (k === 'trade' || k === 'team') S.league = T.league; box.innerHTML = VIEW[k].html().html.replace(/ id="/g, ' data-w="'); document.body.append(box); box.offsetHeight; } finally { box.remove(); S.league = keep.league; waiting = keep.waiting; }
  setTimeout(() => warm(left));
}
let rs, rw = vw(), rh = vh(); addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => { if (vw() === rw && Math.abs(vh() - rh) < 120) return; rw = vw(); rh = vh(); render({ pen: false }); }, 120); });
look(); if (S.moment === 'offseason') S.league = RUN.offseason[0];
{ const v = location.hash.slice(1); VIEW[v] ? go(v) : render({ top: true }); }
requestAnimationFrame(() => setTimeout(() => warm(Object.keys(VIEW).filter((k) => k !== S.view && k !== 'set'))));
