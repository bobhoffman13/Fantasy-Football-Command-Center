// REAL. Answers to "what does Sleeper / FantasyCalc really send?" for the questions this audit depends on: failed waiver
// claims in the transactions feed, waiver types, trade deadlines, traded-pick rows, keeper picks, draft picks in FantasyCalc.
// Reads payloads that other people saved as test fixtures in public GitHub repositories (raw files, in memory only) and
// keeps aggregated counts: no names, ids, league names or repository names are stored.
//   node research/ffcc-2027/a-audit/decisions/payload-facts.mjs      (needs the GitHub CLI for the search; about 3 minutes)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const QUERIES = [
  '"waiver_budget" "trade_deadline" "waiver_type" "reserve_allow_out" extension:json', '"trade_deadline" "waiver_type" "bonus_rec_te" "taxi_slots" extension:json',
  '"waiver_budget" "consenter_ids" "draft_picks" "adds" "drops" extension:json', '"consenter_ids" "failed" "waiver" "adds" "notes" extension:json',
  '"previous_owner_id" "owner_id" "roster_id" "round" "season" filename:traded_picks.json', '"previous_owner_id" "owner_id" "roster_id" "round" "season" extension:json',
  '"is_keeper" "picked_by" "draft_slot" "pick_no" extension:json', '"slot_to_roster_id" "reversal_round" "draft_order" extension:json',
  '"overallRank" "trend30Day" "sleeperId" "maybeOwner" extension:json', '"overallRank" "trend30Day" "sleeperId" "PICK" extension:json',
  '"starters" "reserve" "taxi" "owner_id" "co_owners" extension:json',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const urls = new Set();
