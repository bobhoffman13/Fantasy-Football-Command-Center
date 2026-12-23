/* State, navigation, events. Nothing here talks to a network: the owner copies, the owner sends. */
const S = { view: 'home', moment: 'gameday', league: RUN.gameday[0], picked: false, theme: 'auto', plan: {}, off: {}, done: {}, story: null, w: 0.5, step: 'target', tape: null, plan3: 2, depthAll: false, player: FFCC.intel[0].id };
const $ = (q, r = document) => r.querySelector(q), viewEl = $('#view'), deskEl = $('#desk'), strapEl = $('#strap'), liveEl = $('#live'), rootEl = document.documentElement;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* The lineup as the owner has planned it: applied or not, and which swaps are left out. */
function lineupState(l) {
  const off = S.off[l.id] || [], w = week(l, off.join()), applied = !!S.plan[l.id];
  return { w, off, applied, open: !applied && w.all.length > 0, win: applied ? w.top.win : w.now.win, total: applied ? w.top.total : w.now.total, target: w.top.win, starters: applied ? w.best : w.cur };
}
const isDone = (s) => (s.kind === 'lineup' ? !lineupState(LG[s.league]).open : s.kind === 'plan' ? !!S.done.plan : !!S.done[s.id]);

const TABS = [['home', 'Home'], ['next', 'Next'], ['lineup', 'Lineup'], ['trade', 'Trade'], ['team', 'Team'], ['draft', 'Draft'], ['player', 'Player']];
const VIEWS = { home: () => (S.moment === 'gameday' ? homeGameday() : homeOffseason()), next: viewNext, lineup: viewLineup, trade: viewTrade, team: viewTeam, draft: viewDraft, player: viewPlayer };

/* ---------- The desk: score bug and destinations ---------- */
function cellState(l) {
  if (S.moment === 'gameday') { const w = lineupState(l); return { v: `${Math.round(w.win)}%`, sub: wide() ? `v ${l.matchup.manager}, ${Math.round(w.total)} to ${Math.round(l.matchup.oppProj)}` : w.open ? `${Math.round(w.target)}% is there` : w.applied ? 'planned' : l.record, flag: w.open, say: `${Math.round(w.win)} percent to win${w.open ? ', a better lineup is waiting' : ''}` }; }
  if (l.id === D.league) { const o = onClock(), n = nextMine(pickNo() - 1); return !o ? { v: 'Done', sub: 'Draft is over', say: 'draft is over' } : isMine() ? { v: clockFmt(DR.clock), sub: 'You are up', flag: true, say: `you are on the clock at ${o.label}` } : { v: o.label, sub: n ? (n.pick - o.pick === 1 ? 'You pick next' : `You pick in ${n.pick - o.pick}`) : 'No picks left', flag: !!n && n.pick - o.pick === 1, say: `drafting, pick ${o.label}` }; }
  if (l.id === T.league) return { v: 'Offer', sub: 'Trade to send', flag: !S.done.trade, say: 'a trade is worth sending' };
  if (l.id === FFCC.outlook.league) return { v: S.done.plan ? 'Set' : 'Plan', sub: S.done.plan || 'Choose a plan', flag: !S.done.plan, say: S.done.plan ? `plan set: ${S.done.plan}` : 'a plan to choose' };
  return { v: 'Aug', sub: 'Drafts in August', dim: true, say: 'nothing until the August draft' };
}
function renderDesk() {
  const focus = document.activeElement?.closest?.('#desk [data-k]')?.dataset.k, home = S.view === 'home', left = openStories().length;
  deskEl.className = `desk ${home ? 'home' : ''}`;
  deskEl.innerHTML = `<nav class="bug" aria-label="Your five leagues">${RUN[S.moment].map((id) => { const l = LG[id], c = cellState(l), on = !home && id === S.now; return `<button class="cell ${on ? 'on' : ''} ${c.dim ? 'dim' : ''}" data-l="${COLOR[id]}" data-act="cell" data-id="${id}" data-k="c-${id}" ${on ? 'aria-current="true"' : ''} aria-label="${l.name}, ${c.say}">${mark(COLOR[id])}<span class="cell-name">${shortName(l)}</span><span class="cell-sub">${c.sub}</span><b>${c.v}</b>${c.flag ? '<i class="flag"></i>' : ''}</button>`; }).join('')}</nav>
    <nav class="tabs" aria-label="Screens">${TABS.map(([k, t]) => `<button class="tab" data-act="go" data-to="${k}" data-k="t-${k}" ${S.view === k ? 'aria-current="page"' : ''}>${t}${k === 'next' && left ? `<sup aria-label="${left} open">${left}</sup>` : ''}</button>`).join('')}<span class="onair">${FFCC.now[S.moment]}${S.moment === 'gameday' ? `. First lock in ${MINUTES_TO_LOCK} minutes` : ''}</span></nav>`;
  if (focus) $(`[data-k="${focus}"]`, deskEl)?.focus({ preventScroll: true });
}

