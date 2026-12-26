# Alerts: a resilient architecture (prototype, nothing switched on)

Status 2026-12-26: prototype only (`prototypes/alerts/`, `test/alerts-proto.test.mjs`). No schedule, no notification, no new provider. The old
"Waiver Alerts" workflow stays disabled. Switching anything on needs the owner's separate yes.

## Why the old alerts failed (verified)
The workflow ran every 15 minutes from 2026-06-07 to 2026-07-13: 361 runs, every one failed at its first step because the repository secret it reads
was never created (the repository has no Actions secrets). It was then disabled by hand. Behind that one cause, four design faults:
1. setup needed a manual export from the phone pasted into a GitHub secret;
2. the export froze rankings, thresholds and targets, so alerts would have gone stale within a week;
3. failure was silent: a job that cannot run cannot say so, and nothing else was watching it;
4. the public repository must never hold the rankings, so they could only travel inside that secret.

## Which alerts are worth a buzz
| Alert | How | Evidence |
|---|---|---|
| A starter is out or on bye before his kick-off | now, breaks quiet hours if kick-off is near | +0.10 wins a season (synthetic) |
| A rival sent a trade offer | soon (held overnight) | rare, time-limited; the trade lab's offer card can judge it |
| Your suggested pickup is still open and the waiver run / kick-off is near | soon | Sunday pickups +0.2 wins (synthetic) |
| News on one of your starters during the week | FYI, capped | useful, rarely urgent |
| A better free player, a trade idea | daily digest only | the old 15-minute free-agent alerts were mostly noise |
| The alert system missed its schedule or failed | always, never held | the failure mode that actually happened |

## The pieces
- **Decisions** (`core.mjs`, pure): priority, dedupe (one alert per kind, league, subject and episode; a repeat only if the stake grew by 1.5 points),
  quiet hours 22:00 to 08:00 local (held alerts go with the first run after), fatigue caps (6 a day, 3 per league; the rest to the digest; urgent alerts
  are never capped), deadlines (an alert past its deadline is dropped, not sent late).
- **Missed schedules** (`missed`): every runner writes a heartbeat. A *different* runner checks the others: the app on open, the PC, the cloud job.
- **One runner at a time** (`whoRuns`): one primary (cloud), the PC takes over only while the primary's heartbeat is late or failing, and hands back.
  The shared sent-state lives in one private place, so two runners never send the same alert.
- **Delivery** (`delivery.mjs`): Pushover, off unless switched on; keys only in the request, never logged or returned. A feed file of the last 50
  decisions is written whatever happens: the app shows it, and R2D2 can read the same file later without a new path.

## Where it could run
| Runner | Works with the PC off | Cost | Open questions |
|---|---|---|---|
| The app, on open | n/a (only when used) | $0 | catches nothing while closed; good as the watcher of the others |
| PC timer (like the rankings download) | no | $0 | silent while the PC is off; covered by the cloud being primary |
| Private repo Actions | yes | private minutes (free plan about 2,000 a month, at least 1 minute a run) | the account may already be near that limit (docs/HISTORY.md on lead/history); every 30 to 60 minutes in waiver windows, hourly on game days |
| R2D2 (later) | depends | $0 | reads the feed; no design change |

**Before any poller is switched on**, the same question as the history archive applies: Sleeper's Terms of Use (22 December 2026) forbid automated
access without written consent. The app on open is ordinary use; a timed poller (PC or cloud) is automated. That decision is the owner's.

## What switching on would need (the owner's decisions)
1. Sleeper's terms (ask Sleeper for written consent, or app-on-open only).
2. A schedule (private repo or PC) and its cadence, sized to the free minutes.
3. Delivery on: Pushover keys as the private repo's secret (or the PC's ignored config file); real notifications.
4. Where the small non-secret settings file lives (league ids, thresholds), written by the app or by hand.
