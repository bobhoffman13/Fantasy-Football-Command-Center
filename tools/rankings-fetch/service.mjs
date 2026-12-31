// Refresh service (PC only): lets the app on the owner's phone ask this PC to run one of three
// fixed ranking downloads, and says how it is going. Nothing else: no commands, no file names,
// no addresses and no credentials are accepted or returned. Rankings never pass through here;
// the phone reads them from the private data repo with its read-only token, as always.
//
// Reached only through Tailscale: it listens on 127.0.0.1, and `tailscale serve` on the owner's private network
// puts https in front and adds who is calling. Others can reach a local port too (another Tailscale node on this PC
// may pass connections on) and could write the caller's name themselves, so every path must start with a random key
// that only this user's settings file and this node's `serve` target contain. (A socket file would do without a key,
// but Tailscale only serves one with administrator rights.) See docs/REFRESH.md.
//
//   GET  /v1/status        is the PC there and ready, is refreshing switched on, the running or last job, refreshes left
//                          today, when each kind may be asked for again and is next checked. Starts nothing, counts nothing
//   POST /v1/refresh       { "scope": "dynasty" | "weekly" | "all", "id": "<uuid from the phone>" }
//   GET  /v1/jobs/<id>     one job
//
// Settings, ~/.config/ffcc-rankings/refresh.json (readable by this user only):
//   allowedUser   the owner's Tailscale login; without it every request is refused
//   host          the service's tailnet name, e.g. "ffcc-refresh.<tailnet>.ts.net"
//   origin        the app's address (default: the published app)
//   key           random, 32 characters or more; the service does not start without it. Secret: never logged or sent
//   manualLive    true only once on-demand downloads are allowed; default false = refused

import { createServer } from 'node:http';
import { spawn, execFile } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scopeGroups, localDate, nextCheck, triesToday, GROUPS, COOLDOWN_MS, MAX_TRIES_PER_DAY } from './schedule.mjs';

export const LIMITS = { cooldownMs: COOLDOWN_MS, perDay: 6, jobMs: 10 * 60 * 1000, keep: 40 }; // keep: jobs remembered, and the most started in a day whether they count or not
const KILL_MS = 10000; // a download that does not stop when asked is ended after this
const FINAL = new Set(['done', 'failed', 'unavailable', 'recent']);
const ID = /^[0-9a-f-]{16,40}$/i;

