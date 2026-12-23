/* State, navigation, events. */
const S = { view: 'home', moment: 'gameday', league: RUN.gameday[0], theme: 'auto', plan: {}, off: {}, done: {}, player: FFCC.intel[0].id };
const $ = (q, r = document) => r.querySelector(q), viewEl = $('#view'), deskEl = $('#desk'), strapEl = $('#strap'), liveEl = $('#live');
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* The lineup as the owner has planned it: applied or not, and which swaps are left out. */
function lineupState(l) {
  const off = S.off[l.id] || [], w = week(l, off.join()), applied = !!S.plan[l.id];
  return { w, off, applied, open: !applied && w.legal.length > 0, win: applied ? w.top.win : w.now.win, total: applied ? w.top.total : w.now.total, target: w.top.win, starters: applied ? w.best : w.cur };
}

const TABS = [['home', 'Home'], ['next', 'Next'], ['lineup', 'Lineup'], ['trade', 'Trade'], ['team', 'Team'], ['draft', 'Draft'], ['player', 'Player']];
const VIEWS = { home: () => (S.moment === 'gameday' ? homeGameday() : homeOffseason()), lineup: viewLineup };

function cellState(l) {
  if (S.moment === 'gameday') { const w = lineupState(l); return { v: `${Math.round(w.win)}%`, sub: w.open ? `${Math.round(w.target)}% is there` : w.applied ? 'planned' : `${l.record}`, flag: w.open, say: `${Math.round(w.win)} percent to win${w.open ? ', a better lineup is waiting' : ''}` }; }
  if (l.id === FFCC.draft.league) return { v: '1.09', sub: 'You pick next', flag: true, say: 'you pick next at 1.09' };
  if (l.id === FFCC.trade.league) return { v: 'Offer', sub: 'Trade to send', flag: true, say: 'a trade is worth sending' };
  if (l.id === FFCC.outlook.league) return { v: 'Plan', sub: 'Choose a plan', flag: true, say: 'a plan to choose' };
  return { v: 'Aug', sub: 'Drafts in August', dim: true, say: 'nothing until the August draft' };
}
function renderDesk() {
  const focus = document.activeElement?.closest?.('#desk [data-k]')?.dataset.k, home = S.view === 'home', left = STORIES[S.moment].filter((s) => !isDone(s)).length;
  deskEl.className = `desk ${home ? 'home' : ''}`;
  deskEl.innerHTML = `<nav class="bug" aria-label="Your five leagues">${RUN[S.moment].map((id) => { const l = LG[id], c = cellState(l), on = !home && id === S.league; return `<button class="cell ${on ? 'on' : ''} ${c.dim ? 'dim' : ''}" data-l="${COLOR[id]}" data-act="cell" data-id="${id}" data-k="c-${id}" ${on ? 'aria-current="true"' : ''} aria-label="${l.name}, ${c.say}">${mark(COLOR[id])}<span class="cell-name">${shortName(l)}</span><span class="cell-sub">${c.sub}</span><b>${c.v}</b>${c.flag ? '<i class="flag"></i>' : ''}</button>`; }).join('')}</nav>
    <nav class="tabs" aria-label="Screens">${TABS.map(([k, t]) => `<button class="tab" data-act="go" data-to="${k}" data-k="t-${k}" ${S.view === k ? 'aria-current="page"' : ''}>${t}${k === 'next' && left ? `<sup aria-label="${left} open">${left}</sup>` : ''}</button>`).join('')}</nav>`;
  if (focus) $(`[data-k="${focus}"]`, deskEl)?.focus({ preventScroll: true });
}
const isDone = (s) => (s.kind === 'lineup' ? !lineupState(LG[s.league]).open : !!S.done[s.id]);

