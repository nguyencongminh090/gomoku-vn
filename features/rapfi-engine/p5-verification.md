# Accuracy Check verification · 2026-12-14

The owner approved local [Accuracy v1](#accuracy-v1-local-verification) for [#645](../../docs/todo/F645-rapfi-website.md).
Keep leases off. No public distribution or production test.

## Replay trial

Run `npm --prefix client-v2 run build` and `node tools/accuracy-browser-check.js`.
The harness uses a disposable database, raises its request limit for repeated starts and uses a synthetic
15×15 freestyle resignation after two moves. A signed-in third party opened the replay in Chromium
at 1280×850 with SharedArrayBuffer hidden and 390×850 with isolation enabled.

- Both builds completed Fast Time in about five seconds. The opening returned no numeric estimate.
  The last detail frame did not establish that either move used the full budget. The graph leaves gaps.
- Checked both job prefixes and all six limits per build. Cancelled the five longer runs during move two.
  Every lease fetched seven files again. Previous results survived. Guest and second-account views were empty.
- One server cursor per Accuracy lease prevents arbitrary position selection. The existing 30-minute idle
  timeout allows active long games. Token expiry limits downloads separately. The five-minute node watchdog
  is provisional. Measure long runs and actual network quotas before release. Test real mobile hardware and
  Tunnel caching separately. The [session note](../../docs/knowledge/auth-session-oauth.md) explains the cookie binding.

## Scoring decision still open

Historical context. The [implementation handoff](#next-session) now selects Accuracy v1.

The [approved baseline](accuracy-check.md#approved-baseline) needs evidence for both the best action
and the recorded action. A pre-move win rate alone cannot measure what the player gave up.
The trial also shows why assuming a full budget or filling a missing opening with 50% would distort a score.

Follow the [P5 comparison protocol](p5-protocol.md) for priority and eligibility. For independent validation, compare consecutive estimates in the mover's perspective against a split
root and played-action search using the same total per-move budget. Freeze the split and eligibility
before sampling. Compare both with deeper independent searches by rule, preset and build. Report signed
differences, absolute error, coverage and unresolved cases. Cross-check tactics with independently
verified minimax certificates. Retain proven losing roots and show sensitivity to their removal.
Do not fit thresholds on the test games. Evaluate [Accuracy v1](accuracy-check.md#accuracy-v1) and review move labels after validation. Difficulty adjustment still requires verified human data.
No scoring formula, quality labels or accuracy graph shipped.

## Private source review

The [rebuild procedure](../../tools/accuracy-source.md) reproduced all ten files of d0373e3738fd
byte for byte from a fresh extraction with Emscripten 6.0.10, CMake 4.2.3 and Ninja 1.13.2.
The local review archive includes updated host and UI files. Model rights, dependency and combined-work
review, a public source offer and authorization for release remain outstanding.

## Follow-up browser checks · 2026-12-14

Use `node tools/accuracy-browser-check.js --complete-fast` to finish both Fast presets and
cancel the other four on each build. Both builds recovered from an injected download failure,
preserved the prior result and downloaded all seven files on retry. A guest and a second account
saw no saved result. The test sets the initial preset explicitly because replay restores the previous
selection across reloads. Use `--complete-all` for the longer deadline check.

All twelve runs returned a result in the longer check. Wall seconds include downloads and the
opening. This was a deadline check under variable concurrent load, unsuitable for speed comparisons.

| Build | 5 s | 30 s | 60 s | 5M | 10M | 50M |
|---|---:|---:|---:|---:|---:|---:|
| single | 5 | 31 | 58 | 17 | 35 | 81 |
| multi | 5 | 30 | 60 | 4 | 7 | 31 |

All twelve second moves had numeric estimates. None had a final detail frame confirming the
requested limit. In particular the 50M jobs last reported 28,791,854 and 46,766,936 nodes.
The Worker sends the coordinate on completion. Its stats come from the last completed PV.
In a separate single Freestyle control below, the raw engine summary reported 5000K nodes
while the final evaluation frame reported 3,809,069. Rounded summaries cannot establish exact
completion. Keep budget status unknown pending final counters and a stop reason from the engine.

## Synthetic estimator controls

Run `node tools/accuracy-search-check.js --fast-nodes` with the local libgomo spike assets.
This uses the d0373e3738fd Rapfi files and a fresh Worker per distinct position and budget.
The spike uses one thread for single and two for multi. Test both Freestyle and Standard on 15×15.
Keep the signed change in the original mover's perspective, including negative losses.
The consecutive method requests 5M nodes per position and reuses the next root. The split
method allocates 2.5M to each side of a decision. Compare both to fresh 20M searches per
position. This reference can share engine errors. The last nonterminal move of a resignation
has no next root in today's replay. A consecutive method would need an extra search or abstain.

The two tactical controls have direct proofs. In `miss`, Black can complete five and instead
allows White to complete five immediately. In `lost`, White cannot win immediately or cover both
ends of Black's four. Both rules give the same verdict since these wins are exact fives.
The two other decisions are adjacent moves from one line and have no independent proof here.
The default smoke run uses 100k, 50k and 400k requests. In one multi Standard run the Black
decision changed from −3.12 to +5.10 percentage points between 100k and 400k.

### Fast Nodes trial

Signed loss in percentage points. Each cell gives consecutive / split / deeper. All 16
combinations returned estimates for all three methods. Only the two tactical decisions
have independent proofs, covering 8 of 16 combinations. All three methods returned 100
for `miss` and 0 for `lost` in every combination.

| Build and rule | Black | White |
|---|---:|---:|
| single Freestyle | −6.48 / −4.50 / −5.41 | 9.51 / 13.42 / 0.00 |
| single Standard | 3.04 / −0.82 / 8.61 | 18.83 / 18.71 / 17.36 |
| multi Freestyle | 2.09 / 1.42 / 6.38 | 16.51 / 19.90 / 6.38 |
| multi Standard | 2.43 / 0.66 / −4.78 | 18.83 / 17.91 / 8.63 |

Mean signed difference and mean absolute difference against the deeper request, in points.

| Included combinations | Consecutive signed / absolute | Split signed / absolute |
|---|---:|---:|
| All 16 | +1.72 / 3.09 | +1.85 / 3.64 |
| 12 excluding the proven losing root | +2.30 / 4.12 | +2.46 / 4.86 |
| 8 without proofs | +3.45 / 6.18 | +3.69 / 7.29 |

Unresolved tactical loss remains bounded only by 0 to 100 points per unproven decision.
Negative estimates show search disagreement. Retain them for diagnostics. These four synthetic
decisions repeat across rules and builds. Parallel searches can vary. Cold Workers also differ
from replay's reused engine. No population estimate, threshold choice or scoring approval follows.

### Independent tactical checks · 2026-12-14

```sh
trial=$(mktemp)
node tools/accuracy-search-check.js --tactics --fast-nodes > "$trial" &&
  node tools/accuracy-tactics.js "$trial"
```

The verifier replays each root through GameEngine and enumerates winning cells without
using Rapfi. A player facing two winning cells loses unless they can win immediately.
Against a single threat the only defense in these fixtures makes an open four, which
wins after any reply. The controls cover ignoring and playing that defense, missing
an immediate win, and three replies to an already lost position. An extra corner
stone reverses the mover. The checker verifies each root again under both rules.

All 24 decisions (six choices × two colors × two rules) had proofs. Both builds
agreed on both endpoint values and signed loss for all three requests (5M, 2.5M,
20M), giving 144/144 matches. Half the comparisons started in proven losses.
Excluding those leaves 72/72 matches. Final detail frames reported 0, 50 or 246
nodes. These short forced lines cannot validate budget completion or distinguish
estimators. The repeated positions supply no independent population sample.
The [independent trial](accuracy-validation.md#locked-design) still requires an
authorized future period. The development archive cannot fill that role.

## Replay eligibility and interruption review · 2026-12-14

The default browser check now inserts a synthetic active tournament seat for the viewer during
move two of High Time. In Chromium, both builds lost their lease, kept the saved graph and
refused a retry before another download. This exercises the tournament map and real sweep,
without playing a tournament or changing the site's default flag.

[Replay validation](../../docs/fix-log/2026-12-14-645-replay-validation.md) rejects overlapping cells
and explicit colors the alternating engine cannot represent. Missing colors still assume alternation.
Wall opening restrictions and Swap2 ownership need separate verification before scoring.
Rechecked all ten local files against the private archive with SHA-256 prefix fabe7bdd57c9.
The twelve included platform files matched the working tree. Release blockers remain unchanged.

## Standard replay under the normal request limit · 2026-12-14

Run `node tools/accuracy-browser-check.js --standard` after the client build. This mode leaves
the six lease requests per minute limit intact. A synthetic nine-move Standard game ends with
an exact five. Each build uses one lease and seven uncached downloads for all nine Fast Time
jobs. The check compares every ordered position with the recorded prefix, including the empty
opening and the position just before the win. It checks graph restoration after reload without
another download and verifies that another game has no result.

Both Chromium runs took about 25 seconds. Each graph left the opening blank and showed
100% for Black before White faced the open four and before Black completed five. Earlier
estimates varied between builds. Neither build confirmed the budget for any of the nine jobs.
This trial covers Worker reuse and replay sequencing. It cannot establish long-game quota
behavior, final search counters or independent scoring validity.

## Wall opening check · 2026-12-14

Run `node tools/accuracy-browser-check.js --wall` after the client build. The synthetic
Standard replay starts at (7,7) beside a wall at (6,6). Room and tournament settings disable
walls for Swap2. The [opening fix](../../docs/fix-log/2026-12-14-645-wall-opening.md) checks
the recorded first and third stones. Rapfi cannot enforce the first zone reliably, so the
server advances past that root without a search or estimate. The remaining three jobs under
Fast Time carry distance 4, distance 4, then no distance limit. Both Chromium builds returned
three estimates in about 15 seconds. The recommended second Black stones were (11,8) and
(6,11), both legal. Graph gaps survived reload. Budget completion remains unconfirmed.

The refreshed private archive has SHA-256 prefix 00acd226aea6. Compared its twelve platform
inputs with the checkout and verified all ten engine files against the existing manifest.
Only AccuracyPurpose changed in the archive. No new binary build or release.

## Final counters and stop reasons · 2026-12-14

Private build `3dc459855afc` adds a line before the coordinate, after the search threads join.
The Worker captures it and waits for libgomo's bestMove event. Only the matching job may
deliver the counters. The server validates the fields and saves nothing. The browser keeps
the last complete result. Old builds and skipped roots report unknown. The last completed
PV still supplies the evaluation. It can precede the final node count by millions of visits.

| Reason | Interpretation |
|---|---|
| nodes | Rapfi checked the node limit. Count as reached only at or above the request. |
| time | Rapfi's hard time check includes a 30 ms reserve in this build. |
| managed | The engine's time manager chose to end between iterations. |
| external | An external stop reached the engine first. |
| mate, singular | The search stopped on a mate evaluation or a singular root. Neither proves a result independently. |
| trivial | Direct response without a timed search, including the empty opening or an immediate win. |
| other or missing | No recognized stop condition. Keep budget completion unknown. |

For Time, require a time-related stop and at least the requested engine milliseconds.
For Nodes, a time-related stop fails the run. A shortened one-second watchdog on High Nodes
preserved the previous graph on both builds. A server test simulated 40 consecutive one-minute
jobs. Active work survived the download token expiry, stale totals were ignored and idle expiry
ended the lease. This test does not measure network throughput or device thermals.

For Standard both builds returned mate stops on moves seven and eight, then zero nodes and
zero milliseconds for the immediate win. The same Worker had just completed timed searches.
Wall replay still skipped the first search and returned legal second Black stones.

### Reproduce locally

Use the [private source procedure](../../tools/accuracy-source.md) or the locally verified
binaries. Use a temporary directory outside dot-prefixed paths for Express downloads.
Keep the site flag off. Only the test harness enables leases against its temporary database.

```sh
work=$(mktemp -d)
export ENGINE_BUILD_ID=3dc459855afc ENGINE_FILES_DIR="$work/builds"
mkdir "$ENGINE_FILES_DIR"
cp -r "${XDG_DATA_HOME:-$HOME/.local/share}/gomoku-vn/accuracy-builds/$ENGINE_BUILD_ID" "$ENGINE_FILES_DIR/"
manifest="$PWD/tools/accuracy-build.sha256"
(cd "$ENGINE_FILES_DIR/$ENGINE_BUILD_ID" && sha256sum -c "$manifest")
npm --prefix client-v2 run build
for mode in --complete-fast --watchdog --standard --wall --complete-all; do
  node tools/accuracy-browser-check.js "$mode" || break
done
node tools/accuracy-search-check.js --tactics --fast-nodes > "$work/tactics"
node tools/accuracy-tactics.js "$work/tactics"
node tools/accuracy-search-check.js --fast-nodes > "$work/paired"
node tools/accuracy-compare.js "$work/paired"
```

### Swap2 attribution

GameEngine records color, cell and timestamp for opening stones. The room and tournament
save paths retain final seats but omit the opening actors and choices. The engine-job test
constructs two legal histories with identical colors, coordinates and final seats. In one,
B chooses White after three stones and A plays stone five. In the other, B places stones
four and five before A chooses Black. Ordinary alternating colors cannot identify the mover.
Do not infer a player's score for ambiguous placements. The graph describes the position
by color. Owner policy for legacy games and evidence of opening actors remain necessary.

### All presets on the instrumented build

The synthetic resignation produced these final counts on the second move. Each time
column reports engine milliseconds. Each node column reports actual nodes. Other
local builds and experiments ran concurrently, so avoid speed comparisons.

| Variant | 5 s | 30 s | 60 s | 5M | 10M | 50M |
|---|---:|---:|---:|---:|---:|---:|
| Single | 4,671 | 29,259 | 59,973 | 5,000,567 | 10,001,105 | 50,000,562 |
| Multi | 4,977 | 29,980 | 59,973 | 5,000,496 | 10,004,492 | 50,007,225 |

All six node searches reached the requested limit. Checks happen periodically, so
the engine can overshoot. No time search consumed the full nominal duration.
Single Fast and Medium stopped between iterations. The other four hit the engine's
reserved time limit. Treat the presets as caps when comparing results. An active
High Time logout in the watchdog check ended the lease and preserved the previous
saved value. Guest and second-account views remained empty.

### Fast Nodes comparison with final counters

All 144 tactical comparisons passed again, including 72 starting from proven losses.
Across the 288 endpoints (including reuse), 144 were direct responses and 144 stopped on
mate. None reached a node limit. The largest final count was 50 on single and 246 on multi.

The separate four-decision trial used the original cold-worker fixtures and requests
(5M consecutive, 2.5M per split endpoint, 20M per reference endpoint). All 16 combinations
had paired estimates. Only four reached every limit. The White decision's second endpoint
stopped on mate in every build and rule. A mate report alone supplies no independent proof.
Eight combinations had independent tactical proofs. Each other decision retains the full
0–100 point uncertainty range for true loss.

Mean signed / absolute differences from the deeper estimate, in percentage points.

| Included | Count | Consecutive | Split |
|---|---:|---:|---:|
| Single Freestyle | 4 | +2.11 / 2.64 | +3.58 / 3.58 |
| Single Standard | 4 | −1.02 / 1.76 | −2.02 / 2.70 |
| Multi Freestyle | 4 | +2.69 / 2.69 | +7.92 / 7.92 |
| Multi Standard | 4 | +2.77 / 4.10 | +4.44 / 4.62 |
| All | 16 | +1.64 / 2.80 | +3.48 / 4.70 |
| Excluding proven losing roots | 12 | +2.18 / 3.73 | +4.64 / 6.27 |
| Without independent proofs | 8 | +3.27 / 5.60 | +6.96 / 9.41 |
| Every endpoint reached its budget | 4 | −1.63 / 3.02 | +0.51 / 5.41 |

Consecutive was closer here. The full-budget subset repeats a single decision four times.
This cannot select a scoring method or thresholds. The controls use a fixed order and the
same engine for the deeper comparison. A future study must account for Worker reuse,
parallel variability, reference error and the cost of the final nonterminal endpoint.

### Private source and deployment

The fresh extraction of `accuracy-3dc459855afc-2ba1141028c9.tar.gz` reproduced all ten
manifest files byte for byte. All 17 platform files in the archive matched the checkout.
The original installed build remains intact. Model redistribution permission, third-party
and combined-work review, matching public source access and release approval remain open.
Keep leases disabled. No publication, production test or deployment.

### Test record

The standard Jest run passed 4,784 tests with a worker shutdown warning. The four
focused suites passed 451 tests with open-handle detection. The earlier in-band run
under load exited nonzero on late slow-query logs. All 501 client tests, the client
build, server type check and cache verification passed. Synthetic results and logs
remain private in `~/.local/share/gomoku-vn/check-645-osXQbwjA/`.
No physical mobile or Tunnel checks.

## Whole-game synthetic controls · 2026-12-14

Use the verified build environment from [Reproduce locally](#reproduce-locally).
These commands serve only the spike on loopback. They require no site or database.

```sh
trial=$(mktemp -d)
node tools/accuracy-sequence.js > "$trial/board" &&
  node tools/accuracy-sequence-report.js "$trial/board"
node tools/accuracy-sequence.js --resignation > "$trial/resign" &&
  node tools/accuracy-sequence-report.js "$trial/resign"
```

One 15×15 line ends with Black completing five. The resignation fixture truncates that
same line after six placements. GameEngine verified both endings under both rules.
For each ending both builds ran both rules with fresh and reused Workers. Each method
started in isolation in randomized order. Each setting ran once. Smoke requests were
100k consecutive, 50k per split endpoint and 400k deeper. The runner also accepts
`--fast-nodes`. The new sequence results below use only smoke limits.

| Ending | Calls per run, consecutive / split / deeper | Available changes | Common | Common at full budgets |
|---|---|---|---|---|
| Five in nine | 9 / 17 / 9 | 8 / 8 / 8 | 8 of 9 | 4 of 9 |
| Resignation after six | 6 / 12 / 7 | 4 / 5 / 5 | 4 of 6 | 4 of 6 |

All eight settings per ending gave the same coverage. The empty opening had no estimate.
The final board win needed no successor search. At resignation only split and the
research reference searched the playable successor. Consecutive had no last comparison.
On single Freestyle with a reused Worker, mean absolute error against deeper on common
board-win decisions was 3.18 pp consecutive and 2.32 pp split. Fresh Workers gave 7.15 pp
for both. Counting missing changes over the full frame, the bounds on split minus
consecutive mean absolute error included zero in all 16 runs. These bounds allow each
missing signed change anywhere in [−100,100] with the same deeper value for both methods.
They are conservative and do not constrain shared missing roots across decisions.

Private results are in `~/.local/share/gomoku-vn/protocol-645-e5eqAtku/{board,resign}`.
Replayed the earlier 144 tactical and 16 paired controls. Rechecked ten binary hashes,
archive digest and 17 platform inputs. No archived input changed. No new build or archive
needed. The controls exercise accounting and missingness only. They cannot rank estimators.

Final verification passed 4,801 Jest tests, 501 client tests, server type checking and
cache verification. The full Jest run repeated its worker shutdown warning. Five focused
suites passed 468 tests with open-handle detection and no warning. The 17 new sequence
tests cover search counts, signed changes, early stops, missing estimates and paired bounds.

## Freestyle 19x19

The [extension](p5-protocol.md#development-extension-for-19x19) covers only the
[111 December 13 additions](accuracy-dataset.md#december-13-backup). Use the
verified private build environment from [Reproduce locally](#reproduce-locally).
With no argument the runner checks only synthetic controls. For the owner-authorized
local study, pass the directory containing the December 12 and 13 snapshots.
An optional second argument selects one group, e.g. `multi-wall`.

```sh
node tools/accuracy-19.js
node tools/accuracy-19.js "$backup_dir"
```

The runner checks both SQLite copies in memory and reads no account columns.
It passes only board positions to the local Chromium spike. No site, lease or
saved game extracts. GameEngine replays the histories before Rapfi evaluation.
On both builds the synthetic controls returned Black 1 and the unique winning
cell for a six at the board edge with and without a wall, and for a four with
a wall at either end. These fixtures check specific rules only.

Each recorded placement contributes once to its group's denominator. C is
consecutive (10k), S is split (5k per endpoint), R is deeper (40k). The
reference uses the same engine. Each cell under error gives signed / absolute
mean difference from R in percentage points, evaluated on the same placements.
Full requires every searched endpoint in all three methods to reach its limit.

| Build and layout | Placements | Available C / S / R | Common | C error | S error | Full | Full C error | Full S error |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Single plain | 658 | 632 / 634 / 634 | 632 | +0.91 / 5.98 | −0.03 / 5.93 | 458 | +1.20 / 8.13 | −0.13 / 8.04 |
| Single wall | 3,159 | 3,057 / 3,072 / 3,072 | 3,057 | +0.89 / 5.12 | +1.00 / 6.32 | 2,523 | +1.00 / 6.09 | +1.12 / 7.49 |
| Multi plain | 658 | 632 / 634 / 634 | 632 | +0.09 / 5.21 | −0.43 / 5.70 | 473 | +0.03 / 6.81 | −0.59 / 7.48 |
| Multi wall | 3,159 | 3,057 / 3,072 / 3,072 | 3,057 | +0.76 / 5.59 | +0.72 / 6.77 | 2,555 | +0.81 / 6.55 | +0.80 / 7.97 |

All returned moves passed the coordinate, occupancy, wall and applicable distance checks.
Each opening was missing or skipped. The 17 external endings cost consecutive one
additional comparison each (2 plain, 15 wall). Both builds thus covered 3,689 of 3,817
placements in common. These are the same games twice. No player scores were computed.

On common placements, split had 0.05 pp lower absolute error for single plain.
Consecutive had 0.49 pp lower error for multi plain and 1.20 and 1.18 pp lower
error for single and multi wall. The conservative full-frame bounds for split
minus consecutive absolute error were [−7.69, 7.26], [−7.16, 7.79], [−4.83, 6.69]
and [−4.85, 6.67] pp respectively. All include zero. These are missingness bounds,
not confidence intervals. One low-budget pass cannot select the product estimator.
The 23 sequence tests passed with open-handle detection.

### 100k development comparison

Use the same 111 games, eligibility, controls and [19×19 protocol](p5-protocol.md#development-extension-for-19x19)
with C / S / R requests of 100k / 50k / 400k nodes. Each group runs once with
random method order per game. Elapsed time covers search and Worker setup
within each group, excluding browser startup, controls and snapshot checks.
The i7-1165G7 ran Chrome for Testing 159.0.8154.6 with four single pages
(one thread each) or two multi pages (two threads each).

Signed / absolute errors use the same definitions as the 10k table above.
Each budget has its own deeper reference and full-consumption subset.

| Build and layout | Placements | Available C / S / R | Common | C error | S error | Full | Full C error | Full S error |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Single plain | 658 | 632 / 634 / 634 | 632 | −0.13 / 3.69 | −0.07 / 3.92 | 328 | −0.68 / 6.06 | −0.93 / 6.19 |
| Single wall | 3,159 | 3,057 / 3,072 / 3,072 | 3,057 | −0.43 / 4.27 | −0.52 / 5.19 | 2,279 | −0.57 / 5.47 | −0.74 / 6.55 |
| Multi plain | 658 | 632 / 634 / 634 | 632 | +0.15 / 4.30 | −0.12 / 4.08 | 345 | −0.46 / 6.60 | −0.65 / 6.30 |
| Multi wall | 3,159 | 3,057 / 3,072 / 3,072 | 3,057 | −0.15 / 4.49 | +0.03 / 5.10 | 2,299 | −0.26 / 5.79 | −0.05 / 6.52 |

Full-frame missingness bounds for S minus C absolute error in pp.

| Build and layout | Full count 10k → 100k | Bounds at 10k | Bounds at 100k | Measured 100k seconds | Linear 5M hours |
|---|---:|---:|---:|---:|---:|
| Single plain | 458 → 328 | [−7.69, 7.26] | [−7.43, 7.56] | 223.548 | 3.1 |
| Single wall | 2,523 → 2,279 | [−4.83, 6.69] | [−5.10, 6.42] | 1,388.278 | 19.3 |
| Multi plain | 473 → 345 | [−7.16, 7.79] | [−7.86, 7.14] | 235.101 | 3.3 |
| Multi wall | 2,555 → 2,299 | [−4.85, 6.67] | [−5.41, 6.11] | 1,418.920 | 19.7 |

Availability and common coverage stayed unchanged in each group. Every group
had fewer full placements. Both methods had lower mean absolute error against
their respective deeper searches on common and full placements. Signed errors
on common placements moved closer to zero except for multi plain C (+0.09 to
+0.15) and single plain S (−0.03 to −0.07). At 100k C had lower common absolute
error by 0.23, 0.92 and 0.61 pp on single plain, single wall and multi wall.
S led by 0.22 pp on multi plain. Both plain rankings reversed. Every bound
still includes zero. These data cannot establish a winner or improvement in
true accuracy. The 36 sequence tests and both builds' browser controls passed.

### Fast Nodes feasibility

Proposed scope only. Keep the same four groups, one pass, same concurrency,
same endpoint exclusions and separate aggregate reports. Request 5M / 2.5M / 20M.
For each build the 24 plain games require 658 / 1,294 / 660 calls and the 87 wall
games require 3,072 / 6,159 / 3,087. Omit the empty wall root, skip split searches
after board wins and add deeper successors for the 17 external endings.
Across both builds this schedules 29,860 searches and requests 224.445 billion
nodes before early stops or overshoot. Synthetic controls are extra.

The four groups took 3,265.847 s sequentially. Multiplying by 50 gives about
45 h 22 min on this machine. This is a planning estimate only. Fixed overhead,
early stops, search speed at depth and sustained CPU load can change the ratio.
The existing synthetic 20M checks establish request support. The 310 s timeout
per search remains unverified for the slowest 19×19 roots. The runner emits
only complete groups, so interruption could lose nearly 20 hours of work.

Feasible as a staged local study if a long compute window is available.
Start with single plain as the first planned group, retain its aggregate and
re-estimate time before committing to the wall groups. Run each selector
separately. Record interruptions and incomplete coverage. Never substitute
a successful retry for a failed first pass. No 5M run on these games yet.

### 500k extrapolation pilot

Before search, fix four whole games per layout at zero-based ranks
floor(k × game count / 8) for k = 1, 3, 5, 7 sorted by placement count,
breaking ties in snapshot order. Repeat the same eight games on both
builds at 10k, 100k and 500k with the existing split and 4× reference.
Check consecutive common MAE at 500k against the prediction fitted only
to the pilot's 10k and 100k results. Keep each build and layout separate.
For full-series projections anchor at the measured common MAE at 100k,
use the full series' 10k to 100k power slope and show sensitivity to
a plateau at 100k and the pilot's 100k to 500k slope.

Run `node tools/accuracy-19.js "$backup_dir" --pilot --nodes N` for N = 10000,
100000 and 500000. Only the 500k pass used the new concurrent scheduler here.
It finished in 721.548 s with four single pages and two two-thread multi pages.
Each pilot group now reports time from shared start to group completion.
Do not sum overlapping times or infer speedup without a matched timing run.

Counts are in 10k / 100k / 500k order. Errors are consecutive MAE in pp
on common placements. The prediction is E100 × 5^log10(E100/E10) using
the pilot means rounded to two decimals. Gap is observed minus predicted.

| Group | Moves | Common | Full | 10k | 100k | Predicted 500k | Observed 500k | Gap |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Single plain | 115 | 111 / 111 / 111 | 80 / 64 / 46 | 6.73 | 5.01 | 4.08 | 4.60 | 0.52 |
| Single wall | 139 | 135 / 135 / 135 | 107 / 94 / 92 | 4.59 | 3.53 | 2.94 | 3.96 | 1.02 |
| Multi plain | 115 | 111 / 111 / 111 | 81 / 66 / 45 | 7.36 | 5.36 | 4.29 | 4.68 | 0.39 |
| Multi wall | 139 | 135 / 135 / 135 | 106 / 94 / 89 | 5.10 | 3.60 | 2.82 | 4.16 | 1.34 |

The power law underestimated all four errors. Both wall groups reversed direction.
Four games per layout cannot separate sampling, search variability and changes
in the deeper reference. Full-budget coverage also fell in every group.

At 500k / 250k / 2M, signed / absolute errors in pp and full-frame S minus C bounds:

| Group | Common C | Common S | Full C | Full S | Bounds |
|---|---:|---:|---:|---:|---:|
| Single plain | −1.67 / 4.60 | −0.34 / 4.46 | −4.52 / 7.88 | −3.19 / 7.42 | [−7.09, 6.82] |
| Single wall | −0.95 / 3.96 | −0.75 / 4.24 | −1.49 / 5.70 | −1.16 / 6.04 | [−5.47, 6.04] |
| Multi plain | −1.22 / 4.68 | −1.08 / 5.67 | −2.00 / 7.79 | −2.97 / 10.71 | [−6.00, 7.91] |
| Multi wall | −1.26 / 4.16 | −1.25 / 4.30 | −1.84 / 6.12 | −1.87 / 6.14 | [−5.62, 5.90] |

#### Sensitivity of projections

Each cell shows the original power scenario [minimum, maximum across three
scenarios] in pp for consecutive common MAE versus a 4× reference. Use
E100 × (N / 100000)^s with E100 from the full 111-game series by group.
Use s = log10(E100/E10) from that series, zero, or ln(pilot E500 / pilot E100)
divided by ln(5). The ranges only show sensitivity to assumptions. They carry
no confidence level and actual results may lie outside them.

| Group | 5M | 10M | 50M |
|---|---:|---:|---:|
| Single plain | 1.62 [1.62, 3.69] | 1.41 [1.41, 3.69] | 1.00 [1.00, 3.69] |
| Single wall | 3.14 [3.14, 5.65] | 2.97 [2.97, 5.93] | 2.62 [2.62, 6.66] |
| Multi plain | 3.10 [3.09, 4.30] | 2.93 [2.92, 4.30] | 2.56 [2.55, 4.30] |
| Multi wall | 3.09 [3.09, 6.38] | 2.90 [2.90, 6.79] | 2.49 [2.49, 7.85] |

Keep these as hypothetical scenarios only. The 500k check gives insufficient
support for substituting extrapolations for measured preset agreement.
No 5M, 10M or 50M runs on these games. No change to scoring or release gates.

## Accuracy v1 local verification

Implemented [Accuracy v1](accuracy-check.md#accuracy-v1) for completed v2 replays.
The server replays legal placements with GameEngine, counts available cells under
wall and portal restrictions, rejects post-terminal histories and pins the record
for the lease. Only a verified board ending supplies an exact final value.
A playable successor remains missing. No extra job is issued.

Room saves lack a Swap2 flag. Exclude the first five placements from player totals
when Swap2 remains possible. An explicit ordinary tournament opening or a wall
or portal layout establishes ordinary turns. From stone six both Swap2 paths have
assigned colors. A missing recorded color supplies no mover score. Unattributed
moves with known colors still appear in the move table and graph.

The browser stores versioned readings per account, source and game. It recomputes
scores from unrounded estimates. Legacy graphs without evidence remain unscored.
An external stop invalidates both adjacent changes even when a legacy reached flag
is true. A multi-threaded wall trial returned external stops on moves two and four,
leaving both players at 0/2 and 0.0%–100.0%. The original browser assertion expected
all numeric readings to plot. The check now compares points and gaps to stop reasons.

- Jest passed 4,829 tests across 209 suites. Vitest passed 517 across 30 files.
  Client build, server type check, cache hashes and the private build manifest passed.
- Chromium on disposable databases used synthetic games with build 3dc459855afc,
  single at 1280×850 and multi at 390×850. See [commands](#reproduce-locally).
  Checked Standard wins, skipped wall openings, shared gaps, reload, game isolation,
  all six budget requests, cancellation, failed download and retry, fresh downloads,
  node watchdog, live-play revocation, logout, guest and second-account isolation.
  Fast Time and Fast Nodes ran to completion. Longer presets were interrupted
  intentionally. [Prior full runs](#all-presets-on-the-instrumented-build) predate scoring.
- No production access, physical phone or Tunnel check. No validation cohort,
  model rights clearance, clean release rebuild or publication approval.

## Next session

**#645 remains open.** Resume on `feature/645-accuracy` in this checkout
(HEAD `861ceb91` at handoff). A fresh checkout of HEAD omits the local
implementation, this handoff and the Swap2 proposal.
Run `git status -sb` and `node scripts/track.js 645`, then read the full
[detail](../../docs/todo/F645-rapfi-website.md). Preserve the uncommitted and
untracked work and private inputs. Keep leases off. No deployment, publication,
production testing or live game collection.

### Swap2 records and Accuracy v2

**Owner decision · 2026-12-14.** Count personal Accuracy only after color
assignment. This supersedes “Scoring decision pending” in the
[Swap2 proposal](swap2-opening-record.md). The design review is complete.
Steps 1–4 are implemented locally. See [v2 verification](#accuracy-v2-local-verification).
The [v1 test record](#accuracy-v1-local-verification) covers the earlier build.

| Opening evidence | First placement considered for personal Accuracy |
|---|---|
| Verified ordinary play | 1 |
| Swap2 assigned after 3 | 4 (White) |
| Swap2 assigned after 5 | 6 (White) |
| Pending assignment, including a game ending mid-opening | None |
| Legacy NULL | Keep v1 evidence rules. Start at 1 for independently verified ordinary play, otherwise 6 when Swap2 is possible. |

Numbers are one-based. Ending at assignment gives neither player a score.
Exclude pre-assignment stones from personal sums, denominators and bounds.
Keep the first post-assignment root. Choice actions add no decisions.
Retain [v1](accuracy-check.md#accuracy-v1) rules for legal choices, recorded
colors, endpoints, gaps, bounds and aggregation. Keep Renju excluded.

#### Implementation sequence

1. **Storage.** Read the [write path](swap2-opening-record.md#write-once-at-game-end)
   and [ambiguous histories](#swap2-attribution). Recheck the next migration
   number. Add the six-value nullable `opening_record` to both `games` and
   `tournament_games`. Derive it from surviving GameEngine state after undo.
   Save it in both original inserts, including room replacements. Preserve the
   four-key codec and no-save paths. Never backfill. Plan a rollback build
   that knows the migration and preserves the field. [migrate.js](../../server/db/migrate.js)
   rejects a newer `user_version` at startup.
2. **Replay.** Decode both sources consistently. The suffix gives P1's saved
   seat. P1 placed stones 1–3. P2 placed 4–5 only in the extended opening
   before assignment. Keep provisional seats for pending openings. Withhold
   disputed attribution on inconsistent records. Pin opening evidence and
   effective fallback rules in [engine-access.js](../../server/v2/engine-access.js).
3. **Accuracy v2.** Separate placement ownership from personal eligibility in
   [replay evidence](../../server/v2/accuracy-replay.js), the
   [scorer](../../client-v2/src/accuracy-score.ts) and [UI](../../client-v2/src/accuracy.tsx).
   Show known placers even when excluded. Distinguish pre-assignment exclusions
   from unknown actors and missing estimates. Keep color-based move diagnostics.
   Version new scores as `accuracy-v2`. Preserve v1 results under their original
   version. Bind cached attribution to replay evidence as well as account,
   source and game. Equal move counts do not establish identical histories.
4. **Verification.** Run the [test matrix](swap2-opening-record.md#verification-before-implementation-can-ship)
   with v1 regression and v2 expectations separately. Include changed evidence
   at equal length during a lease and after reload. Test fresh and upgraded
   disposable databases, both save paths, backend and jsdom. Load
   `playwright-e2e-safety` before a real-browser pass. Record results here.

#### Design checks already performed

In-memory GameEngine runs covered both color choices, undo from 3 to pending,
switching to 5 and undo back to the 3-stone choice. Provisional seats held
through all pending lengths. Logging and rating dependencies were stubbed.

Reproducible scorer example with seven multi-choice placements, valid Time
stops, Black estimates 50%, 38%, 58%, 51%, 55%, 50%, 40% and no final successor.
Filtering v1 actor inputs simulated these totals. The current UI would label
excluded placements as unknown, so this simulation only verifies arithmetic.

| Assignment | White assessed/eligible and mean | Black assessed/eligible and mean | Black bounds |
|---|---|---|---|
| After 3 | 2/2, 98.0% | 1/2, 95.0% | 47.5%–97.5% |
| After 5 or ambiguous v1 | 1/1, 100.0% | 0/1, unavailable | 0.0%–100.0% |

### Accuracy v2 local verification

2026-12-14 · #645 remains open. Next work is [independent validation and release](#independent-validation-and-release).
Keep leases disabled. The first five rows of the [ownership table](swap2-opening-record.md#proposed-record)
and pending seats now decode from migration 035. Personal scoring follows the owner decision above.

- Jest passed 4,856 tests across 210 suites. Vitest passed 521 across 30 files.
  Server and client type checks, client build, cache hashes and whitespace checks passed.
  The final focused backend run passed 243 tests across seven suites.
- Disposable SQLite tests covered fresh startup, 34 → 35, old inserts, NULL retention,
  invalid values, room replacement, JSON fallback and binary-only reads. Both game-end
  paths saved seat evidence. Tests included all four choices, pending lengths 0–5,
  resignation, timeout, undo across assignment, per-game tournament seats, guest and
  missing accounts, duplicate names and a rename. Identical moves and IDs in both
  sources yielded different fifth placers. The public responses omit the raw record.
- v1 grouping remains separately tested. Existing v1 caches stay under their original
  keys. They lack a replay fingerprint, so the viewer cannot safely attach them to a
  current replay. New v2 readings require matching account, source, game and replay
  evidence. Equal-length changes to coordinates, opening or the legacy tournament
  fallback invalidate the run. The seven-placement v2 tests reproduce the table above.
- Run `npm --prefix client-v2 run build` then `node tools/accuracy-opening-check.js`.
  Chromium passed at 1280×850 and 390×850 against a disposable loopback server.
  The check verifies the hidden panel with leases off, then supplies a test-only
  session flag and synthetic cached readings. It checks placer, exclusions, totals,
  bounds, panel width and invalidation on reload after changing 3 White to 5 Black.
  No engine jobs, private inputs, live games, production access or deployment.
  Real-engine v2 runs and physical-device checks remain unverified.

**Rollback plan.** Prepare a compatibility build retaining migration 035, both
opening writers (including room replacement), the helper and public field filtering.
Roll back the scoring UI and keep leases off. Verify startup against a disposable
version-35 copy and round-trip a room replacement and a tournament game before use.
Leave the columns and user_version intact. A version-34 binary refuses startup.
No rollback build was deployed.

### Independent validation and release

Review [local verification](#accuracy-v1-local-verification) against the frozen
[formula](accuracy-check.md#accuracy-v1) and [cap rules](p5-protocol.md#search-and-accounting).
Check the [remaining acceptance checks](#remaining-acceptance-checks) before any
new sampling. Independent validation and release approval remain outstanding.
Defer labels, Difficulty-adjusted Accuracy, Probabilistic Accuracy and the full 5M study.

### Research context

**[P5 protocol v1](p5-protocol.md).** Eligibility, endpoints, paired
analysis and research gates are frozen. See the [sequence controls](#whole-game-synthetic-controls--2026-12-14).
The owner authorized local #645 research on these backups and the 19×19 extension. The [December 13 additions](accuracy-dataset.md#december-13-backup)
contain 111 earlier 19×19 games and zero eligible primary games. Both builds completed
the [19×19 development run](#freestyle-19x19) on these additions.
Keep these games out of the independent test and replication periods. No prospective sample
or verified human cohort is available. Check permissions for future inputs. Keep the
development archive separate.

### Deferred · Synthetic ground truth for Probabilistic Accuracy

Plan only. Keep [Accuracy v1](accuracy-check.md#accuracy-v1) as the frozen
baseline. [Probabilistic Accuracy](accuracy-scores.md#5-probabilistic-move-accuracy)
is a research candidate. No probabilistic model has been approved.

1. Start from [the synthetic tactical proofs](../../tools/accuracy-tactics.js).
   Generate reproducible legal 15×15 Freestyle histories with at least two
   legal choices. Keep Standard separate. Cover equivalent wins, missed wins,
   forced defenses, already lost positions and tractable draw endgames.
2. For each decision record rule, board size, ordered history, mover, played
   coordinate, generator seed and family. Evaluate optimal play before and
   after the move **from the same mover's perspective**. With win = 1,
   draw = ½ and loss = 0, R = V(before) − V(after). Win → draw and draw → loss
   give ½, win → loss gives 1, and unchanged outcomes give 0.
3. Store independently replayable certificates or exhaustive endgame evidence.
   Check legality, terminal rules and every required defense. A winning line
   alone cannot prove a draw or exclude a better alternative. Preserve feasible
   R sets for partial proofs and count unresolved cases. Never derive labels
   from the recorded winner, a mate message or deeper Rapfi evaluations.
4. Verify certificates independently, including tests for omitted defenses,
   wrong perspective and illegal continuations. Report exact counts by rule,
   family and R, partial coverage and contradictions before fitting anything.
   Keep related histories, symmetries and generator families together when
   separating development and evaluation data.

Later, pair engine features E with verified labels to estimate p = P(R ≥ ½ | E)
and q = P(R = 1 | E), with 0 ≤ q ≤ p ≤ 1. The candidate score is
100 × (1 − (p + q)/2). Synthetic cases can test the pipeline but cannot
establish calibration on ordinary games. Independent validation remains
pending. Difficulty adjustment also needs verified human data. This first
step needs neither private snapshots nor a 5M run.

### Deferred · 19×19 Fast Nodes

The [500k pilot](#500k-extrapolation-pilot) is complete. The 5M study
remains deferred due to runtime. Do not use the projections for preset
validation or product thresholds. [Accuracy v1](accuracy-check.md#accuracy-v1) uses consecutive estimates for validation.

From the project root, load `playwright-e2e-safety` before Chromium. The spike uses
loopback without the site or leases. Use only the two named snapshots from the
[backup audit](accuracy-dataset.md#december-13-backup), read in memory. Keep only
aggregate results. These commands verify inputs and run synthetic controls only.

```sh
backup_dir=/run/media/ngmint/Data/Backup/gomoku-vps-backups
export ENGINE_FILES_DIR="$HOME/.local/share/gomoku-vn/accuracy-builds"
export ENGINE_BUILD_ID=3dc459855afc
manifest="$PWD/tools/accuracy-build.sha256"
(cd "$ENGINE_FILES_DIR/$ENGINE_BUILD_ID" && sha256sum -c "$manifest")
npx jest server/tests/accuracy-sequence.test.js --runInBand --detectOpenHandles
node tools/accuracy-19.js
```

For the authorized local development comparison use
`node tools/accuracy-19.js "$backup_dir" --nodes 100000`. To restrict the run,
insert `single-plain`, `single-wall`, `multi-plain` or `multi-wall` after the directory.
The default is `10000`. The runner also accepts `5000000` for a future study.
With no directory only the fixed 10k synthetic controls run. Each group prints
its base node budget and elapsed milliseconds alongside the aggregate results.

### Earlier checks

**Already verified.** Both private builds ran all six presets. All six node searches
reached their limits and all six timed searches stopped early. The replay shows Black
win rate with gaps and keeps the last completed result. Of 16 synthetic comparisons,
only four reached every budget, all repeating one decision. Swap2 opening actors
cannot be recovered from saved colors and seats. See the test record and source review above.

Replay the saved controls without a browser or database from the project root.

```sh
trial="$HOME/.local/share/gomoku-vn/check-645-osXQbwjA"
node tools/accuracy-tactics.js "$trial/tactics"
node tools/accuracy-compare.js "$trial/paired"
```

Expect 144 verified tactical comparisons and 16 paired estimates. For new browser
checks, load `playwright-e2e-safety` and follow [Reproduce locally](#reproduce-locally).
Use private build `3dc459855afc`. The original installed build lacks final counters.

### Remaining acceptance checks

1. Check frame metadata, sampling authority, enrollment feasibility and the
   [pre-enrollment gates](p5-protocol.md#analysis-and-gates) before opening independent games.
   No calibrated targeted predictor or joint power study is available. Defer confirmatory
   claims. Require verified human evidence for adjustment.
2. Validate the frozen [Accuracy v1](accuracy-check.md#accuracy-v1) rules for attribution, endpoints,
   missingness and aggregation. Review results and move labels with the owner.
3. Before release, refresh the private archive, verify the clean rebuild and resolve
   model rights, dependency licensing and matching source availability. Require
   explicit release approval. Keep the item open while acceptance checks remain.

### Shutdown handoff · 2026-12-14 · #645

Owner requested test first. Local preview only. No Tunnel, production, publication or persistent flag changes.
Work remains uncommitted on feature/645-accuracy. From project root after reboot run
`bash ~/.local/share/gomoku-vn/preview-645/start.sh` (build client-v2 first if needed).
Register at http://localhost:31648/login?tab=register and open http://localhost:31648/replay/demo645.
Temporary DB, ordinary opening. Stop with `systemctl --user stop gomoku-645-preview`.
Both browser variants passed, Vietnamese Fast sample returned 8 early stops and 1 missing estimate.
107 focused tests passed. Private archive accuracy-3dc459855afc-581981a07390.tar.gz under
~/.local/share/gomoku-vn reproduced all ten hashes. Logs saved in preview-645.
Second packaging run with additional notices was in progress at handoff. Check for
accuracy-3dc459855afc-92c17cdddcd5.tar.gz in the same parent directory. If absent rerun
`source ~/emsdk/emsdk_env.sh && bash tools/prepare-accuracy-source.sh ../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi ../../C++/Project/Personal/PyGomo ../GomokuBoardSite/engine/build.sh`.
See tools/accuracy-source.md for licensing. Need evidence of model redistribution rights,
source scope review and independent validation before public release.

### Preview resumed · 2026-12-14 · #645

The second package is verified. The saved preview-645/pending-review.tar.gz matched
the expected digest. Its platform files and manifest matched this checkout.
A fresh extraction reproduced all ten hashes after retrying with writable
Emscripten cache access. The private copy is now at
`~/.local/share/gomoku-vn/accuracy-3dc459855afc-92c17cdddcd5.tar.gz` (0600).
See `preview-645/rebuild-92c17cdddcd5.log` under the same data directory.
The archive includes Emscripten and thread pool notices.

After restart, Chrome registration and Fast Time passed on the temporary demo645
replay (Accuracy v2, multi, 25 s). Eight searches stopped early and move 1
lacked an estimate. This checks the workflow only. Leave the preview available
for owner testing until stopped with the command above. Release blockers still apply.

### Private model permission · 2026-12-14

The project owner reports that the Rapfi author supplied the pretrained
`Model20260727-V0-FreshValue.bin` privately and accepted the request.
SHA-256 `43df37edecf24ec434b9b966775bf43aba135e1ae3f69bf0a1b5aed169ee4713`.

The proposed request covered CC0 1.0, browser delivery via WebAssembly and
commercial use. The author's exact reply is unavailable here. Retain it privately
and check whether it confirms CC0 or grants narrower permission, including
redistribution in the source archive. The [public weights](https://github.com/dhbloo/rapfi-networks)
alone do not establish terms for this private file. GPL source review,
independent validation and release approval remain pending.

### Release preparation

2026-12-15 · #645 stays local. This section supersedes the prior permission
and validation status. The owner confirmed completion of the private model
permission step. Exact grant wording stays with the owner. Accuracy v2 is
provisionally accepted. Revisit the [protocol](p5-protocol.md#analysis-and-gates)
once sufficient eligible independent data and the sampling plan are available.
No new games were collected or used to claim calibration.

**Source.** See [review, rebuild and release procedure](../../tools/accuracy-source.md).
The following packages are private under `~/.local/share/gomoku-vn`.
Both clean builds reproduced the ten pinned hashes.

| Purpose | Package |
| --- | --- |
| Research and preview | `accuracy-3dc459855afc-e2e4b1e69e59.tar.gz` |
| Candidate | `accuracy-72b5777a56c7-7f69d589e86a.tar.gz` |

The candidate directory `review-72b5777a56c7-GtlF5U3G` contains the source
archive, SHA-256 manifests, GPLv3 text, change notice, dependency notices
and an isolated engines directory. The SPA built from the extracted sources
using the lockfile. The old config contained a commented personal path.
Both new preload files blank that comment. No changes to the model or
eight other artifacts. Use the candidate for fresh review. Leave prior
research pinned to its original ID. Publication requires approval of scope,
terms for the combined browser code and a matching public source download.
Neither the review directory nor its contents have been published.

**Migration and fallback.** Run `node tools/accuracy-rollback-check.js --save`.
This uses disposable file-backed SQLite databases with foreign keys enabled.
The base is 861ceb91. Its original binary refuses v35. The generated patch
`rollback-861ceb91-09d60bc03280.patch` applies to that base only.

1. Back up the database before upgrading and verify the backup. The drill
   seeded a room and a tournament game on v34. A duplicate column on the
   second table forced a failed migration. Both the first ALTER and the
   version change rolled back. A normal upgrade preserved the legacy rows.
2. To roll back code after writes, use a clean 861ceb91 tree with the patch
   applied and its client rebuilt. Disable engine leases. Keep v35 and
   the opening writers. The isolated server returned both replay APIs
   without exposing raw opening records or seat IDs. A room replacement
   and tournament insert survived a return to the new server. Integrity
   and foreign key checks passed. The prior client also built separately.
3. Restoring the pre-migration backup to a separate file worked on v34.
   This path omits subsequent writes. Use it only with reconciliation or
   when no writes occurred. Never lower user_version manually.

No production copy, migration, traffic or credentials were used. The drill
does not measure locking time on the production data volume.

**Regression results, 2026-12-15.** Jest passed 4,856 tests across 210 suites.
Vitest passed 521 tests across 30 files. Server typecheck, client build,
cache verification and git diff checks passed. Playwright used isolated v2
servers and disposable databases, E2E_TURNSTILE=1, E2E_UI=v2 and one worker
per server. Chromium passed 72, Firefox and WebKit each passed 69 with
three configured skips. Counts combine the full runs with targeted reruns
after test-only repairs. WebKit ran in three independent shards.
See [queue counts](../../docs/fix-log/2026-12-15-645-admin-counts.md),
[ticket fixture](../../docs/fix-log/2026-12-15-645-ticket-fixture.md),
[empty lobby](../../docs/fix-log/2026-12-15-645-lobby-snapshot.md) and
[geometry](../../docs/fix-log/2026-12-15-645-browser-geometry.md).

Verified 908 source manifest entries. Compared every staged artifact against
the preview byte-for-byte after blanking only the private path comment.
Both single and multi passed Standard and Wall in headless Chrome. Fast
Standard took 25 and 22 seconds respectively, eight early stops and one
missing estimate each. Wall had one missing estimate on single and two on
multi, including an external stop on multi. Results remain subject to
coverage limits. Default and watchdog runs passed including cancellation,
previous-result retention, retry and account isolation. The synthetic opening
walkthrough passed at 1280 and 390 using port 32665 because the local
preview occupies 31648. No full high-budget study or physical device test.

### Candidate browser checks · 2026-12-15

The [local harness](../../tools/accuracy-source.md#local-browser-verification)
ran the same nine-stone Standard win with two different Swap2 records against
candidate 72b5777a56c7. Chromium used the single-thread Worker at 1280×850
and the multi-thread Worker at 390×850. Both graphs included all nine placements.
The table identified the opening placers and excluded them from personal totals.
Reload restored the graph without downloading the engine again.

| Opening record | Variant | Black assessed/eligible | White assessed/eligible |
| --- | --- | --- | --- |
| swap2_3_white | single | 3/3 | 3/3 |
| swap2_3_white | multi | 3/3 | 3/3 |
| swap2_5_black | single | 2/2 | 2/2 |
| swap2_5_black | multi | 2/2 | 1/2 |

All four runs lacked the first estimate. An external stop at the sixth root
in the last run left placements five and six unscored. Only the sixth counted
toward personal coverage. These synthetic games check attribution and gaps.
They provide no independent calibration evidence.

The short resignation fixture completed all presets with `--complete-all`.
Time columns show milliseconds and node columns show final counts for the
second root. All six timed searches stopped early. All node caps were reached.

| Variant | 5 s | 30 s | 60 s | 5M | 10M | 50M |
|---|---:|---:|---:|---:|---:|---:|
| Single | 4,971 | 27,497 | 59,971 | 5,000,567 | 10,001,105 | 50,000,562 |
| Multi (rerun) | 4,976 | 27,607 | 59,981 | 5,005,886 | 10,002,851 | 50,003,420 |

The initial multi Medium Time attempt still had the High Nodes result saved
when Run returned. The harness did not capture the status then. The full
`--complete-all --variant multi` rerun passed. Cause unresolved. The harness
now includes panel status on selection mismatches. Checks ran concurrently
with other local work, so timing comparisons are inappropriate.

Default and watchdog checks passed including cancellation, retry, logout
during an active search on each variant, guest and second-account isolation,
and [external-stop gaps](../../docs/fix-log/2026-12-15-645-graph-gaps.md).
The private archive checksum and all ten staged artifacts matched. The 171
archived files under client-v2/src, server and public plus the counter script
matched the working tree (171 total). No change to the candidate or live site.

### Private source offer review · 2026-12-15

[Scope, outstanding rights and reproduction](../../tools/accuracy-source.md#candidate-review-and-source-offer--2026-12-15).
The private draft under `~/.local/share/gomoku-vn/offer-72b5777a56c7-E2iHm7RQ/`
pairs the pinned source with the browser license report and additional
credits for vendored code and artwork. The 908 source checks, ten engine
checks and seven offer checks passed. A temporary loopback static server
served the page and all six links anonymously with matching SHA-256.
Engine paths, loose WASM and .env returned 404. No production route,
Tunnel verification, publication or activation. Public release is pending.

### Medium Time investigation · 2026-12-15

Using the [candidate environment](../../tools/accuracy-source.md#local-browser-verification),
run these commands sequentially on the two-stone fixture.

```sh
node tools/accuracy-browser-check.js --variant multi --complete-all
node tools/accuracy-browser-check.js --variant multi --medium-repeat 3
```

All six presets passed. Medium Time on the second root took 29,975 ms.
Three further High Nodes → Medium Time transitions each replaced the
previous saved selection and rendered both graphs. Seven threads were
requested. Engine times were 29,973 / 29,978 / 29,972 ms, with server
durations of 29,987 / 29,992 / 29,987 ms. All reported time and reached=false.
No stop request or job error occurred during these transitions. The earlier
load failure and later revocation in the trace are injected controls.
Trace saved privately in ~/.local/share/gomoku-vn/medium-645-E2iHm7RQ.log.

The panel saves only after every reading matches the replay. Seeing Run
and the old selection is consistent with an interrupted request. The original
failure lacks the status and event trace needed to identify why. A stop
at 30 seconds alone does not imply failure since the server allows 1,500 ms
for the final reply. No timeout or scoring changes. The repeat option logs
job timing, final counters, errors, stop requests and lease termination.
Replay and host tests passed (23), including previous-result retention.
