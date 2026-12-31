// Rankings downloader: logs in to PlayerProfiler with the owner's own account in a hidden
// browser and saves the rankings they pay for into a local folder. Personal use only:
// files, login and logs stay on this PC and never go to the (public) repository.
//
//   node tools/rankings-fetch/fetch.mjs              what is due now (the timer runs this hourly)
//   node tools/rankings-fetch/fetch.mjs --force      everything now
//   node tools/rankings-fetch/fetch.mjs --only=dynasty   just that group (weekly | dynasty | all), due or not
//   node tools/rankings-fetch/fetch.mjs --discover   log in, record each page's controls and a
//                                                    screenshot into <folder>/_discover/
//
// Settings (outside the repo):
//   ~/.config/ffcc-rankings/credentials.env   PP_USER=... and PP_PASS=...   (the owner fills it in)
//   FFCC_RANKINGS_DIR                         output folder, default ~/rankings
//   FFCC_DATA_REPO_DIR                        clone of the PRIVATE repo bobhoffman13/ffcc-rankings-data,
//                                             default ~/.local/share/ffcc-rankings/data-repo; the app on the
//                                             phone reads the newest files from there. Skipped if absent.
//   ~/.config/ffcc-rankings/refresh.json      optional: { "dynastyCadence": "weekly" | "daily" } (FFCC_REFRESH_CONFIG)
//   FFCC_PROVIDER_URL                         tests only: an invented provider on this computer (127.0.0.1)
// One run at a time: every run holds a kernel lock (flock) that disappears with the process,
// so a killed run never blocks the next one.
// Heavy (starts Chromium): runs only when `ai-mode mode` says ai; otherwise it logs
// "deferred" and the next hourly run tries again.

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync, renameSync, statSync, appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dueGroups, localDate, weeklyPaths, dynastyPaths, weeklyFoldersToPrune, checkCsv, syncFiles, buildManifest, missingParams, columnProblem, recordCheck, seedChecks, checkedRecently, scopeGroups, triesToday, MAX_TRIES_PER_DAY } from './schedule.mjs';
import { parseWeeklyRankingsCsv, parseRankingsCsv } from '../../js/lib/csv.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.FFCC_RANKINGS_DIR || join(homedir(), 'rankings');
const CRED_FILE = process.env.FFCC_CREDENTIALS_FILE || join(homedir(), '.config', 'ffcc-rankings', 'credentials.env');
const PROFILE = process.env.FFCC_BROWSER_PROFILE || join(homedir(), '.local', 'share', 'ffcc-rankings', 'browser-profile'); // the site's login ends with the browser, so each run signs in
const STATE_FILE = join(ROOT, 'state.json');
const LOG_FILE = join(ROOT, 'fetch.log');
const DATA_REPO = process.env.FFCC_DATA_REPO_DIR || join(homedir(), '.local', 'share', 'ffcc-rankings', 'data-repo'); // private repo the app reads
const SITE = 'https://www.playerprofiler.com';
const TEST_SITE = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.FFCC_PROVIDER_URL || '') ? process.env.FFCC_PROVIDER_URL : null;
const at = (url) => (TEST_SITE ? url.replace(SITE, TEST_SITE) : url);
const LOGIN_URL = at(`${SITE}/login/`);
const CONFIG = readJson(process.env.FFCC_REFRESH_CONFIG || join(homedir(), '.config', 'ffcc-rankings', 'refresh.json'), {});
const LOCK_FILE = join(ROOT, 'run.lock');
const LOCK_BUSY = 75;
process.umask(0o077); // lists, state and log are for the owner only
const PARSERS = { weekly: parseWeeklyRankingsCsv, season: parseRankingsCsv };

const args = new Set(process.argv.slice(2));
const FORCE = args.has('--force');
const DISCOVER = args.has('--discover');
const value = (name) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const JOB = value('job') || null; // started by the refresh service: progress lines on stdout
const SCOPE = value('only') || null;
const ONLY = SCOPE ? scopeGroups(SCOPE) : null;
if (SCOPE && !ONLY) { console.error('--only must be weekly, dynasty or all'); process.exit(2); }

