// App bootstrap, shell, router, and error boundary.
import { div, span, btn, mount, el, toast } from './lib/dom.js';
import { NAV_AREAS } from './data/constants.js';
import { parseHash, navigate, onRoute } from './router.js';
import { loadPersisted, getState, setSession, setSettings, subscribe, NOT_SAVED } from './store.js';
import { getNflState, getLeagues, getPlayers, sleeperStatus, renewOldAnswers, leaguesAreKept } from './api/sleeper.js';
import { onSleeper, pruneKept } from './api/kept.js';
import { stripFor } from './lib/asof.js';
import { startUpdates, updateReady, takeUpdate } from './update.js';
import { newerSeason, mapRenewedLeagues, inheritPatch } from './lib/rollover.js';
import { syncRankings, syncConfigured, isSyncing } from './rankingsync.js';
import { resumeRefresh, isRefreshing, onRefresh } from './refresh.js';
import { FINAL } from './lib/refreshflow.js';
import { ensureActivityPolling } from './activity.js';
import { seasonTypeLabel } from './lib/format.js';
import { requestPersistentStorage } from './store.js';

import * as home from './views/home.js';
import * as leagues from './views/leagues.js';
import * as commish from './views/commish.js';
import * as tools from './views/tools.js';
import * as setup from './views/setup.js';

const AREA_VIEWS = { home, leagues, commish, tools, setup };

let contentEl, navEl, stripEl, headerStatusEl;
let currentCleanup = null;
let loadedAt = 0;     // when the week and the leagues were last asked for
let loadError = null; // why the last try failed
const RELOAD_AFTER_MS = 10 * 60 * 1000;
const KEEP_SCROLL = Symbol('keep scroll');

async function boot() {
  window.__ffccBooting = true; // for js/rescue.js: the header alone does not mean that the app runs
  buildShell();
  mount(contentEl, loadingScreen());
  await loadPersisted();
  requestPersistentStorage(); // best-effort: keep storage durable (fire and forget)
  window.__ffccStarted = true; // the app runs: js/rescue.js and the script in index.html have nothing to do
  if (!window.__ffccLost) try { sessionStorage.removeItem('ffcc:tries'); } catch { /* no storage */ } // a file was lost (index.html): keep counting

  // Online/offline awareness. Back on the net: ask at once for everything that is an old copy.
  window.addEventListener('online', () => { setSession({ online: true }); paintStrip(); askAgain(); });
  window.addEventListener('offline', () => { setSession({ online: false }); paintStrip(); });
  paintStrip();
  // Copies from the phone stood in for Sleeper: say so until it has answered, and then show its answer.
  onSleeper(({ type }) => { paintStrip(); if (type === 'status') retryLater(); else freshSoon(type === 'fresh'); });

  // Whatever goes wrong while loading, the app must leave the loading screen: the error screen offers Try again.
  try { await loadAccount(); } catch (e) { loadError = e?.message || 'Your leagues could not be loaded.'; }
  if (getState().settings.userId) checkNewSeason(); // fire and forget: Home offers the switch when it's ready
  pruneKept().catch(() => {});

  // A finished refresh: every number on the screen may have changed. Not while something is being typed, and not
  // Setup, where a typed token would be lost (its own cards follow the refresh).
  onRefresh((job) => { if (FINAL.has(job.phase) && !inUse()) renderRoute(KEEP_SCROLL); });
  // Automatic rankings from the owner's private repo: on launch and when returning to the app.
  autoSync();
  // iOS keeps the app alive for days: after a while away, ask for the week and the leagues again.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    autoSync();
    if (Date.now() - loadedAt < RELOAD_AFTER_MS) { askAgain(); return; }
    try { await loadAccount(); } catch (e) { loadError = e?.message || 'Your leagues could not be loaded.'; }
    if (parseHash().area !== 'setup') renderRoute(KEEP_SCROLL);
  });

  // Routing.
  onRoute(renderRoute);
  if (!location.hash) location.hash = '#/home';
  renderRoute();
  paintHeaderStatus();

  // Keep activity badge + header live, scoped to their channels only.
  subscribe('activity', paintNav);
  subscribe(['nflState'], paintHeaderStatus);
  subscribe('notSaved', paintStrip);
  // Re-render nav highlight + current view when the league set changes (e.g. connect).
  // A connect that worked also ends an earlier failed load: the error screen must not outlive it.
  subscribe(['leagues'], () => { loadError = null; paintNav(); });
  // Changing the global active league re-renders the current route so league pages reload.
  subscribe('globalLeague', renderRoute);
}