function render({ top = false, pen = true } = {}) {
  const key = document.activeElement?.closest?.('#view [data-k]')?.dataset.k, out = VIEWS[S.view]();
  viewEl.innerHTML = out.html; strapEl.innerHTML = out.l3 || ''; document.body.dataset.l = COLOR[out.league || S.league]; document.body.dataset.view = S.view;
  renderDesk(); if (top) scrollTo(0, 0);
  const tc = getComputedStyle($('.stage, .lane', viewEl) || document.body).backgroundColor; $('meta[name=theme-color]').content = tc;
  if (key) $(`[data-k="${key}"]`, viewEl)?.focus({ preventScroll: true });
  drawPen(viewEl, pen && !still());
}
/** Change screen or league. `from` is the tapped element: the new screen opens out of it, like a bar widening. */
function go(view, { league, from, player } = {}) {
  if (view === 'draft') S.moment = 'offseason'; if (view === 'lineup') S.moment = 'gameday';
  if (league) S.league = league; if (player) S.player = player; S.view = view;
  if (!from || still() || !document.startViewTransition) return render({ top: true });
  const r = from.getBoundingClientRect(), root = document.documentElement; root.style.setProperty('--from-l', `${Math.max(0, r.left)}px`); root.style.setProperty('--from-r', `${Math.max(0, innerWidth - r.right)}px`);
  go.t?.skipTransition(); go.t = document.startViewTransition(() => render({ top: true })); go.t.finished.catch(() => {}); go.t.ready.catch(() => {}); go.t.updateCallbackDone.catch(() => {});
}
window.__go = (name) => go(name);

const homeOf = (id) => (S.moment === 'gameday' ? 'lineup' : id === FFCC.draft.league ? 'draft' : id === FFCC.trade.league ? 'trade' : 'team');
function toast(text) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 5200); }
const say = (text) => { liveEl.textContent = ''; requestAnimationFrame(() => (liveEl.textContent = text)); };

const ACT = {
  go: (el) => go(el.dataset.to, { from: el.closest('.tabs') ? null : el }),
  open: (el) => go(homeOf(el.dataset.id), { league: el.dataset.id, from: el }),
  cell: (el) => { const id = el.dataset.id, keep = ['lineup', 'team'].includes(S.view); go(keep ? S.view : homeOf(id), { league: id, from: el }); },
  player: (el) => go('player', { player: el.dataset.id, from: el }),
  moment: (el) => { S.moment = el.dataset.v; S.league = RUN[S.moment][0]; render(); },
  theme: (el) => { S.theme = el.dataset.v; const r = document.documentElement; S.theme === 'auto' ? r.removeAttribute('data-theme') : r.setAttribute('data-theme', S.theme); render({ pen: false }); },
  swap: (el) => { const id = S.league, o = new Set(S.off[id] || []); o.has(el.dataset.id) ? o.delete(el.dataset.id) : o.add(el.dataset.id); S.off[id] = [...o]; render({ pen: false }); },
  apply: () => { const l = LG[S.league], a = lineupState(l).win; S.plan[l.id] = true; const b = lineupState(l).win; moveLine(a, b, () => render({ pen: false })); renderDesk(); strapEl.innerHTML = lineupStrap(l, lineupState(l)); say(`${l.name} lineup planned. ${Math.round(b)} percent to win. Undo is available.`); },
  undo: () => { const l = LG[S.league], a = lineupState(l).win; delete S.plan[l.id]; const b = lineupState(l).win; moveLine(a, b, () => render()); renderDesk(); strapEl.innerHTML = lineupStrap(l, lineupState(l)); say(`Undone. ${l.name} is back to ${Math.round(b)} percent.`); },
};
/* Applying a lineup moves the white line up to the yellow one: the only thing that changed. */
function moveLine(a, b, then) {
  const f = $('.field'), n = $('#win-n'); if (!f || still()) return then();
  const t0 = performance.now(), D = 320; f.classList.add('moving');
  const step = (t) => { const k = Math.min(1, (t - t0) / D), e = 1 - (1 - k) ** 3, v = a + (b - a) * e; f.style.setProperty('--now', v.toFixed(2)); n.textContent = Math.round(v); k < 1 ? requestAnimationFrame(step) : then(); };
  requestAnimationFrame(step);
}
document.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (el && ACT[el.dataset.act]) ACT[el.dataset.act](el, e); });
let rs; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => render({ pen: false }), 120); });
render({ top: true });
