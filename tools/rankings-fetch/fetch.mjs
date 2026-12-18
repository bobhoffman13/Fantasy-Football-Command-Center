// Rankings downloader: logs in to PlayerProfiler with the owner's own account in a hidden
// browser and saves the rankings they pay for into a local folder. Personal use only:
// files, login and logs stay on this PC and never go to the (public) repository.
//
//   node tools/rankings-fetch/fetch.mjs              what is due now (the timer runs this hourly)
//   node tools/rankings-fetch/fetch.mjs --force      everything now
//   node tools/rankings-fetch/fetch.mjs --discover   log in, record each page's controls and a
//                                                    screenshot into <folder>/_discover/
//
// Settings (outside the repo):
//   ~/.config/ffcc-rankings/credentials.env   PP_USER=... and PP_PASS=...   (the owner fills it in)
//   FFCC_RANKINGS_DIR                         output folder, default ~/rankings
// Heavy (starts Chromium): runs only when `ai-mode mode` says ai; otherwise it logs
// "deferred" and the next hourly run tries again.

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync, appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dueGroups, localDate, weeklyPaths, dynastyPaths, weeklyFoldersToPrune, checkCsv } from './schedule.mjs';
import { parseWeeklyRankingsCsv, parseRankingsCsv } from '../../js/lib/csv.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.FFCC_RANKINGS_DIR || join(homedir(), 'rankings');
const CRED_FILE = join(homedir(), '.config', 'ffcc-rankings', 'credentials.env');
const PROFILE = join(homedir(), '.local', 'share', 'ffcc-rankings', 'browser-profile'); // keeps the login between runs
const STATE_FILE = join(ROOT, 'state.json');
const LOG_FILE = join(ROOT, 'fetch.log');
const LOGIN_URL = 'https://www.playerprofiler.com/login/';
const PARSERS = { weekly: parseWeeklyRankingsCsv, season: parseRankingsCsv };

const args = new Set(process.argv.slice(2));
const FORCE = args.has('--force');
const DISCOVER = args.has('--discover');

function log(msg) {
  const line = `${new Date().toISOString()} ${msg}`;
  console.log(line);
  try { mkdirSync(ROOT, { recursive: true }); appendFileSync(LOG_FILE, line + '\n'); } catch { /* console is enough */ }
}

function readJson(path, fallback) {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return fallback; }
}

function writeFile(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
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

async function runSteps(page, steps) {
  for (const s of steps || []) {
    if (s.click) await page.getByText(new RegExp(s.click, 'i')).first().click();
    if (s.select) await page.locator(s.select.selector).selectOption({ label: s.select.label });
    await page.waitForTimeout(800);
  }
}

async function download(page, target) {
  await page.goto(target.url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  await runSteps(page, target.steps);
  const re = new RegExp(target.export, 'i');
  const control = page.getByRole('button', { name: re }).or(page.getByRole('link', { name: re })).first();
  if (!(await control.count())) throw new Error(`no export control matching /${target.export}/ on ${target.url} (run --discover)`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), control.click()]);
  const path = await dl.path();
  return readFileSync(path, 'utf8');
}

async function discover(page) {
  const out = join(ROOT, '_discover');
  mkdirSync(out, { recursive: true });
  const targets = readJson(join(HERE, 'targets.json'), {});
  for (const t of [...(targets.weekly || []), ...(targets.dynasty || [])]) {
    await page.goto(t.url, { waitUntil: 'domcontentloaded' });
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
  const due = DISCOVER ? [] : dueGroups(now, state, { force: FORCE });
  if (!DISCOVER && !due.length) return; // nothing due: quiet exit, no browser
  if (!aiMode()) { log(`deferred (${due.join('+') || 'discover'}): computer not in AI mode`); return; }

  const { chromium } = await import('playwright');
  const ctx = await chromium.launchPersistentContext(PROFILE, { headless: true, acceptDownloads: true });
  let failed = 0;
  try {
    const page = ctx.pages()[0] || await ctx.newPage();
    await ensureLoggedIn(page);
    if (DISCOVER) { await discover(page); return; }

    const targets = readJson(join(HERE, 'targets.json'), {});
    const date = localDate(now);
    for (const group of due) {
      let groupOk = true;
      for (const t of targets[group] || []) {
        try {
          const text = await download(page, t);
          const check = checkCsv(text, PARSERS[t.parser], t.minRows);
          if (!check.ok) throw new Error(`rejected: ${check.why}`);
          if (group === 'weekly') {
            for (const p of weeklyPaths(ROOT, date, t.name)) writeFile(p, text);
            log(`weekly ${t.name}: ${check.rows} rows saved`);
          } else {
            const [dated, latest] = dynastyPaths(ROOT, date, t.name);
            const hash = (s) => createHash('sha256').update(s).digest('hex');
            if (existsSync(latest) && hash(readFileSync(latest, 'utf8')) === hash(text)) {
              log(`dynasty ${t.name}: unchanged`);
            } else {
              writeFile(dated, text); writeFile(latest, text);
              log(`dynasty ${t.name}: NEW rankings, ${check.rows} rows saved`);
            }
          }
        } catch (e) {
          groupOk = false; failed++;
          log(`${group} ${t.name}: FAILED ${e.message}`);
        }
      }
      // A failed group stays due, so the next hourly run tries it again.
      if (groupOk && group === 'weekly') state.weeklyDone = date;
      if (groupOk && group === 'dynasty') state.dynastyCheckedAt = now.getTime();
    }
    writeFile(STATE_FILE, JSON.stringify(state, null, 2));

    const weeklyDir = join(ROOT, 'weekly');
    if (existsSync(weeklyDir)) {
      for (const n of weeklyFoldersToPrune(readdirSync(weeklyDir), now)) rmSync(join(weeklyDir, n), { recursive: true });
    }
  } finally {
    await ctx.close();
  }
  if (failed) process.exitCode = 1;
}

main().catch((e) => { log(`FAILED ${e.message}`); process.exitCode = 1; });
