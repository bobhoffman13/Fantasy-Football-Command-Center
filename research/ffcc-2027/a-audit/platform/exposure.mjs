// REAL. Are there secrets in the repository or its history, and what did the alert job do on GitHub?
// Writes counts only: no address, name, id or file row is printed or stored.
//   node research/ffcc-2027/a-audit/platform/exposure.mjs            local git history
//   node research/ffcc-2027/a-audit/platform/exposure.mjs --github   also the public run history (needs the GitHub CLI, about a minute)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../../../../', import.meta.url).pathname;
const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
const file = new URL('./results/exposure.json', import.meta.url);
let old = {}; try { old = JSON.parse(readFileSync(file, 'utf8')); } catch { /* first run */ }

const paths = [...new Set(git('log', '--all', '--name-only', '--format=').split('\n').filter(Boolean))];
const patches = git('log', 'origin/main', 'origin/lead/next', '-p', '--format=%B', '--', '.', ':!test/smoke/fixtures');
const out = {
  _meta: { label: 'REAL', script: 'exposure.mjs', readOn: new Date().toISOString().slice(0, 10), note: 'Counts only.' },
  secrets: { config_or_env_files_ever_committed: paths.filter((p) => /(ffcc-alert-config\.json|credentials|\.env|\.pem|\.key)$/.test(p)).length, token_shaped_strings: (patches.match(/gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY/g) || []).length, sleeper_ids_outside_the_synthetic_fixtures: (patches.match(/(?<![\d.])(?!1100000000000000|9000000000000000)\d{17,19}(?![\d.])/g) || []).length },
};
if (process.argv.includes('--github')) {
  const api = (p, jq) => execFileSync('gh', ['api', `repos/bobhoffman13/Fantasy-Football-Command-Center/${p}`, '--jq', jq], { encoding: 'utf8' }).trim();
  const [id, state] = api('actions/workflows', '.workflows[]|select(.name=="Waiver Alerts")|"\\(.id) \\(.state)"').split(' ');
  const runs = [1, 2, 3, 4].flatMap((p) => api(`actions/workflows/${id}/runs?per_page=100&page=${p}`, '.workflow_runs[]|"\\(.id) \\(.created_at) \\(.conclusion)"').split('\n').filter(Boolean)).map((l) => l.split(' '));
  const at = runs.map((r) => Date.parse(r[1])).sort((a, b) => a - b), gaps = at.slice(1).map((t, i) => (t - at[i]) / 6e4).sort((a, b) => a - b), q = (p) => Math.round(gaps[Math.floor(p * (gaps.length - 1))]);
  const sample = runs.filter((_, i) => i % 12 === 0).map((r) => api(`actions/runs/${r[0]}/jobs`, '[.jobs[]|.steps[]?|select(.name=="Run waiver poller")|.conclusion]|join(",")'));
  out.alert_job = { workflow_state: state, runs: runs.length, successes: runs.filter((r) => r[2] === 'success').length, first: runs.at(-1)[1].slice(0, 10), last: runs[0][1].slice(0, 10), runs_expected_from_a_15_minute_schedule: Math.round((at.at(-1) - at[0]) / 9e5), minutes_between_runs: { p10: q(0.1), median: q(0.5), p90: q(0.9), longest: q(1) }, runs_sampled_step_by_step: sample.length, sampled_runs_in_which_the_alert_script_ran: sample.filter((s) => s && s !== 'skipped').length };
} else if (old.alert_job) out.alert_job = old.alert_job;
writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out));