async function loadAccount() {
  const { userId, season } = getState().settings;
  const [nfl, ls] = await Promise.allSettled([getNflState(), userId ? getLeagues(userId, season) : null]);
  loadedAt = Date.now();
  if (nfl.status === 'fulfilled') setSession({ nflState: nfl.value });
  const now = getState().settings;
  if (!userId || now.userId !== userId || now.season !== season) return; // connected to something else meanwhile: a late answer
  const none = !ls.value?.length;
  loadError = ls.status === 'rejected' ? (ls.reason?.message || 'Sleeper did not answer.')
    : none && now.hadLeagues === season ? 'Sleeper sent an empty list of leagues.' : null; // there were some before: no answer, not "0 leagues"
  if (loadError) return;
  const fromPhone = leaguesAreKept(userId, season); // a copy: good enough to show, not to conclude anything new from
  if (!none && now.hadLeagues !== season) setSettings({ hadLeagues: season });
  const carried = fromPhone ? {} : inheritPatch(getState().settings, ls.value); // a renewed league takes its settings along
  if (Object.keys(carried).length) setSettings(carried);
  setSession({ leagues: ls.value || [] });
  getPlayers().catch(() => {});
  ensureActivityPolling();
}

// Something is being typed, or the owner is on Setup, where a typed token would be lost: leave the screen alone.
const inUse = () => parseHash().area === 'setup' || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');

// Sleeper's newer answer has replaced a copy: show it. Several answers come close together, and a finger that is on its way to a
// button must not meet another button there, so it waits for a moment without a touch. When the answer says the same as the copy,
// the screen stays as it is, unless it says somewhere how old things are.
let freshTimer = null, touchedAt = 0, isDifferent = false;
const AGES = ['.age-notes', '.not-confirmed', '.as-of'];
let screenIsOlder = false; // Sleeper has answered, but the screen was left as it is
function freshSoon(different) {
  isDifferent = isDifferent || different;
  clearTimeout(freshTimer);
  freshTimer = setTimeout(async () => {
    if (Date.now() - touchedAt < 700) { freshSoon(false); return; }
    try { await loadAccount(); } catch { /* the screen keeps what it shows, the strip says how old it is */ }
    if (getState().settings.userId) checkNewSeason();
    const paint = isDifferent || AGES.some((x) => contentEl.querySelector(x));
    isDifferent = false;
    if (!paint) return;
    if (!inUse()) renderRoute(KEEP_SCROLL);
    else if (parseHash().area !== 'setup') { screenIsOlder = true; paintStrip(); } // typing: offer it instead
  }, 150);
}
for (const type of ['pointerdown', 'pointerup', 'pointercancel']) document.addEventListener(type, () => { touchedAt = Date.now(); }, { capture: true, passive: true });

// While old copies are on the screen and Sleeper does not answer: ask again after 15 seconds, then twice as long each time up to 2 minutes.
let retryTimer = null, retries = 0;
const oldOnScreen = () => { const s = sleeperStatus(); return s.since != null || s.injuriesSince != null || s.gamesSince != null; };
function retryLater() {
  const s = sleeperStatus();
  if (!oldOnScreen()) { clearTimeout(retryTimer); retryTimer = null; retries = 0; return; }
  if (retryTimer || s.asking || s.injuriesAsking || s.gamesAsking) return;
  retryTimer = setTimeout(() => { retryTimer = null; retries++; if (document.visibilityState === 'visible') askAgain(); }, Math.min(120, 15 * 2 ** retries) * 1000);
}
function askAgain(tapped = false) { if (oldOnScreen() && getState().session.online) renewOldAnswers({ tapped }).catch(() => {}).finally(retryLater); }

const loadingScreen = () => div({ class: 'loading' }, div({ class: 'spinner' }), span({}, 'Loading your leagues…'));

function loadErrorScreen() {
  return div({ class: 'recovery' },
    div({ class: 'recovery-title' }, '⚠ Your leagues could not be loaded'),
    div({ class: 'recovery-msg muted' }, loadError),
    div({ class: 'btn-row' }, btn({ class: 'btn btn-primary', onclick: async () => {
      mount(contentEl, loadingScreen());
      try { await loadAccount(); } catch (e) { loadError = e?.message || 'Your leagues could not be loaded.'; }
      if (!loadError && getState().settings.userId) checkNewSeason();
      renderRoute();
    } }, 'Try again')));
}

function buildShell() {
  const app = document.getElementById('app');
  stripEl = div({ class: 'strip', role: 'status', 'aria-live': 'polite', hidden: true });
  headerStatusEl = div({ class: 'header-status' });
  // Opens the Sleeper mobile app via its custom URL scheme.
  const sleeperBtn = el('a', { class: 'btn btn-sm header-sleeper', href: 'sleeper://',
    title: 'Open the Sleeper app' }, 'Sleeper');
  const header = el('header', { class: 'app-header' },
    div({ class: 'app-title' }, '🏈 Command Center'),
    div({ class: 'header-right' }, headerStatusEl, sleeperBtn),
  );
  contentEl = el('main', { class: 'app-content' });
  navEl = el('nav', { class: 'app-nav' });
  mount(app, header, contentEl, stripEl, navEl);
  paintNav();
}

