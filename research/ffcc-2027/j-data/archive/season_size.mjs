// SYNTHETIC: how big is one season of history for five leagues? Measured by really writing it.
//   node research/ffcc-2027/j-data/archive/season_size.mjs [--git]     --git also commits once a day, like the private repository, and weighs it
// Leagues and players come from shared/js/fixtures.mjs. Activity rates are ASSUMED (listed in RATES) and set on the
// high side. Content is noisy on purpose, so compression is not flattered.
import { writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openArchive } from './archive.mjs';
import { fsBackend } from './fs-backend.mjs';
import { makeUniverse, makeLeague } from '../../shared/js/fixtures.mjs';
import { rng, normal, pick } from '../../shared/js/prng.mjs';

export const RATES = { rosterMovesPerLeagueDayInSeason: 4, rosterMovesPerDynastyDayOffseason: 0.4, transactionsPerLeagueWeek: 40, transactionsPerDynastyWeekOffseason: 4, dynastyRankingChangesPerWeek: 0.8, playersTracked: 700, statusChangesPerDayInSeason: 60, decisionsPerWeek: 120 };
const DAY = 864e5, START = Date.UTC(2027, 1, 1, 15);                                      // February 2027 to January 2028

export async function simulate(dir, { endOfDay = () => {} } = {}) {
  const r = rng(42), u = makeUniverse({ seed: 3 }), backend = fsBackend(dir), clock = { t: START }, bytes = {}, puts = {};
  const a = await openArchive(backend, { writer: 'pc', now: () => new Date(clock.t) });
  const put = async (stream, key, v, licence = 'private: owner data', source = 'synthetic') => {
    const { entry, changed } = await a.put(stream, key, v, { source, licence });
    puts[stream] = (puts[stream] || 0) + 1;
    if (changed) {
      const x = (bytes[stream] ||= { stored: 0, raw: 0, versions: 0 });
      x.stored += (await backend.getBlob(entry.hash)).length; x.raw += entry.bytes; x.versions++;
    }
    return entry;
  };
  const leagues = ['dynastySfTep', 'dynastySfDeep', 'dynasty1QbTep', 'redraftHalf', 'redraftSf'].map((k) => makeLeague(k, { seed: 5, universe: u }));
  const ids = u.players.map((p) => p.id), tx = new Map(), status = ids.slice(0, 700).map((id) => [id, 'ACT', null, 1 + Math.floor(3 * r()), null]);
  while (status.length < RATES.playersTracked) status.push([`x${status.length}`, 'ACT', null, 1 + Math.floor(3 * r()), null]);
  const rosters = leagues.map((l) => l.teams.map((t) => ({ id: t.rosterId, players: [...t.players], starters: t.players.slice(0, 10), taxi: t.taxi, reserve: [], faab: 0, rec: [0, 0, 0] })));
  const picks = leagues.map((l) => l.teams.flatMap((t) => t.picks));
  const value = ids.slice(0, 500).map((id, i) => [id, 10376 * Math.exp(-0.02343 * i)]);
  const times = (rate) => Math.floor(rate) + (r() < rate % 1 ? 1 : 0);
  for (let d = 0; d < 365; d++) {
    const day = new Date(START + d * DAY), dow = day.getUTCDay(), m = day.getUTCMonth(), inSeason = m >= 8 || m === 0, week = Math.floor(d / 7);
    const hours = inSeason ? (dow === 0 ? [15, 16, 17] : [15]) : [15];
    for (const [k, h] of hours.entries()) {
      clock.t = Date.UTC(day.getUTCFullYear(), m, day.getUTCDate(), h);
      for (const [i, l] of leagues.entries()) {
        const dynasty = l.league.type === 'dynasty'; if (!dynasty && !inSeason) continue;
        const moves = k ? 0 : times(inSeason ? RATES.rosterMovesPerLeagueDayInSeason : RATES.rosterMovesPerDynastyDayOffseason);
        const list = tx.get(`${i}|${week}`) || [];
        for (let q = 0; q < moves; q++) {
          const t = pick(r, rosters[i]), add = pick(r, ids), drop = t.players[Math.floor(r() * t.players.length)];
          t.players = t.players.filter((x) => x !== drop).concat(add).slice(0, 34); t.faab += Math.floor(6 * r());
        }
        const n = times((inSeason ? RATES.transactionsPerLeagueWeek : RATES.transactionsPerDynastyWeekOffseason) / 7 / hours.length);
        for (let q = 0; q < n; q++) list.push({ id: String(1e17 + Math.floor(9e17 * r())), type: pick(r, ['waiver', 'waiver', 'free_agent', 'trade']), status: pick(r, ['complete', 'complete', 'failed']), rosters: [1 + Math.floor(12 * r())], adds: { [pick(r, ids)]: 1 }, drops: { [pick(r, ids)]: 1 }, bid: Math.floor(30 * r()), at: clock.t - Math.floor(6e7 * r()), picks: [] });
        tx.set(`${i}|${week}`, list);
        if (inSeason && (dow === 0 || moves)) for (const t of rosters[i]) if (r() < 0.3) t.starters = [...t.starters].sort(() => r() - 0.5);
        await put('sleeper.rosters', `L${i + 1}`, rosters[i]);
        if (n) await put('sleeper.transactions', `L${i + 1}/w${week}`, list);
        if (dynasty && k === 0) { if (r() < 0.05) pick(r, picks[i]).ownerRosterId = 1 + Math.floor(12 * r()); await put('sleeper.picks', `L${i + 1}`, picks[i]); }
      }
      if (inSeason || dow === 1) { for (let q = 0; q < (inSeason ? RATES.statusChangesPerDayInSeason : 80); q++) { const s = pick(r, status); s[2] = pick(r, [null, 'Questionable', 'Out', 'Doubtful', 'IR']); s[3] = 1 + Math.floor(4 * r()); s[4] = pick(r, [null, 'FP', 'LP', 'DNP']); } await put('nfl.status', 'tracked', status, 'Sleeper API: non-commercial'); }
      if (inSeason && [0, 3, 4, 5, 6].includes(dow)) for (const [name, rows] of [['qb', 35], ['flex', 260], ['dst', 32], ['k', 32]]) await put('rank.pp.weekly', `${name}/w${week}`, Array.from({ length: rows }, (_, i) => [i + 1, `${u.players[i].name}`, u.players[i].team, u.players[i].pos, Math.round(10 * (24 - i * 0.08 + normal(r))) / 10, Math.round(10 * normal(r)) / 10, 1 + Math.floor(32 * r()), Math.round(4 * (22 + 4 * normal(r))) / 4, Math.floor(100 * r()), Math.round(10 * 20 * r()) / 10]), 'private: PlayerProfiler terms');
    }
    if (dow === 1) {
      if (r() < RATES.dynastyRankingChangesPerWeek) for (const v of value) if (r() < 0.3) v[1] *= Math.exp(0.08 * normal(r));
      await put('rank.pp.dynasty', 'sf-tep', value.map(([id, v], i) => [i + 1, u.byId.get(id)?.name || id, u.byId.get(id)?.team || '', u.byId.get(id)?.pos || '', u.byId.get(id)?.age || 0, Math.round(v) / 100, i % 7]), 'private: PlayerProfiler terms');
      for (const f of ['sf-12', 'sf-10', '1qb-10']) await put('market.values', f, value.map(([id, v]) => [id, Math.round(v * Math.exp(0.05 * normal(r)))]), 'private: FantasyCalc terms');
    }
    if (inSeason && (dow === 4 || dow === 0)) await put('nfl.lines', `w${week}`, Array.from({ length: 16 }, (_, g) => [g, Math.round(20 * (r() - 0.5)) / 2, 40 + Math.round(20 * r()) / 2, Math.round(-110 - 200 * r()), Math.round(30 * r()), Math.round(60 + 30 * r())]), 'CC-BY-4.0');
    if (inSeason && dow === 0) {
      const batch = Array.from({ length: RATES.decisionsPerWeek }, (_, i) => ({ id: `${week}-${i}`, league: `L${1 + (i % 5)}`, kind: pick(r, ['lineup', 'waiver', 'trade']), engine: 'e1', options: [0, 1, 2].map(() => ({ id: pick(r, ids), expected: Math.round(100 * 15 * r()) / 100, sd: Math.round(100 * 7 * r()) / 100 })), pWin: Math.round(1000 * r()) / 1000, shown: r() < 0.2, followed: pick(r, [true, false, null]), why: 'short reason text shown to the owner, up to about eighty characters long' }));
      const known = a.history('rank.pp.weekly', `flex/w${week}`).at(-1);
      await put('decision', `w${week}`, { inputs: known ? [known.hash] : [], records: batch });
      await put('decision', `w${week}`, { inputs: known ? [known.hash] : [], records: batch.map((b) => ({ ...b, settled: Object.fromEntries(b.options.map((o) => [o.id, Math.round(10 * 20 * r()) / 10])) })) });
    }
    endOfDay(day);
  }
  // (measured before any clean-up)
  const total = backend.bytesOnDisk(), blobs = Object.values(bytes).reduce((s, x) => s + x.stored, 0);
  clock.t = START + 400 * DAY; const pinned = await a.pinnedInputs(); let removed = 0;
  for (const s of ['sleeper.rosters', 'nfl.status', 'rank.pp.weekly', 'market.values']) removed += (await a.thin(s, { keepAllDays: 60, pinned })).removed;
  const check = await a.verify();
  return { label: 'SYNTHETIC activity, ASSUMED rates', rates: RATES, perStream: Object.fromEntries(Object.entries(bytes).sort((x, y) => y[1].stored - x[1].stored).map(([k, x]) => [k, { observations: puts[k], versions: x.versions, rawMB: +(x.raw / 1e6).toFixed(2), storedMB: +(x.stored / 1e6).toFixed(2) }])), logLines: a.size(), blobMB: +(blobs / 1e6).toFixed(2), totalMB: +(total / 1e6).toFixed(2), afterThinningMB: +(backend.bytesOnDisk() / 1e6).toFixed(2), versionsThinned: removed, verified: check.ok };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const dir = mkdtempSync(join(tmpdir(), 'ffcc-size-'));
  try {
    let git = null;
    if (process.argv.includes('--git')) {
      writeFileSync(join(dir, '.private-archive'), '');
      git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'gc.auto=0', ...a], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' });
      git('init', '-q');
    }
    const out = await simulate(dir, { endOfDay: (d) => { if (git) { git('add', '-A'); git('commit', '-q', '--allow-empty', '-m', d.toISOString()); } } });
    if (git) { git('gc', '-q'); out.gitRepository = { commits: 365, packedMB: +(Number(/size-pack: (\d+)/.exec(git('count-objects', '-v'))[1]) / 1024).toFixed(2) }; }
    console.log(JSON.stringify(out, null, 1));
    const res = new URL('../results/', import.meta.url).pathname; mkdirSync(res, { recursive: true });
    writeFileSync(join(res, 'season_size.json'), `${JSON.stringify(out, null, 1)}\n`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
