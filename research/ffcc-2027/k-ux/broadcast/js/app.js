/* State, navigation, events. */
const S = { view: 'home', moment: 'gameday', league: RUN.gameday[0], picked: false, theme: 'auto', plan: {}, on: {}, done: {}, player: FFCC.intel[0].id, story: null, tell: false, plan3: 2, all: false };
const $ = (q, r = document) => r.querySelector(q), viewEl = $('#view'), deskEl = $('#desk'), strapEl = $('#strap'), liveEl = $('#live');
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const isDark = () => (S.theme === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : S.theme === 'dark');

const TABS = [['home', 'Home'], ['next', 'Next'], ['lineup', 'Lineup'], ['trade', 'Trade'], ['team', 'Team'], ['draft', 'Draft'], ['player', 'Player']];
function cellState(l) {
  if (S.moment === 'gameday') { const w = lineupState(l); const hole = w.open && w.w.legal.some((c) => c.must); return { v: `${win5(w.win)}<small>±${GIVE}</small>`, sub: hole ? 'Starter out' : w.open ? `${win5(w.target)} is there` : w.applied ? 'Planned' : `${l.record}, set`, flag: w.open, say: `about ${win5(w.win)} percent to win, give or take ${GIVE}${hole ? ', a starter is out' : w.open ? ', a better lineup is waiting' : ''}` }; }
  if (l.id === FFCC.draft.league) return draftCell();
  if (l.id === FFCC.trade.league) return { v: 'Offer', sub: 'Trade to send', flag: true, say: 'a trade is worth sending' };
  if (l.id === FFCC.outlook.league) return { v: 'Plan', sub: S.done.plan ? 'Plan set' : 'Choose a plan', flag: !S.done.plan, say: 'a three-year plan to choose' };
  return { v: 'Aug', sub: 'Drafts in August', dim: true, say: 'nothing until the August draft' };
}
const isDone = (s) => (['lineup', 'scratch'].includes(s.kind) ? [s.league, ...(s.also || [])].every((x) => !lineupState(LG[x]).open) : !!S.done[s.id]);
function renderDesk() {
  const focus = document.activeElement?.closest?.('#desk [data-k]')?.dataset.k, home = S.view === 'home', left = stories(S.moment).filter((s) => !isDone(s)).length;
  deskEl.className = `desk ${home ? 'home' : ''}`;
  deskEl.innerHTML = `<nav class="bug" aria-label="Your five leagues">${RUN[S.moment].map((id) => { const l = LG[id], c = cellState(l), on = !home && id === S.league; return `<button class="cell ${on ? 'on' : ''} ${c.dim ? 'dim' : ''}" data-l="${COLOR[id]}" data-act="cell" data-id="${id}" data-k="c-${id}" ${on ? 'aria-current="true"' : ''} aria-label="${l.name}, ${c.say}">${mark(COLOR[id])}<span class="cell-name">${shortName(l)}</span><span class="cell-sub">${c.sub}</span><b>${c.v}</b>${c.flag ? '<i class="flag"></i>' : ''}</button>`; }).join('')}</nav>
    <nav class="tabs" aria-label="Screens">${TABS.map(([k, t]) => `<button class="tab" data-act="go" data-to="${k}" data-k="t-${k}" ${S.view === k ? 'aria-current="page"' : ''}>${t}${k === 'next' && left ? `<sup aria-label="${left} open">${left}</sup>` : ''}</button>`).join('')}</nav>`;
  if (focus) $(`[data-k="${focus}"]`, deskEl)?.focus({ preventScroll: true });
}

