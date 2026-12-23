// SYNTHETIC demonstration: why "as known on" matters. All players, numbers and events are invented.
//   node research/ffcc-2027/j-data/archive/demo.mjs
// A synthetic provider publishes projections on Friday, updates them on Sunday morning, and republishes the
// same week on Tuesday with numbers that already lean on the results. We save every version, log one decision
// per week, and score the provider twice: with the version known at kickoff, and with "the file for that week"
// as it exists today. Only the first number is honest.
import { openArchive, memoryBackend } from './archive.mjs';
import { rng, normal } from '../../shared/js/prng.mjs';

export async function run({ seasons = 6, weeks = 17, players = 40, seed = 7 } = {}) {
  const r = rng(seed), clock = { t: 0 }, backend = memoryBackend();
  const a = await openArchive(backend, { writer: 'pc', now: () => new Date(clock.t) });
  const meta = { source: 'synthetic provider', licence: 'synthetic' }, DAY = 864e5;
  const talent = Array.from({ length: players }, () => 11 + 3 * normal(r)), games = [];
  for (let s = 0; s < seasons; s++) for (let w = 1; w <= weeks; w++) {
    const friday = Date.UTC(2021 + s, 8, 10, 14) + (w - 1) * 7 * DAY, key = `flex/${2021 + s}w${w}`;
    const actual = talent.map((t) => Math.max(0, t + 7 * normal(r)));
    const file = (pull) => talent.map((t, i) => ({ id: `p${i}`, proj: Math.round(10 * (t + 1.5 * normal(r) + pull * (actual[i] - t))) / 10 }));
    clock.t = friday; await a.put('rank.weekly', key, file(0), meta);
    clock.t = friday + 2 * DAY; const known = await a.put('rank.weekly', key, file(0), meta);                // Sunday morning
    clock.t = friday + 2 * DAY + 2 * 36e5; const kickoff = new Date(clock.t).toISOString();
    await a.put('decision', key, { kind: 'lineup', shownAt: kickoff, inputs: [known.entry.hash] }, meta);
    clock.t = friday + 4 * DAY; await a.put('rank.weekly', key, file(0.35), meta);                            // Tuesday, after the games
    games.push({ key, kickoff, actual });
  }
  const accuracy = async (versionAt) => {
    let right = 0, n = 0;
    for (const g of games) {
      const { value } = await a.asOf('rank.weekly', g.key, versionAt(g));
      for (let i = 0; i < players; i++) for (let j = i + 1; j < players; j++) { n++; if ((value[i].proj > value[j].proj) === (g.actual[i] > g.actual[j])) right++; }
    }
    return right / n;
  };
  const honest = await accuracy((g) => g.kickoff), leaky = await accuracy(() => clock.t);
  // Replay: the decision points at the exact bytes it used, so a new model can be run on the same inputs.
  const g = games[30], d = await a.asOf('decision', g.key, clock.t), replay = await a.read(d.value.inputs[0]);
  const same = JSON.stringify(replay) === JSON.stringify((await a.asOf('rank.weekly', g.key, g.kickoff)).value);
  return { weeks: games.length, honest, leaky, replaySame: same, verify: await a.verify(), logEntries: a.size(), blobs: backend.blobs.size };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const x = await run(), pct = (v) => `${(100 * v).toFixed(1)}%`;
  console.log(`SYNTHETIC, ${x.weeks} weeks
  Pairs ordered correctly with the version known at kickoff: ${pct(x.honest)}
  Pairs ordered correctly with today's file for that week:   ${pct(x.leaky)}   <- hindsight, not skill
  Decision replayed on identical inputs: ${x.replaySame}
  Archive intact: ${x.verify.ok} (${x.logEntries} log entries, ${x.blobs} stored versions)`);
}
