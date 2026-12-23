// Service worker, weak signal, storage and hostile names, in real Chromium with the app's own service worker running.
//   node research/ffcc-2027/a-audit/platform/browser/offline.mjs       writes results/offline.json, storage.json, injection.json
import { readFileSync } from 'node:fs';
import { openLab, settle, go, screenText, save, bigPlayers, LEAGUES, SCREENS, ROOT } from './lab.mjs';

const only = process.argv[2];
const results = {};
const log = (name, r) => { console.log(name, JSON.stringify(r)); return r; };
const shown = (page) => page.evaluate(() => (document.querySelector('.app-content')?.hasChildNodes() ? 'app starts' : 'blank screen'));
// Files the service worker has saved, whatever it calls its store.
const savedFiles = (page) => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat());
const firstLines = async (page) => (await screenText(page).catch(() => '')).split('\n').filter(Boolean).slice(0, 3).join(' | ');
// Time from opening the app until something, and until all league cards, are on the screen.
async function start(page, limit = 30000) {
  const home = new URL('/', page.url()).href;
  await page.goto('about:blank');
  const t = Date.now();
  page.goto(home, { waitUntil: 'commit', timeout: limit }).catch(() => {});
  const wait = (sel) => page.waitForFunction(sel, null, { timeout: Math.max(1, limit - (Date.now() - t)), polling: 50 }).then(() => Date.now() - t, () => null);
  return { first_content_ms: await wait(() => document.querySelector('.app-content')?.hasChildNodes()), home_complete_ms: await wait(() => document.querySelectorAll('.lc-stats').length === 5) };
}

if (!only || only === 'offline') {
  const out = {};
  for (const [name, cacheControl, visits] of [['one_visit', 'max-age=0', 1], ['two_visits', 'max-age=0', 2]]) {
    const lab = await openLab({ leagues: 5, cacheControl });
    const page = await lab.phone({ sw: 'allow' });
    await page.goto(lab.base); await settle(page);
    await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(400);
    if (visits > 1) { await lab.seed(page); await go(page, 'leagues/lineup', LEAGUES[0]); await go(page, 'home'); }
    const cached = (await savedFiles(page)).filter((u) => u.endsWith('.js')).length;
    lab.app.up = false; lab.api.status = () => 'drop'; lab.pull(); await page.context().setOffline(true);
    await page.reload().catch(() => {}); await page.waitForTimeout(1500);
    const r = { modules_saved_of_47: cached, offline_start: await shown(page) };
    if (r.offline_start === 'app starts' && visits > 1) {
      r.banner = await page.locator('.offline-banner').innerText();
      r.home = await firstLines(page); r.leagues_shown = (await screenText(page)).match(/(\d+)\nLeagues/i)?.[1];
      await go(page, 'leagues/lineup'); r.lineup = await firstLines(page);
      await go(page, 'setup'); r.rankings_still_there = /Smoke Rankings/.test(await screenText(page));
    }
    out[name] = log(name, r); await lab.close();
  }
  { // The same signal, with the app already saved on the phone.
    const lab = await openLab({ leagues: 5, cacheControl: 'max-age=0' });
    const page = await lab.phone({ sw: 'allow' });
    await lab.seed(page); await go(page, 'home');
    out.start_time = { good_signal: await start(page) };
    lab.app.delay = 400; lab.api.delay = () => 400; lab.app.kbps = 400;
    out.start_time.weak_signal_400ms_400kbps = await start(page);
    lab.app.delay = 1500; lab.api.delay = () => 1500;
    out.start_time.very_weak_signal_1500ms_400kbps = await start(page, 60000);
    lab.app.kbps = 0; lab.app.up = 'hang'; // full bars, but GitHub Pages never answers (stadium, captive portal); refresh.mjs has the same for Sleeper
    out.start_time.website_of_the_app_does_not_answer = { limit_s: 20, ...(await start(page, 20000)) };
    log('start_time', out.start_time); await lab.close();
  }
  // Updates. GitHub Pages lets the browser keep each file for 10 minutes. A release changes main.js, store.js and (where it exists) the version in sw.js.
  const release = (n) => (p, body) => {
    if (p.endsWith('/main.js')) return body.replace('Command Center', `NEW VERSION ${n}`).replace('import { parseHash,', "import { addedInNewVersion } from './store.js';\nimport { parseHash,");
    if (p.endsWith('/store.js')) return `${body}\nexport const addedInNewVersion = ${n};\n`;
    if (p.endsWith('/sw.js')) return body.replace(/VERSION = '[^']*'/, `VERSION = 'release${n}'`);
    return null;
  };
  const shownVersion = async (page) => ((await page.locator('.app-title').count()) ? ((await page.locator('.app-title').innerText()).match(/NEW VERSION \d/)?.[0] || 'old version') : 'blank screen, no message');
  // A start on the phone: the app was closed and is opened again.
  let page;
  const openAgain = async (lab) => { const context = page.context(); await page.close(); page = await lab.phone({}, context); await page.goto(lab.base, { waitUntil: 'commit' }); await page.waitForTimeout(2500); return shownVersion(page); };
  out.updates = {};
  for (const [name, headers] of [['all_files_kept_10_minutes', undefined], ['main_js_expired_first', (p) => ({ 'cache-control': p.endsWith('/main.js') ? 'max-age=0' : 'max-age=600' })]]) {
    const lab = await openLab({ leagues: 5 });
    if (headers) lab.app.headers = headers;
    page = await lab.phone({ sw: 'allow' });
    await lab.seed(page); await openAgain(lab); await openAgain(lab);
    const before = (await savedFiles(page)).length;
    lab.app.edit = release(1);
    const reload = async () => { await page.reload({ waitUntil: 'commit' }); await page.waitForTimeout(2500); return shownVersion(page); };
const r = { reloaded_three_times: [await reload(), await reload(), await reload()] };
    r.then_closed_and_opened_three_times = [await openAgain(lab), await openAgain(lab), await openAgain(lab)];
    if (!headers) {
      lab.app.headers = { 'cache-control': 'max-age=0' };
      for (let v = 3; v < 6; v++) { lab.app.edit = release(v); await openAgain(lab); await openAgain(lab); }
      r.saved_files_before_and_after_five_releases = [before, (await savedFiles(page)).length];
    }
    out.updates[name] = log(name, r); await lab.close();
  }
  save('offline.json', out, { leagues: 5, note: 'Chromium; iOS follows the same service worker rules but its timing differs. Delay is per request; HTTP/2 like GitHub Pages.' });
}

