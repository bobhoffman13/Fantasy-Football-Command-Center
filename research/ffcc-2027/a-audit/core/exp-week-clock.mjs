// REAL. Sleeper reports two week numbers. When do they differ? Reads Sleeper state answers that other people saved in public
// GitHub repositories (raw files); stores only the two numbers and, where a capture time is given, weekday and hour.
//   node research/ffcc-2027/a-audit/core/exp-week-clock.mjs        (needs the GitHub CLI for the search; under a minute)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const urls = new Set();
for (const q of ['"league_create_season" "display_week" "season_type" extension:json', '"display_week" "leg" "season_start_date" extension:json', '"display_week" "league_create_season" fetched_at extension:json', '"display_week" "previous_season" captured extension:json']) {
  try { const out = execFileSync('gh', ['api', '-X', 'GET', 'search/code', '-f', `q=${q}`, '-f', 'per_page=100', '--jq', '.items[].html_url'], { encoding: 'utf8', timeout: 40000, stdio: ['ignore', 'pipe', 'ignore'] }); for (const u of out.split('\n').filter(Boolean)) if (!/bobhoffman13/i.test(u)) urls.add(u); } catch { console.error('search failed:', q); }
  await new Promise((r) => setTimeout(r, 7000)); // GitHub allows ten code searches a minute
}
const seen = [];
for (const u of urls) {
  try {
    const r = await fetch(u.replace('https://github.com/', 'https://raw.githubusercontent.com/').replace('/blob/', '/'), { signal: AbortSignal.timeout(20000) }); if (!r.ok) continue;
    const text = await r.text(), m = text.match(/"((?:generated|fetched|captured|retrieved)(?:_at)?(?:_utc)?|captured|generatedAt|fetchedAt)"\s*:\s*"?(20\d\d-\d\d-\d\dT[0-9:.]+Z?|1[67]\d{8}(?:\d{3})?)"?/), at = m ? new Date(/^\d+$/.test(m[2]) ? Number(m[2]) * (m[2].length > 10 ? 1 : 1000) : m[2]) : null;
    const walk = (v, d = 0) => { if (!v || typeof v !== 'object' || d > 6) return; if (!Array.isArray(v) && Number.isInteger(v.display_week) && v.season_type) { seen.push({ type: v.season_type, week: v.week, display: v.display_week, at }); return; } for (const x of Object.values(v)) walk(x, d + 1); };
    walk(JSON.parse(text));
  } catch { /* not JSON, or gone */ }
}
const reg = seen.filter((s) => s.type === 'regular'), et = (d) => d.toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'long', hour: 'numeric' });
const out = { _meta: { label: 'REAL', script: 'exp-week-clock.mjs', readOn: new Date().toISOString().slice(0, 10), caveat: 'Convenience sample of public files. Few carry a capture time, so the exact hour of the change is not known.' }, regularSeasonSamples: reg.length, weekOneAheadOfDisplayWeek: reg.filter((s) => s.week === s.display + 1).length, displayWeekAhead: reg.filter((s) => s.display > s.week).length, samplesWithCaptureTime: reg.filter((s) => s.at).map((s) => ({ easternTime: et(s.at), week: s.week, displayWeek: s.display })) };
console.log(JSON.stringify(out, null, 1));
writeFileSync(new URL('./results/week_clock.json', import.meta.url), JSON.stringify(out, null, 1));
