# 🏈 Fantasy Football Command Center

A mobile-first, single-user web app for managing all your **Sleeper** fantasy football leagues
from one place — with **your own player rankings** (CSV) overlaid onto every roster, free agent,
and lineup decision.

No backend, no database, no login. It's a pure client-side app that makes live calls to the
public Sleeper API straight from the browser.

Idea, scope and decisions: [docs/PROJECT.md](docs/PROJECT.md). Where it stands: [docs/STATUS.md](docs/STATUS.md).

---

## Run it locally (one command)

You only need Python (preinstalled on Mac/Linux). From this folder:

```bash
python3 -m http.server 8000
```

Then open **http://localhost:8000** in a real browser.

> It must run in a real browser (not a sandboxed preview) because it makes live network
> calls to `https://api.sleeper.app`. Any static file server works — e.g.
> `npx serve` or VS Code "Live Server".

## Use it on your iPhone

1. Deploy it (below) or serve it on your network, then open the URL in **Safari**.
2. Tap the **Share** button → **Add to Home Screen**.
3. It launches full-screen like a native app (it's a PWA).

## Deploy to a static host

This is plain static files — deploy the whole folder as-is.

- **Vercel:** import the repo (no build step). `vercel.json` is already set for static output.
- **Netlify:** drag-and-drop the folder, or connect the repo. No build command, publish dir `.`.
- **GitHub Pages:** push to a repo, enable Pages on the branch root.

---

## First-time setup (in the app)

1. **Setup → Sleeper account:** enter your username, pick the season, **Connect**.
2. **Setup → Leagues:** mark each league as *dynasty/redraft* and *commish* where relevant.
3. **Setup → Ranking profiles:** create a named profile (e.g. "Dynasty PPR"), choose a type,
   and upload your rankings CSV. Assign a profile to each league (assignments are independent —
   assigning one league never affects another).
4. **Setup → Weekly rankings:** upload this week's projection files (optional — see below).
5. **Setup → Lineup risk tolerance:** choose how Questionable players are treated by the optimizer.

### Rankings CSV format

Export from PlayerProfiler or any source. The parser auto-detects comma/semicolon, handles
quotes, and flexibly maps columns:

| Field | Accepted column names | Required |
|-------|----------------------|----------|
| Name | `player`, `name`, `player_name`, `full_name` | ✅ |
| Rank | `overall_rank`, `rank`, `overall` (falls back to row order) | |
| Position | `position`, `pos` | |
| Team | `team`, `nfl_team` | |
| Score | `composite_score`, `score`, `pp_score`, `composite` | |

Names are fuzzy-matched to Sleeper players. Every view that overlays rankings shows a
**match diagnostic** (`X% matched`); below ~80% you'll get a prominent warning with sample
unmatched names so you know your CSV is out of sync.

### Weekly rankings (Lineup tab only)

Season rankings answer "who's the better player". A weekly lineup decision is a different
question, so **Setup → Weekly rankings** takes a separate set of projection files that drive
**only** the Lineup tab. They never touch Free Agents, Trade Finder, Draft, Targets, or the
waiver alert companion.

Weekly rankings are usually published split by position group — a flex file (RB/WR/TE) and a
quarterback file — and **each file restarts its own `Rank` column at 1**. So the top RB and the
top QB are both "1", which makes those ranks useless for a FLEX or SUPER_FLEX decision. The app
therefore ignores the `Rank` column entirely and orders every file by **projected points**,
which is the one number comparable across positions.

| Field | Accepted column names | Required |
|-------|----------------------|----------|
| Name | `player`, `full_name`, `name`, `player_name` | ✅ |
| Projected points | `projected_points`, `proj`, `fpts`, `points`, `projection` | ✅ |
| Position | `position`, `pos` | |
| Team | `team_abbrev`, `team`, `nfl_team` | |
| Week | `week` | |
| Opponent | `opponent`, `opp` | |
| Matchup rank | `opponent_vs_position_rank` | |
| Implied total | `implied_vegas_points`, `implied_total` | |

**How it works:**

- A **set** holds one or more files. Upload the flex file, then use *Add / replace file* for the
  quarterback file — they merge into a single ranking ordered by projection. A file is labelled
  by the positions it contains (`RB/TE/WR`), so next week's version of the same file replaces it.
- The **week is read from the file**. The Lineup tab warns if the set's week doesn't match the
  current NFL week, or if two files in a set disagree.
- The first set you create becomes the **default for every league**. For a league with different
  scoring (full PPR, TE premium), create a second set and assign it under **Setup → Leagues →
  Weekly rankings**. That dropdown also has *None*, which keeps a league on season rankings.
- The Lineup tab reports **how much of your roster** got a projection — not the file's overall
  match rate, which is meaningless when a weekly file lists a few hundred players league-wide.
- **Defense (D/ST) files** work as-is: rows like `Chiefs`, `Kansas City Chiefs` or `Chiefs D/ST` are
  matched to Sleeper's team defenses (which Sleeper names "Kansas City Chiefs"), even when the file
  has no position column. Alternate abbreviations (JAC, WSH, LA) are understood. Add the DST file to
  the same set as your flex/QB files with *Add / replace file*.
- Kickers and defenses are normally absent from weekly files. They sort behind every projected
  player but still fill their own slots correctly.
- Players with no projection fall behind projected ones, ordered among themselves by their
  season ranking, and are listed explicitly so you can override.

---

## Features

- **Home** — league counts, season/week, rankings status & staleness, quick nav.
- **Leagues**
  - *My Roster* — grouped by position, ranking tiers, injury/bye badges, watch list.
  - *Matchup* — your score vs opponent (works in regular **and** playoffs), pick any week.
  - *Free Agents* — ranked, position filter, debounced search, FAAB/waiver indicator, alert toggle.
  - *Roster Rank* — your whole roster stack-ranked by the league's rankings (your dynasty profile
    in a dynasty league), with your positional depth (`WR3`), age and Lifetime Value. **Weakest vs best available**
    puts your 10 lowest-ranked cuttable players (lowest first) beside the 10 highest-ranked free agents, row
    by row, highlighting each row where the free agent outranks your player. **Add / drop moves**
    pairs the best available free agents with the weakest players they outrank (open roster spots are
    filled first), tagging those players **CUT** and the next-weakest **BUBBLE**. Taxi and IR players are
    never suggested (cutting them frees no active spot), unranked K/DEF are left alone, and a drop never
    leaves a starting position unfillable. *Roster + free agents* interleaves the top available players
    into your stack rank, each showing where they'd land ("would be your #4").
  - *Lineup* — optimal lineup with full flex eligibility (incl. SUPER_FLEX) + injury/bye risk modes.
    With weekly rankings loaded, it's ordered by this week's projections and leads with the
    **changes to make** versus the lineup you currently have set in Sleeper. **Pickup upgrades** lists
    available players who would crack your starting lineup — the slot they would start in, the starter
    they would bump (chain effects through FLEX included), the gain, and a drop candidate. Players in
    IR or taxi slots are never started.
  - *Waiver Alerts* — per-league rank thresholds + export config for the companion script.
  - *Overview* — per-league record/standing/playoff status + cross-league activity feed (with names).
