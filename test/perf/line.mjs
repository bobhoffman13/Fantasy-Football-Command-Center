// A whole internet on this computer, for measuring how the app starts: the site itself and the services it asks
// (Sleeper, FantasyCalc, GitHub), all invented, over HTTP/2 like the real ones, with a connection that can be made
// good, slow, silent (accepts and never answers) or dead. The app runs unchanged and with its real service worker:
// the browser is told that those host names live here (see BROWSER_ARGS). Nothing leaves this computer.
import { execFileSync } from 'node:child_process';
import { createSecureServer } from 'node:http2';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const FIX = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'smoke', 'fixtures');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const json = (f) => JSON.parse(readFileSync(join(FIX, f), 'utf8'));
const MODEL = ['1100000000000000001', '1100000000000000002'];
export const USER_ID = json('user.json').user_id;
export const LEAGUES = [1, 2, 3, 4, 5].map((n) => `12000000000000000${String(n).padStart(2, '0')}`); // three dynasty, two redraft
const modelOf = (id) => MODEL[LEAGUES.indexOf(id) < 3 ? 0 : 1];

// rtt: wait before the first byte; kbps: shared by everything on that line.
export const LINES = {
  good: { rtt: 50, kbps: 20_000 }, slow: { rtt: 400, kbps: 1_000 },
  silent: { silent: true }, dead: { dead: true }, error: { rtt: 50, kbps: 20_000, status: 503 },
};

// The real list has about 11,500 players and 14.8 MB (2.6 MB on the wire): reading it is a large part of a start, so the invented one is as large.
function playerList() {
  const out = { ...json('players.json') };
  const filler = (i) => ({
    player_id: `9${String(i).padStart(6, '0')}`, first_name: `Invented${i}`, last_name: `Person${i * 7}`, full_name: `Invented${i} Person${i * 7}`,
    search_full_name: `invented${i}person${i * 7}`, search_first_name: `invented${i}`, search_last_name: `person${i * 7}`, search_rank: 9999999,
    position: ['WR', 'RB', 'TE', 'QB', 'CB', 'LB'][i % 6], fantasy_positions: [['WR', 'RB', 'TE', 'QB', 'DB', 'LB'][i % 6]], team: null, status: 'Inactive', active: i % 3 === 0,
    sport: 'nfl', age: 20 + (i % 15), years_exp: i % 14, height: String(68 + (i % 10)), weight: String(180 + (i % 120)), college: `College of Invention ${i % 90}`, high_school: `High School ${i}`,
    birth_date: `19${80 + (i % 19)}-0${1 + (i % 9)}-1${i % 9}`, number: i % 99, hashtag: `#Invented${i}Person${i * 7}-NFL-FA-${i % 99}`, injury_status: null, injury_body_part: null, injury_start_date: null, injury_notes: null,
    practice_participation: null, practice_description: null, depth_chart_position: null, depth_chart_order: null, espn_id: 3000000 + i * 13, yahoo_id: 20000 + i, rotowire_id: 9000 + i * 3, rotoworld_id: null, fantasy_data_id: 15000 + i,
    gsis_id: `00-00${String(20000 + i)}`, sportradar_id: createHash('md5').update(`s${i}`).digest('hex'), stats_id: 500000 + i, swish_id: 700000 + i, oddsjam_id: null, kalshi_id: null, pandascore_id: null, opta_id: null,
    birth_city: null, birth_state: null, birth_country: null, news_updated: 1700000000000 + i * 1e6, team_abbr: null, team_changed_at: null, metadata: { channel_id: `1113${String(i).padStart(15, '0')}`, rookie_year: String(2010 + (i % 14)) }, competitions: [],
  });
  for (let i = 0; Object.keys(out).length < 11_500 && i < 12_000; i++) { const p = filler(i); out[p.player_id] = p; }
  return out;
}

function answers() {
  const gz = new Map(); // path -> { body, type }
  const put = (host, path, data) => gz.set(host + path, { body: gzipSync(Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)), { level: 5 }), type: 'application/json' });
  const S = 'api.sleeper.app';
  put(S, '/v1/state/nfl', json('state.json'));
  put(S, '/v1/players/nfl', playerList());
  const model = json('leagues-2026.json');
  put(S, `/v1/user/${USER_ID}/leagues/nfl/2026`, LEAGUES.map((id, i) => ({ ...model.find((l) => l.league_id === modelOf(id)), league_id: id, name: `Invented League ${i + 1}` })));
  put(S, `/v1/user/${USER_ID}/leagues/nfl/2027`, []);
  for (const id of LEAGUES) {
    const dir = `league-${modelOf(id)}`;
    for (const f of ['rosters', 'users', 'drafts', 'traded_picks']) if (existsSync(join(FIX, dir, `${f}.json`))) put(S, `/v1/league/${id}/${f}`, json(`${dir}/${f}.json`));
    for (let w = 1; w <= 18; w++) {
      if (existsSync(join(FIX, dir, `matchups-${w}.json`))) put(S, `/v1/league/${id}/matchups/${w}`, json(`${dir}/matchups-${w}.json`));
      put(S, `/v1/league/${id}/transactions/${w}`, existsSync(join(FIX, dir, 'transactions.json')) ? json(`${dir}/transactions.json`) : []);
    }
  }
  put('api.sleeper.com', '/scores/nfl/regular/2026/15', json('scores-regular-2026-15.json'));
  put('api.fantasycalc.com', '/values/current', json('fantasycalc.json'));
  return gz;
}