/* ---------- Render and navigate ---------- */
const focusKey = () => document.activeElement?.closest?.('#view [data-k]')?.dataset.k;
const refocus = (key) => key && $(`#view [data-k="${key}"]`)?.focus({ preventScroll: true });
function render({ top = false, pen = true } = {}) {
  const key = focusKey(), out = VIEWS[S.view]();
  S.now = out.league || null; viewEl.innerHTML = out.html; strapEl.innerHTML = out.l3 || '';
  document.body.dataset.l = COLOR[out.league || S.league]; document.body.dataset.view = S.view;
  renderDesk(); if (top) scrollTo(0, 0); refocus(key);
  $('meta[name=theme-color]').content = getComputedStyle($('.stage, .lanes li', viewEl) || document.body).backgroundColor;
  drawPen(viewEl, pen && !still());
}
/** Swap the screen under a wipe. `edge` says which strip of the screen the new one opens from. */
function wipe(change, edge) {
  if (!edge || still() || !document.startViewTransition || document.hidden) return change();
  rootEl.style.setProperty('--from-l', `${Math.max(0, edge[0])}px`); rootEl.style.setProperty('--from-r', `${Math.max(0, innerWidth - edge[1])}px`);
  wipe.t?.skipTransition(); const t = (wipe.t = document.startViewTransition(change)); for (const k of ['finished', 'ready', 'updateCallbackDone']) t[k].catch(() => {});
}
const edgeOf = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.right]; };
function go(view, { league, player, edge } = {}) {
  wipe(() => {
    if (view === 'draft') { S.moment = 'offseason'; startDraft(); } if (view === 'lineup') S.moment = 'gameday';
    if (league) { S.league = league; S.picked = true; } else if (view === 'trade') S.league = T.league; else if (view === 'draft') S.league = D.league; else if (view === 'team' && !S.picked) S.league = FFCC.outlook.league;
    if (player) S.player = player; S.view = view; render({ top: true });
  }, edge);
}
window.__go = (name) => go(name);
const homeOf = (id) => (S.moment === 'gameday' ? 'lineup' : id === D.league ? 'draft' : id === T.league ? 'trade' : 'team');

/* ---------- Saying things ---------- */
const say = (text) => { liveEl.textContent = ''; requestAnimationFrame(() => (liveEl.textContent = text)); };
function toast(text, undo) {
  const t = $('#toast'); t.innerHTML = `<span>${h(text)}</span>${undo ? `<button data-act="${undo.act}" data-id="${undo.id || ''}">${undo.label}</button>` : ''}`; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 6000);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* older or locked-down browsers */ }
  const a = document.createElement('textarea'); a.value = text; a.className = 'sr'; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } a.remove(); return ok;
}
const handOff = async (text, after) => { const ok = await copy(text); toast(`${ok ? 'Copied' : 'Copy this yourself'}: \u201c${text}\u201d. ${after}`); };

/* ---------- Lineup ---------- */
/* Applying a lineup moves the white line up to the yellow one: the only thing that changed. */
function moveLine(a, b, then) {
  const f = $('.field'), n = $('#win-n'); if (!f || still()) return then();
  const t0 = performance.now(), D0 = 320;
  const step = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / D0)), e = 1 - (1 - k) ** 3, v = a + (b - a) * e; if (!f.isConnected) return; f.style.setProperty('--now', v.toFixed(2)); n.textContent = Math.round(v); k < 1 ? requestAnimationFrame(step) : then(); };
  requestAnimationFrame(step);
}
function setPlan(id, on) {
  const l = LG[id], a = lineupState(l).win; if (on) S.plan[id] = true; else delete S.plan[id];
  const st = lineupState(l); renderDesk();
  if (S.view === 'lineup' && S.league === id) { strapEl.innerHTML = lineupStrap(l, st); moveLine(a, st.win, () => { if (S.view === 'lineup') render({ pen: !on }); }); } else render();
  say(on ? `${l.name} lineup planned, ${Math.round(st.win)} percent to win. Undo is available.` : `Undone. ${l.name} is back to ${Math.round(st.win)} percent.`);
}
const lineupText = (l) => { const w = lineupState(l).w; return `${l.name}: ${w.legal.map((c) => `start ${full(c.start)}, sit ${full(c.sit)}`).join('; ')}`; };