if (!only || only === 'storage') {
  const out = {};
  const lab = await openLab({ leagues: 5, players: bigPlayers() });
  const page = await lab.phone();
  await lab.seed(page); await go(page, 'leagues/lineup', LEAGUES[0]); await page.waitForTimeout(500);
  out.sizes = log('sizes', await page.evaluate(async () => {
    const { idbGet } = await import('/js/lib/idb.js');
    const kb = (v) => Math.round(JSON.stringify(v ?? '').length / 1024);
    return { settings_kb: kb(localStorage.getItem('ffcc:settings')), profiles_kb: kb(await idbGet('profiles')), weekly_kb: kb(await idbGet('weeklyRankings')), player_database_kb: kb(await idbGet('playerCache')), browser_estimate_kb: Math.round((await navigator.storage.estimate()).usage / 1024) };
  }));
  { // Real quota errors. The limit is set before the first write: Chromium remembers the free space for a while.
    const small = await openLab({ leagues: 2 });
    const p = await small.phone();
    await (await p.context().newCDPSession(p)).send('Storage.overrideQuotaForOrigin', { origin: new URL(small.base).origin, quotaSize: 600000 });
    await small.seed(p);
    const has = () => p.evaluate(async () => (await import('/js/store.js')).getProfiles().some((x) => x.name === 'Too big'));
    out.storage_full = await p.evaluate(async () => {
      const store = await import('/js/store.js');
      const { idbSet } = await import('/js/lib/idb.js');
      const rows = Array.from({ length: 9000 }, (_, i) => ({ rank: i, name: `Synthetic ${i} ${'x'.repeat(300)}`, pos: 'WR' }));
      const within = (promise) => Promise.race([promise, new Promise((r) => setTimeout(() => r('no answer within 5 s'), 5000))]);
      const events = await new Promise((done) => { // what the browser itself reports for such a write
        const seen = []; const open = indexedDB.open('ffcc', 1);
        open.onsuccess = () => { const tx = open.result.transaction('kv', 'readwrite'); const req = tx.objectStore('kv').put(rows, 'probe'); req.onerror = (e) => { seen.push('request error'); e.preventDefault?.(); }; req.onsuccess = () => seen.push('request success'); tx.onerror = () => seen.push('transaction error'); tx.onabort = () => { seen.push(`transaction abort (${tx.error?.name})`); setTimeout(() => done(seen), 50); }; tx.oncomplete = () => { seen.push('complete'); done(seen); }; };
      });
      const upload = await within(store.addProfile({ name: 'Too big', type: 'dynasty', rows }).then(() => 'answered as if saved', () => 'answered with an error'));
      return { quota_bytes: (await navigator.storage.estimate()).quota, browser_events: events, upload, message_on_screen: /Not saved/i.test(document.body.innerText), low_level_result: await within(idbSet('probe2', rows)) };
    });
    out.storage_full.shown_in_app = await has();
    await p.reload(); await settle(p); out.storage_full.there_after_restart = await has();
    log('storage_full', out.storage_full); await small.close();
  }
  // A second window open while everything is cleared.
  const second = await page.context().newPage(); await second.goto(lab.base); await settle(second);
  await second.evaluate(async () => { await (await import('/js/lib/idb.js')).idbGet('profiles'); });
  out.clear_all_with_second_window = log('clear', await page.evaluate(async () => {
    await (await import('/js/store.js')).clearAllData();
    const dbs = await indexedDB.databases();
    return { database_deleted: !dbs.some((d) => d.name === 'ffcc'), settings_deleted: localStorage.length === 0 };
  }));
  await second.close();
  // A damaged backup file, restored through the app's own function, then a normal start.
  const p2 = await lab.phone(); await lab.seed(p2);
  const answer = await p2.evaluate(async () => (await import('/js/store.js')).importBackup({ app: 'ffcc', settings: { userId: '900000000000000001', season: '2026', leagueTypes: null, legacyRankings: null } }).then(() => 'accepted', () => 'refused'));
  await p2.reload(); await p2.waitForTimeout(800);
  const crash = async (r) => { await go(p2, r); return (await p2.locator('.recovery').count()) ? 'crash screen' : 'works'; };
  out.after_damaged_backup = log('damaged', { the_file_is: answer, home: await crash('home'), setup: await crash('setup'), lineup: await crash('leagues/lineup') });
  await lab.close();
  save('storage.json', out, { player_database: 'synthetic, 11,000 players, 5 MB' });
}