// One line with a speed: everything sent over it shares the bandwidth, in the order in which it is ready.
class Line {
  constructor() { this.free = 0; this.set('good'); }
  set(name) { this.name = name; Object.assign(this, { silent: false, dead: false, status: 200 }, LINES[name]); this.free = 0; }
  async send(stream, headers, body) {
    if (this.dead) { stream.close(2); return; }
    if (this.silent) return; // accepted, and then nothing
    const mine = this.name;
    await wait(this.rtt);
    if (stream.destroyed || this.name !== mine) return;
    if (this.status !== 200) { stream.respond({ ...headers, ':status': this.status }); stream.end(); return; }
    stream.respond({ ':status': 200, ...headers });
    for (let at = 0; at < body.length; at += 16_384) {
      const part = body.subarray(at, at + 16_384), ms = (part.length * 8) / this.kbps;
      this.free = Math.max(this.free, performance.now()) + ms;
      const due = this.free - performance.now();
      if (due > 2) await wait(due);
      if (stream.destroyed || this.name !== mine) return;
      stream.write(part);
    }
    stream.end();
  }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// app: the folder with the site. maxAge: what the host tells the browser about keeping files (GitHub Pages: 600 s).
export async function startInternet(app, { maxAge = 0 } = {}) {
  // A throw-away certificate for this run only; it is made in memory and never written to disk.
  const pem = execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', '-', '-out', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const data = answers(), files = new Map();
  const lines = { site: new Line(), 'api.sleeper.app': new Line(), 'api.sleeper.com': new Line(), 'api.fantasycalc.com': new Line(), 'api.github.com': new Line() };
  const asked = [], sessions = new Set();
  const state = { app };
  const file = (path) => {
    const full = join(state.app, path.endsWith('/') ? `${path}index.html` : path);
    if (!full.startsWith(state.app) || !existsSync(full) || statSync(full).isDirectory()) return null;
    const stamp = `${full}:${statSync(full).mtimeMs}`;
    if (!files.has(stamp)) { const raw = readFileSync(full); files.set(stamp, { body: gzipSync(raw), type: TYPES[extname(full)] || 'application/octet-stream', tag: `"${createHash('md5').update(raw).digest('hex')}"` }); }
    return files.get(stamp);
  };
  const server = createSecureServer({ key: pem, cert: pem });
  server.on('session', (s) => { sessions.add(s); s.on('close', () => sessions.delete(s)); s.on('error', () => {}); });
  server.on('sessionError', () => {});
  server.on('stream', (stream, h) => {
    stream.on('error', () => {});
    const host = String(h[':authority']).replace(/:\d+$/, ''), path = decodeURIComponent(h[':path'].split('?')[0]);
    asked.push({ host, path, at: performance.now() });
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-max-age': '600' };
    if (host === 'localhost') {
      const f = file(path), line = lines.site;
      if (!f) return line.send(stream, { ':status': 404 }, Buffer.alloc(0));
      const head = { 'content-type': f.type, etag: f.tag, 'cache-control': `max-age=${maxAge}` };
      if (h['if-none-match'] === f.tag) return line.send(stream, { ...head, ':status': 304 }, Buffer.alloc(0));
      return line.send(stream, { ...head, 'content-encoding': 'gzip' }, f.body);
    }
    const line = lines[host];
    if (!line) return stream.close(2);
    if (h[':method'] === 'OPTIONS') return line.send(stream, { ':status': 204, ...cors }, Buffer.alloc(0));
    const a = data.get(host + path);
    return a ? line.send(stream, { ...cors, 'content-type': a.type, 'content-encoding': 'gzip', vary: 'accept-encoding' }, a.body) : line.send(stream, { ':status': 404, ...cors }, Buffer.alloc(0));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const set = (names, mode) => { for (const n of names === 'all' ? Object.keys(lines) : [].concat(names)) lines[n].set(mode); };
  return {
    base: `https://localhost:${port}/`, asked, set, lines, use: (dir) => { state.app = dir; },
    hangUp: () => { for (const s of sessions) s.destroy(); }, // a new visit starts on a new connection
    args: ['--ignore-certificate-errors', `--host-resolver-rules=${['api.sleeper.app', 'api.sleeper.com', 'api.fantasycalc.com', 'api.github.com'].map((x) => `MAP ${x}:443 127.0.0.1:${port}`).join(', ')}, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`],
    close: () => { for (const s of sessions) s.destroy(); server.close(); },
  };
}
