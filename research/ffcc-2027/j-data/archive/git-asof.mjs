// The private rankings repository already is a dated archive: the download job commits every changed file.
// This answers "what did the file say at time T?" from its history. On the phone the same question is two GitHub calls with
// the existing read-only token: GET /repos/{o}/{r}/commits?path=P&until=T&per_page=1, then GET /repos/{o}/{r}/contents/P?ref=SHA.
// It only holds while the history is never squashed, rebased or force-pushed.
import { execFileSync } from 'node:child_process';

export function fileAsOf(repo, path, when) {
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 2 ** 28 });
  const commit = git('rev-list', '-1', `--before=${new Date(when).toISOString()}`, 'HEAD', '--', path).trim();
  return commit ? { commit, at: git('show', '-s', '--format=%cI', commit).trim(), text: git('show', `${commit}:${path}`) } : null;
}