export function createRefreshService({ config, root, run, mode = pcMode, now = () => Date.now(), limits = LIMITS }) {
  const FILE = join(root, 'refresh-jobs.json');
  const read = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } };
  let jobs = read(FILE, []);
  jobs = Array.isArray(jobs) ? jobs.filter((j) => j && typeof j === 'object') : [];
  // One of the day's refreshes is used up only when PlayerProfiler was really asked: not by a refresh that found the PC in gaming
  // mode or without internet, that got the answer of a scheduled run, or that never arrived. (No mark: from before the mark existed.)
  const isToday = (j) => localDate(new Date(j.createdAt)) === localDate(new Date(now())), counts = (j) => j.asked !== false && isToday(j);
  const refreshesLeft = () => (jobs.filter(isToday).length >= limits.keep ? 0 : Math.max(0, limits.perDay - jobs.filter(counts).length));
  const save = () => {
    jobs = jobs.slice(-limits.keep); // all of today's are among them
    mkdirSync(root, { recursive: true });
    writeFileSync(`${FILE}.tmp`, JSON.stringify(jobs)); renameSync(`${FILE}.tmp`, FILE);
  };
  // While a job runs, a full disk must not take the service down: the state in memory still answers the phone.
  const trySave = () => { try { save(); } catch (e) { console.error(`could not save the jobs: ${e.message}`); } };
  // A job that was running when the service stopped did not finish: say so instead of waiting for ever.
  for (const j of jobs) if (!FINAL.has(j.state)) Object.assign(j, { state: 'failed', code: 'interrupted', message: 'The refresh was interrupted on the PC. Your last good rankings stay.', endedAt: now() });
  const active = () => jobs.find((j) => !FINAL.has(j.state));
  const pcState = () => read(join(root, 'state.json'), {}) || {};
  const lastCheck = (groups, s = pcState()) => { // the oldest successful check among the groups asked for; 0 = never
    if (s.unpublished) return 0; // checked, but the phone cannot have it yet: let the run publish it
    return Math.min(...groups.map((g) => (g === 'dynasty' ? s.dynastyCheckedAt : s.weeklyDoneAt) || 0));
  };

  // Everything the phone shows before a refresh. Only reads.
  async function status() {
    const s = pcState(), t = now(), today = new Date(t), left = refreshesLeft();
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
    const blocked = !left ? 'limit' : triesToday({ tries: s.jobTries }, localDate(today)) >= MAX_TRIES_PER_DAY ? 'failures' : null;
    const source = (g) => {
      const at = (g === 'dynasty' ? s.dynastyCheckedAt : s.weeklyDoneAt) || null, checked = lastCheck([g], s);
      const free = t >= checked && t - checked < limits.cooldownMs ? checked + limits.cooldownMs : null;
      return { checkedAt: at, nextAt: nextCheck(g, today, s, config.dynastyCadence), allowedAt: blocked ? tomorrow : free };
    };
    const good = jobs.findLast((j) => j.state === 'done');
    return { ok: true, enabled: config.manualLive === true, job: active() || jobs.at(-1) || null, lastDone: good ? { scope: good.scope, endedAt: good.endedAt } : null, pc: await mode(),
      allowance: { perDay: limits.perDay, left, resetsAt: tomorrow, blocked }, sources: Object.fromEntries(GROUPS.map((g) => [g, source(g)])), unpublished: !!s.unpublished };
  }

  function request({ scope, id }) {
    const groups = typeof scope === 'string' ? scopeGroups(scope) : null;
    if (!groups || typeof id !== 'string' || !ID.test(id)) return [400, { error: 'bad_request' }];
    const same = jobs.find((j) => j.id === id);
    if (same) return [200, { job: same }]; // the same tap sent twice
    if (config.manualLive !== true) return [403, { error: 'not_enabled', message: 'Refreshing on demand is not switched on yet on the PC.' }];
    const busy = active();
    if (busy) {
      if (groups.every((g) => scopeGroups(busy.scope).includes(g))) return [200, { job: busy, joined: true }];
      return [409, { error: 'busy', message: 'Another refresh is running. Try again when it is finished.' }];
    }
    const t = now(), checked = lastCheck(groups);
    if (t >= checked && t - checked < limits.cooldownMs) {
      const job = { id, scope, state: 'recent', createdAt: t, endedAt: t, checkedAt: checked, message: `The PC checked ${Math.max(1, Math.round((t - checked) / 60000))} min ago.` };
      return [200, { job }]; // no download, nothing to keep
    }
    if (!refreshesLeft()) {
      return [429, { error: 'daily_limit', message: 'No refreshes are left today. The normal schedule goes on.' }];
    }
    const job = { id, scope, state: 'waiting', createdAt: t, asked: false };
    jobs.push(job);
    let timer = null;
    const finish = (patch) => { if (FINAL.has(job.state)) return; clearTimeout(timer); Object.assign(job, patch, { endedAt: now() }); trySave(); };
    let child;
    const begin = () => run(scope, id, (line) => {
      if (FINAL.has(job.state)) return;
      if (FINAL.has(line.state)) return finish(line);
      if (['checking', 'downloading', 'validating', 'publishing'].includes(line.state)) { Object.assign(job, { state: line.state, file: line.file, asked: job.asked || line.state === 'checking' }); trySave(); } // 'checking' = signing in to the provider now
    }, () => finish({ state: 'failed', code: 'interrupted', message: 'The refresh stopped before it was finished. Your last good rankings stay.' }));
    // Not started: leave no job behind that would block every later one.
    try { save(); child = begin(); } catch (e) { jobs = jobs.filter((j) => j !== job); trySave(); throw e; }
    timer = setTimeout(() => { finish({ state: 'failed', code: 'expired', message: 'The refresh took too long and was stopped. Your last good rankings stay.' }); child.stop(); }, limits.jobMs);
    timer.unref?.();
    return [202, { job }];
  }

  if (!/^[\w-]{32,}$/.test(config.key || '')) throw new Error('refresh.json needs a random "key" of 32 characters or more');
  const digest = (s) => createHash('sha256').update(s).digest(), KEY = digest(config.key);
  const origin = config.origin || 'https://bobhoffman13.github.io';
  const server = createServer((req, res) => {
    const send = (code, body) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin',
        ...(req.headers.origin === origin ? { 'Access-Control-Allow-Origin': origin } : {}) });
      res.end(JSON.stringify(body));
    };
    const [, key, ...rest] = req.url.split('?')[0].split('/');
    if (!timingSafeEqual(digest(key || ''), KEY)) { res.writeHead(403); return res.end(); }
    const path = `/${rest.join('/')}`;
    // Only the app's own page, on the service's own name, by the owner. `tailscale serve` writes the login
    // itself and drops one sent by the caller; the name is what the caller asked for (X-Forwarded-Host),
    // which a web page cannot choose. The login is what counts.
    if (!config.host || req.headers['x-forwarded-host'] !== config.host || req.headers.origin !== origin) return send(403, { error: 'forbidden' });
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'content-type',
        'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Max-Age': '600', Vary: 'Origin' });
      return res.end();
    }
    if (!config.allowedUser || req.headers['tailscale-user-login'] !== config.allowedUser) return send(403, { error: 'forbidden' });
    if (req.method === 'GET' && path === '/v1/status') return status().then((s) => send(200, s)).catch((e) => { console.error(e); send(500, { error: 'error', message: 'The PC could not read its state.' }); });
    if (req.method === 'GET' && path.startsWith('/v1/jobs/')) {
      const job = jobs.find((j) => j.id === path.slice(9));
      return job ? send(200, { job }) : send(404, { error: 'unknown_job' });
    }
    if (req.method !== 'POST' || path !== '/v1/refresh') return send(404, { error: 'not_found' });
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return send(415, { error: 'json_only' });
    let body = '', tooBig = false;
    req.on('data', (c) => { if (body.length + c.length > 1000) tooBig = true; else body += c; });
    req.on('end', () => {
      let data = null;
      try { data = tooBig ? null : JSON.parse(body); } catch { /* answered below */ }
      if (!data || typeof data !== 'object') return send(400, { error: 'bad_request' });
      try { send(...request(data)); } catch (e) { console.error(e); send(500, { error: 'error', message: 'The PC could not start the refresh.' }); }
    });
  });
  server.requestTimeout = 10000;
  return server;
}