/* ---------- Draft: picks arrive on a timer; the owner's own pick waits for the owner ---------- */
function startDraft() { if (!startDraft.on) { startDraft.on = true; setInterval(tick, 1000); } }
function tick() {
  if (DR.paused || !onClock()) return;
  if (isMine()) { DR.clock -= 1; if (DR.clock <= 0) return takePick(DR.rest[0]); const t = clockFmt(DR.clock), e = $('#y-clock'); if (e) e.textContent = t; const c = $(`#desk [data-id="${D.league}"] b`); if (c && S.moment === 'offseason') c.textContent = t; if (DR.clock === 30 || DR.clock === 10) say(`${DR.clock} seconds left on your pick.`); }
  else { DR.wait -= 1; if (DR.wait <= 0) return takePick(DR.rest[0]); const e = $('#ck-wait'); if (e) e.textContent = `Next pick in ${DR.wait}`; }
}
/** Records one pick. When the owner takes someone else, the script simply skips him later. */
function takePick(id, quiet) {
  const o = onClock(); if (!o) return;
  DR.taken.push({ id, n: o.pick }); DR.rest = DR.rest.filter((x) => x !== id); if (o.team === ME) DR.mine.push(id);
  if (DR.chosen === id || o.team === ME) DR.chosen = null; DR.wait = 4; DR.clock = D.clockSeconds; DR.sent = false;
  if (quiet) return;
  paintDraft(true); const p = RK[id]; say(`${o.label}. ${teamSays(o.team)} ${p.name}, ${POS_WORD[p.pos]}.${isMine() ? ' You are on the clock.' : ''}`);
}
function paintDraft(reveal) {
  if (S.view !== 'draft') return S.moment === 'offseason' ? renderDesk() : undefined;
  const key = focusKey(), W = fitW('draft'), air = $('#air'), m = isMine();
  air.className = `stage draft ${m ? 'go' : ''}`; air.innerHTML = `<div class="turf"></div><h1 class="sr">${D.name}</h1>${draftStage(W)}`;
  if (reveal && !still()) { air.classList.add('reveal'); setTimeout(() => air.classList.remove('reveal'), 420); }
  $('#ticks').innerHTML = tickHtml(); $('#run').textContent = runNote(); $('#board').innerHTML = boardHtml(); paintStrap(); renderDesk(); refocus(key);
}
const paintStrap = () => { const had = strapEl.contains(document.activeElement) ? document.activeElement.dataset.act : null; strapEl.innerHTML = draftStrap(); if (had) $(`[data-act="${had}"]`, strapEl)?.focus({ preventScroll: true }); };