// One line per step for the refresh service (service.mjs); silent in a normal run.
function step(state, extra = {}) { if (JOB) console.log(`@@${JSON.stringify({ state, ...extra })}`); }

function log(msg) {
  // First line only: the details of a browser error can contain what was typed, the password included.
  const line = `${new Date().toISOString()} ${String(msg).split('\n')[0]}`;
  console.log(line);
  try { mkdirSync(ROOT, { recursive: true }); appendFileSync(LOG_FILE, line + '\n'); } catch { /* console is enough */ }
}

const sha = (text) => createHash('sha256').update(text).digest('hex');

function readJson(path, fallback) {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return fallback; }
}

function writeFile(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, text); // whole or not at all: a killed run never leaves half a file
  renameSync(`${path}.tmp`, path);
}

function credentials() {
  if (!existsSync(CRED_FILE)) throw new Error(`no credentials file: ${CRED_FILE}`);
  const env = {};
  for (const line of readFileSync(CRED_FILE, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  if (!env.PP_USER || !env.PP_PASS) throw new Error(`PP_USER and PP_PASS must both be set in ${CRED_FILE}`);
  return { user: env.PP_USER, pass: env.PP_PASS };
}

// Can the site's name be resolved? (No request to the site itself.) Gives up after 10 s.
async function networkUp() {
  const timeout = new Promise((resolve) => setTimeout(() => resolve(false), 10000).unref());
  return Promise.race([lookup(new URL(LOGIN_URL).hostname).then(() => true, () => false), timeout]);
}

function aiMode() {
  try { execFileSync('ai-mode', ['mode'], { stdio: 'ignore' }); return true; } catch { return false; }
}

async function ensureLoggedIn(page) {
  await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded' });
  if (!(await page.locator('#user_login').count())) return; // already signed in (no form shown)
  const { user, pass } = credentials();
  await page.fill('#user_login', user);
  await page.fill('#user_pass', pass);
  await Promise.all([
    page.waitForLoadState('domcontentloaded'),
    page.click('input[name="submit"]'),
  ]);
  await page.waitForTimeout(1500);
  if (await page.locator('#user_pass').count()) throw new Error('login failed (still on the login form): check the credentials file');
}

const LINK = 'a[href*="download.php"]';

// The page's Download link, which carries the chosen scoring in its address.
async function downloadHref(page) {
  return page.locator(LINK).first().getAttribute('href');
}

// Click each scoring choice and wait until the Download link reflects it. A choice that
// changes nothing is an error: the site defaults to full PPR / 1QB, and a file with the
// wrong scoring would look perfectly normal.
async function runSteps(page, steps) {
  for (const name of steps || []) {
    const before = await downloadHref(page);
    await page.getByRole('button', { name, exact: true }).click();
    await page.waitForFunction(([sel, old]) => document.querySelector(sel)?.getAttribute('href') !== old, [LINK, before], { timeout: 15_000 })
      .catch(() => { throw new Error(`choosing "${name}" did not change the download link`); });
  }
}

async function download(page, target) {
  await page.goto(at(target.url), { waitUntil: 'load' });
  await page.locator(LINK).first().waitFor({ timeout: 20_000 })
    .catch(() => { throw new Error('no Download button (logged out, or the page changed; run --discover)'); });
  await runSteps(page, target.steps);
  const href = await downloadHref(page);
  const missing = missingParams(href, target.expect);
  if (missing.length) throw new Error(`wrong download link, missing ${missing.join(', ')}: ${href}`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), page.locator(LINK).first().click()]);
  return readFileSync(await dl.path(), 'utf8');
}

