// REAL data: when Sleeper's week lookup fails, js/api/sleeper.js guesses the week from the calendar.
// Compares that guess with the true NFL schedule on every game day. Run late_inactives.py first (it writes the schedule).
//   node research/ffcc-2027/a-audit/platform/calendar_fallback.mjs
import { mock } from 'node:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { launch, phone, networkError } from './harness.mjs';

phone.routes = [[/./, networkError]];
const schedule = JSON.parse(readFileSync('/tmp/a-platform/schedule.json', 'utf8'));
const bySeason = {};
for (const { season, week, first, last } of schedule) {
  const s = (bySeason[season] ||= { gameDays: 0, wrong: 0, sundaysWrong: 0, janGameDays: 0, janWrong: 0 });
  for (let d = new Date(`${first}T18:00:00Z`); d <= new Date(`${last}T18:00:00Z`); d = new Date(+d + 864e5)) {
    if (d.getUTCDay() === 2 || d.getUTCDay() === 3) continue; // Tuesday and Wednesday belong to no week's games
    mock.timers.enable({ apis: ['Date'], now: +d });
    const guess = (await (await launch()('api/sleeper.js')).getNflState()).display_week;
    mock.timers.reset();
    const wrong = guess !== week;
    if (d.getUTCMonth() === 0) { s.janGameDays++; s.janWrong += wrong; } else { s.gameDays++; s.wrong += wrong; if (d.getUTCDay() === 0) s.sundaysWrong += wrong; }
  }
}
const total = Object.values(bySeason).reduce((t, s) => { for (const k in s) t[k] = (t[k] || 0) + s[k]; return t; }, {});
const out = {
  _meta: { label: 'REAL', source: 'nflverse games.parquet, regular seasons 2018 to 2026', note: 'Only matters when the week lookup fails at start. "gameDays" are September to December, "jan" is January.' },
  bySeason, total, shareWrongSepToDec: +(total.wrong / total.gameDays).toFixed(3), shareWrongJanuary: +(total.janWrong / total.janGameDays).toFixed(3),
};
writeFileSync(new URL('./results/calendar_fallback.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out, null, 1));
