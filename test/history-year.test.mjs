// A synthetic year through the real history code (tools/history/simulate.mjs). Everything is invented; no network, no clock, no Sleeper.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { simulateYear, verifyAsOf, verifyCheck, restoreRoundTrip, storage, fingerprint } from '../tools/history/simulate.mjs';
import { audit } from '../tools/history/check.mjs';
import { asOfMany, runIndex } from '../tools/history/asof.mjs';

test('history synthetic year: asOf matches the ground truth every day, check flags every fault, the bundle restores byte for byte', async (t) => {
  const base = mkdtempSync(join(tmpdir(), 'ffcc-year-')), dir = join(base, 'archive');
  try {
    const sim = await simulateYear({ dir });
    assert.equal(sim.days, 365);
    assert.ok(sim.runs.length >= 340 && sim.runs.length < 365 + 20, `runs: ${sim.runs.length}`);
    for (const k of ['outage', 'failed', 'clock', 'killed', 'duplicate']) assert.ok(sim.faults.some((f) => f.kind === k), `the generator injected ${k}`);

    // 2. asOf: every day, every file, against the generator's truth. Outage days say "gap", failed parts say "stale", never a quiet neighbour.
    const a = verifyAsOf(dir, sim);
    assert.deepEqual(a.wrong, [], 'asOfDay disagrees with the ground truth');
    assert.deepEqual(a.silent, []);
    assert.ok(a.exact > 4000 && a.stale > 500 && a.gap > 300 && a.none > 0, JSON.stringify({ exact: a.exact, stale: a.stale, gap: a.gap, none: a.none }));
    const index = runIndex(dir);
    for (const day of sim.outageDays) {
      const r = asOfMany(dir, [['history/players-status.json', day]], { index })[0];
      assert.equal(r.status, 'gap', day);
      assert.equal(r.value, null);
      assert.ok(r.lastRun < day && r.nextRun > day);
    }
    const names = execFileSync('git', ['-C', dir, 'log', '--format=', '--name-only', `--grep=^History ${sim.unchanged}$`], { encoding: 'utf8' }).split('\n').filter(Boolean);
    assert.deepEqual(names, ['status.json'], 'a day when nothing changed commits only status.json (the run is still on record)');

    // 3. check --audit: every injected fault found, nothing half-written committed or lying about, nothing corrupt at the newest commit.
    const c = verifyCheck(dir, sim);
    assert.deepEqual(c.missed, [], 'faults check.mjs did not flag');
    assert.ok(c.byKind.gap >= 6 && c.byKind.failed >= 13 && c.byKind.clock >= 3 && c.byKind.killed >= 2, JSON.stringify(c.byKind));
    assert.equal(c.byKind['stray-part'], undefined);
    assert.equal(c.byKind.corrupt, undefined, JSON.stringify(audit(dir).filter((f) => f.kind === 'corrupt')));
    assert.equal(c.leftReports, 3, 'a deleted league is reported for three runs, then counted as left');

    // 4. storage, then 1. restore: bundle, wipe, clone; every file and every commit identical.
    const s = storage(dir);
    t.diagnostic(`git ${s.gitBytes} bytes after gc, current files ${s.currentBytes} bytes, ${sim.runs.length} runs`);
    assert.ok(s.gitBytes < 8e6 && s.currentBytes < 4e5, JSON.stringify(s));
    const rr = restoreRoundTrip(dir, base);
    assert.ok(rr.clean && rr.byteIdentical && rr.sameHistory && rr.fsckOk, JSON.stringify(rr));
    assert.ok(!existsSync(dir), 'the original was wiped');
    // The restored copy answers the same questions as the original did.
    const again = verifyAsOf(rr.back, sim);
    assert.deepEqual(again.wrong, [], 'asOfDay on the restored copy disagrees with the ground truth');
    assert.equal(again.exact, a.exact);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('history synthetic year: the same seed gives the same archive; another seed another one', async () => {
  const base = mkdtempSync(join(tmpdir(), 'ffcc-year-'));
  try {
    const run = async (n, seed) => { const dir = join(base, n); await simulateYear({ dir, seed, days: 200 }); return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() + fingerprint(dir).sha256; };
    const [x, y, z] = [await run('a', 7), await run('b', 7), await run('c', 8)];
    assert.equal(x, y);
    assert.notEqual(x, z);
  } finally { rmSync(base, { recursive: true, force: true }); }
});
