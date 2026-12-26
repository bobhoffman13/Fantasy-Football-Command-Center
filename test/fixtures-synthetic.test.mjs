// The repository is public: test files must never be copies of a paid rankings export.
// The weekly fixtures are invented (made by a seeded generator). Only a handful of real
// player names are kept on purpose, because tests look them up; their numbers are invented too.
// This guard fails if real player rows come back, e.g. by dropping a real export into test/fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const KEPT_REAL_NAMES = new Set(['Jahmyr Gibbs', 'Puka Nacua', 'Kenneth Walker', 'Brock Bowers', 'Justin Herbert']);
const players = Object.values(JSON.parse(readFileSync(new URL('./smoke/fixtures/players.json', import.meta.url))));
const real = new Set(players.map((p) => p.full_name || `${p.first_name} ${p.last_name}`));

const names = (file) => readFileSync(new URL(`./fixtures/${file}`, import.meta.url), 'utf8')
  .split('\n').slice(1).filter(Boolean).map((l) => l.split(',')[1].replaceAll('"', ''));

test('weekly fixtures hold invented players, apart from the few kept names', () => {
  const csvs = readdirSync(new URL('./fixtures/', import.meta.url)).filter((f) => f.endsWith('.csv') && !f.startsWith('dst-'));
  assert.ok(csvs.length >= 2);
  for (const f of csvs) {
    const leaked = names(f).filter((n) => real.has(n) && !KEPT_REAL_NAMES.has(n));
    assert.deepEqual(leaked, [], `${f} contains real player rows`);
  }
});
