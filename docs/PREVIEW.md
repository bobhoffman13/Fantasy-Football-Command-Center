# Private preview

A private address where the owner opens design prototypes and experimental screens on their own phone.
It shows **invented data only**. It is not the published app, reads no real league and changes nothing.
Nothing here is reachable from the public internet: only devices signed in to the owner's Tailscale network can open it.

## How it is put together

| Part | What | Where |
|---|---|---|
| Site | plain files, built from a private manifest | `~/.local/share/ffcc-private/preview/site` |
| File server | `ops/preview/server.mjs`, user unit `ffcc-preview.service` | `127.0.0.1:8901` only |
| Private network | its **own** Tailscale node, user unit `ffcc-preview-tailscaled.service` | state `~/.local/state/tailscale-ffcc`, socket `$XDG_RUNTIME_DIR/tailscaled-ffcc.sock` |
| Address | `https://ffcc-preview.<the owner's tailnet>.ts.net/` | exact address: `~/.local/share/ffcc-private/preview/README.md` |

Why its own node: a separate hostname is a separate web origin, so cookies, browser storage, service workers and
permissions are not shared with any other application on this computer. Never point another application's Tailscale
node at this server, and never add this server to another node.

Safeguards, all tested in `test/preview-server.test.mjs` and `test/preview-build.test.mjs`:
- the server listens on the loopback address only, answers GET and HEAD only, and never writes;
- Node's permission model lets the process read the site folder and its own script, nothing else;
- nothing outside the site folder is served (no `..`, no dot files, no links pointing outside);
- every answer carries a content security policy that stops pages from contacting any other address;
- the build refuses to produce a site when a page refers to an outside address or contains a word from the private
  denylist (real league, team or manager names), and it leaves the previous site in place.

## Everyday use

```bash
ops/preview/preview.sh status     # both services, the node's state, what is served
ops/preview/preview.sh build      # rebuild the site after the manifest or a prototype changed (no restart needed)
ops/preview/preview.sh restart    # restart both services
ops/preview/preview.sh off        # stop serving and stop both services; nothing is deleted
```

The services start by themselves after a restart of the computer (user units, lingering is on).
Add or remove what the preview shows in `~/.local/share/ffcc-private/preview/manifest.json`, then run `build`.
A manifest item is copied either from a folder (`"from": {"dir": …}`) or from a commit (`"from": {"repo": …, "ref": …, "paths": […]}`).

## First set-up, or after the node was signed out

1. Install: copy `ops/preview/ffcc-preview.service` and `ops/preview/ffcc-preview-tailscaled.service` to
   `~/.config/systemd/user/`, copy `ops/preview/server.mjs` to `~/.local/share/ffcc-private/preview/`, then
   `systemctl --user daemon-reload && systemctl --user enable --now ffcc-preview-tailscaled ffcc-preview`.
2. `ops/preview/preview.sh login` prints a sign-in link. **The owner** opens it and signs in to their Tailscale account.
3. `ops/preview/preview.sh serve` publishes port 8901 on the node's hostname, inside the tailnet only.
4. Optional, owner only, in the Tailscale admin console: switch off key expiry for the node `ffcc-preview`
   (otherwise the sign-in has to be repeated when the key expires), and narrow the access rules if wanted.

## Remove it completely

`ops/preview/preview.sh off`, delete the two unit files and run `systemctl --user daemon-reload`, delete
`~/.local/state/tailscale-ffcc`, and remove the node `ffcc-preview` in the Tailscale admin console (owner).

## Limits

- Tailscale Funnel (public exposure) must stay off for this node.
- The port 8901 is not registered anywhere else; check `ss -ltn` before reusing it for something new.
- Who inside the tailnet may open the address is decided by the tailnet's access rules, which only the owner can see and change.