// One line above the tab bar, on every screen and in sight while scrolling: how old the screen is when it is not current, and
// whether a newer version of the app is ready. It floats, so nothing moves under a finger when it comes or goes.
function paintStrip() {
  const { online, notSaved } = getState().session;
  const line = stripFor({ online, notSaved: notSaved ? NOT_SAVED : '', ...sleeperStatus() });
  const older = !line && screenIsOlder;
  const update = updateReady() && !notSaved; // never hidden behind another message: the new version may be what makes that one go away. Opening again would lose what could not be saved.
  stripEl.hidden = !line && !older && !update;
  document.body.classList.toggle('has-strip', !stripEl.hidden);
  if (stripEl.hidden) { mount(stripEl); return; }
  stripEl.className = `strip strip-${line?.tone || 'info'}`;
  const text = [line?.text, older && 'Sleeper has answered. This screen still shows what was there before.', update && 'A new version of the app is ready.'].filter(Boolean).join(' ');
  mount(stripEl, span({ class: 'strip-text' }, text), div({ class: 'strip-btns' },
    older ? btn({ class: 'btn btn-sm', onclick: () => renderRoute(KEEP_SCROLL) }, 'Show') : null,
    line?.retry ? btn({ class: 'btn btn-sm', onclick: () => { retries = 0; askAgain(true); } }, 'Try again') : null,
    update ? btn({ class: 'btn btn-sm strip-update', onclick: () => takeUpdate() }, line || older ? 'Update app' : 'Update') : null));
}

function paintHeaderStatus() {
  const { session, settings } = getState();
  mount(headerStatusEl,
    span({ class: 'hs-season' }, session.nflState ? seasonTypeLabel(session.nflState) : ''),
  );
}

function paintNav() {
  const { area } = parseHash();
  const { activity } = getState();
  mount(navEl, ...NAV_AREAS.map((a) => {
    const isLeagues = a.id === 'leagues';
    const badge = isLeagues && activity.unseen > 0
      ? span({ class: 'nav-badge' }, String(activity.unseen > 99 ? '99+' : activity.unseen))
      : null;
    return btn({ class: 'nav-btn' + (a.id === area ? ' active' : ''), onclick: () => navigate(a.id) },
      span({ class: 'nav-icon' }, a.icon),
      span({ class: 'nav-label' }, a.label),
      badge,
    );
  }));
}

// Error boundary around each route render.
function renderRoute(how) {
  const { area, sub } = parseHash();
  paintNav();
  if (screenIsOlder) { screenIsOlder = false; paintStrip(); }
  if (currentCleanup) { try { currentCleanup(); } catch {} currentCleanup = null; }
  const view = AREA_VIEWS[area] || home;
  try {
    if (loadError && !getState().session.leagues.length && area !== 'setup') { mount(contentEl, loadErrorScreen()); return; }
    const cleanup = view.render(contentEl, sub);
    if (typeof cleanup === 'function') currentCleanup = cleanup;
  } catch (err) {
    console.error('Render error:', err);
    mount(contentEl, recoveryScreen(err));
  }
  if (how !== KEEP_SCROLL) window.scrollTo?.(0, 0);
}

function recoveryScreen(err) {
  return div({ class: 'recovery' },
    div({ class: 'recovery-title' }, '⚠ Something went wrong'),
    div({ class: 'recovery-msg muted' }, String(err?.message || err)),
    div({ class: 'btn-row' },
      btn({ class: 'btn btn-primary', onclick: () => renderRoute() }, 'Reload this screen'),
      btn({ class: 'btn', onclick: () => { location.hash = '#/home'; } }, 'Go home'),
    ),
  );
}

// Last-resort global error boundary.
window.addEventListener('error', (e) => {
  if (contentEl && !contentEl.hasChildNodes()) mount(contentEl, recoveryScreen(e.error || e.message));
});

// The copy of the app on the phone, and new versions of it. Harmless if unsupported.
startUpdates({ onChange: () => { if (stripEl) paintStrip(); }, isBusy: () => inUse() || isRefreshing() || isSyncing() || !!getState().session.notSaved });

boot();

// Once Sleeper has leagues for a newer season (renewed in the offseason under new
// league ids), Home offers to switch and carry each league's settings across.
async function checkNewSeason() {
  const { settings, session } = getState();
  if (loadError) return; // this season's leagues are not known: every renewed league would be counted as a new one
  const season = newerSeason(session.nflState, settings.season);
  if (!season) return;
  try {
    const next = await getLeagues(settings.userId, season);
    if (!next || !next.length) return;
    const idMap = mapRenewedLeagues(getState().session.leagues, next);
    setSession({ rollover: { season, leagues: next, idMap } });
    if (parseHash().area === 'home') renderRoute();
  } catch { /* not ready yet; try again next launch */ }
}

async function autoSync() {
  if (isRefreshing()) { resumeRefresh(); return; } // it syncs by itself when the PC is finished
  if (!syncConfigured()) return;
  const r = await syncRankings();
  if (r.applied?.length) {
    toast(r.message, 'success');
    if (parseHash().area === 'leagues') renderRoute(KEEP_SCROLL); // Home listens for new rankings itself
  } else if (r.newChecks) { // nothing new in the lists, but how current they are has changed
    if (['home', 'leagues'].includes(parseHash().area)) renderRoute(KEEP_SCROLL);
  } else if (r.error && !r.repeated) toast(r.message, 'error');
}