// Whether a download could start now: the same question fetch.mjs asks. The word is one of ai-mode's own, for the phone to explain.
let asking = null;
export function pcMode() {
  asking ??= new Promise((resolve) => {
    execFile('ai-mode', ['mode'], { timeout: 9000 }, (e, out) => { const word = String(out || '').trim(); resolve({ ready: !e, mode: ['ai', 'testing', 'gaming', 'unsettled'].includes(word) ? word : 'unknown' }); });
  }).finally(() => setTimeout(() => { asking = null; }, 3000).unref()); // many questions at once start one program
  return asking;
}

// The one program it can start: fetch.mjs with a scope from the fixed list. Its own process group, so stopping it reaches everything it runs; the hidden browser is closed by fetch.mjs itself.
export function runFetch(env = process.env) {
  const script = join(dirname(fileURLToPath(import.meta.url)), 'fetch.mjs');
  return (scope, id, onStep, onExit) => {
    const child = spawn(process.execPath, [script, `--only=${scope}`, `--job=${id}`], { env, stdio: ['ignore', 'pipe', 'ignore'], detached: true });
    let rest = '';
    child.stdout.on('data', (d) => {
      const lines = (rest + d).split('\n'); rest = lines.pop();
      for (const l of lines) if (l.startsWith('@@')) { try { onStep(JSON.parse(l.slice(2))); } catch { /* not a step */ } }
    });
    child.on('error', onExit);
    child.on('close', onExit);
    const signal = (s) => { try { process.kill(-child.pid, s); } catch { /* gone */ } };
    return { stop: () => { if (!child.pid) return; signal('SIGTERM'); setTimeout(() => signal('SIGKILL'), KILL_MS).unref(); } };
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.env.FFCC_REFRESH_CONFIG || join(homedir(), '.config', 'ffcc-rankings', 'refresh.json');
  const config = JSON.parse(readFileSync(file, 'utf8'));
  const root = process.env.FFCC_RANKINGS_DIR || join(homedir(), 'rankings');
  const port = Number(process.env.FFCC_REFRESH_PORT ?? 8902);
  process.umask(0o077);
  const server = createRefreshService({ config, root, run: runFetch() }).listen(port, '127.0.0.1', () => console.log(`refresh service on 127.0.0.1:${server.address().port}, on-demand downloads ${config.manualLive === true ? 'on' : 'off'}`));
}
