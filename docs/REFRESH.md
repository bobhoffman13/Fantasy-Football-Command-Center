# Refresh from the phone

One tap on the phone: the PC looks at PlayerProfiler, checks the file, publishes it, and the phone syncs. Tested with invented data.
Installed and switched on 2026-12-31. The owner's cadence: dynasty automatically once a week, plus refreshes by hand.

## How it works
```
phone (app)  --Tailscale https-->  refresh service on the PC  -->  fetch.mjs --only=<scope>  -->  private data repo
     ^                                  "how is it going?"                                              |
     +------------------------------ reads the rankings, as always, with the read-only token -----------+
```
- **The phone sends** a word (`dynasty`, `weekly` or `all`) and a random request number. No token, password or file. It never writes to GitHub.
- **The service** (`tools/rankings-fetch/service.mjs`) can start one program with one of those three words. No commands, paths or
  addresses are accepted. It returns job states and short messages, never rankings.
- **Who may ask:** it listens on 127.0.0.1 only and answers only paths that start with a random key, which `tailscale serve` adds and
  nobody else knows; it never reaches the phone. `serve` also puts https in front and writes the caller's login and the name that was
  called. The service checks both (the name against DNS rebinding) and the
  app's address (against other websites open on the phone). Without the key, something else that reaches the port
  could write the login itself.
- **Its Tailscale node** starts through `confine.py`: the kernel refuses it every TCP connection except ports 443 and 8902. Without that, a node
  of this kind passes connections from the private network on to any program listening on this PC. UDP is not covered; a rule in the
  Tailscale console that allows only tcp:443 to this node closes that too (owner, optional).
- **The key stays out of the log:** Tailscale writes the address it passes requests to, key included, into its log when a connection fails or
  the setting changes. The node's unit replaces it with `(key)` before the log is kept. (Found 2026-12-31 and the key replaced that day; the old one in earlier log lines opens nothing.)
- **The PC** does the rest exactly as on schedule: sign-in, scoring check, parser, row count, publish.

| Situation | What happens |
|---|---|
| Tapped twice, or the app reloaded | Same request number: one job |
| A scheduled run is busy | The refresh waits for it (one lock) and does not download again what was just checked |
| Checked less than 15 minutes ago | No download; "checked N min ago" |
| More than 6 on-demand refreshes in a day, or 3 failed ones | Refused until tomorrow; the schedule goes on and counts its own failures |
| What uses up one of the 6 | Only a refresh for which the PC really signed in to PlayerProfiler. Not: a scheduled run, a request that never arrived, gaming mode, no internet, "checked N min ago", a second tap, "Test connection". Those have a ceiling of 40 starts a day |
| Longer than 10 minutes on the PC, 15 on the phone | Stopped, shown as failed |
| Bad, short or wrongly scored file | Refused; the last good list stays on the PC, in the repo and on the phone |
| Upload fails, or the run is stopped before it | Kept as "not published"; the next hourly run sends it, in gaming mode too |
| PC off, asleep, gaming mode or no internet | "PC unavailable", with the reason when the PC can give one |
| App closed in the middle | The PC goes on; the app asks for the result when opened, however late |
| PC finished, phone cannot sync | Said as exactly that; "Sync phone" or the next opening brings the list |

"Complete" appears only when the phone holds the files the PC reported, compared by checksum.

## What the phone shows
- **Beside the buttons:** connected or why not, refreshes left today, the last refresh, and for dynasty and weekly when the PC last checked, about when
  it checks by itself next, and when it may be asked again. All from `GET /v1/status`, which only reads.
- **"Test connection"** (under "PC connection") tries the address in the field, saved or not: PC reachable, service running, signed in as the owner,
  refreshing switched on, PC in AI Mode; and one sentence on what to do. It starts no download.
- A browser does not say why a request failed. A second request whose answer it may not read tells "the PC is on, the service is stopped"
  (Tailscale answers itself) from "nothing there". Tailscale off on the phone and PC asleep cannot always be told apart; the text names both.
- An older service without these facts, or an older app with the new service, keeps working.