let shown = null;
function render({ top = false, pen = true } = {}) {
  const key = document.activeElement?.closest?.('#view [data-k], #strap [data-k]')?.dataset.k, v = VIEW[S.view]; waiting = ''; lazy = shown !== v && !wide(); const out = v.html(); lazy = false;
  if (shown && shown !== v) shown.off?.();
  shown = v; if (out.league) S.league = out.league;
  viewEl.innerHTML = out.html; strapEl.innerHTML = out.l3 || ''; document.body.dataset.l = COLOR[S.league]; document.body.dataset.view = S.view;
  renderDesk(); if (top) scrollTo(0, 0);
  $('meta[name=theme-color]').content = SKY[COLOR[S.view === 'home' ? RUN[S.moment][0] : S.league]][isDark() ? 1 : 0];
  if (key) $(`#view [data-k="${key}"], #strap [data-k="${key}"]`)?.focus({ preventScroll: true });
  if (waiting) requestAnimationFrame(() => setTimeout(fillDetail));
  v.on?.(); pens(pen);
}
/** The pen measures the page, so it waits for the frame that shows it. */
const pens = (animate = true) => requestAnimationFrame(() => drawPen(viewEl, animate && !still()));
const renderStrap = () => { fillDetail(); const f = document.activeElement?.closest?.('#strap [data-act]')?.dataset.act; strapEl.innerHTML = VIEW[S.view].html(true).l3 || ''; if (f) $(`[data-act="${f}"]`, strapEl)?.focus({ preventScroll: true }); };

/** Cut by default. A wipe only when something coloured was tapped: that colour opens and becomes the next screen. */
function go(view, { league, from, player } = {}) {
  if (view === 'draft') { S.moment = 'offseason'; league = D.league; }
  if (view === 'lineup') S.moment = 'gameday';
  if (view === 'trade') league = T.league;
  if (view === 'team' && !league && !S.picked) league = T.league; // no team chosen yet: open the one with the biggest hole
  if (league) S.league = league;
  if (player) S.player = player;
  S.view = view; $('#toast').hidden = true;
  wipe(() => { render({ top: true }); if (from) viewEl.focus({ preventScroll: true }); }, from);
}
function wipe(change, from) {
  if (!from || still() || !document.startViewTransition) return change();
  const r = from.getBoundingClientRect(), st = document.documentElement.style, low = innerHeight - deskEl.offsetHeight, bar = r.bottom > low || r.height > innerHeight * 0.4;
  const set = (k, v) => st.setProperty(k, `${Math.max(0, v).toFixed(1)}px`);
  set('--from-l', bar ? r.left : 0); set('--from-r', bar ? innerWidth - r.right : 0); set('--from-t', bar ? 0 : r.top); set('--from-b', bar ? 0 : innerHeight - r.bottom);
  wipe.t?.skipTransition(); wipe.t = document.startViewTransition(change);
  for (const p of ['finished', 'ready', 'updateCallbackDone']) wipe.t[p].catch(() => {});
}
window.__go = (name) => go(name);

const homeOf = (id) => (S.moment === 'gameday' ? 'lineup' : id === D.league ? 'draft' : id === T.league ? 'trade' : 'team');
function toast(text) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 5200); }
const say = (text) => { liveEl.textContent = ''; requestAnimationFrame(() => (liveEl.textContent = text)); };
const copy = (text) => { try { navigator.clipboard?.writeText(text).catch(() => {}); } catch { /* the sample page may not have clipboard rights */ } };
/* The three sample moments. "scratch" is Sunday again, nineteen minutes later, with one of his starters ruled out. */
const MOMENTS = [['gameday', 'Sunday 9:12 AM'], ['scratch', 'Sunday 9:31 AM'], ['offseason', 'Draft night']];
const momentKey = () => (S.moment === 'gameday' && OUT.size ? 'scratch' : S.moment);
function setMoment(v) {
  ruleOut(v === 'scratch' ? SCRATCH : null); S.moment = v === 'offseason' ? 'offseason' : 'gameday'; S.story = null;
  if (v === 'scratch') for (const l of startsHim(SCRATCH)) delete S.plan[l.id];
  S.league = RUN[S.moment][0]; render({ top: true }); say(MOMENTS.find((m) => m[0] === v)[1]);
}
function setTheme(v) { S.theme = v; const r = document.documentElement; v === 'auto' ? r.removeAttribute('data-theme') : r.setAttribute('data-theme', v); render({ pen: false }); }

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
render({ top: true });
requestAnimationFrame(() => setTimeout(() => warm(Object.keys(VIEW).filter((k) => k !== S.view))));
