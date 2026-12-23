# L. Architecture: where things live, where they run, what happens when they fail

Made 2026-12-23. **REAL** = measured on public data. **SYNTHETIC** = made-up leagues, a pretend world, or a test browser. **ASSUMED** = my estimate.
Nothing was installed, deployed or signed up for. Nothing in the app was changed.

## In short

Keep the app as it is: a page on the phone, no server. Keep private data in private GitHub repositories. Add one free job a day that saves history.
Set two alarms for Sunday. Delete the alert workflow. Put no language model into the app. This costs $0 a month. Care (ASSUMED): 6.5 hours a year without the PC, 12.5 with the PC as you run it today,
about 20 if everything in the roadmap is built (the cost reviewer's count, `review/6-cost.md`). Every part can be removed again.

**Nothing in this plan needs the PC.** The PC may keep doing what it does today (after a change of one word, step 5 below).

**While your PC is off, do this:**
1. Load this week's PlayerProfiler file by hand on the phone (about two minutes).
2. Saturday evening: turn on AutoSub in Sleeper for every starter in doubt, if your league allows it. Sleeper then replaces him itself.
3. Two weekly alarms in the phone's clock: Sunday 8:35 and 12:00 Pacific. Open the app, press Refresh.
4. Leave the GitHub alerts switched off. They have never worked.

```
 Sleeper (read only)      FantasyCalc
          \                 /
           v               v
      PHONE: the app, all calculations, its own copy of everything
        ^  key: read only                 |  key: write, notes only
        |                                 v
  private repository "data"        private repository "notes"  ---->  R2D2, later: reads only
  lists + history                  decisions, briefings              its proposals: paste them
        ^            ^
        |            |
  free job, daily    PC, optional: ranking files
```

## The seven answers

### 1. Where private data lives
**Recommendation: private GitHub repositories. The phone always works from its own copy.** The "data" repository exists and stays as it is; the phone only
reads it. A second one, "notes", takes your decisions and remarks, with its own key that can write there and nowhere else. A stolen notes key could damage notes, never the
lists or the history. A note is first saved on the phone and sent when there is a connection, each exactly once.
- **Risk and care of the keys:** in the owner's private notes.
- **Second best:** the phone alone, plus a backup file in iCloud once a month. No key that can write, but history has gaps and you must remember it.
- **What would change my mind:** you do not want a writing key on the phone; a second person uses the app; the data grows past 1 GB (today's estimate: 7 MB a season, J).
- **Not checked:** whether Safari may write to GitHub. Reading works today. One test on the phone settles it. If it fails, take the second best.

### 2. How Sunday news reaches the phone at $0 without a PC
**Recommendation: AutoSub on Saturday, two alarms on Sunday, and the app asks Sleeper itself when you open it.** Remove the alert workflow; do not repair it.
- **Why the alerts fail** (REAL, A3): 361 runs, 0 successes. In 22 of 31 checked runs it stopped while writing the secret file. The alert script never ran.
- **Why a repair is not enough** (REAL gaps, calculated): it should start every 15 minutes. Only 361 of 3,477 planned starts happened (10%), the median gap was 121 minutes.
  Between the inactive lists and kickoff are about 85 minutes. A run would fall into them on **53%** of Sundays, and on 44% with 15 minutes left to react.
- **When starters drop out late** (REAL, 2021 to 2025, 314 cases): one look at 8:35 catches 49% [45, 52]. A second at noon makes it 73% [68, 78].
  A third at 15:55 for Sunday night makes it 81% [78, 84], a fourth on Monday afternoon 88% [84, 90].
- **A clever alarm is not worth building** (REAL rates, 45 starting places ASSUMED independent): it could stay silent in only 35% of weeks.
- **What it is worth** (REAL, E and R2, quoted by J): +0.35 points a week [0.19, 0.52] for one look, +0.51 [0.29, 0.74] for a look before every window. All in all
  about one win in ten seasons (+0.10 a season [0.08, 0.12]). That pays for an alarm, not for a server.
- **Second best:** a job in the private repository that starts four to six hours early, waits, and sends one message. About 94% of Sundays (calculated from the same gaps); 1,044 to 1,565 of 2,000 free minutes a month; Pushover costs $4.99 once.
- **What would change my mind:** you miss the alarm on two Sundays of a season. Or J's one-Sunday check shows that Sleeper marks absent players too late. Then AutoSub is the only protection, and the app only reminds you to look.

Only three things deserve an interruption: a starter who cannot play, your pick in a live draft, and a waiver deadline with an open decision. The first two need you in the app anyway. The third is a weekly alarm.

### 3. Where it calculates
**Recommendation: everything on the phone; the trade search in the background; GitHub only saves history.**
- **Second best:** the same, with the PC preparing trade lists at night. It breaks when the PC is off.
- **What would change my mind:** a trade search takes longer than 15 seconds on your real phone.
- **What breaks first when the PC is off for a week:** (1) This week's PlayerProfiler list is missing, and today the app still says "up to date" (A3-03). Using last week's list as it is costs 5.0 to 6.0 points a week (REAL, J).
  (2) After seven days in the season the dynasty list is too old to trust without its date: 23% of the top 200 have moved 12 or more places (REAL, J). (3) The PC holds the only second
  copy of the private repository with all its dates. That copy stops growing and catches up by itself later.

| Calculation (SYNTHETIC leagues, processor slowed down 4 times, Chromium) | Time | Place |
|---|---|---|
| Five best line-ups | 2 ms | page |
| Age check of 40 inputs, four explanations | 13 ms | page |
| Draft advice, one pick ahead | 13 to 25 ms, slowest 65 | page |
| Read the full player list, 5.5 MB | 39 ms | page |
| Trades with all partners in one go | 3.1 s, screen frozen all the time | never like this |
| The same with a pause after each partner | 3.4 s, longest freeze 0.36 s | acceptable |
| The same in the background (worker) | longest freeze 0.02 s | recommended |

The slowdown does not reach the background worker in this browser. On a phone four times slower, expect about 10 seconds with set-up (3.5 + 6.6 s measured on the page by D).

### 4. What must be saved from now on
**Recommendation: one free job a day in the private "data" repository.** It writes plain files; Git dates every change and stores nothing twice.

| Cannot be fetched later | Who saves it | Second copy |
|---|---|---|
| PlayerProfiler files of the day | the PC. A file you load by hand stays on the phone; for the archive, also upload it on github.com | the PC's clone, while the PC is on |
| Trade prices in your formats, dynasty and season | daily job | the same |
| Rosters, starters, injured reserve, taxi squad, picks, waiver money | daily job | the same |
| Your decision, the advice, the reason, declined offers | the app, one tap | phone and "notes" repository |

About 7.0 MB a season (J; SYNTHETIC activity, ASSUMED rates). Completed trades, line-ups of past weeks, NFL statistics and expert lists can be fetched later; do not save them.
**The change of season does not stop it** (repaired after the cost review): a league that is not renewed yet is saved on under its old number, and one that disappears is reported for three days.
The app notices nothing by itself. It needs one line on Home, `historyLine(status, now)` in `snapshot.mjs`: silent while all is well, otherwise "no new file since ...". Never squash or force-push that repository (J).
- **Second best:** the phone saves whenever the app is open. No job, but gaps.
- **What would change my mind:** the job stops silently more than twice in a season; or Sleeper forbids it. Its general terms and its API page disagree (J). That is your decision.

### 5. Language models
**Recommendation: none inside the app.** Plain code writes the explanations. For a conversation, copy the briefing into the Claude app you already use: $0.
- **Second best:** Claude Haiku 5.5 reads a fixed list of news pages once a day in the private repository. It may only point at a sentence that stands in the page word for word (`checkNews`). It never changes a line-up.
- **What would change my mind:** a test on one season shows that it finds news that Sleeper's status missed and that would have changed a line-up.

| Job, dollars a month (prices REAL, opened 2026-12-23; amounts of text ASSUMED) | Haiku 5.5 | Sonnet 5.6 | Opus 5.6 | Better than plain code? |
|---|---|---|---|---|
| Read 60 news pages a week | 0.10 | 2.74 | 5.48 | perhaps: plain code cannot read prose |
| Reword 40 explanations a week | 0.03 | 1.32 | 2.64 | no |
| Draft 20 trade messages | 0.01 | 0.19 | 0.38 | yes, but the Claude app does it for $0 |
| Conversation in the app, 100 questions | 0.11 | 3.10 | 6.20 | yes, but the same |
| Web search for 45 starters every Sunday | 2.13 | 5.97 | 9.98 | no: Sleeper's status is free |
| An agent that goes through five leagues every day | 1.34 | 37.80 | 75.60 | no |

Harmful for every number, ranking, price, rule or deadline: a wrong one looks as good as a right one.

**Hard stop, twice.** `budget.mjs` reserves the most expensive outcome before each request; what does not fit is not sent. Independent of our code, a
[spend limit](https://platform.claude.com/docs/en/api/rate-limits) in the Claude Console refuses requests, and credit bought in advance without automatic top-up ends by itself. The key belongs into the private
repository's secrets, never on the phone. **When the budget is used up:** the plain text appears, all advice stays the same. In the drill 24 of 60 requests were made and $0.0096 of $0.0100 spent.

### 6. R2D2
**Recommendation: files, no server.** The app writes `briefing.json` (what to decide, by when, why, how sure, which options; example 2.8 kB). R2D2 may send back a question, a remark, or a vote for an option the app itself has offered.
The app shows it. It cannot carry anything out: no code for that exists, and Sleeper's [interface](https://docs.sleeper.com/) cannot change anything. R2D2 gets a key that can only read "notes". It never sees PlayerProfiler files.
Its proposals come back by copy and paste. A key that can write could also change your own decisions, because GitHub limits a key to a repository, not to a folder (ASSUMED). If pasting becomes a burden, give the proposals a small repository of their own.
Both formats carry a version; unknown fields and other versions are refused. A briefing expires at the first deadline, at the latest after two days.
- **Second best:** paste the briefing as text too (`asText`). No key at all.
- **What would change my mind:** R2D2 cannot reach GitHub, or needs answers within seconds.

### 7. Failure drills
Twelve failures played against a small prototype (SYNTHETIC, 19 tests; exact sentences in `results/drills.json`). It is not the app.
The review of data reliability then sent half, old and wrong answers and fooled the first version in nine ways. All nine are closed and tested: an answer that is much smaller than the last one never replaces it,
a list whose order has nothing to do with the last one is refused, a note counts as sent only after it was read back, and without the time of a server nothing counts as checked.

| Failure | You see | Still works | Refused | Recovery |
|---|---|---|---|---|
| PC off for a week | "season list, 7 days old. Substitute: ... for week 15. Costs about 0.3 to 0.4 points a week" | everything | last week's list; after ten days all line-up advice, but absent starters are still named | by itself, or by hand in two minutes |
| No internet at kickoff | "Not checked since the inactive lists came out. Look in Sleeper before kickoff." | everything as of the last visit | the words "checked" and "final" | next refresh |
| Sleeper silent, broken or empty | "error 502", "no answer", age of the rosters | last rosters | advice on rosters older than 24 hours | next refresh |
| PlayerProfiler's file changed | "the provider changed the file: no column ..." | the last good list | the changed file | **not by itself, and not by hand:** the reader needs a small repair. Until then the season list, or decide in Sleeper |
| Key expired | "GitHub refuses the key: expired ... Make a new one" | lists on the phone; notes wait | updates of lists | new key; notes are sent once |
| Live draft, connection gone | "60 seconds ago" instead of "live" | advice; type the picks you hear | "live" after 20 seconds | real picks replace typed ones |
| Budget or free minutes used up | plain text; "History job ... 12 days ago" | all advice | paid requests | next month |
| A job ran twice | nothing | everything | the second paid request | nothing to repair |
| Wrong clock, other time zone | "The clock of this phone is 26.0 hours behind. I use the time of the web server." | right week, right deadline | "current" without a connection | next refresh |
| Phone storage damaged or full | "The copy on this phone is damaged." | the older of two copies, or the season list | the damaged copy | next refresh |
| Phone lost | same advice on the new phone | everything | - | first delete the old keys at GitHub, then make new ones. Unsent notes are lost |
| R2D2 sends nonsense or orders | its text, nothing more | everything | 12 of 13 files | nothing to repair |

**Not automatic today:** the season list is not among the files your PC fetches (only weekly and dynasty). Without it the first row becomes "no usable list": load by hand.

## The options compared

The smallest one that passes: line-ups can be set in every drill, history does not stop when the PC is off, notes survive the phone.

| | a: app and phone | b: a + PC | **c: a + private repositories + daily job** | c + PC | d: small backend |
|---|---|---|---|---|---|
| Care, hours a year (ASSUMED) | 5 | 11 | **6.5** | 12.5 | 16 |
| Dollars a month | 0 | 0 | **0** | 0 | 0, or 25 and more once the free plan is not enough |
| PlayerProfiler list | by hand | automatic | **by hand** | automatic | by hand |
| History without the app open | no | only while the PC is on | **yes** | yes | yes |
| Notes safe | monthly, by hand | yes | **yes** | yes | yes |
| PC off for a week | no change | history stops | **no change** | list by hand | no change |
| Free quota used up | no change | no change | **history stops** | history stops | history and notes stop |
| Lock-in | none | none | **none: plain files** | none | tables, access rules, sign-in |

**You run the PC today, so 12.5 is your number, not 6.5.** Hours: app 4, repositories 1, daily job 1.5, PC 6, backend 12, monthly file 1. A PC that runs all day only for this also uses 5 to 10 dollars of power a month (ASSUMED). By hand means about two minutes a week.
So the PC costs more care than it saves. Do not repair it for this purpose alone. Loading the file by hand works without it.

**Private storage compared** (prices and limits from the providers' pages, 2026-12-23):

| Place | Dollars a month | The limit that matters | Verdict |
|---|---|---|---|
| Private GitHub repository | 0 | [files up to 100 MB](https://docs.github.com/en/rest/repos/contents), [ideally under 1 GB in all](https://docs.github.com/en/github/managing-large-files/working-with-large-files/what-is-my-disk-quota) | **take this**: in use already, dates every change |
| Phone and a monthly iCloud file | 0 | gaps, and you must remember it | second best |
| Supabase | 0, then [from 25](https://supabase.com/pricing) | the free plan [pauses after a week without use](https://supabase.com/docs/guides/platform/free-project-pausing); the off-season is long | no |
| Neon | [0](https://neon.com/docs/introduction/plans) | wakes up by itself, but needs a server in front of it | no |
| Cloudflare R2 with Workers | [0 up to 10 GB](https://developers.cloudflare.com/r2/pricing/) | [10 ms of processor time](https://developers.cloudflare.com/workers/platform/limits/) for a request; own sign-in to build | no |
| A cloud drive | 0 | a sign-in inside the app that expires (ASSUMED) | no |

## How to add it without a rewrite

1. First the tested repairs (`a-audit/combined`). Delete `waiver-alerts.yml` and its secret.
2. Age labels everywhere (`freshness.mjs` with J's `ladder.mjs`). The downloader's manifest must say season and week for each file.
3. Leagues offline (A3-35) with the two-copy storage (`vault.mjs`).
4. Decision notes, then the daily job, then the briefing.
5. **Before the PC runs next to the daily job, change one word in its script:** `--ff-only` to `--rebase` in `tools/rankings-fetch/fetch.mjs`, and update the PC's own clone of the app.
   Otherwise one failed upload stops the PC's deliveries for good, and the phone does not say so. Shown with real git in `parts.test.mjs`.

- **Stays as it is:** GitHub Pages, no build step, no framework, the page router, the reading key, the PC job's scope. The service worker changes once, with `a-audit/combined/offline.patch`.
- **Switches** (`switches.mjs`): each new part is off, silent or on, chosen on the phone, without a release. If it breaks while on, the old logic takes over at once.
- **Silent comparison:** the new logic runs next to the old one and only writes down where the advice differs. I ask for 30 comparisons over three weeks before you decide (ASSUMED limits).
- **Parameters** are files with name and version. A file the app does not understand is not used.

## Not to be built

1. A backend or database. Two and a half times the care for nothing you would notice.
2. A push server. An alarm in the phone's clock does the same.
3. Minute-critical alerts on GitHub's schedule.
4. A language model or agent in the app, and any model that touches numbers.
5. A vector database or search over notes. A few dozen notes a season (ASSUMED) can be scrolled.
6. An own weekly projection service. The lab found no gain over the experts.
7. Carrying out transactions, also "with one tap". Sleeper offers no way; copying private requests would risk your account.
8. A framework, TypeScript or build step. The tested repair set (`a-audit/combined`) needed none of them.
9. A second cloud company, user accounts, monitoring, queues.
10. An encrypted sync system of our own. Git already does it.
11. More automatic downloading from PlayerProfiler.

## What can be undone

| Part | Undo | Effort (ASSUMED) |
|---|---|---|
| Private repositories | plain CSV and JSON files, copy them anywhere | an hour |
| Daily job | delete one file | a minute |
| Alarms, AutoSub | switch off | a minute |
| Every new module | its switch | at once |
| R2D2 files | version 2 next to version 1 | small |
| Language model | nothing depends on it | at once |
| **Not reversible** | history that was never saved; a key or paid list that became public; a line-up you followed | - |

## What failed or did not help

- **The gate for free text cannot be trusted.** It should let through only true sentences about a decision. My first test looked perfect: 2 of 67 false texts and 0 of 311 automatic falsifications got through.
  Then I attacked it with the code in hand: **32 of 36** false texts got through. After the repair I attacked again: **20 of 22**. All are closed now, but I expect a fourth round to find more. It also rejects 11 of 22 good texts.
  The default is therefore the strict gate: only whole sentences that plain code would have written. 0 of 125 false texts pass, by construction. A model then adds almost nothing.
- **My daily job would have broken something that works.** The PC pulls with `--ff-only`. That is safe for one writer, not for two. Found late, by reading its script; see step 5 above.
- My draft said three looks catch 88% of the late drop-outs. That takes four, the fourth on Monday. Three catch 81%.
- My first plan used the free expert list as a substitute. J found that it belongs to FantasyPros. Removed.
- My first clock check stamped fresh data with a wrong time. Now the time comes from the app's own web server.
- My first history job used the archive format of J. Plain files in Git are simpler and enough.
- An alarm that rings only when needed: see answer 2.

## Limits and confidence

- **High:** nothing essential may depend on the PC; GitHub's schedule is unfit for Sunday; no free text from a model next to a decision; which data are lost for good.
- **Medium:** the drills (a prototype, not the app); speeds (Chromium, not your iPhone); one or three looks (five seasons).
- **Low:** hours of care (nobody measured them); how early Sleeper marks an absent player (J has a test that needs four to eight Sundays); Safari writing to GitHub.
- The gaps of GitHub's schedule come from June and July 2026, on a job every 15 minutes. Another time of year, or a job with two starts a week, may differ. Nobody has measured that.
- The time of the web server: today's service worker and the repaired one let this request pass (read in the code). If GitHub answers from its own cache, the time could be some minutes old
  (not checked, the page is blocked from here). Then "not final yet" stays a little longer. If the server gives no time at all, the app says that the time could not be checked.
- All texts for the gate were written by me. Someone else would find other holes.
- GitHub, Cloudflare, Supabase, Neon and Pushover pages could not be opened from here. I read them as search excerpts. The Claude pages I opened.

## For the other workstreams

- **J** first listed the GitHub alert job as a way to check on Sunday. The only measurement speaks against it: one planned start in ten happened. J's report now says so too.
- **J:** `sitOutState` says "clear" if the phone's clock runs two hours ahead (command below). It also says "clear" for a check
  dated in the future, and "early" if the clock runs behind. J's report says a broken clock gives "unknown"; tested there is only an unreadable time. Pass the time of the web server, as `phone.mjs` does. In `chooseList`, `at` must be the time the supplier was last checked, never the time the phone received the file.
- **A3 / app:** `--ff-only` in the PC script, see step 5. `uploadedAt` is the phone's time, so an old list looks new. The manifest has no season and week.
- **D:** run the trade search in a worker. **N:** the ledger record is the content of a note; `vault.mjs` only carries it. **K:** the sentences in `results/drills.json` are ready to use.

## Capabilities

| Capability | Class | Why |
|---|---|---|
| Age check for every input (`freshness.mjs`), list order from J | Ready for production integration review | 13 tests, 50,000 random cases: nothing old ever counted as current |
| Time of the web server against a wrong phone clock | Promising but requires further validation | drill 9: no false "checked" with a clock two hours ahead; not yet tried against the real page on GitHub |
| Plain explanations (`explain.mjs`) | Ready for production integration review | four kinds of decisions; deadline and warnings always from code |
| Switches and silent comparison (`switches.mjs`) | Ready for production integration review | tested; limits of 30 comparisons and three weeks are ASSUMED |
| Budget stop (`budget.mjs`) | Ready for production integration review | 300 requests at once stay under the limit; needed only if a model is ever used |
| Two copies on the phone with damage check (`vault.mjs`) | Promising but requires further validation | drills 10 and 11 in Node, not in the phone's storage |
| Trade search in the background | Promising but requires further validation | freeze 0.02 s instead of 3.1 s in Chromium; Safari not tried |
| Briefing and proposals for R2D2 | Promising but requires further validation | formats, example and refusals tested; R2D2 has not read one yet |
| Language model reads news (`checkNews`) | Promising but requires further validation | $0.10 a month on Haiku 5.5; benefit not shown |
| Notes in a second private repository | Requires an owner decision | needs a key on the phone that can write; one test in Safari first |
| Daily history job (`snapshot.mjs`, `examples/`) | Requires an owner decision | two files in the private repository; Sleeper's terms are unclear (J); first step 5 if the PC runs too |
| AutoSub on Saturday and two alarms on Sunday | Requires an owner decision | nothing to build; league setting |
| Waiting job with one message on Sunday | Requires an owner decision | second best; $4.99 once |
| Alert workflow in the public repository | Not recommended | 0 of 361 runs worked; repaired, it would miss about every second Sunday |
| Free text of a language model next to a decision | Not recommended | 32 of 36 and 20 of 22 false texts passed the gate before each repair |
| Backend, database, push server, agent in the app | Not recommended | 16 hours of care a year against 6.5 (12.5 with the PC), no gain in any drill |

## Sources (2026-12-23)

Opened: [Claude prices](https://platform.claude.com/docs/en/about-claude/pricing), [Claude limits](https://platform.claude.com/docs/en/api/rate-limits), [credits for subscribers](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers) (only Max, Ultra and Team plans get them).
Search excerpts: [GitHub Actions minutes](https://docs.github.com/en/billing/reference/product-usage-included) (2,000 a month free in private repositories), [schedules can be late or dropped](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows),
[keys limited to single repositories, at most 366 days or without end](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens), [file sizes](https://docs.github.com/en/rest/repos/contents) (up to 100 MB), [Pushover](https://pushover.net/pricing),
[push on the iPhone needs a server](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), [Sleeper](https://docs.sleeper.com/). AutoSub, Sleeper's terms and PlayerProfiler's terms: see `j-data/REPORT.md`.

## Reproduce

```bash
node --test "research/ffcc-2027/l-architecture/*.test.mjs"          # 45 tests; writes results/drills.json
node research/ffcc-2027/l-architecture/check_texts.mjs               # results/validator.json
node research/ffcc-2027/l-architecture/costs.mjs                     # results/costs.json, results/options.json
node research/ffcc-2027/l-architecture/measure.mjs                   # results/speed.json (needs Playwright's Chromium, about 40 s)
/home/user/ffcc-venv/bin/python -W ignore research/ffcc-2027/l-architecture/real_checks.py     # results/sunday.json
node -e "import('./research/ffcc-2027/j-data/ladder.mjs').then(({sitOutState})=>console.log(sitOutState([{id:'x',kickoff:'2026-12-27T18:00:00Z',status:null}],{now:'2026-12-27T17:00:00Z',checkedAt:'2026-12-27T17:00:00Z'})))"   # real time 15:00Z, clock two hours ahead: "clear"
```
The counts before each repair of the text gate cannot be repeated with the final code; they are noted in `results/validator.json`.
