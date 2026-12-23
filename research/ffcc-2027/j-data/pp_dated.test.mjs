import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { datedRows } from './pp_dated.mjs';

test('every committed version of a ranking file becomes dated rows (synthetic files)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pp-')), git = (at, ...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { env: { ...process.env, GIT_COMMITTER_DATE: at, GIT_AUTHOR_DATE: at }, stdio: 'ignore' });
  try {
    git('', 'init', '-q');
    const save = (at, name, text) => { writeFileSync(join(dir, name), text); git(at, 'add', '-A'); git(at, 'commit', '-q', '-m', 'x'); };
    save('2027-10-01T14:00:00Z', 'flex.csv', 'Rank,Player,Position,Team,Projected Points\n1,"Synthetic, One",WR,AAA,14.2\n2,Synthetic Two,RB,BBB,13.9\n');
    save('2027-10-03T15:35:00Z', 'flex.csv', 'Rank,Player,Position,Team,Projected Points\n1,Synthetic Two,RB,BBB,14.4\n');
    save('2027-10-04T15:35:00Z', 'dynasty.csv', 'Overall Rank,Player,Position,Team,Lifetime Value\n1,Synthetic Two,RB,BBB,88.1\n');
    const r = datedRows(dir); assert.equal(r.length, 4);
    assert.deepEqual(r.map((x) => [x[0].slice(0, 16), x[2], x[3], x[6]]), [['2027-10-01T14:00', 'weekly', 'Synthetic, One', 14.2], ['2027-10-01T14:00', 'weekly', 'Synthetic Two', 13.9], ['2027-10-03T15:35', 'weekly', 'Synthetic Two', 14.4], ['2027-10-04T15:35', 'dynasty', 'Synthetic Two', 88.1]]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
