# Refresh from the phone

One tap on the phone: the PC looks at PlayerProfiler, checks the file, publishes it, and the phone syncs. Built and tested with
invented data. Installed 2026-12-31 but **off** (`manualLive` false) until the node is signed in and checked and the owner has confirmed on-demand downloads.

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
  could write the login itself. (A socket file needs no key, but Tailscale serves one only with administrator rights; tried 2026-12-31.)
- **Its Tailscale node** starts through `confine.py`: the kernel refuses it every TCP connection except ports 443 and 8902. Without that, a node
  of this kind passes connections from the private network on to any program listening on this PC. UDP is not covered; a rule in the
  Tailscale console that allows only tcp:443 to this node closes that too (owner, optional).
- **The PC** does the rest exactly as on schedule: sign-in, scoring check, parser, row count, publish.

| Situation | What happens |
|---|---|
| Tapped twice, or the app reloaded | Same request number: one job |
| A scheduled run is busy | The refresh waits for it (one lock) and does not download again what was just checked |
| Checked less than 15 minutes ago | No download; "checked N min ago" |
| More than 6 on-demand refreshes in a day, or 3 failed ones | Refused until tomorrow; the schedule goes on and counts its own failures |
| Longer than 10 minutes on the PC, 15 on the phone | Stopped, shown as failed |
| Bad, short or wrongly scored file | Refused; the last good list stays on the PC, in the repo and on the phone |
| Upload fails, or the run is stopped before it | Kept as "not published"; the next hourly run sends it, in gaming mode too |
| PC off, asleep, gaming mode or no internet | "PC unavailable", with the reason when the PC can give one |
| App closed in the middle | The PC goes on; the app asks for the result when opened, however late |
| PC finished, phone cannot sync | Said as exactly that; "Sync phone" or the next opening brings the list |

"Complete" appears only when the phone holds the files the PC reported, compared by checksum.

## Setting it up (after the owner's yes)
1. Update the job's clone (README, "Setup" 4) to the released version.
2. `~/.config/ffcc-rankings/refresh.json`: `{ "allowedUser": "<Tailscale login>", "host": "ffcc-refresh.<tailnet>.ts.net", "key": "<random>", "manualLive": false }`,
   readable by the user only; the key from `openssl rand -hex 32`. It is a secret and stays out of this repository. The service does not start without it.
3. Copy both `systemd/ffcc-refresh*` files to `~/.config/systemd/user/`, `systemctl --user daemon-reload`, enable and start them.
4. Owner, once: sign the new node in. `tailscale --socket=$XDG_RUNTIME_DIR/tailscaled-ffcc-refresh.sock up --hostname=ffcc-refresh` prints the link.
5. `tailscale --socket=… serve --bg --https=443 http://127.0.0.1:8902/<key>`. (`serve status` shows the key: do not copy its output.) **Never `funnel`**: that would make it public.
   Check that `serve status` shows exactly the name in `host` (if the name was taken it becomes `ffcc-refresh-1`, and every request is refused),
   and decide in the Tailscale console whether the node's key expires. While still off: `/v1/status` answers 200 from the phone's app,
   and 403 to another login that sends a made-up `Tailscale-User-Login`.
   Then, once PlayerProfiler's permission is settled: `"manualLive": true` and `systemctl --user restart ffcc-refresh` (read at the start only).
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
- **PlayerProfiler's terms** (read 2026-12-30) forbid "scraping or similar techniques" and do not mention the CSV export or personal
  automation. Whether more automatic downloads are allowed is not settled. Daily checks and this feature stay off until then.
- The new Tailscale node (one sign-in) and installing the service.
- The app has no Content-Security-Policy: script injected into its page could press these buttons too (at most 6 downloads a day). Known, not a blocker.
- Not tested: a real iPhone (Safari and home-screen app) against a real Tailscale address.
