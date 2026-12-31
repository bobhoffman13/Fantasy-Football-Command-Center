// App bootstrap, shell, router, and error boundary.
import { div, span, btn, mount, el, toast } from './lib/dom.js';
import { NAV_AREAS } from './data/constants.js';
import { parseHash, navigate, onRoute } from './router.js';
import { loadPersisted, getState, setSession, setSettings, subscribe, NOT_SAVED } from './store.js';
import { getNflState, getLeagues, getPlayers } from './api/sleeper.js';
import { newerSeason, mapRenewedLeagues, inheritPatch } from './lib/rollover.js';
import { syncRankings, syncConfigured } from './rankingsync.js';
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
import * as tradelab from './views/tradelab.js';

const AREA_VIEWS = { home, leagues, commish, tools, setup, tradelab };

let contentEl, navEl, bannerEl, headerStatusEl;
let currentCleanup = null;
let loadedAt = 0;     // when the week and the leagues were last asked for
let loadError = null; // why the last try failed
const RELOAD_AFTER_MS = 10 * 60 * 1000;
const KEEP_SCROLL = Symbol('keep scroll');

async function boot() {
  buildShell();
  mount(contentEl, loadingScreen());
  await loadPersisted();
  requestPersistentStorage(); // best-effort: keep storage durable (fire and forget)

  // Online/offline awareness.
  window.addEventListener('online', () => { setSession({ online: true }); paintBanner(); });
  window.addEventListener('offline', () => { setSession({ online: false }); paintBanner(); });
  paintBanner();

  // Whatever goes wrong while loading, the app must leave the loading screen: the error screen offers Try again.
  try { await loadAccount(); } catch (e) { loadError = e?.message || 'Your leagues could not be loaded.'; }
  if (getState().settings.userId) checkNewSeason(); // fire and forget: Home offers the switch when it's ready

  // A finished refresh: every number on the screen may have changed. Not while something is being typed, and not
  // Setup, where a typed token would be lost (its own cards follow the refresh).
  onRefresh((job) => { if (FINAL.has(job.phase) && parseHash().area !== 'setup' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) renderRoute(KEEP_SCROLL); });
  // Automatic rankings from the owner's private repo: on launch and when returning to the app.
  autoSync();
  // iOS keeps the app alive for days: after a while away, ask for the week and the leagues again.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    autoSync();
    if (Date.now() - loadedAt < RELOAD_AFTER_MS) return;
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
  subscribe('notSaved', paintBanner);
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
  if (!none && now.hadLeagues !== season) setSettings({ hadLeagues: season });
  const carried = inheritPatch(getState().settings, ls.value); // a renewed league takes its settings along
  if (Object.keys(carried).length) setSettings(carried);
  setSession({ leagues: ls.value || [] });
  getPlayers().catch(() => {});
  ensureActivityPolling();
}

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
  bannerEl = div({ class: 'offline-banner', style: { display: 'none' } });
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
  mount(app, bannerEl, header, contentEl, navEl);
  paintNav();
}

function paintBanner() {
  const { online, notSaved } = getState().session;
  bannerEl.style.display = online && !notSaved ? 'none' : 'block';
  bannerEl.textContent = !online ? '⚠ Offline — showing cached data where available.' : notSaved ? `⚠ ${NOT_SAVED}` : '';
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

// Register the service worker (network-first; prevents post-deploy cache skew,
// enables offline launch). Harmless if unsupported.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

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