async function discover(page) {
  const out = join(ROOT, '_discover');
  mkdirSync(out, { recursive: true });
  const targets = readJson(join(HERE, 'targets.json'), {});
  for (const t of [...(targets.weekly || []), ...(targets.dynasty || [])]) {
    await page.goto(at(t.url), { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);
    const controls = await page.evaluate(() => {
      const pick = (sel) => [...document.querySelectorAll(sel)].map((e) => ({
        tag: e.tagName.toLowerCase(), text: (e.innerText || e.value || '').trim().slice(0, 80),
        id: e.id || undefined, name: e.getAttribute('name') || undefined, href: e.getAttribute('href') || undefined,
        options: e.tagName === 'SELECT' ? [...e.options].map((o) => o.text.trim()) : undefined,
      })).filter((x) => x.text || x.options || x.id);
      return {
        url: location.href,
        title: document.title,
        buttons: pick('button, input[type=button], input[type=submit], [role=button]'),
        selects: pick('select'),
        downloadish: pick('a[href*="csv" i], a[download], a[href*="export" i], a[href*="download" i]'),
        tabs: pick('[role=tab], .tab, .tabs a'),
      };
    });
    writeFile(join(out, `${t.name}.json`), JSON.stringify(controls, null, 2));
    await page.screenshot({ path: join(out, `${t.name}.png`), fullPage: false });
    log(`discover ${t.name}: ${controls.buttons.length} buttons, ${controls.selects.length} selects, ${controls.downloadish.length} download links`);
  }
}

async function main() {
  const now = new Date();
  const state = readJson(STATE_FILE, {});
  const targets = readJson(join(HERE, 'targets.json'), {});
  const pathOf = (group, t) => `${group}/${t.name}.csv`;
  // Runs from before these records existed: the time of the last successful check is still known per group.
  state.checks = seedChecks(state, targets);
  let due = DISCOVER ? [] : dueGroups(now, state, { force: FORCE, only: ONLY, cadence: CONFIG.dynastyCadence });
  // A refresh asked for by hand waited for the lock, or came right after another run: what was just checked is not asked for again.
  const outcome = []; // per file: { path, changed, sha256, checkedAt } or { path, error }
  if (JOB) {
    for (const g of due.filter((x) => checkedRecently(state, x, now))) {
      for (const f of syncFiles(ROOT, targets).filter((x) => x.kind === g && existsSync(x.from))) {
        outcome.push({ path: f.to, changed: false, sha256: sha(readFileSync(f.from, 'utf8')), checkedAt: state.checks[f.to]?.checkedAt });
      }
    }
    due = due.filter((g) => !checkedRecently(state, g, now));
  }
  // Files that were checked but could not be published are sent without asking the provider for them again,
  // and whatever stops the download below (gaming mode, too many failures) does not stop them.
  if (!DISCOVER && !JOB && due.length && state.unpublished) publish(state);
  if (!DISCOVER && !due.length && (JOB || state.unpublished)) {
    step('publishing');
    if (!publish(state)) step('done', { files: outcome, changed: false });
    else { step('failed', { code: 'publish_failed', message: PUBLISH_FAILED }); process.exitCode = 1; }
    return;
  }
  if (!DISCOVER && !due.length) return; // nothing due: quiet exit, no browser
  // Failures asked for by hand are counted apart: they must not use up the schedule's tries on a Sunday morning.
  const TRIES = JOB ? 'jobTries' : 'tries';
  const tries = triesToday({ tries: state[TRIES] }, localDate(now));
  if (!DISCOVER && !FORCE && tries >= MAX_TRIES_PER_DAY) { step('failed', { code: 'too_many_failures', message: `It failed ${tries} times today. The PC tries again tomorrow.` }); return; } // failed enough today
  if (!aiMode()) { step('unavailable', { code: 'pc_busy', message: 'The PC is on, but in gaming mode. Try again later.' }); log(`deferred (${due.join('+') || 'discover'}): computer not in AI mode`); return; }
  // Right after the PC starts the network may not be up yet: that is not a failed try (2026-12-25 lost a day to it).
  if (!(await networkUp())) { step('unavailable', { code: 'no_network', message: 'The PC cannot reach the internet.' }); log(`deferred (${due.join('+') || 'discover'}): no network yet`); return; }

  if (!DISCOVER) { // counted before the sign-in, so a crash counts too
    state[TRIES] = { date: localDate(now), n: tries + 1 };
    state.unpublished = true; // until publish() has worked: a run that is stopped in between is made good by the next one
    writeFile(STATE_FILE, JSON.stringify(state, null, 2));
  }
  step('checking');
  const note = (group, t, result) => {
    const path = pathOf(group, t);
    state.checks[path] = { provider: 'PlayerProfiler', scoring: t.scoring || null, ...recordCheck(state.checks[path], result, new Date()) };
  };
  const { chromium } = await import('playwright');
  const ctx = await chromium.launchPersistentContext(PROFILE, { headless: true, acceptDownloads: true, handleSIGTERM: false });
  let failed = 0;
  try {
    const page = ctx.pages()[0] || await ctx.newPage();
    await ensureLoggedIn(page);
    if (DISCOVER) { await discover(page); return; }

    const date = localDate(now);
    for (const group of due) {
      let groupOk = true;
      for (const t of targets[group] || []) {
        try {
          step('downloading', { file: pathOf(group, t) });
          const text = await download(page, t);
          step('validating', { file: pathOf(group, t) });
          const check = checkCsv(text, PARSERS[t.parser], t.minRows);
          const wrong = check.ok ? columnProblem(text, t.expectColumn) : check.why;
          if (wrong) throw Object.assign(new Error(`rejected: ${wrong}`), { rejected: true });
          const newest = (group === 'weekly' ? weeklyPaths : dynastyPaths)(ROOT, date, t.name)[1];
          const changed = !existsSync(newest) || sha(readFileSync(newest, 'utf8')) !== sha(text);
          if (group === 'weekly') {
            for (const p of weeklyPaths(ROOT, date, t.name)) writeFile(p, text);
            log(`weekly ${t.name}: ${check.rows} rows saved`);
          } else {
            const [dated, latest] = dynastyPaths(ROOT, date, t.name);
            if (!changed) {
              log(`dynasty ${t.name}: unchanged`);
            } else {
              writeFile(dated, text); writeFile(latest, text);
              log(`dynasty ${t.name}: NEW rankings, ${check.rows} rows saved`);
            }
          }
          note(group, t, { ok: true });
          outcome.push({ path: pathOf(group, t), changed, sha256: sha(text), checkedAt: state.checks[pathOf(group, t)].checkedAt });
        } catch (e) {
          groupOk = false; failed++;
          const said = e.message.split('\n')[0];
          note(group, t, { ok: false, error: said, rejected: !!e.rejected });
          outcome.push({ path: pathOf(group, t), error: said, rejected: !!e.rejected });
          log(`${group} ${t.name}: FAILED ${e.message}`);
        }
      }
      // A failed group stays due, so the next hourly run tries it again.
      if (groupOk && group === 'weekly') state.weeklyDoneAt = now.getTime();
      if (groupOk && group === 'dynasty') state.dynastyCheckedAt = now.getTime();
    }
    if (!failed) state[TRIES] = { date, n: 0 };
    writeFile(STATE_FILE, JSON.stringify(state, null, 2));

    const weeklyDir = join(ROOT, 'weekly');
    if (existsSync(weeklyDir)) {
      for (const n of weeklyFoldersToPrune(readdirSync(weeklyDir), now)) rmSync(join(weeklyDir, n), { recursive: true });
    }
  } catch (e) { // sign-in or browser trouble: no file of these groups could be looked at
    if (DISCOVER) throw e;
    failed++;
    const said = e.message.split('\n')[0];
    for (const group of due) for (const t of targets[group] || []) {
      if (outcome.some((o) => o.path === pathOf(group, t))) continue;
      note(group, t, { ok: false, error: said });
      outcome.push({ path: pathOf(group, t), error: said });
    }
    writeFile(STATE_FILE, JSON.stringify(state, null, 2));
    log(`FAILED ${e.message}`);
  } finally {
    await ctx.close();
  }
  if (DISCOVER) return;
  step('publishing');
  const syncError = publish(state);
  if (syncError) failed++;
  if (failed) process.exitCode = 1;
  const errors = outcome.filter((o) => o.error);
  // The phone gets a word per file, never the text of an error (paths and links of this PC).
  const said = { files: outcome.map((o) => (o.error ? { path: o.path, error: o.rejected ? 'rejected' : 'failed' } : o)), changed: outcome.some((o) => o.changed) };
  if (syncError) step('failed', { ...said, code: 'publish_failed', message: PUBLISH_FAILED });
  else if (errors.length) step('failed', { ...said, code: errors.some((o) => o.rejected) ? 'rejected' : 'source_failed', message: errors.some((o) => o.rejected) ? `The new file was not accepted (${errors.find((o) => o.rejected).error.replace(/^rejected: /, '')}). Your last good rankings stay.` : 'The PC could not get the file from PlayerProfiler. Your last good rankings stay.' });
  else step('done', said);
}

const PUBLISH_FAILED = 'The PC has the rankings but could not publish them. It tries again within the hour.';

// Send to the data repo and remember when that failed, so the next hourly run sends it even when nothing is due.
// Returns the error text, or null.
function publish(state) {
  let error = null;
  try { syncToDataRepo(state.checks); } catch (e) { error = e.message.split('\n')[0]; log(`sync FAILED ${e.message}`); }
  if (!!state.unpublished !== !!error) { state.unpublished = !!error; writeFile(STATE_FILE, JSON.stringify(state, null, 2)); }
  return error;
}

// Copy the newest files into the private data repo with a manifest, and push if anything
// changed. Only files that passed checkCsv ever reach latest/, so only those are synced.
function syncToDataRepo(checks) {
  if (!existsSync(join(DATA_REPO, '.git'))) return;
  const git = (...a) => execFileSync('git', ['-C', DATA_REPO, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  // Only this job (which holds the lock) uses the clone: a git lock older than 2 minutes is a killed run's.
  const gitLock = join(DATA_REPO, '.git', 'index.lock');
  if (existsSync(gitLock) && Date.now() - statSync(gitLock).mtimeMs > 120000) rmSync(gitLock);
  git('pull', '-q', '--ff-only');
  const targets = readJson(join(HERE, 'targets.json'), {});
  const entries = [];
  for (const f of syncFiles(ROOT, targets)) {
    if (!existsSync(f.from)) continue;
    const text = readFileSync(f.from, 'utf8');
    const parse = f.kind === 'weekly' ? PARSERS.weekly : PARSERS.season;
    writeFile(join(DATA_REPO, f.to), text);
    entries.push({ path: f.to, kind: f.kind, sha256: sha(text), rows: parse(text).rows.length });
  }
  if (!entries.length) return;
  // Compared with the last commit, not the folder: a run stopped before its commit has already written the new files there.
  let prev = null;
  try { prev = JSON.parse(git('show', 'HEAD:manifest.json')); } catch { /* the first one */ }
  const { changed, manifest } = buildManifest(entries, prev, new Date(), checks);
  if (changed) {
    writeFile(join(DATA_REPO, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    git('add', '-A');
    git('commit', '-q', '-m', `Rankings ${manifest.updatedAt}`);
  }
  // A commit whose push failed earlier is still only here: send it now, even when nothing changed since (A3-23).
  if (Number(git('rev-list', '--count', '@{upstream}..HEAD').trim()) === 0) return;
  git('push', '-q');
  log(changed ? `synced to data repo: ${entries.map((e) => e.path).join(', ')}` : 'synced to data repo: sent an earlier change that had not been sent');
}

// Run again under the lock. Both kinds wait a few minutes: a scheduled run that gave way to one asked for by hand
// would miss the last Sunday download before kick-off. What is due is worked out after the wait.
if (!process.env.FFCC_LOCKED) {
  mkdirSync(ROOT, { recursive: true });
  const r = spawnSync('flock', ['-E', String(LOCK_BUSY), '-w', JOB ? '180' : '300', LOCK_FILE, process.execPath, ...process.argv.slice(1)],
    { stdio: 'inherit', env: { ...process.env, FFCC_LOCKED: '1' } });
  if (r.error) { log(`FAILED no lock: ${r.error.message}`); process.exitCode = 1; }
  else if (r.status === LOCK_BUSY) { step('failed', { code: 'busy', message: 'Another download is still running. Try again in a few minutes.' }); if (!JOB) log('skipped: another run is busy'); }
  else process.exitCode = r.status ?? 1;
} else {
  // Stopped (time limit, shutdown): say that, instead of going on without a browser and blaming the provider.
  process.on('SIGTERM', () => { log('stopped before the end'); step('failed', { code: 'interrupted', message: 'The refresh was stopped before it was finished. Your last good rankings stay.' }); process.exit(1); });
  main().catch((e) => { log(`FAILED ${e.message}`); step('failed', { code: 'error', message: 'The download on the PC failed. Your last good rankings stay.' }); process.exitCode = 1; });
}