for (const q of QUERIES) {
  try {
    const out = execFileSync('gh', ['api', '-X', 'GET', 'search/code', '-f', `q=${q}`, '-f', 'per_page=100', '--jq', '.items[].html_url'], { encoding: 'utf8', timeout: 40000, stdio: ['ignore', 'pipe', 'ignore'] });
    for (const u of out.split('\n').filter(Boolean)) if (!/bobhoffman13/i.test(u)) urls.add(u.replace('https://github.com/', 'https://raw.githubusercontent.com/').replace('/blob/', '/'));
  } catch { console.error('search failed:', q); }
  await sleep(7000);
}
const leagues = new Map(), tx = new Map(), traded = [], picks = [], drafts = new Map(), rosters = new Map(), fcFiles = [];
let files = 0;
function walk(v, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 7) return;
  if (Array.isArray(v)) {
    if (v.length > 5 && v.every((x) => x && typeof x === 'object') && v.some((x) => x.overallRank != null && x.player)) { fcFiles.push(v); return; }
    if (v.length && v.every((x) => x && typeof x === 'object' && x.previous_owner_id != null && x.owner_id != null && x.round != null && x.roster_id != null && x.season != null && x.player_id == null)) { traded.push(v); return; }
    if (v.length && v.every((x) => x && typeof x === 'object' && x.pick_no != null && x.draft_slot != null)) { picks.push(v); return; }
    for (const x of v) walk(x, depth + 1);
    return;
  }
  if (v.transaction_id != null && v.type && v.status) { tx.set(String(v.transaction_id), v); return; }
  if (Array.isArray(v.roster_positions) && v.scoring_settings && v.settings && v.league_id != null) leagues.set(String(v.league_id), v);
  else if (v.draft_id != null && v.settings && v.settings.rounds != null && v.type) drafts.set(String(v.draft_id), v);
  else if (Array.isArray(v.starters) && v.roster_id != null && 'owner_id' in v) rosters.set(`${v.league_id}:${v.roster_id}:${rosters.size}`, v);
  else for (const x of Object.values(v)) walk(x, depth + 1);
}
for (const u of urls) {
  try { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) continue; const t = await r.text(); if (t.length > 3e7) continue; walk(JSON.parse(t)); files++; } catch { /* not JSON, or gone */ }
}
const count = (xs) => Object.fromEntries(Object.entries(xs.reduce((m, x) => { m[x] = (m[x] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]));
const L = [...leagues.values()].filter((l) => l.sport === 'nfl' || l.sport == null), T = [...tx.values()], D = [...drafts.values()], R = [...rosters.values()];
const waiver = T.filter((t) => t.type === 'waiver'), fa = T.filter((t) => t.type === 'free_agent'), tr = T.filter((t) => t.type === 'trade');
const rows = traded.flat(), P = picks.flat();
const n = (x) => Number(x);
const pickSets = picks.filter((s) => s.length > 5);
const early = pickSets.map((s) => { const no = s.map((p) => n(p.pick_no)); return { n: s.length, max: Math.max(...no), keepers: s.filter((p) => p.is_keeper === true).length }; });
const facts = {
  _meta: { label: 'REAL', script: 'payload-facts.mjs', readOn: new Date().toISOString().slice(0, 10), filesRead: files, source: 'Sleeper and FantasyCalc payloads saved as test fixtures in public GitHub repositories; aggregated counts only', caveat: 'A convenience sample with several files per league. Field names and value shapes are the point; prevalences are indicative only.' },
  leagues: { distinct: L.length, status: count(L.map((l) => String(l.status))), waiverType: count(L.map((l) => String(l.settings.waiver_type))), waiverBudgetAboveZeroByWaiverType: count(L.filter((l) => n(l.settings.waiver_budget) > 0).map((l) => `type ${l.settings.waiver_type}`)),
    tradeDeadline: count(L.map((l) => String(l.settings.trade_deadline))), irRules: Object.fromEntries(['reserve_allow_out', 'reserve_allow_doubtful', 'reserve_allow_sus', 'reserve_allow_na', 'reserve_allow_dnr', 'reserve_allow_cov'].map((k) => [k, count(L.map((l) => String(l.settings[k])))])), taxiYears: count(L.filter((l) => n(l.settings.taxi_slots) > 0).map((l) => String(l.settings.taxi_years))), draftRounds: count(L.map((l) => String(l.settings.draft_rounds))) },
  transactions: { distinct: T.length, byType: count(T.map((t) => t.type)), waiverStatus: count(waiver.map((t) => t.status)), freeAgentStatus: count(fa.map((t) => t.status)), tradeStatus: count(tr.map((t) => t.status)), failedClaimsThatStillListAnAdd: waiver.filter((t) => t.status === 'failed' && t.adds && Object.keys(t.adds).length).length, tradesWithPicks: tr.filter((t) => (t.draft_picks || []).length).length, tradesWithFaab: tr.filter((t) => (t.waiver_budget || []).length).length, tradesWithOnlyPicksOrMoney: tr.filter((t) => !(t.adds && Object.keys(t.adds).length)).length },
  tradedPicks: { lists: traded.length, rows: rows.length, ownedByOriginalAgain: rows.filter((x) => String(x.owner_id) === String(x.roster_id)).length, previousOwnerIsNotTheOriginal: rows.filter((x) => String(x.previous_owner_id) !== String(x.roster_id)).length, listsWithTheSamePickTwice: traded.filter((l) => new Set(l.map((x) => `${x.season}|${x.round}|${x.roster_id}`)).size < l.length).length, maxRound: Math.max(0, ...rows.map((x) => n(x.round))), seasonsPerList: count(traded.map((l) => String(new Set(l.map((x) => x.season)).size))) },
  draftPicks: { sets: pickSets.length, picks: P.length, keeperFlag: count(P.map((p) => String(p.is_keeper))), setsWithKeepers: early.filter((e) => e.keepers).length, setsWithGapsBeforeTheLastPick: early.filter((e) => e.max > e.n).length, pickedByEmpty: P.filter((p) => !p.picked_by).length },
  drafts: { distinct: D.length, status: count(D.map((d) => String(d.status))), type: count(D.map((d) => d.type)), rounds: count(D.map((d) => String(d.settings.rounds))), playerType: count(D.map((d) => String(d.settings.player_type))), reversalRound: count(D.map((d) => String(d.settings.reversal_round))), draftOrderNull: D.filter((d) => d.draft_order == null).length, slotMapNull: D.filter((d) => d.slot_to_roster_id == null).length },
  rosters: { objects: R.length, ownerNull: R.filter((r) => r.owner_id == null).length, withCoOwners: R.filter((r) => (r.co_owners || []).length).length },
  fantasyCalc: { files: fcFiles.length, entries: fcFiles.reduce((s, f) => s + f.length, 0), filesWithPicks: fcFiles.filter((f) => f.some((x) => x.player?.position === 'PICK')).length, pickEntries: fcFiles.flat().filter((x) => x.player?.position === 'PICK').length, pickEntriesWithSleeperId: fcFiles.flat().filter((x) => x.player?.position === 'PICK' && x.player.sleeperId).length,
    pickNameShapes: count(fcFiles.flat().filter((x) => x.player?.position === 'PICK').map((x) => String(x.player.name).replace(/20\d\d/, 'YYYY').replace(/\d\.\d\d/, 'R.SS').replace(/\b(1st|2nd|3rd|4th|5th)\b/, 'Nth'))), playersWithoutSleeperId: fcFiles.flat().filter((x) => x.player && x.player.position !== 'PICK' && !x.player.sleeperId).length, positions: count(fcFiles.flat().map((x) => String(x.player?.position))), keysOfAnEntry: [...new Set(fcFiles.flat().slice(0, 4000).flatMap((x) => Object.keys(x)))].sort() },
};
console.log(JSON.stringify(facts, null, 1));
writeFileSync(new URL('./results/payload_facts.json', import.meta.url), JSON.stringify(facts, null, 1) + '\n');
