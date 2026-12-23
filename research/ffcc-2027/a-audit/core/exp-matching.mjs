// REAL names. Step 2 of 2 (run exp_matching.py first): who does each ranking row land on in js/lib/match.js?
//   node research/ffcc-2027/a-audit/core/exp-matching.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { buildPlayerIndex, matchName } from '../../../../js/lib/match.js';
const D = JSON.parse(readFileSync('/tmp/a-core/match.json'));
const TOP = 300, OFF = new Set(['QB', 'RB', 'WR', 'TE']);
const database = (keep = () => true) => Object.fromEntries(D.db.filter(keep).map((p) => [p.id, { full_name: p.name, position: p.pos, fantasy_positions: p.pos ? [p.pos] : [], team: p.team, active: p.team != null }]));
const first = (n) => n.toLowerCase().replace(/[^a-z\s]/g, '').trim().split(/\s+/)[0];
const alike = (a, b) => { const x = first(a), y = first(b); return x.length <= 2 || y.length <= 2 || x.slice(0, 3) === y.slice(0, 3); };
// Candidate rules for the last-resort step (first initial + last name). The exact-name steps are left alone.
const RULES = {
  'as the app does it': () => true,
  'same position only': (row, c) => c.meta.positions.includes(row.pos),
  'same position and first names that start alike': (row, c, name) => c.meta.positions.includes(row.pos) && alike(row.name, name),
  'same position, and first names alike or same team (proposed)': (row, c, name) => c.meta.positions.includes(row.pos) && (alike(row.name, name) || (!!row.team && c.meta.team === row.team.toUpperCase())),
  'without the last-resort step': () => false,
};
function run(rows, db, ruleName) {
  const ix = buildPlayerIndex(db), rule = RULES[ruleName];
  const mine = { ...ix, byInitialLast: { get: (k) => (ix.byInitialLast.get(k) || []).filter((c) => c.meta.fantasy && rule({ ...cur, pos: cur.pos }, c, db[c.id].full_name)) } };
  let cur; const out = [];
  for (const [i, row] of rows.entries()) {
    cur = row; const exact = matchName(row, { ...ix, byInitialLast: new Map() }), id = matchName(row, mine);
    out.push({ i, row, id, lastResort: !exact && !!id });
  }
  return out;
}
const tally = (res, db) => {
  const known = res.filter((r) => r.row.truth), inDb = known.filter((r) => db[r.row.truth]), gone = known.filter((r) => !db[r.row.truth]);
  const wrong = known.filter((r) => r.id && r.id !== r.row.truth), landed = new Map(); for (const r of res) if (r.id) landed.set(r.id, (landed.get(r.id) || 0) + 1);
  return { rows: known.length, playerInDatabase: inDb.length, right: inDb.filter((r) => r.id === r.row.truth).length, wrongPlayer: inDb.filter((r) => r.id && r.id !== r.row.truth).length, unmatched: inDb.filter((r) => !r.id).length,
    playerNotInDatabase: gone.length, correctlyLeftOut: gone.filter((r) => !r.id).length, landsOnSomeoneElse: gone.filter((r) => r.id).length,
    ofAllWrong: { atAnotherPosition: wrong.filter((r) => db[r.id].position !== r.row.pos).length, onAFantasyPlayer: wrong.filter((r) => OFF.has(db[r.id].position)).length, twoRowsOnOnePlayer: wrong.filter((r) => landed.get(r.id) > 1).length },
    rightOnlyThanksToLastResort: inDb.filter((r) => r.lastResort && r.id === r.row.truth).length };
};
const out = { complete: {}, rookiesMissing: {}, otherSpellings: {} };
const full = database();
for (const [name, l] of Object.entries(D.lists)) out.complete[name] = { date: l.date, ...Object.fromEntries(Object.keys(RULES).map((k) => [k, tally(run(l.rows.slice(0, TOP), full, k), full)])) };
// The class of year Y taken out of the database: what the app sees until Sleeper lists the new rookies.
const sum = {}; const perYear = {};
for (const k of Object.keys(RULES)) {
  const T = { rookiesInTop300: 0, correctlyLeftOut: 0, landOnSomeoneElse: 0, ofThoseAtAnotherPosition: 0, onAVeteranFantasyPlayer: 0, veteransWhoseRankImproves: 0, shownAsTwoRowsOnOnePlayer: 0, othersWrong: 0, othersUnmatched: 0 };
  for (const [y, l] of Object.entries(D.after)) {
    const db = database((p) => p.year == null || p.year < Number(y)), res = run(l.rows.slice(0, TOP), db, k), best = new Map(), n = new Map();
    for (const r of res) if (r.id) { n.set(r.id, (n.get(r.id) || 0) + 1); if (r.id === r.row.truth && !best.has(r.id)) best.set(r.id, r.i); }
    const rk = res.filter((r) => r.row.year === Number(y)), hit = rk.filter((r) => r.id);
    T.rookiesInTop300 += rk.length; T.correctlyLeftOut += rk.length - hit.length; T.landOnSomeoneElse += hit.length; T.ofThoseAtAnotherPosition += hit.filter((r) => db[r.id].position !== r.row.pos).length;
    T.onAVeteranFantasyPlayer += hit.filter((r) => OFF.has(db[r.id].position)).length; T.veteransWhoseRankImproves += hit.filter((r) => OFF.has(db[r.id].position) && (best.get(r.id) ?? Infinity) > r.i).length; T.shownAsTwoRowsOnOnePlayer += hit.filter((r) => n.get(r.id) > 1).length;
    const oth = res.filter((r) => r.row.truth && r.row.year !== Number(y) && db[r.row.truth]); T.othersWrong += oth.filter((r) => r.id && r.id !== r.row.truth).length; T.othersUnmatched += oth.filter((r) => !r.id).length;
    if (k === 'as the app does it') perYear[y] = { date: l.date, rookies: rk.length, landOnSomeoneElse: hit.length, inTop100: hit.filter((r) => r.i < 100).length };
  }
  sum[k] = T;
}
out.rookiesMissing = { years: '2021-2026', byRule: sum, perYear, newClassAlreadyInPublicTop300: D.early };
const plain = (s) => (s || '').toLowerCase().replace(/[^a-z\s]/g, '').replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/\s+/g, '');
for (const [k, label] of [['legal', 'legal first name'], ['football', 'football first name']]) {
  const rows = D.variants.filter((v) => v[k] && plain(v[k]) !== plain(v.file)).map((v) => ({ name: v[k], pos: v.pos, team: v.team, truth: v.truth }));
  out.otherSpellings[label] = { playersWhoseNameDiffers: rows.length, of: D.variants.length, ...Object.fromEntries(Object.keys(RULES).map((r) => { const t = tally(run(rows, full, r), full); return [r, { right: t.right, wrongPlayer: t.wrongPlayer, unmatched: t.unmatched }]; })) };
}
const dupes = new Map(); for (const p of D.db) if (OFF.has(p.pos)) { const key = `${plain(p.name)}|${p.pos}`; dupes.set(key, (dupes.get(key) || 0) + 1); }
out.namesakes = { fantasyPlayersInDatabase: D.db.filter((p) => OFF.has(p.pos)).length, sameNameAndPositionGroups: [...dupes.values()].filter((n) => n > 1).length };
console.log(JSON.stringify(out, null, 1));
writeFileSync(new URL('./results/matching.json', import.meta.url), JSON.stringify({ _meta: { label: 'REAL names and ids', scripts: 'exp_matching.py, exp-matching.mjs', database: `${D.db.length} players with a Sleeper id in dp/db_playerids.csv`, files: 'FantasyPros consensus lists (DynastyProcess archive); top 300 rows', caveat: 'The id file supplies the names on the database side: Sleeper may spell a few differently. Another ranking provider may spell some differently too, see otherSpellings. "Rookies missing" is a what-if: we do not know on which day Sleeper lists a new class.' }, ...out }, null, 1));