- **Commish** — message templates (auto-filled tokens + unfilled-placeholder guard) and dues tracking.
- **Tools**
  - *Playoff Race* — for every team: status (Clinched / Clinched bye / In control / On the bubble /
    In the hunt / Eliminated), a plain-English "what they need", magic & tragic numbers, and
    "win this week and you're in" flags. Clinch/elimination is **exact against the real remaining
    schedule** (small max-flow checks), and anything that depends on a tiebreaker is marked
    "if tiebreakers hold". Playoff and bye odds come from 10,000 simulated seasons. The tiebreaker
    (points for / head-to-head / points against) is set per league. **Division leagues** are supported:
    division winners take the top seeds by default (or "guaranteed spot, seeded by record", or
    "ignore divisions" — set per league). Division titles are folded into the same exact
    schedule-aware checks, so division leagues — including ones that also play a weekly
    **median** game — get the full breakdown at any point in the season. A **What each team needs** breakdown lists, for every team still alive, the exact
    combinations of this week's results that clinch or eliminate it (NFL "clinches with: Win + X beats Y"
    style, checked against every possible outcome), plus the path if it can't clinch this week.
    The **remaining schedule** is spelled out per team (opponents, records, toughest/easiest paths),
    each week's games are ranked by how much they swing the odds (**Game of the Week**, bubble
    battles, spoiler alerts, byes on the line), and a **tiebreaker watch** turns points-for gaps into a
    chance to hold (division races included). One tap copies a hype-style whole-league **playoff
    update** for Sleeper chat — short enough to actually read: who's in, the bubble (odds + the one
    thing each team needs), long shots, who's out, the Game of the Week, and a **Spoiler Watch** showing
    how eliminated teams can wreck a contender.
  - *Draft Tools* — date poll, confirmation, and reminder messages.
- **Setup** — account, league config, ranking profiles, weekly rankings, risk tolerance, backup/restore, full data wipe.

## Tests

No build step and no dependencies — the suite runs on Node's built-in test runner:

```bash
node --test "test/**/*.test.mjs"
```

It covers the playoff race math (schedule-aware clinch/elimination, tiebreaker hedging, median
leagues, byes, simulation consistency, the league update message) and the weekly ranking pipeline end to end against the real exported CSVs in
`test/fixtures/`: parsing, merging position-group files, the projection ordering that
feeds FLEX and SUPER_FLEX, fuzzy matching onto Sleeper ids, roster coverage, and the
store rules for defaults, per-league overrides, deletion, and backup.

## Push notifications (optional)

See [`companion/README.md`](./companion/README.md) — a small Node + Pushover script that alerts
you when a highly-ranked free agent appears. Configure it under **Leagues → Waiver Alerts**.

---

## Architecture (no build step)

```
index.html            App shell + PWA meta
app.webmanifest       Installable PWA manifest
css/styles.css        Mobile-first dark theme
js/
  main.js             Bootstrap, router, error boundary, app shell
  store.js            Observable store (channel-scoped subs; immutable map updates)
  router.js           Hash router
  activity.js         Cross-league transaction polling (stable-deps, race-guarded)
  api/sleeper.js      Sleeper client (in-flight dedup, 5-min cache, 24h player cache)
  api/kept.js         Sleeper's last answers on the phone, with their age (docs/STARTUP.md)
  update.js           New versions of the app (the service worker is sw.js)
  lib/advice.js       This week's advice, decided in one place for every screen (docs/ADVICE.md)
  lib/                csv, fuzzy match, lineup optimizer, weekly sets, playoff math/sim/message, idb, players, league, format, dom
  data/               constants, message templates
  views/              home, leagues(+roster/matchup/freeagents/lineup/waivers/overview), commish, tools, setup
companion/            Node + Pushover alert script
test/                 Zero-dependency tests (`node --test "test/**/*.test.mjs"`)
```

**Persistence:** `localStorage` for settings/config/dues; `IndexedDB` for the 3MB player cache,
ranking profiles, and weekly ranking sets. *Setup → Clear all data* wipes both completely.

State is intentionally simple: nested maps (league types, profile assignments, thresholds, dues)
are only ever updated through a single immutable add/update/delete primitive, so multi-league
assignment is additive and deletion is unambiguous.
