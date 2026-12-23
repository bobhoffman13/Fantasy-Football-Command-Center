// Replaces three files in test/fixtures (finding A1-21) with invented ones of the same shape, and adapts the few numbers the app's tests check.
//   node research/ffcc-2027/a-audit/core/invented-fixtures.mjs <app folder>     changes that folder (the desktop lead runs it on a branch)
//   node research/ffcc-2027/a-audit/core/invented-fixtures.mjs --prove          works on a temporary copy and runs the app's tests there
// Old versions stay in the public Git history. Removing them there is a separate decision (rewriting the history of a public repository).
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { rng } from '../../shared/js/prng.mjs';
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

export function apply(root) {
  const NFL = 'ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS'.split(' ');
  const r = rng(2027), pick = (a) => a[Math.floor(r() * a.length)], used = new Set();
  const first = 'Abel Bram Cato Darro Ennis Fynn Garth Hollis Ivor Jarek Kellan Lorne Marek Nolan Orrin Perrin Quade Ronan Soren Tobin Ulric Varro Wendell Yorick Zane'.split(' ');
  const last = 'Ashgrove Birchwell Coldbrook Dunmere Eastlake Fernhill Greywater Harrowgate Inglewick Jarrowby Kestrelton Larkmoor Mossbank Northcote Oakhurst Pinewater Quarrymen Redfern Stonebridge Thornbury'.split(' ');
  const name = () => { for (;;) { const n = `${pick(first)} ${pick(last)}`; if (!used.has(n)) { used.add(n); return n; } } };
  const row = (rank, n, pos, team, opp, proj, tail) => [rank, `"${n}"`, team, pos, 1, opp, proj.toFixed(1), (r() * 8 - 4).toFixed(1), 1 + Math.floor(r() * 32), (17 + Math.floor(r() * 24) / 2).toFixed(2), '-', '-', ...tail].join(',');
  const fixed = { 0: ['Jahmyr Gibbs', 'RB', 'DET', 25.1], 7: ['Puka Nacua', 'WR', 'LAR', 19.2], 19: ['Kenneth Walker', 'RB', 'KC', 16.1], 44: ['Brock Bowers', 'TE', 'LV', 12.4] };
  const pool = [...Array(78).fill('RB'), ...Array(99).fill('WR')].sort(() => r() - 0.5), order = []; let te = 39;
  for (let i = 0; i < 220; i++) order.push(fixed[i] ? fixed[i][1] : i > 44 && te && (r() < te / (219 - i + 1) || pool.length === 0) ? (te--, 'TE') : pool.pop());
  const head = 'Rank,"Full Name","Team Abbrev",Position,Week,Opponent,"Projected Points","Opponent Vs Position","Opponent Vs Position Rank","Implied Vegas Points","Snap Share","Last Week Points"';
  const at = (i) => (i <= 7 ? 22.7 - (i * 3.5) / 7 : i <= 19 ? 19.2 - ((i - 7) * 3.1) / 12 : i <= 44 ? 16.1 - ((i - 19) * 3.7) / 25 : 12.4 * Math.exp(-(i - 44) / 110)); // a smooth invented curve, no provider number
  const flex = [head, ...order.map((pos, i) => (i === 0 ? `1,"Jahmyr Gibbs",DET,RB,1,NO,25.1,1.5,11,27.50,-,-` : row(i + 1, fixed[i]?.[0] ?? name(), pos, fixed[i]?.[2] ?? pick(NFL), pick(NFL), at(i), [])))];
  const qb = [`${head},"Pass Attempts","Pass Yards","Pass TD","Rush Attempts","Rush Yards","Rush TD"`, ...Array.from({ length: 32 }, (_, i) => row(i + 1, i ? name() : 'Justin Herbert', 'QB', i ? NFL[i] : 'LAC', pick(NFL), 23.0 - i * 0.35, [(30 + r() * 8).toFixed(1), (190 + r() * 90).toFixed(1), (1 + r()).toFixed(2), (2 + r() * 5).toFixed(1), (8 + r() * 30).toFixed(1), (r() * 0.4).toFixed(2)]))];
  const nick = 'Chiefs KC,Steelers PIT,49ers SF,Bills BUF,Ravens BAL,Broncos DEN,Texans HOU,Vikings MIN,Eagles PHI,Packers GB,Lions DET,Seahawks SEA,Browns CLE,Jets NYJ,Patriots NE,Bears CHI,Rams LAR,Chargers LAC,Buccaneers TB,Colts IND,Falcons ATL,Saints NO,Dolphins MIA,Cardinals ARI,Raiders LV,Titans TEN'.split(',').map((x) => x.split(' '));
  const dst = ['Rank,"Full Name","Team Abbrev",Week,Opponent,"Projected Points","Opponent Vs Position","Opponent Vs Position Rank","Implied Vegas Points","Last Week Points"', ...nick.map(([n, t], i) => [i + 1, n, t, 12, pick(NFL.filter((x) => x !== t)), (9.0 - i * 0.26).toFixed(1), '', '', (17 + Math.floor(r() * 20) / 2).toFixed(2), '-'].join(','))];
  for (const [f, rows] of [['flex-week1-half.csv', flex], ['qb-week1-half.csv', qb], ['dst-week12-half.csv', dst]]) writeFileSync(join(root, 'test/fixtures', f), rows.join('\n') + '\n');
  const edit = (f, pairs) => { const p = join(root, 'test', f); let s = readFileSync(p, 'utf8'); for (const [a, b] of pairs) { if (!s.includes(a)) throw new Error(`${f}: "${a}" not found, the test has changed`); s = s.replaceAll(a, b); } writeFileSync(p, s); };
  edit('weekly.test.mjs', [['Fixtures are the real exported files:', 'Fixtures are invented files in the shape of a real export:'], ['24.8', '25.1'], ['23.2', '23'], ['12.8', '12.4'], ['// 3.2', '// 3.1'], ['16.0', '15.5'], ['oppRankVsPos, 20', 'oppRankVsPos, 11'], ['28.25', '27.5']]);
  edit('lineup-weekly.test.mjs', [['24.8', '25.1'], ['23.2', '23'], ['16.6', '16.1']]);
  edit('defense-matching.test.mjs', [['Uses the real exported file.', 'Uses an invented file in the same shape.'], ['the real DST file', 'a DST file'], ["get('KC').proj, 9.3", "get('KC').proj, 9"]]);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] && process.argv[2] !== '--prove') { apply(resolve(process.argv[2])); console.log('invented fixtures written, tests adapted: run the app tests, then look at the diff'); }
  else {
    const dir = mkdtempSync(join(tmpdir(), 'fixtures-')), pairs = (root) => new Set(['flex-week1-half.csv', 'qb-week1-half.csv', 'dst-week12-half.csv'].flatMap((f) => readFileSync(join(root, 'test/fixtures', f), 'utf8').split('\n').slice(1).filter(Boolean).map((l) => { const c = l.replaceAll('"', '').split(','); return `${c[1]}|${f[0] === 'd' ? c[5] : c[6]}`; })));
    for (const d of readdirSync(REPO).filter((d) => !['.git', 'research', 'node_modules'].includes(d))) cpSync(join(REPO, d), join(dir, d), { recursive: true });
    const before = pairs(REPO); apply(dir); const after = pairs(dir), same = [...after].filter((x) => before.has(x));
    const t = spawnSync('node', ['--test', 'test/**/*.test.mjs'], { cwd: dir, encoding: 'utf8' }), n = (k) => Number(t.stdout.match(new RegExp(`^(?:#|ℹ) ${k} (\\d+)`, 'm'))?.[1]);
    if (t.status) console.log(t.stdout.split('\n').filter((l) => /not ok|✖|expected|actual/.test(l)).slice(0, 12).join('\n'));
    rmSync(dir, { recursive: true }); const res = { label: 'EXECUTED', rowsReplaced: before.size, providerNumbersLeft: same.length, appTests: { pass: n('pass'), fail: n('fail') } };
    writeFileSync(join(REPO, 'research/ffcc-2027/a-audit/core/results/invented_fixtures.json'), JSON.stringify(res, null, 1) + '\n'); console.log(JSON.stringify(res)); process.exit(t.status || same.length ? 1 : 0);
  }
}
