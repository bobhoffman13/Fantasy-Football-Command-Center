// PROTOTYPE. A saved file as it was at a moment: the last commit at or before it that touched the file.
//   asOf(repoDir, 'history/123/rosters.json', '2027-10-14T23:59:59Z') -> parsed JSON, or null when nothing was saved yet
import { execFileSync } from 'node:child_process';

export function asOf(dir, path, when) {
  if (!/^history\/[\w./-]+\.json$/.test(path) || path.includes('..')) throw new Error('not a history file');
  const at = new Date(when);
  if (!Number.isFinite(at.getTime())) throw new Error('not a date');
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' });
  const hash = git('log', '-1', '--format=%H', `--until=${at.toISOString()}`, '--', path).trim();
  return hash ? JSON.parse(git('show', `${hash}:${path}`)) : null;
}
