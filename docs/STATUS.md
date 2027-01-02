# Status

Updated 2027-01-02. Newest facts only; history is in git. **The newest status is on branch `lead/next`** (from main).

## Now
- **In progress: Sprint 9 (scope O).** The owner approved the "combined" design as the foundation and the development of production **phases 0 and 1 on separate branches**. No release is approved, nothing goes to `main`.
  Both phases are finished on their branches and checked; each waits for its own release decision, phase 0 first.
- Nothing waits for release. The PC clone and both refresh units run `78b50c6`, the same as `main`.
- `lead/next` also holds the hidden `#/tradelab` dynasty GM (My team, Moves, Offers, Targets; same code as `prototypes/dynasty`). Experiment, not in the candidate.
- Live: `main` = `78b50c6` (RC1 to RC5 of 2026-12-26; freshness, refresh from the phone, connection test, 2026-12-31). Published by GitHub Pages; **every push to main goes live**.
- Owner's product decisions (21 points) and the standing authorization of 2026-12-26 are kept PRIVATE in the project's Claude memory
  (`ffcc-product-decisions`, `ffcc-standing-authorization`); never copy them into this public repo.
- Released 2026-12-26 (owner's yes, exact commits): RC1 `9777719` (merge of `lead/invented-tests` `2b3e1dc`: invented test fixtures instead of
  paid exports, plus the Sunday download slots, tools only) and RC2 `6ddc55d` (merge of `lead/repairs` `b4ef5a1`: starters who cannot play named
  on Home, renewals, safer storage and sync, backups without Pushover keys, downloader no-network fix). Both merges' trees equal the approved
  commits. CI green on both candidates and on main; Pages built `6ddc55d`; every changed app file live equals main; smoke test run against the
  LIVE site (fresh browser, invented data, every screen at phone size): pass, no console or HTTP errors; service worker serves and caches the
  new code and the app opens offline. Real iPhone: not tried (owner's checklist).
  Rollback: RC2 alone `git revert -m 1 6ddc55d` (keeps RC1's invented fixtures). Never revert RC1: it only touches tests, tools and docs,
  and reverting it would put the paid exports back. Data saved on the phone stays compatible either way.
  Known low items carried into sprint 2: stale K/DST file ages the whole weekly set; possible duplicate automatic profile when a save races a
  recovered read; no unit tests for start-up error handling and the 10-minute player-list retry; real PP team abbreviations unverified;
  `loadError` after a Setup connect; Home's new-leagues count after a failed load; `importBackup` toast after a failed write.
- **Sprint 2 progress (2026-12-26), all on branches, nothing released:**
  - RC3 released (owner's conditional yes, conditions met): `ab590c8` = no-ff merge of `lead/kickoff` `4aa9c60`, tree equal to it. See Delivered.
  - RC5 released (owner's conditional yes, conditions met): `daede13` = no-ff merge of `lead/redraft-pickups` `7dcbc73`. See Delivered.
  - `lead/pickup-intel` `e3ebb0a` (experiment, owner's item 3, not for release): `docs/PICKUP-INTELLIGENCE.md`, model + 8 invented scenarios.
  - Logged for later reconciliation (owner 2026-12-26, not blocking): Home skips K/DEF free players without a projection; Lineup lists
    them by season rank.
  - RC4 released (owner's yes): `df61b6c` = no-ff merge of `lead/rc-reliability` `784c122`, tree equal to it. See Delivered.
  - `lead/history` `5b37bf5` (priority 6): archive design, measured size of a synthetic year (2.4 MB history), recommendation for live activation
    in `docs/HISTORY.md`. Not scheduled; turning it on needs the owner.
  - `lead/trade-proto` `206c1a1` (priority 5, prototype, not for release): lab trade engine copied to `prototypes/trade/` (public-data parameters
    only), injured reserve fair for both sides, taxi/IR eligibility from league settings, answers name forced cuts, FantasyCalc context. Private check on
    3 leagues: proposals touching IR players 31 of 47 → 9 of 46. CI green.
  - `lead/trade-lab` `22a0da9`, earlier `e737096` (priority 3, prototype, not for release): hidden `#/tradelab` screen (link at the bottom of the dynasty Trade
    Finder) running the trade prototype on data the app already loads (rosters with taxi/IR, league settings, FantasyCalc, own rankings, traded
    picks); forced moves by name, market line, roster summary, "nothing is sent". 476 tests / 453 pass / 0 fail on Node 22 and 24; smoke pass.
    Limits: points per game from FantasyCalc rank, prototype modules import `test/shared/js` at runtime.
    `22a0da9` (2026-12-26, owner's item 4, dynasty pick valuations): picks priced from FantasyCalc's own pick rows (same request the app
    already makes; rows kept beside the player map as `map.picks`), each on the lab's scale as the player rank of the same value; a round the
    list does not price keeps the pick table. On FantasyCalc's public curve the market's 2027 firsts sit 15-30% above the pick table, 2029
    firsts about 30% below. 602 tests / 581 pass / 0 fail; smoke pass 2/0 (lab note asserted); CI on push. Not reviewed independently yet
    (needed before any release, because `js/api/fantasycalc.js` is shared with the Trade Finder).
  - Design (priority 6): private tap-through page with the three directions on the app's own Home/Lineup/Trade screens, same sample content.
  - Private: history-rewrite recommendation (B), alerts replacement recommendation (E), 2027 seasonal roadmap, design-directions page for the iPhone (F).
- Reviews done (private, `reviews/`): B numbers (most headline claims unsupported or smaller), A trade script (not fit to show yet: injured-reserve
  players count as zero for the giver and healthy for the taker in the offseason view; 19 of 26 proposals involve one), C earlier research branch
  (nothing to merge).
- Private working files (outside every repo): `~/.local/share/ffcc-private/` (`lab/` read-only research worktree, `reviews/`, `evidence/`).

## Approved scope
- **O. Sprint 9: controlled start of the production build** (owner, 2027-01-01, late evening). Approved: (1) independent check of the last sprint 8 corrections against the packaged version, with stateful
  scenarios; (2) four outside findings investigated one by one (deadline that has passed, advice while offline, two projections for one man, one man in two leagues) and turned into permanent tests;
  (3) **phase 0, startup and reliability**, branch `lead/phase0-startup`; (4) **phase 1, one source of football advice**, branch `lead/phase1-advice`; (5) photography in tiers, including the download of 21 further
  free candidates by authorized methods; (6) four targeted refinements in the prototype (trade figures, player page, compact team head, photo tiers); (7) planning only: the order of the later phases and the
  calendar for 2027; (8) the private gallery and a guided check on the iPhone.
  Each phase needs: acceptance criteria, regression tests, independent review of the final code, before and after measurements, compatibility check, way back, its own release recommendation.
  Not included: merging into `main`, any release, building phases 2 to 8, alerts or history collection, purchases, recurring costs, private league or provider data in public files, automatic transactions.
  - Private working plan and the brief word for word: `~/.local/share/ffcc-private/sprint9/`.
  - **Phase 0 finished** on `lead/phase0-startup` `5409d55` (from `main` `78b50c6`). One complete copy per release on the phone, leagues from the phone before the network answers, age and missing
    information named where advice is read, kick-offs followed while the app stays open, a way back tested in both directions. Papers on the branch: `docs/STARTUP.md` (measured table, way back, known limit).
    Evidence: 676 unit tests pass on Node 22 and 24; browser tests smoke, kickoff, refresh, offline, newversion all pass; CI green; three independent reviews, the last says fit for release.
  - **Phase 1 finished** on `lead/phase1-advice` `c10699c` (**stacked on phase 0**, so phase 0 must go first). One module decides, every screen reads it; new card "This week, all leagues" on Home. Papers on the branch:
    `docs/ADVICE.md` (rules, 17 differences from the old advice). Evidence: 723 unit tests pass on both Node versions; 20,000 random leagues without a rule broken; six browser tests pass; CI green; four independent
    reviews, the last read the final commit and says fit for release. Start-up times measured one commit earlier: as fast as phase 0. A league that has played its final asks for no lineup any more
    (the live app still does that in the NFL's last week).
    Left open on purpose, for the next change of these files: the CUT/BUBBLE footnote on Roster Rank of a finished redraft league (`js/views/rosterrank.js:184`); the dynasty case of the test
    "all winter" does not assert the cut marks. Not run again after the last corrections: the comparison of old and new advice.
  - Not run for either phase: a real iPhone, Safari, VoiceOver.
  - Prototype: the four refinements are done and committed in the private workspace (`design-round7/`), with before and after pictures. Photography in three tiers graded and counted.
  - **Delivered 2027-01-02:** findings, one release recommendation per phase with before and after pictures, roadmap, ten scenarios for the iPhone, milestone report, private gallery built with a trial copy
    of both phases on invented leagues. Nothing released, `main` unchanged at `78b50c6`. The sprint waits for the owner only.
- **N. Sprint 8: final design refinement and product cohesion** (owner, 2027-01-01). The **combined** concept is chosen as the design foundation. Approved: another prototype sprint to its end: photography
  standard with measured usable coverage, typography and polish, Home for eleven situations, lineup, trade and dynasty pages, a classification of every analytical statement, a navigation map that keeps every
  function of the present app, motion, performance and accessibility tests, six independent reviews, and the documents (visual PDF with before and after, films, design system, maps, phased production plan
  with risks and rollback). Also approved: packaging sprint 7 (prototypes, private gallery, ZIPs), the seven held corrections and the readability check.
  Not included: building any of it in the app, releases, changes to `main`, purchases, subscriptions, recurring costs, external communication, alerts or history collection, automatic transactions,
  private rankings, credentials or league information in public files.
  - Workspace: private, `~/.local/share/ffcc-private/design-round6/` (the brief is there word for word). Sprints 6 and 7 stay unchanged there for comparison, apart from the seven corrections in the sprint 7 copies.
  - Done: packaging (751 files, two ZIPs, gallery section), the seven corrections (looked at before and after), readability over pictures measured from pixels for all three prototypes: combined no weak
    text, the second concept has small league names at 3.4:1.
  - **Delivered 2027-01-01**, all in the private workspace under `delivery/`: the interactive prototype (every screen, sixteen days of the year, any number of leagues), a 53-page visual PDF, before and after with
    sprint 7, ten short films, the working design system, a map of all 212 functions of the present app (0 missing), the photography standard, a classification of 66 kinds of statement, the review summary, the
    production plan with sizes, risks and the way back, a ZIP, and a section in the private gallery (built and checked on this computer).
  - Checked in Chromium: 33,353 pages in seven runs at 320 to 430 points and 100 to 200 % text; 1,262 button presses; the same advice compared on 3,443 pages in 51 states, no contradiction; speed with a slow line
    and a slow processor; all pictures blocked. A slow first screen was found by the speed test and corrected (3,301 pages identical before and after).
  - Reviews: six in the first round (none approved the first version), two new ones after the corrections. No blocker left; the last four large findings were corrected and checked by the lead, not reviewed a third time.
  - **Not run:** Safari, a real iPhone, a screen reader. They count as open, not as passed.
  - Blocked and left: a download of further free photo candidates (refused by the private-data guard); the written report file of the last reviewer (same guard; its findings are in the summary).
  - Plan in one line: 0 safe ground (starts on a bad line, switch between old and new design), 1 the advice rules once, 2 Today and lineups, 3 players and rankings, 4 season and league, 5 trades, 6 drafts,
    7 new design as the normal one, 8 old one removed, R research pieces each with their own yes. $0 a month.
- **M. Authentic NFL identity: sources, rights, coverage and prototypes** (owner, 2027-01-01). Research and isolated prototypes: which pictures, logos and colours may be used, on which terms; ID mapping
  and measured coverage; fallbacks; the same twelve scenarios in both sprint 6 concepts with and without real identity, a combined concept if the evidence supports it; independent review; provider
  ranking, integration architecture, comparison PDF, recommendation. Preferred cost $0. Also allowed: the seven held corrections and the readability check of sprint 6, as far as the safeguards permit.
  Not included: production changes, releases, purchases, subscriptions, external communication, real-device claims, private or premium data in public files. The owner decides the direction afterwards.
  - Workspace: private, `~/.local/share/ffcc-private/design-round5/` (local git without remote; the brief is there word for word). Sprint 6's prototypes stay as they are for comparison.
  - **Delivered 2027-01-01.** Two documents in the private workspace under `delivery/`: the comparison (18 pages, twelve scenarios, three designs, photo credits) and the findings (11 pages:
    recommendation, rights, ranked sources, coverage, ID rule, architecture, paid options, tests). Working prototypes: three folders there, opened from disk. Research notes with sources: `research/`.
  - Result: free and usable are names, numbers, colour values, own jerseys and tiles, and Wikimedia Commons photos with credit. No documented permission for headshots of Sleeper, ESPN or the NFL, nor for
    official logos; their picture servers were not probed. Recommended: the combined concept, jerseys for everyone plus individually checked free photos, $0 a month.
  - Measured: 910 players on a team, 814 linked with certainty (name and full birth date, or ESPN number and one of them), 517 with a free picture (98 % of the first 50, 48 % after 200, 29 % of rookies);
    195 of 256 over the eight leading players of all 32 teams; 12 of the first 200 share their full name with another football player. 63 photos used, each checked against its source page.
  - Architecture proposal: joined once on the PC into a reviewed map `sleeper_id -> file, licence, author, title, date, kit`; the phone never matches by name; photo, else jersey, else plain shirt. Engines untouched.
  - Checked in Chromium at phone sizes: 130 % text in all three, 160 % and 320 px in the combined one, photos blocked, connection lost, slow line, contrast on all 32 jerseys. Two independent reviews, findings corrected.
  - **Not run:** real iPhone, Safari, screen reader; automatic contrast over pictures is not reliable for the second concept; college colours are from memory.
  - The seven held corrections and the packaging were approved by the owner with scope N and done there.
- **L. Sprint 6: two competing interactive design prototypes** (owner, 2026-12-31). The whole sprint is approved: shared synthetic world and engine, two independently designed prototypes of the full
  experience, independent reviews, at least two refinement passes, private iPhone gallery, portable and light packages, visual PDF, comparisons, recordings, engineering assessment. The brief, the design rules
  and everything about taste are private: `~/.local/share/ffcc-private/design-round4/` (local git without remote).
  Not included: production redesign, merging experiments into main, public previews, new data collection, notifications, external transactions, paid services, new credentials. The owner chooses the design.
  - Engine and world: branch `lead/sprint6` (local), `prototypes/sprint6/`. Art, prototypes, reviews and packages: the private folder.
  - **Ready for the owner's choice (2027-01-01).** Engine 4.3, `lead/sprint6` = `1f2dacf` (local): 850 tests, 829 pass, 0 fail, 21 todo. Both concepts had three rounds, each after an
    independent review; the third review found both to be real consumer apps and named what is still weaker (in the PDF). Measured by the lead at 390, 320, 430 px and 200 % text: 704 page
    visits per concept, no real failure, slowest 336 ms.
    Made, all in the private folder under `delivery/` (see `README-DELIVERY.md` there): portable ZIP (101 MB), light ZIP (22 MB), PDF (59 pages, 84 screenshots), 42 comparison pairs, 12 recordings,
    independent comparison and engineering assessment (both also in the PDF). Checked after unpacking both ZIPs
    into a fresh folder, without network: 48 pages per concept and package, 86 pictures, 12 films, 86 links: no problem.
    The private gallery is filled (sprint 6 first, sprint 5 kept) and tested on this PC through its own server: 86 links, 0 errors, no outside request. The phone reaches it after the Tailscale sign-in.
    **Not run:** real iPhone, Safari, VoiceOver; text contrast over the second concept's photographs (held, see below). **Not published:** a private claude.ai page; the tool refuses files outside the session's folders.
- **K. Refresh reliability and usability; go on with Sprint 5** (owner, 2026-12-31). Cadence confirmed: dynasty automatically once a week plus refreshes by
  hand. Asked: reconcile the PC with the repository and document the change of the connection; check it independently; recovery; a Test Connection button that never downloads;
  status facts; counting rule; confirm the 07:13 run; dynasty intelligence, trade lab, design finalists and the private iPhone gallery stay the main work.
  Not included: any production release before the owner approves the next candidate. The owner tests the iPhone.
  - **Candidate `78b50c6`.** 635 tests, 614 pass, 0 fail, 21 todo; screens and kick-off 2 of 2; phone, PC, phone 20 of 20. Installed files equalled the
    committed ones (`f6a25ba`); what changed and why is in `docs/REFRESH.md`. Independent security review: every protection holds, nothing high or medium; its
    corrections are in (daily ceiling for all starts, wider log filter, longer mode check, damaged job file). The corrections themselves were tested, not reviewed again.
    The refresh key had been written to a log on this PC during a check; it was replaced the same night and the old one opens nothing.
    Recovery on the installed service: service killed 9 s, node killed 11 s, cold start 3 s, Tailscale off and on 2 s. **Not run:** PC reboot, WSL restart with these units, a real
    network cut, a real iPhone, a live on-demand download, a made-up login from another device.
    **Released 2026-12-31 07:50 PST** (owner's yes). CI and Pages green, all 57 app files live equal `main`, live site opened in a fresh browser: 0 errors, button present. PC clone and
    units moved; recovery repeated: 9 s, 12 s, 3 s, 1 s, reconnect at once; other websites and hosts refused, forged login replaced, Funnel off, 6 of 6 refreshes left.
    Undo: `git revert` of `f8cd9d9..78b50c6` on main, PC clone back to `f6a25ba` with its unit files.
  - **Trade lab on the owner's three real dynasty leagues** (public read-only APIs, output private). The first run found that the lab failed altogether from the
    week after the first play-off week on. Fixed with nine more findings of that run and an independent review: next season's plan during play-offs, one answer per offer, roster counted
    once, last in picks no longer "typical", cautions on every tab, picks beyond a year read the right way round. All three leagues now run in today's state (week 17), 0 errors, never too
    wide, team 1 to 3 s, moves 4 s. Merged suite: 758 tests, 737 pass, 0 fail, 21 todo; browser tests 2 of 2 and 20 of 20.
    Second independent review (2026-12-31): nothing wrong in the live Trade Finder; eight findings in the hidden lab, all fixed. Main one: a counter found by the search is now shown only if your
    own desk would take exactly that trade (1,728 invented offers: before 22 of 95 shown counters answered "no" and 30 "change", after 0 of 53). Suite 766 tests, 745 pass, 0 fail, 21 todo; browser
    smoke test passed. Not run: the separate invented-league page in a browser, the owner's real leagues with the new rule. Not in any release.
  - **Design finalists, iPhone pass (pass 3), done for all five:** safe areas, zoom on input, sheets, copy fallback, landscape; the Mills card no longer preselects an answer.
    Measured again by the lead at 390 and 320 px: every earlier bar holds. `final/` replaced (old copies in `final-before-pass3/`), gallery, preview site and the private
    artifact updated. Real iPhone, Safari and VoiceOver not run. The private gallery still waits for the owner's Tailscale sign-in (`preview.sh login`, then `serve`).
  - Open for the owner: on an old list hold all advice or show market-only advice; the direction cut-offs; Moves when few players have a price.
- **J. Rankings freshness, and refresh from the phone** (owner, 2026-12-30; two messages). **Both candidates released 2026-12-31** (owner's yes), see Delivered.
  **Owner's decision 2026-12-31:** dynasty stays on its weekly check, plus a refresh the owner triggers by hand ("It's ok for me to download"). Daily stays off.
  Refresh service connected on its own Tailscale node (signed in by the owner; key expires 2027-06-29) and on-demand downloads ON. The PC's clone
  runs `f6a25ba` from `lead/next`, not main: Tailscale serves a socket file only with administrator rights, so the service now uses a local port
  behind a random key (tests: 625 unit, 0 fail; phone-PC-phone 16 of 16). It touches no app file; it goes to main with the next release.
  Not run yet: a request over the real Tailscale address, a real iPhone, a live on-demand download, a made-up login from another device.
  Why: the app showed the dynasty list saved on 2026-12-26 correctly, but PlayerProfiler had changed since, the PC looked only every 6.5 days,
  and no screen said how old the list was.
  - **Candidate 1, freshness: `7031ce2`** (3 commits on `daede13`). Each list shows when the PC last checked the provider, when its contents
    changed and when the phone synced; Setup has "Source health"; "names matched" replaces "matched". On a list that is too old (dynasty 7.5
    days) Home, free agents, add/drop, Trade Finder, Targets, draft assistant and season-list start/sit wait and name the source. Downloader:
    check times per file, wrong scoring refused, one run at a time, unpublished files sent by the next run. Daily dynasty check built, OFF.
    Evidence: 613 tests, 592 pass, 0 fail, 21 todo (known-defect assertions); screens and kick-off browser tests 2 of 2; two independent
    reviews, findings corrected. Trade lab is not on this branch: when it is merged it needs the same check.
    Needs with the release: the PC job's clone moved to the released commit (README), or the per-file check times do not appear.
  - **Candidate 2, refresh from the phone: `7008446`** (on top of candidate 1). Three buttons in Setup, the dynasty one also on ranking and
    roster screens; 11 states. Design, limits and set-up: `docs/REFRESH.md`. OFF until set up. Evidence: 645 tests with the movement prototype,
    624 pass, 0 fail, 21 todo; whole way phone, PC, phone with an invented provider 16 of 16 (`test/smoke/refresh.mjs`); code and security
    review, findings corrected, then a security re-check: no blocker, its four small points corrected. Not run: a real iPhone, a real Tailscale address, a live on-demand download.
  - **Experiment, not in a candidate:** ranking movement (`prototypes/movement/`, invented data): real change against moved by others, tiers,
    gaps. Its tiers and gaps are tuned to invented 0 to 100 values and do not fit real ones yet.
  - Corrected dynasty list: downloaded on the PC 2026-12-30 23:44; **published to the private data repository 2026-12-31 07:13:46 PST** (scheduled run succeeded; sha256 of
    the PC file and the committed file equal, upstream at the same commit; checked 07:32). **Phone sync not confirmed**: only the owner can see it.
  - Not included: releases, live on-demand or daily downloads before the provider question is settled, new public endpoints, credentials, costs.
- **I. Sprint 5** (owner, 2026-12-27; full conditions in the private memory `ffcc-standing-authorization`, "Seventh message").
  Decisions: Actions capacity is Development HQ's job (no purchases, no new credentials); history archive on a PC timer, tested with synthetic
  data (concurrent runs, interrupted writes, recovery), NOT activated until Sleeper answers; pick valuation shows B as primary projected worth,
  A beside it as market reference, D as negotiation support, C kept for experiments, personal factors 0.85/1.15 as configurable experimental
  assumptions; FantasyCalc methodology research + a draft inquiry for the owner (not sent); confirmed draft positions from the existing read-only
  Sleeper draft integration (confirmed / configured / projected / unknown; traded picks, original owners, Max PF, standings, playoffs,
  commissioner overrides); pickups unchanged; notifications and new schedules off.
  Priorities: A (first) private iPhone preview over the existing Tailscale as Japan 2027 did, coordinated with Development HQ, isolated
  (hostname, cookies, storage, ports, access), synthetic data only, no public exposure: 8 designs, dynasty prototype, trade and pick demos,
  finalists, mobile gallery; durable connection and restart notes. B design finalist round: Exchange 2.0, Sunday Night 2.0, Front Office 2.0,
  Playbook 2.0, Flagship (new, independent); corrected and frozen shared dataset with reproducible calculations; ten demonstrations each; at
  least two refinement passes where evidence supports; owner chooses. C dynasty GM experience (dynasty + trade prototypes integrated; three best
  realistic opportunities per team; accept/reject/hold/counter; why strong teams get few offers and counters are rare; no manufactured trades).
  D independent validation (pick forecasting under different assumptions, synthetic vs historical out-of-sample, title-chance changes verified,
  the 21 TODO tests are known-defect assertions in test/audit/defect.mjs: reconcile and prepare verified repairs).
  Not included: production releases, automatic fantasy transactions, live archive activation, real notifications, external communications,
  spending. Progress (checkpoint 2026-12-28 evening; everything on branches or in private folders, nothing released):
  - A preview: lead/preview aade9d1 (docs/PREVIEW.md; local commit, not pushed: since 2026-12-31 the node may open connections to ports 443 and 8901 only). Own Tailscale node `ffcc-preview` (unit ffcc-preview-tailscaled) and a read-only loopback
    file server on 127.0.0.1:8901 (unit ffcc-preview); both enabled and running. Site built from a private manifest, 9 items: the comparison
    gallery, the five finalists, dynasty prototype 6202b49 (repaired), the draft-position demo 7f8aab1, the eight earlier designs; every page answers 200
    locally. **Waiting: the owner opens the node's sign-in link** (`preview.sh login` prints a fresh one), then `preview.sh serve`. Exact address
    and notes: `~/.local/share/ffcc-private/preview/README.md`. Interim phone link: the private dynasty artifact (updated to 6202b49).
  - B finalists: five first builds in `~/.local/share/ffcc-private/design-round3/<slug>/` (exchange-2, sunday-night-2, front-office-2,
    playbook-2, flagship), each kept unchanged as `<slug>/pass0/index.html`. Common measurement by the lead (`review/MEASURE.md`, Chromium at
    390 and 320 px, 90 route visits each, both clocks; not an iPhone): **corrected 2026-12-28:** the first report said no sideways scroll; the
    check missed pages that make a phone browser widen itself (found by reviewer 2). Corrected rule, same stored measurements: Front Office 2.0
    too wide on 2 route visits at 390 px and 10 at 320 px, Flagship on 53 and 55; the other three none. Otherwise: smallest text 12 px, no control under 44 px, no
    contrast failure on solid backgrounds (worst 5.09 to 6.24), every control named, focus marked, no animation under reduced motion, 0 console
    errors, 0 outside requests, 222 to 284 KB. Not measured: text over gradients, graphics contrast, screen readers.
    Review: reviewer 1 (busy-manager lens, six timed tasks) done, `review/r1/REVIEW.md`, no winner or ranking; three of its findings checked by
    the lead in the page sources. Reviewer 2 (design critic lens) done on the pass-0 copies, `review/r2/REVIEW.md`: scores, five problems each,
    "second pass: yes" for all five, no winner; its six shared data faults are already corrected in v2.2 (checked by the lead). Lead's scan of every route for
    empty fields and leaked field names: `review/measure/strays.cjs` and `<slug>-strays.json` (real hits: a field name in Exchange 2.0 and
    Flagship; the rest are headings before a graphic).
    Dataset v2.2 on lead/design-world 56262a7 (pushed): two named price scales ("list price", "trade-engine price"), renamed fields, triage of
    all five designers' findings (9 fixed now, 19 already in v2.1, 16 documented on purpose, 6 not defects, 1 open). Regenerated by the lead:
    v2 and v2.1 byte-identical, v2.2 sha256 f09571aa…ec99; 47 of 47 dataset tests; whole suite 804 tests, 783 pass, 0 fail, 21 todo.
    Its eight commits carry the agents' own co-author line, not the lead's (not rewritten).
    Refinement (briefs `review/REFINE-1.md`, `review/REFINE-2.md`; state and the lead's measured numbers per finalist in
    `review/PASS2-MESSAGES.md`; builds kept as `<slug>/pass0|pass1|pass2/index.html`; measurements in `review/measure/` (pass 0), `p1/`, `p2/`,
    compare with `node cmp.cjs <slug> p1 p2`). **Pass 1 done for all five and measured by the lead at 390 and 320 px:** every bar holds for
    Sunday Night 2.0, Exchange 2.0, Front Office 2.0 (its overflow is gone, longest page 8.1 to 5.5 screens) and Playbook 2.0; Flagship held
    all but page width. **Pass 2 done for all five and measured by the lead (2026-12-28 afternoon; Chromium emulation, 390 and 320 px, 90
    route visits each, both clocks):** all five never wider than the screen, smallest text 12 px, no control under 44 px, 0 unnamed controls,
    0 errors, 0 outside requests, 0 stray text, no route reads the same under both clocks. Per finalist (worst contrast; longest page in
    screens at 390, pass 1 to pass 2; bytes): Flagship 5.11, 4.6, 336,071 (too wide on 51 route visits to 0); Exchange 2.0 5.72, 7.6 to 4.3,
    287,304 (same-under-both-clocks 12 to 0; one 46 s ticker pass on the Sunday Home is the only motion left); Sunday Night 2.0 6.24, 7 to
    5.8, 262,719 (endless pulse gone, same-under-both-clocks 13 to 0; its own checks rerun by the lead: pass); Front Office 2.0 5.14, 5.5
    to 3.9, 289,684; Playbook 2.0 5.56, 4.1 to 3.4, 310,078. Left open by the designers: Sunday Night 2.0 by-hand line only partly on the
    first screen at 320x568 and no light theme; Playbook 2.0 counter message runs past the first screen at 320; 1280 px is two columns in
    Flagship, Exchange 2.0 and Playbook 2.0 only. Screenshots looked at by the lead: seven. Not run: any real iPhone, Safari or VoiceOver.
    **Dataset v2.3** (lead/design-world 632db6e, pushed; sha256 64a15790…c24602): words and three kinds of fields only (Mills sentence,
    `unknownBecause` on picks, `kind` and `removedTradePrice` on counter changes, a removal's price null instead of 0). Lead's own
    comparison with v2.2: 8 values changed, 0 removed, no figure altered; rebuild identical; v2 to v2.2 byte-identical; 73 of 73 dataset
    tests; whole suite 830 tests, 809 pass, 0 fail, 21 todo. Its four commits carry the agent's own co-author line (not rewritten).
    **Final builds on v2.3: all five synced (brief `review/SYNC-V2.3.md`) and measured by the lead** (`cmp.cjs <slug> p2 p3`, results in
    `review/measure/p3/`; same method and limits as pass 2): every bar unchanged for all five (wider than the screen 0, smallest text 12 px,
    small targets 0, unnamed controls 0, console errors 0, outside requests 0, keyboard 20 of 20, 0 stray text). Bytes: Flagship 339,647,
    Exchange 2.0 290,757 (still one 46 s ticker pass), Sunday Night 2.0 266,597, Front Office 2.0 293,092, Playbook 2.0 314,243 (longest
    page 3.4 to 3.5 screens; 3.8 to 4 at 320). No build still says "Leave Rashad Mills out". Byte copies: `<slug>/pass1/`, `pass2/`, `final/`.
    Not run after the sync: 195 px checks, the designers' own screenshots and videos; a real iPhone, Safari or VoiceOver never.
    Seen, not followed up: on Sunday Night 2.0's Mills card the "He is out" option looks selected before any tap.
    Gallery retaken from the final builds (50 pictures, none missing). Preview rebuilt (`preview.sh build`: 9 items, 202M; finalist blurbs
    now say "After two rounds of review and refinement"; screens, videos, data files and the `final/` duplicates left out of the served site;
    the earlier passes stay for comparison); local check on 127.0.0.1:8901: index, gallery, five finalists, dynasty all answer. Phone access to the
    preview still waits for the owner's Tailscale sign-in (`preview.sh login`, then `preview.sh serve`).
    **Interim phone link (2026-12-28): private artifact "Sprint 5 design finalists" (2gvRiZZ26NscU8atexah9d, owner only)**: one page that
    opens each final build full screen, the gallery, a link to the dynasty artifact and the 37 decisions. Source and rebuild notes:
    `~/.local/share/ffcc-private/design-round3/review-page/`. Tested by the lead only in a locked-down frame in desktop Chromium at 390 px
    (five finalists render and navigate, both clocks switch, gallery opens the screens, 0 errors; 0 denylist terms); not opened on the
    artifact host and not on an iPhone.
    Gallery: `design-round3/gallery/` (`build.cjs`, `demos.json`): ten moments, five designs side by side as phone-size pictures linked to
    the real screens, order rotated so none is always first, marks kept on the device only. Lead's walk at 320, 390 and 1280 px: no sideways
    scroll, no text under 12 px, no control under 44 px, 50 pictures load, marks survive a reload, 0 errors, 0 outside requests.
  - C dynasty GM experience: lead/dynasty-proto 6202b49 (pushed; whole suite 781 tests, 760 pass, 0 fail, 21 todo, run by the lead). The
    independent trade review of 2026-12-28 (private: `~/.local/share/ffcc-private/reviews/TRADE-REVIEW-2026-12-28.md`) found four blockers; all
    four are repaired (engineer, 4 commits) and recounted by the lead with its own script: 38 trades shown across the two invented leagues, the
    owner's own desk takes 34 and counters 4 (shown as counters), none contradicts; all legal; every table names its price scale and its rows add
    up to the headline (38 of 38); one title chance per card, never negative, change equals after minus before. Two leftovers found and fixed by
    the lead (6202b49, two tests that fail when either fix is undone): a card for a trade the other manager would only send themselves no longer
    says "Propose to ..." (chip "only if they offer it", 4 of 38, listed after the ones the owner can propose); every trade states the second
    year, also player for player. Lead's browser walk at 390 and 320 px, all views: page never wider than the screen, no text under 12 px,
    0 errors, 0 outside requests; Scenarios first open 6.4 s; Offers has 22 px checkboxes inside 44 px rows. Known gap: Scenarios finds no
    realistic "hold" example and says so. Teams with no trade: 7 of 10 in the 1QB league, each with reasons. Five owner questions from this
    are in the decision list (items 28 to 32).
  - D defects: lead/defects dbb0398 (pushed, not released), 13 of 21 repaired, independently reviewed, the 4 review findings corrected with tests
    (591 tests, 583 pass, 0 fail, 8 todo; checked by the lead). Table and known limits: docs/DEFECTS-RECONCILIATION.md on that branch.
    7 left need owner decisions (trade valuation rules, part of C), 1 has a wrong assertion (A3-17). Not run: a live Actions run, real Pushover or Sleeper.
  - D pick-forecast stress test: lead/pick-value bfb480a (pushed; `prototypes/trade/c-picks/STRESS.md`, `test/pick-stress.test.mjs` 2 of 2 pass, run by
    the lead; agent's full suite 724 tests, 0 fail, not rerun). All SYNTHETIC, 1,000 seeded leagues per scenario: B beats A in at least 90% of seasons
    from week 4 on in every world; B is no better than A when preseason strength predicts little, when rating bias is tied to strength, and two seasons
    ahead with fast turnover; B's 80% ranges are 5 to 9 points too narrow under an unknown order rule in season. Proposal S1 (range with r x 0.85 while
    the rule is unconfirmed): not applied, owner's call. Historical out-of-sample evidence: none exists; a real test needs about 190 league-seasons from
    Sleeper's public endpoints (needs the owner's approval).
  - FantasyCalc: published method and terms read; note and a draft inquiry (not sent) in `~/.local/share/ffcc-private/reviews/FANTASYCALC-2026-12-27.md`.
    Finding: the published app probably does not meet their attribution terms (no link in the initial HTML; not on every page). Proposal only.
  - Confirmed draft positions (owner decision 4): lead/pick-value 7f8aab1 (pushed). `prototypes/trade/c-picks/positions.mjs` tells confirmed,
    configured, projected and unknown positions apart and accounts for traded picks, original owners, Max PF, standings, playoffs and
    commissioner overrides; phone demo in the preview. Lead: 30 of 30 position tests; demo walked at 390 px (no overflow, small text, small
    controls or errors); no production file changed. Agent-reported, not rerun: suite 754, 733 pass, 0 fail, 21 todo. Nine per-league rules to
    ask the owner and the unverified Sleeper assumptions are in POSITIONS.md on that branch.
  - Archive, PC timer (owner decision 2): lead/history ef915c2 (pushed; NOT installed, NOT collecting). `tools/history/pc-run.mjs` wraps the
    unchanged job: lock, take-over of dead holders, repair after a killed run, archive check before writing, local commits only, flushed
    writes. `test/history-pc.test.mjs` 12 of 12 with real processes (four runs at once, SIGKILL at four points, cut-off files, a damaged
    archive); eight deliberate faults in the runner each fail a test; concurrency test repeated 6 times. Suite on the branch: 620 tests, 599
    pass, 0 fail, 21 todo (lead). Unit files are templates with placeholders. Not proven: a real power cut, a full disk, the real Sleeper.
    Owner question: where the second copy of a PC-only archive lives (docs/HISTORY.md, "PC timer").
  - Milestone reported to the owner 2026-12-28 (phone link, five finalists, dynasty demonstration, 37 decisions). Next: the owner's
    decisions, first the design choice and the preview sign-in. Work that does not wait for them: none started; candidates are in the
    decisions file. Optional checks not run: 195 px on the final builds; the Mills card default.
- **H. Sprint 4** (owner, 2026-12-26; full conditions in the private memory `ffcc-standing-authorization`, "Sixth message").
  Decisions: archive stays OFF (owner asks Sleeper), no snapshot-on-launch, keep the code; pickups keep production behaviour (neither threshold),
  keep the study, write a 2027 evaluation method; alerts prototype only, R2D2 event interface study, no cross-project dependency.
  Build: 1 pick valuation research (generic vs slot vs confidence blend vs better; original-team projection; market / future / personal /
  buy ceiling / sell floor; time discount by round; experiments, tests, independent review); 2 design round two (>=5 new independent
  directions, critiques, a revision each, comparison of all 8, gallery, ZIP, phone package, owner chooses); 3 interactive dynasty prototype
  (nine synthetic team types, every recommendation answers what/why/why they agree/what I give up/what changes it/how sure);
  4 archive readiness and Actions allowance check (no purchase); 5 accountability (the Week 8 claim); 6 alert architecture.
  Not included: merges or deploys of new functionality, archive activation, notifications, purchases, new live data collection.
  Progress 2026-12-26: shared invented world + brief for design round two (private); designers franchise and sunday-night and the pick
  valuation research (`lead/pick-value`) running. Alerts event feed for a future assistant (`lead/alerts-proto` 32faa14, 14 alert tests pass,
  nothing sent). Pickup 2027 evaluation method (`lead/pickup-intel` 1f53263, docs only). Week-8 claim evidence written (private review H).
  Actions allowance MEASURED: the account's private minutes for December are used up (private jobs stop since about 11:00 UTC today with
  GitHub's spending-limit message; about 2,500 wall-clock minutes this month; details in the private review G). FFCC's own workflows are in
  the public repo and unaffected. Plan and billed figures still unreadable with the current token.
  Pick valuation (`lead/pick-value` f8d5085): methods A generic / B projected slot / C blend / D market-consistent, five outputs per pick,
  original-team projection, off-season weeks-played fix, plain-word card in the hidden lab; independently reviewed (circularity, RMSE and
  ceiling/floor findings fixed). Suite 722: 701 pass, 0 fail, 21 todo; smoke 2/2. Open: wiring Sleeper's draft object into the lab for confirmed slots.
  Designs: all 5 built, critiqued and revised once; all 8 compared by 2 independent reviewers (no choosing). Lead's shortlist (owner
  chooses): Exchange, Sunday Night, Front Office; alternate Playbook. Private gallery + ZIPs in design-round2 (full 192 MB, light 6.9 MB).
  Sprint 4 milestone report sent to the owner 2026-12-26.
  Dynasty prototype `lead/dynasty-proto` 3206805 (review fixes: legal fixtures, engine cuts, sender-checked offers, counter search, relative
  direction rules in the shared direction.mjs): suite 757, 736 pass, 0 fail, 21 todo (verified by lead). Private artifact created to try it
  (invented data). Still weak: few plausible offers for strong teams, counters rare.
  Archive (`lead/history` ed3eef4, pushed, not active): synthetic year, 356 runs with injected faults, fake fetch, no network. Restore
  byte-identical; asOfDay 8,784 answers, 0 wrong (stale/gap reported honestly; old asOf still borrows a neighbour day); check --audit
  flagged 35/35 faults; 4.3 MB git per year. Five defects fixed (killed-run .part committed, partial-failure status overwrite, malformed
  rosters accepted, damaged status read as never-ran, price formats unrecorded). Suite 608: 587 pass, 0 fail, 21 todo (lead verified).
  Unproven: real Sleeper/GitHub, real process kill, concurrent runs, real-data size.
- **G. Sprint 3** (owner, 2026-12-26, after the consolidated checkpoint; full conditions in the private memory `ffcc-standing-authorization`).
  Priorities: 1 history archive readiness, then activation of the daily private Sleeper archive (owner's five leagues and their renewals, no
  FantasyCalc prices, runs without the PC, $0) once every listed condition holds, else return the specific decision; 2 dynasty trade intelligence
  (incoming trades, counteroffers, buy/sell, team direction with override, market vs future vs personal value, pick intelligence, consumer
  safety of the pick rows); 3 portable design review package (ZIP + private view, synthetic, no direction chosen); 4 pick valuation validation;
  5 pickup intelligence as a separate candidate (wider experiments, production unchanged until review + owner yes); 6 research accountability
  table; 7 alert architecture prototype (no notifications, no schedules); cleanup of the five released lead branches after verification.
  Not included: production releases, paid services, real notifications, history rewrite, automatic transactions.
  Progress 2026-12-26: branch cleanup done (lead/kickoff 4aa9c60, redraft-pickups 7dcbc73, rc-reliability 784c122, invented-tests 2b3e1dc,
  repairs b4ef5a1; each verified 0 ahead of origin/main, no open PR or schedule using it; deleted remote and local, still reachable from main).
  History archive ready but NOT activated (`lead/history` 0a6608b, 16/16 history tests, full suite 0 fail): prices off by default, chosen leagues
  and renewals only, history-only writes, workflow template, staleness check, restore tested; two blockers returned to the owner (below).
  Trade lab (`lead/trade-lab` f086e85, not released): FantasyCalc pick prices; answer an offer (take / ask more / counter / no) with A market,
  B next year and C your team kept apart; team direction with the seven proposed labels and owner override (only the owner's choice changes the
  desk); pick-row consumer safety tested (missing, malformed, duplicate, unsupported rows, conflicting ownership, actual vs projected slot).
  Independent code review of cc07001 found 8 issues; all fixed in f086e85 (unknown picks were ordered by roster id, now by team strength;
  the lab's own label silently changed the desk; two different next-year figures; false package-discount text; pick note not from what was used;
  stale cached copy; offer-card accessibility). Full suite 614 / 593 pass / 0 fail / 21 todo; smoke 2/2 (AI mode), offer card screenshot checked.
  Buy and sell targets (eeb7fdf): sell on fading next-year value or the owner's lower rating, buy only with next-year value or the owner's
  view behind it (never price alone), contenders keep starters; A/B/C shown apart. Time value of picks (f4c5d17,
  `prototypes/trade/c-picks/TIME-VALUE.md`): the market's one-year discount on a 1st is 0.82, the engine's measured 0.8; an unknown-slot 1st is
  priced ~24% under the average of its slots. Second independent review of cc07001..f4c5d17 done; findings fixed in 19230fc (slot projection uses weeks played, honest B text, no fading buys for rebuilders), one pricing decision returned to the owner. Counteroffers: shown through the answer lines.
  Alerts prototype (`lead/alerts-proto` 216444d): decision core (priority, quiet hours, daily caps, repeats, missed-run check), dry-run-only
  delivery, PC/cloud takeover; 9 tests; `docs/ALERTS-ARCHITECTURE.md`. Nothing sends, no schedule.
  Research accountability table (private, `~/.local/share/ffcc-private/reviews/F-research-accountability.md`): every claim in the owner's categories.
  Design package (private): ZIP `~/.local/share/ffcc-private/design-package.zip` (28.8 MB: 3 prototypes, 60 phone screenshots dark/light,
  recordings, review); private view artifact NssS1F3JtszHGUNrpvYRMV (screens, comparison, review; prototypes in tap-through 3vJDbZuJemKLaiUjHwaa5P).
  All 60 screenshots checked as invented data. The ZIP could not be sent to the phone from this session (no project thread).
  Pickup intelligence (`lead/pickup-intel` 0e10bbf, production untouched, synthetic only, independently reviewed and corrected):
  46 scenarios, four rules plus always-add and a hindsight ceiling, sweeps with paired se. Result: ship neither threshold (half point: +0.10
  only with precise projections, 0 on waivers; protect-under-3: +0.13±0.09 noise, only keeper value +0.89±0.10). The only candidate is eager
  adding on free-agent claims in redraft (+2.6±0.1 per decision, about 0.3 a week), and always-add scores the same, so it rests on the
  free-agent vs bench gap (about 0 if free agents are 4 points worse). Needs real 2027 weekly data first. Full suite 599: 576 pass, 0 fail.
- **F. Sprint 2** (owner, 2026-12-26, after the RC1/RC2 release; details and wording in the private memory). Priorities: 1 kick-off awareness and
  lineup legality (source research, games started, locked slots, deadlines, postponed games, late swaps, FLEX; never recommend an impossible change;
  warn when unknown) as a release candidate for separate approval; 2 the low reliability items above plus alias checks on sanitized examples;
  3 reconcile all todo/skipped tests; 4 redraft Home pickups as its own release candidate; 5 dynasty trade intelligence (IR correction, roster
  eligibility; keep the trade pages; the lab's acceptance thresholds are not gates); 6 history archive (architecture, implementation, private
  synthetic experiments; recommendation for live activation, no live collection); 7 independent check of the remaining research claims;
  8 UI concepts comparison made easy to review on the iPhone (no direction chosen); 9 2027 seasonal roadmap.
  Also: A PC downloader switch to the fixed code allowed after validation if it only fixes reliability (no new access, frequency or permissions);
  B history-rewrite recommendation only, nothing destructive; E alerts stay off, investigate and recommend; H offline change stays unreleased.
  Not included: any further production release, destructive operations, spending, new provider access, external notifications, infrastructure commitments.
- **E. Repair and foundation sprint** (owner, 2026-12-26, standing authorization for reversible work on branches; details in the private memory):
  reconcile state; ops and privacy review; P0 renewal and inactive-starter repairs; P1 correctness (all 111 research defects reconciled);
  the two unfinished research reviews (A trade script, B numbers); offseason foundation (history snapshots, dynasty/trade prototypes, synthetic data only,
  no live collection); comparing the three UI prototypes. Not included without the owner: releases, history rewrite, credentials, spending,
  new providers or live jobs, schedule or notification changes, creative direction. The research roadmap itself is not approved.
  Progress 2026-12-26: reconciliation, ops/privacy review, release candidates 1 and 2, reviews A, B and C, history prototype (all above).
  Open defects: 24 todo plus A1-18 (kick-off times, needs a data source). Trade engine (7) waits for the trade-pages decision; alerts (5) for the
  alerts decision; offline.patch (A3-35/36) needs a real iPhone first. Two code reviews done and repaired (`8d641c9`).
Approved by the owner on 2026-12-17: roadmap phases A, B and C as listed below.
- **A. Housekeeping:** merge PR #3 (TE premium) to main (a release; approved), delete the five fully merged `claude/` branches. Not included: switching the Waiver Alerts schedule back on (owner has not answered).
- **B. Safe pushes:** Playwright smoke test of every tab at phone size against recorded API responses; unit tests for `actionplan`, `match`, `tradevalue`, `playoffsim`, `csv`.
- **C. Offseason:** season rollover to 2027. The dynasty/rookie-draft part needs the owner's input on offseason use before anything is built.
- **D. Rankings downloader** (owner's request 2026-12-17, after being told of the PlayerProfiler terms; personal use with their own paid login): a daily job on the PC logs in with a hidden browser and saves half-PPR weekly QB/Flex/DST/K files Wednesday–Sunday every day, and checks dynasty rankings (half PPR, Superflex, TE premium) once a week, keeping them only when they changed. Files to a local folder, never to the public repo. Phone sync approved 2026-12-17 ("send the files to the app"): PC pushes to the private repo `bobhoffman13/ffcc-rankings-data` (created 2026-12-17, clone at `~/.local/share/ffcc-rankings/data-repo`); the app reads it with a read-only token kept on the phone only.
- Progress 2026-12-17: A done except the release (5 merged branches deleted; PR #3 merged into `lead/roadmap`). B built: 97 new unit tests (196/196 pass), browser smoke test `test/smoke/` running in CI (GitHub runners) on pushes to `main` and `lead/**`. C built: season rollover (`js/lib/rollover.js`, Home card). Fixed on the way: Home action plan ignored weekly projections.
- Smoke test green in CI on `8d3e99d` (run 50197431206, 22 screens, screenshots checked).
- Next: then one release of `lead/roadmap` to main (needs the owner's yes). Dynasty/rookie-draft part of C waits for the owner's input.

## Delivered
- 2026-12-31 `78b50c6`: the owner can test the phone's connection to the PC without a download, and sees what is left, the last success and the next check. Owner needed: once (yes).
- 2026-12-31 release `87cb966` (owner's yes): every list shows how old it is, advice waits on a list that is too old, Source health in Setup,
  and the refresh buttons (they appear once the PC is connected). No-ff merge of `7008446`, trees equal. On that commit: 606 unit tests pass, 0 fail;
  phone-PC-phone 16 of 16; screens and kick-off 2 of 2. CI on main and Pages green; all 19 changed app files live equal the repo; live site opened
  in a fresh browser. PC job's clone moved to `87cb966`, `ffcc-rankings.service` updated (UMask). Not tried: real iPhone, real Tailscale address.
  Rollback: app `git revert -m 1 87cb966`; PC job `git -C ~/.local/share/ffcc-rankings/app checkout --detach daede13`. Owner needed: once.
- 2026-12-26 release `daede13` (RC5, owner's conditional yes): in redraft leagues Home names the free player who would start for you this
  week, whom he replaces, about how many points he adds and whom to drop. The deadline is the first kick-off among everybody the move
  touches (the add, the starter who goes out, the drop); unknown, provisional or postponed kick-offs warn instead; a drop that locks while
  Home is open is replaced. Owner's reviewer question (the drop's kick-off was not in the deadline) confirmed and fixed with tests that fail
  on the earlier candidate. 585 tests / 564 pass / 0 fail on Node 22 and 24; two fresh review rounds, no blocker; CI green on the candidate
  and on main; Pages built `daede13`; both changed app files live equal the repo; both smoke tests passed against the LIVE site at phone
  size. Rollback: `git revert -m 1 daede13` (keeps RC1-RC4). PC job unaffected (no downloader change). Real iPhone: not tried. Owner needed: twice.
- 2026-12-26 release `ab590c8` (RC3, owner's conditional yes): kick-off awareness. No swap, pickup, bump or drop involves a player whose game
  started; a move shown before kick-off is withdrawn when the lock passes, also after the app was in the background (one timer to the next boundary
  plus re-checks on focus/visibility, retry with backoff after a failed fetch, no polling while hidden); a team missing from the scores list is
  "unknown, check Sleeper", never a bye (byes only from Sleeper or a weekly file covering 26+ teams); fallback week and postponed/canceled games warn.
  Owner's extra edge cases: A (left open across kick-off) and B (false byes) confirmed and fixed; C fallback-week silence confirmed and fixed,
  the rest not defects. Three further independent reviews: no blocker. 561 tests / 538 pass / 0 fail on Node 22 and 24; Playwright clock test
  across kick-off. Verified: candidate CI green on the RC4 baseline, main CI green, Pages built `ab590c8`, all 9 changed app files live equal
  the repo, both smoke tests (screens, kick-off crossing) passed against the LIVE site. Rollback: `git revert -m 1 ab590c8` (keeps RC1/RC2/RC4).
  Real iPhone: not tried. Owner needed: once (conditional yes).
- 2026-12-26 release `df61b6c` (RC4, owner's yes): old K/DST files no longer age the weekly rankings; duplicate automatic lists merged; connect and
  restore messages fixed; the downloader resends a change whose upload failed; January week guess; Playoff Race names a week that did not load.
  Verified: candidate CI green, main CI green, Pages built `df61b6c`, all 9 changed app files live equal the repo, smoke test against the LIVE site
  passed (fresh browser, invented data, every screen at phone size, no console or HTTP errors). Rollback: `git revert -m 1 df61b6c` (keeps RC1/RC2).
  PC job switched to `df61b6c` (decision A: the only downloader change is the resend); 10/10 downloader tests and the A3-23 test pass in the clone.
  Rollback of the job: `git -C ~/.local/share/ffcc-rankings/app checkout 6ddc55d`. Owner needed: once.
- 2026-12-26 PC job (owner's decision A): the job clone `~/.local/share/ffcc-rankings/app` ran `main` `6ddc55d` (now `df61b6c`, above); only change from `14422bf`: a DNS check of the same site before signing in, so a run without network waits instead of using up a try. Timer, sign-in, limits unchanged; 10/10 downloader tests pass in the clone. Its `origin` is the local main checkout, whose `main` branch must be fast-forwarded from GitHub first (`git fetch origin main:main`). Rollback: `git -C ~/.local/share/ffcc-rankings/app checkout lead/next`.
- 2026-12-26 releases `9777719` (RC1) and `6ddc55d` (RC2): Home names starters who cannot play and suggests the bench swap; renewed leagues keep their settings; stored lists, backups and rankings sync no longer lose or block data; backups leave the Pushover keys out; no paid files in the current tree. Owner needed: once for both (one approval message).
- 2026-12-20 (PC job only, owner's yes): weekly download on Sundays three times (about 7:15, 8:15, 9:15), other days once; only failed runs count towards the 3-a-day limit. (Switched to `main` on 2026-12-26.) Reason: on 2026-12-20 QB/Flex changed between 7:14 and 8:35.
- 2026-12-18 release `7356383`: Setup → Automatic rankings; the app picks up the PC's daily PlayerProfiler files. Verified: CI green, Pages built, live files identical to the release, card opens on the live site in a fresh browser without errors. Owner confirmed on 2026-12-18 that the sync works on their phone with the real token (the token expires; GitHub then refuses it and Setup shows the error).
- 2026-12-17 release `8ae1df1`: TE premium on weekly projections in TE-premium leagues; Home plan uses this week's projections; 2027 season switch with settings carried over; 196 tests and a browser check in CI. Owner needed: twice (roadmap yes, release yes).
- Up to 2026-12-12, before the import: everything listed in `docs/PROJECT.md` under "What it does today".

## Next
1. The owner tries sprint 9 on the iPhone, then decides about releasing phase 0 (recommended from January 5) and, about a week later, phase 1. Before each release: bring the branch up to date with `main`,
   run all checks on that commit again. Later phases: proposals only.
2. Sprint 5's 37 decisions.

## Roadmap detail
- **A. Housekeeping (small, now):** merge PR #3 (TE premium; merges cleanly into main, 99/99 tests pass on the merge, checked 2026-12-17); delete the five fully merged `claude/` branches; decide the Waiver Alerts workflow.
- **B. Safe to push during the fantasy playoffs:** a Playwright smoke test that opens every tab at phone size against recorded Sleeper/FantasyCalc responses (no live API), run before every push to main; unit tests for the untested logic that drives decisions (`actionplan`, `match`, `tradevalue`, `playoffsim`, `csv`).
- **C. Offseason (January on):** season rollover to 2027 (renewed leagues get new IDs; the calendar guess in `js/api/sleeper.js` decides the season), then dynasty/rookie-draft work. Needs the owner's input on what they use in the offseason.

## Waiting for the owner
- **Sprint 9:** say "ready" for the sign-in link of the private gallery, then the ten scenarios on the iPhone; release of phase 0; release of phase 1; small portraits yes or no;
  the next phase and the dates of the rookie drafts.
- **Sprint 8 on the iPhone:** a look at the prototype after the Tailscale sign-in below.
- **Private gallery, 2027-01-01:** Tailscale sign-in on the PC (`preview.sh login`, then `serve`), so that the prototypes open on the phone.
- **J, 2026-12-31:** enter the PC's address in Setup on the phone and try "Refresh Dynasty Rankings". The other projects' unconfined Tailscale
  nodes: passed to Development HQ on the owner's request.
- **Sprint 5, consolidated (2026-12-28): 37 decisions with recommendations in the private file
  `~/.local/share/ffcc-private/reviews/OWNER-DECISIONS-2026-12-28.md`** (not in this repo: it names leagues). Groups: preview sign-in; the
  design choice; nine draft-order rules per league; seven trade valuation rules; pick forecasting; history archive; FantasyCalc; release of
  the defect repairs; five dynasty trade questions; five design details. The entries below are older and partly superseded by it.
- **History host (sprint 4):** the private-repo job would stop at month ends (minutes used up today). Options: trim other private CI, run in the public repo's free Actions with a one-repo write token (new credential), or the PC timer. Owner checks github.com/settings/billing: plan, minutes used, Actions spending limit $0, reset date.
- **History activation (sprint 3), two blockers:** (1) Sleeper's Terms of Use (22 Dec 2026, §12) forbid automated access and copying other
  users' information without written consent; the API docs allow non-commercial use. Recommendation: ask Sleeper for written consent; meanwhile
  save a snapshot when the app is opened (no schedule). The same question applies to any alert poller. (2) Actions minutes cannot be verified
  with the current token; please check github.com/settings/billing (estimate near the 2,000 free minutes). Alternative: the PC timer. Details in docs/HISTORY.md on lead/history.
- **Trade lab, pick pricing (sprint 3, second review):** 2027 picks are priced from FantasyCalc's Early/Mid/Late rows by projected slot,
  which puts a middle team's 1st about 32% above FantasyCalc's own plain "2027 1st" row (the market discounts an unknown slot). Keep the
  slot-based price (recommended while the slot projection is shown to the owner) or follow the plain row? Details: prototypes/trade/c-picks/TIME-VALUE.md.
- **Pickup intelligence (sprint 3):** keep production as is (recommended), and measure the free-agent vs bench gap on 2027 data
  before any release candidate for eager free-agent adding in redraft? Details: docs/PICKUP-INTELLIGENCE.md on lead/pickup-intel.
- Consolidated checkpoint 2026-12-26 (private status page sent to the owner). Asked together, most urgent first: (1) history on before the January
  renewals (where, which leagues, prices or not); (2) design direction F; (3) pickup-rule follow-up (half point in the final week, never drop a
  likely future starter for under 3 points) as its own candidate; (4) delete the five released lead branches; (5) alerts rebuild in the private
  data repo (not urgent before March). Next PC download Sunday morning: check `~/rankings/fetch.log`.
- Research lab roadmap (see below): which parts, if any? Recommended first: the lead reviews the repairs patch against main, so it can ship before the January renewals.
- Phone, once: set each dynasty league's Ranking profile to "PlayerProfiler Dynasty (automatic)" if it still says "Default (legacy dynasty)" (owner's dynasty rankings were in the legacy slot, 64 days old).
- Fix the Lineup START/SIT pairing quirk (see Findings)? Offered 2026-12-17.
- Dynasty/rookie draft (rest of C): what do you use in the offseason?
- Waiver Alerts schedule back on? (currently disabled_manually)
- The open questions in `docs/PROJECT.md`.

## Cloud work during the power outage (2026-12-20 to 12-25), checked 2026-12-26
- **Research lab**: branch `claude/brave-babbage-i9qtct` (515079e, 2026-12-23, 39 commits ahead of main, no PR), and an earlier `research/ffcc-2027-intelligence-lab` (3561c72, 12-22). Almost all of it is under `research/ffcc-2027/` (SUMMARY.md, ROADMAP.md, HANDOFF.md). The branch also edits `docs/STATUS.md`, `tools/rankings-fetch/*` and `test/rankings-fetch.test.mjs`. **Proposal only**: not reviewed by the lead, not merged.
- The lab's claims: 111 defects, with patches for 88 (league settings lost at renewal; Home hides inactive starters; superflex without a QB file). Its roadmap is about 30 h, starting with three small January releases. Before any of it is adopted, the repairs patch has to be checked against the current main.
- The lab's step 1a says three old test fixtures in the public repo contain private notes (`test/fixtures/*.csv`, not checked yet).
- The planning brief for ChatGPT was rewritten on 2026-12-26 and given to the owner as a file; it is not in the repo.

## Operations check 2026-12-26 (read-only)
- Rankings timer enabled, next 07:14. Last successful download 2026-12-20 08:35 (QB, Flex, dynasty); the private data repo is in sync with it.
  PC off 12-20 to 12-25. On 12-25 the first three runs after boot failed with `ERR_NAME_NOT_RESOLVED` (network not up yet) and used the day's 3 tries,
  so no weekly files since 12-20. Defect in D: a network-down failure should not count as a try (fix prepared, not deployed to the PC job).
- Waiver Alerts workflow: still `disabled_manually`. CI `check` green on lead/next. Rankings files are kept in the private repo; local dated folders only on the PC.

## Privacy finding 2026-12-26
- `test/fixtures/{qb,flex}-week1-half.csv` and `dst-week12-half.csv` were real PlayerProfiler weekly exports (paid, licensed content: projections, Vegas totals, snap share).
  Public on `main` since 2026-09-09 / 2026-11-25, still in git history. No credentials, tokens or personal data in them.
  Remedy prepared: release candidate 1. Removing them from history (rewrite of a public repo) is the owner's decision.

## Findings (not approved, proposals)
- Lineup "Changes to make" pairs START/SIT oddly when several slots shift (smoke screenshot: "START Kayshon Boutte (6.6) / SIT Rhamondre Stevenson (19.0), -12.4 points"); the suggested lineup itself is right. `pairLineupChanges` in `js/lib/lineup.js`.
- Dynasty ranking "Audric Estimé" does not match Sleeper (accent in the name).
- Home plan: a position may be flagged as a need when no opponent has a Lifetime Value there (`genPositionalWeakness`, reported by the test agent, unverified).

## Waiting for AI Mode
Nothing.

## How it fits together
`index.html` loads `js/main.js`; `js/router.js` switches the views in `js/views/`; logic in `js/lib/` (tested in `test/`); Sleeper and FantasyCalc
calls in `js/api/`; storage in `js/store.js` and `js/lib/idb.js`. `companion/` is the separate alert script.