## The change of 2026-12-31 (socket file to local port)
Built as a socket file that only this user can open. Refused at the set-up: Tailscale serves a socket file only for root or a user who may use
sudo without limits, and neither was worth giving. Changed in `f6a25ba`: 127.0.0.1 port 8902, a random key in front of every path, and the node confined to TCP 443 and 8902.
Everything else (login, origin, name, three fixed words, limits, one lock) stayed as it was. What the key replaces is the file permission: who can read
this user's files could always ask; who can only reach the port cannot.

## Coming back by itself
Both units start with the PC's Linux and restart whenever they stop. Tried on the installed service 2026-12-31:

| Interruption | Back after |
|---|---|
| Service killed; node killed | 9 s; 11 s |
| Both started from nothing, service first or node first | 2.5 s; 0.6 s |
| Tailscale disconnected and connected again | 1.7 s |
| Node frozen for 90 s; its connections cut | at once |

Not tried: restarting the PC or Linux, a real network failure, Linux starting before anybody signs in to Windows. The preview's units, set up the
same way, did come back by themselves after the Linux restarts of 2026-12-28 and 29.

## Setting it up
1. Update the job's clone (README, "Setup" 4) to the released version.
2. `~/.config/ffcc-rankings/refresh.json`: `{ "allowedUser": "<Tailscale login>", "host": "ffcc-refresh.<tailnet>.ts.net", "key": "<random>", "manualLive": false }`,
   readable by the user only; the key from `openssl rand -hex 32`. It is a secret and stays out of this repository. The service does not start without it.
3. Copy both `systemd/ffcc-refresh*` files to `~/.config/systemd/user/`, `systemctl --user daemon-reload`, enable and start them.
4. Owner, once: sign the new node in. `tailscale --socket=$XDG_RUNTIME_DIR/tailscaled-ffcc-refresh.sock up --hostname=ffcc-refresh` prints the link.
5. `tailscale --socket=… serve --bg --https=443 http://127.0.0.1:8902/<key>`. (`serve status` shows the key: do not copy its output.) **Never `funnel`**: that would make it public.
   Check that `serve status` shows exactly the name in `host` (if the name was taken it becomes `ffcc-refresh-1`, and every request is refused),
   and decide in the Tailscale console whether the node's key expires. While still off: `/v1/status` answers 200 from the phone's app,
   and 403 to another login that sends a made-up `Tailscale-User-Login`.
   Then `"manualLive": true` and `systemctl --user restart ffcc-refresh` (read at the start only).
6. Phone: Setup, "Refresh now", "PC connection": enter `https://ffcc-refresh.<tailnet>.ts.net`.

Off again: `systemctl --user disable --now ffcc-refresh ffcc-refresh-tailscaled`, or `"manualLive": false`. Nothing else depends on it.

## Why this way
| Way | Verdict |
|---|---|
| **Own Tailscale node and a tiny service** | Chosen: private, no new account or cost, no key on the phone. Needs Tailscale connected on the phone |
| Path on the preview's node | Not chosen: the preview shows invented data only and should stay apart from anything that starts a job |
| Phone writes a request file or starts a GitHub Action | Rejected: needs a token with write access on the phone |
| Public queue (Supabase, a Worker) polled by the PC | Works without Tailscale, but adds a public endpoint, a credential and waiting time. Second choice |
| Push message service as a trigger | Rejected: anyone with the topic name could trigger it |

**R2D2:** the three routes are plain JSON, so it could later show the state or ask for a refresh. It would need its own entry in the
service (now exactly one login and one web address are allowed); nothing is prepared for it.

## Open, for the owner
- **PlayerProfiler's terms** (read 2026-12-30) forbid "scraping or similar techniques" and do not mention the CSV export or personal automation.
  The owner decided 2026-12-31: weekly automatic dynasty checks and refreshes by hand. The daily check stays off.
- The app has no Content-Security-Policy: script injected into its page could press these buttons too (at most 6 downloads a day). Known, not a blocker.
- The node's sign-in to Tailscale ends 2027-06-29 unless the owner switches its key expiry off in the Tailscale console.
- Not tested: a real iPhone; a live on-demand download; a made-up login sent from another device (from this PC, over the real address, Tailscale replaced it).