/* ---------- Actions ---------- */
const ACT = {
  go: (el) => go(el.dataset.to, { edge: el.closest('.tabs') ? null : edgeOf(el) }),
  open: (el) => go(homeOf(el.dataset.id), { league: el.dataset.id, edge: edgeOf(el) }),
  cell: (el) => { const id = el.dataset.id; if (S.view !== 'home' && id === S.now && S.view === homeOf(id)) return scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' }); go(S.view === 'team' || S.view === 'trade' ? S.view : homeOf(id), { league: id, edge: edgeOf(el) }); },
  player: (el) => go('player', { player: el.dataset.id, edge: edgeOf(el) }),
  moment: (el) => { S.moment = el.dataset.v; S.story = null; S.league = RUN[S.moment][0]; S.picked = false; render({ top: true }); },
  theme: (el) => { S.theme = el.dataset.v; S.theme === 'auto' ? rootEl.removeAttribute('data-theme') : rootEl.setAttribute('data-theme', S.theme); render({ pen: false }); },

  swap: (el) => { const id = S.league, o = new Set(S.off[id] || []); o.has(el.dataset.id) ? o.delete(el.dataset.id) : o.add(el.dataset.id); S.off[id] = [...o]; render({ pen: false }); const w = lineupState(LG[id]); say(`${plural(w.w.legal.length, 'swap')} included, ${Math.round(w.target)} percent to win.`); },
  apply: () => setPlan(S.league, true),
  undo: () => setPlan(S.league, false),
  'next-league': () => { const r = RUN.gameday, id = r.find((x) => x !== S.league && lineupState(LG[x]).open) || r[(r.indexOf(S.league) + 1) % r.length]; go('lineup', { league: id, edge: [innerWidth, innerWidth] }); },
  'copy-lineup': () => handOff(lineupText(LG[S.league]), 'The real app opens Sleeper here. Nothing changes until you set it there.'),

  use: (el) => { const id = el.dataset.id, l = LG[id]; S.plan[id] = true; const st = lineupState(l), nx = openStories()[0]; S.story = nx ? nx.id : `lineup-${id}`; wipe(() => render({ top: true }), [innerWidth, innerWidth]); toast(`${shortName(l)} planned at ${Math.round(st.win)}%. Set it in Sleeper when you are done here.`, { act: 'use-undo', id, label: 'Undo' }); say(`${l.name} planned. ${nx ? `Next: ${nx.title}` : 'That was the last one.'}`); },
  'use-undo': (el) => { delete S.plan[el.dataset.id]; S.story = `lineup-${el.dataset.id}`; $('#toast').hidden = true; render({ top: true }); say('Undone.'); },
  skip: () => step(1),
  story: (el) => { const e = edgeOf(el); wipe(() => { S.story = el.dataset.id; render({ top: true }); }, e); },
  'story-undo': (el) => { const s = queue().find((x) => x.id === el.dataset.id); if (s.kind === 'lineup') delete S.plan[s.league]; else delete S.done[s.id]; render(); },
  remind: () => { S.done.check = true; const nx = openStories()[0]; if (nx) S.story = nx.id; wipe(() => render({ top: true }), [innerWidth, innerWidth]); toast('Reminder set for 11:55 AM in this sample.', { act: 'remind-undo', label: 'Undo' }); },
  'remind-undo': () => { delete S.done.check; S.story = 'check'; $('#toast').hidden = true; render({ top: true }); },
  'plan-go': () => { go('team', { league: FFCC.outlook.league, edge: [innerWidth, innerWidth] }); setTimeout(() => $('#plan')?.scrollIntoView({ block: 'start' }), still() || !document.startViewTransition ? 0 : 60); },

  tape: (el) => { S.tape = S.tape === el.dataset.id ? null : el.dataset.id; const k = focusKey(); $('#tape').innerHTML = tapeHtml(S.step); refocus(k); },
  step: (el) => { S.step = el.dataset.id; render({ pen: false }); const t = tradeAt(S.step); say(`${STEPS.find((x) => x.key === S.step).text}. Market value ${signed(t.you.market, 0)}, value in two years ${signed(t.you.future, 0)}.`); },
  'trade-league': (el) => go('trade', { league: T.league, edge: edgeOf(el) }),
  'copy-trade': () => handOff(`${full(giveP)}${S.step === 'target' ? ` and my ${PICK.pick}` : ''} for ${full(getP)}`, 'The real app opens Sleeper here. Nothing is sent until you send it.'),

  choose: (el) => { DR.chosen = DR.chosen === el.dataset.id ? null : el.dataset.id; const k = focusKey(); $('#board').innerHTML = boardHtml(); paintStrap(); refocus(k); const p = RK[el.dataset.id]; say(DR.chosen ? `${p.name} is your target.` : 'Back to our pick.'); },
  'draft-pick': async () => { if (DR.sent || !isMine()) return; const p = DR.chosen ? RK[DR.chosen] : adviceNow().p, n = pickNo(); DR.sent = true; paintStrap(); const ok = await copy(p.name); toast(`${ok ? 'Copied' : 'Pick'} \u201c${p.name}\u201d. You make the pick in Sleeper; this sample plays it back.`); setTimeout(() => { if (pickNo() !== n) return; if (S.view === 'draft') scrollTo(0, 0); takePick(p.id); }, still() ? 400 : 1000); },
  pause: () => { DR.paused = !DR.paused; paintStrap(); const e = $('#ck-wait'); if (e) e.textContent = DR.paused ? 'Paused' : `Next pick in ${DR.wait}`; say(DR.paused ? 'Draft paused.' : 'Draft running.'); },
  'to-me': () => { let guard = 60; while (onClock() && !isMine() && guard--) takePick(DR.rest[0], true); DR.paused = false; paintDraft(true); scrollTo(0, 0); say(isMine() ? 'You are on the clock.' : 'The draft is over.'); },
  redraft: () => { Object.assign(DR, { taken: D.script.slice(0, D.startAt).map((id, i) => ({ id, n: i + 1 })), rest: D.script.slice(D.startAt), wait: 5, clock: D.clockSeconds, paused: false, chosen: null, mine: [], sent: false }); paintDraft(true); },

  depth: () => { S.depthAll = !S.depthAll; render({ pen: false }); },
  plan: (el) => { S.plan3 = +el.dataset.v; render({ pen: false }); },
  'plan-set': () => { S.done.plan = FFCC.outlook.plans[S.plan3].name; render({ pen: false }); say(`Plan set: ${S.done.plan}.`); },
  'plan-undo': () => { delete S.done.plan; render({ pen: false }); },
  'open-plan': (el) => { const e = edgeOf(el); go('team', { league: FFCC.outlook.league, edge: e }); },
  watch: () => { const k = `watch-${S.player}`; S.done[k] = !S.done[k]; render({ pen: false }); say(S.done[k] ? 'Watching both signs.' : 'Stopped watching.'); },
};
function step(d) {
  const q = queue(), n = q.length, at = q.indexOf(currentStory()); let k = at;
  for (let i = 0; i < n; i++) { k = (k + d + n) % n; if (!isDone(q[k])) break; }
  wipe(() => { S.story = q[k].id; render({ top: true }); }, d > 0 ? [innerWidth, innerWidth] : [0, 0]);
}
document.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (el && ACT[el.dataset.act]) ACT[el.dataset.act](el, e); });
document.addEventListener('input', (e) => {
  if (e.target.id !== 'w') return;
  const was = verdictWords(S.w).v.level; S.w = e.target.value / 100; const now = verdictWords(S.w);
  $('.slide').style.setProperty('--w', `${S.w * 100}%`); $('#verdict').innerHTML = verdictHtml(); e.target.setAttribute('aria-valuetext', `${lean(S.w)}. ${now.text}`);
  if (was !== now.v.level) strapEl.innerHTML = tradeStrap();
});
/* Chart readouts: tap, hover or focus a week; drag across the value line. */
const tip = (e) => { const g = e.target.closest?.('.wk'); if (g) { $('#tip').textContent = g.dataset.tip; viewEl.querySelectorAll('.wk.on').forEach((x) => x.classList.remove('on')); g.classList.add('on'); } };
document.addEventListener('pointerover', tip); document.addEventListener('focusin', tip); document.addEventListener('click', tip);
document.addEventListener('pointermove', (e) => {
  const c = e.target.closest?.('.chart.value'); if (!c) return;
  const i = INTEL[S.player], v = i.valueHistory, r = c.getBoundingClientRect(), x = (e.clientX - r.left) * c.dataset.w / r.width, x0 = +c.dataset.x0, x1 = +c.dataset.x1, k = Math.max(0, Math.min(v.length - 1, Math.round((x - x0) / (x1 - x0) * (v.length - 1)))), m = $('.ln', c).getAttribute('d').slice(1).split('L')[k].split(' ');
  const g = $('.cross', c); g.removeAttribute('hidden'); g.firstElementChild.setAttribute('x1', m[0]); g.firstElementChild.setAttribute('x2', m[0]); g.lastElementChild.setAttribute('cx', m[0]); g.lastElementChild.setAttribute('cy', m[1]);
  $('#vtip').textContent = `${k === v.length - 1 ? 'Now' : `${v.length - 1 - k} months ago`}: ${v[k].toLocaleString('en-US')}`;
});
/* Swipe left or right on a stage: the next or previous story, or the next league's lineup. */
let sx = 0, sy = 0;
document.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; sx = t.clientX; sy = t.clientY; }, { passive: true });
document.addEventListener('touchend', (e) => {
  const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy; if (Math.abs(dx) < 70 || Math.abs(dy) > 45 || !e.target.closest?.('.stage')) return;
  if (S.view === 'next') step(dx < 0 ? 1 : -1);
  else if (S.view === 'lineup') { const r = RUN.gameday, k = (r.indexOf(S.league) + (dx < 0 ? 1 : -1) + r.length) % r.length; go('lineup', { league: r[k], edge: dx < 0 ? [innerWidth, innerWidth] : [0, 0] }); }
}, { passive: true });
let rs, rw = vw(); addEventListener('resize', () => { if (vw() === rw) return; rw = vw(); clearTimeout(rs); rs = setTimeout(() => render({ pen: false }), 120); });
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => render({ pen: false }));
render({ top: true });