if (!only || only === 'injection') for (const letters of [30, 140]) {
  const EVIL = ['<img src=x onerror="window.__hacked=1">', '"><script>window.__hacked=1</script>', 'javascript:window.__hacked=1', '${window.__hacked=1}', "'); window.__hacked=1; ('", '__proto__', 'constructor'];
  const LONG = 'W'.repeat(letters), RTL = '\u202Eevil\u202C \u0645\u0631\u062D\u0628\u0627', ZALGO = 'Z\u0337\u0321\u034Ealgo'.repeat(6);
  const lab = await openLab({ leagues: 2 });
  const nasty = [...EVIL, LONG, RTL, ZALGO];
  const fx = (p) => JSON.parse(readFileSync(`${ROOT}test/smoke/fixtures/${p}`, 'utf8'));
  const players = fx('players.json'); Object.values(players).forEach((p, i) => { if (i % 3 === 0) p.full_name = nasty[(i / 3) % nasty.length]; if (i % 5 === 0) { p.injury_status = '<b>Out</b>'; p.team = '<i>X</i>'; } });
  lab.api.body = (p) => {
    let m;
    if (p === '/players/nfl') return JSON.stringify(players);
    if (/leagues\/nfl\/2026/.test(p)) return JSON.stringify(fx('leagues-2026.json').map((l, i) => ({ ...l, name: i ? LONG : `${EVIL[0]} dynasty`, metadata: { division_1: EVIL[1] } })));
    if ((m = p.match(/^\/league\/(\d+)\/users$/))) return JSON.stringify(fx(`league-${m[1]}/users.json`).map((u, i) => ({ ...u, display_name: nasty[i % nasty.length], metadata: { team_name: nasty[(i + 1) % nasty.length] } })));
    return null;
  };
  const page = await lab.phone();
  let dialogs = 0; page.on('dialog', (d) => { dialogs++; d.dismiss(); });
  await lab.seed(page);
  await page.evaluate(async (names) => { // names as they would arrive in a rankings file
    const store = await import('/js/store.js'); const csv = await import('/js/lib/csv.js');
    const q = (s) => `"${s.replaceAll('"', '""')}"`;
    const p = await store.addProfile({ name: names[0], type: 'dynasty', rows: csv.parseRankingsCsv(['Rank,Player,Position,Team', ...names.map((n, i) => `${i + 1},${q(n)},${q('<u>WR</u>')},${q('<s>DET</s>')}`)].join('\n')).rows });
    const s = await store.addWeeklySet({ name: names[1], file: { label: names[0], week: 15, rows: csv.parseWeeklyRankingsCsv(['Player,Position,Week,Projected Points,Opponent', ...names.map((n, i) => `${q(n)},WR,15,${30 - i},${q('<img src=x>')}`)].join('\n')).rows } });
    for (const l of store.getState().session.leagues) { store.updateMap('assignments', l.league_id, p.id); store.updateMap('weeklyAssignments', l.league_id, s.id); }
  }, nasty);
  const screens = {};
  for (const league of LEAGUES.slice(0, 2)) for (const s of SCREENS) {
    await go(page, s, league);
    if (s === 'home') { for (const t of await page.locator('.lc-toggle').all()) await t.click(); await settle(page); }
    const r = await page.evaluate(() => {
      const main = document.querySelector('#app');
      return { ran: !!window.__hacked, injected: main.querySelectorAll('img, script, b, i, u, s, iframe').length, sideways_px: Math.max(0, document.documentElement.scrollWidth - innerWidth), crash: !!main.querySelector('.recovery'), escaped_names_visible: main.innerText.includes('<img src=x onerror') };
    });
    const k = screens[s]; screens[s] = k ? { ...r, sideways_px: Math.max(k.sideways_px, r.sideways_px), injected: k.injected + r.injected, ran: k.ran || r.ran, crash: k.crash || r.crash, escaped_names_visible: k.escaped_names_visible || r.escaped_names_visible } : r;
  }
  const v = Object.values(screens);
  const out = { screens_tested: v.length, code_ran: v.some((x) => x.ran) || dialogs > 0, elements_injected: v.reduce((a, x) => a + x.injected, 0), crash_screens: Object.keys(screens).filter((k) => screens[k].crash), hostile_name_visible_as_plain_text_on: Object.keys(screens).filter((k) => screens[k].escaped_names_visible), sideways_scroll: Object.fromEntries(Object.entries(screens).filter(([, x]) => x.sideways_px > 2).map(([k, x]) => [k, x.sideways_px])), page_errors: [...new Set(lab.problems)].slice(0, 5) };
  if (letters < 140) { results.sideways_scroll_with_a_30_letter_word = out.sideways_scroll; await lab.close(); continue; }
  // Would a strict content policy (a second lock, and a cheap one) break anything?
  const strict = await lab.phone(); const blocked = [];
  await strict.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => { (window.__csp ||= []).push(`${e.violatedDirective}: ${e.blockedURI}`); }));
  lab.api.body = () => null;
  lab.app.headers = { 'cache-control': 'no-store', 'content-security-policy': `default-src 'self'; connect-src 'self' ${lab.apiBase}; img-src 'self' data:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'` };
  await lab.seed(strict);
  for (const s of SCREENS) { await go(strict, s, LEAGUES[0]); blocked.push(...await strict.evaluate(() => (window.__csp || []).splice(0))); }
  out.strict_content_policy = { screens_tested: SCREENS.length, violations: [...new Set(blocked)], crash_screens: await strict.locator('.recovery').count() };
  log('injection', out); await lab.close();
  save('injection.json', { ...out, ...results, per_screen: screens }, { hostile_values: 'HTML, script, template and prototype strings, a 140-letter word, right-to-left and stacked characters in player, team, league, manager, division, file and set names' });
}
