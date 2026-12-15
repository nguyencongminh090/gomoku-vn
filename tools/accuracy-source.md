# Accuracy Check private build review · 2026-12-14

Keep the archive private. The site flag stays off. No source or binaries have been published by this task.

## Reproduction

From the project root, load the Emscripten environment and run

```sh
source ~/emsdk/emsdk_env.sh
bash tools/prepare-accuracy-source.sh ../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi \
  ../../C++/Project/Personal/PyGomo ../GomokuBoardSite/engine/build.sh --candidate
```

Use the original MINT-P fork. The generator patches a private copy with
[the counter changes](accuracy-counters.py). Archive recipients already have
those changes. PyGomo is pinned to 151bf43. Build IDs are the first twelve
hex digits of the manifest SHA-256.

| Build | Manifest | Use |
| --- | --- | --- |
| 3dc459855afc | [Original](accuracy-build.sha256) | Historical research and preview. Omit the fourth argument. Contains a private path in a configuration comment. |
| 72b5777a56c7 | [Candidate](accuracy-release.sha256) | Blank the commented path, keeping offsets fixed. Both .data files change. The JS, WASM, transport, profile and model must remain identical. |

Each archive under `$XDG_DATA_HOME/gomoku-vn` (default `~/.local/share/gomoku-vn`)
contains the exact source inputs, GPL text, dated change notice, third-party
notices, compiler versions and build scripts. From a fresh extraction run
`sha256sum --quiet -c SOURCE.sha256`, then `bash rebuild.sh` with the SDK active.
This checks all ten outputs against SHA256SUMS. Separately run
`bash rebuild-client.sh` to install the locked npm dependencies, build the SPA
and generate browser dependency notices. The candidate preparation performs
both builds and stages the artifacts in a private review directory.
The engine build overwrites only the extracted Networks and build outputs.

Rapfi includes Copying.txt (GPLv3), AUTHORS, its modified engine sources and bundled dependencies.
PyGomo includes its MIT license and copyright notice. The platform changes on 2026-12-14 add
lease-scoped downloads and ordered replay jobs. On the same date the private Rapfi fork added
first-stop tracking and a final MESSAGE GVN_FINAL line with exact nodes, search milliseconds and
the reason before each coordinate. The Worker reads that line directly and uses libgomo for the move. The Worker uses the classic transport and rapfi-v3.ext.
Both builds use the same Model20260727-V0-FreshValue.bin and brief-mode configuration.

## Model permission

The privately supplied Model20260727-V0-FreshValue.bin has SHA-256
`43df37edecf24ec434b9b966775bf43aba135e1ae3f69bf0a1b5aed169ee4713`.
The owner confirmed completion of the permission and evidence step on
2026-12-14. The author’s reply is held separately. Do not infer its wording
from the [public repository](https://github.com/dhbloo/rapfi-networks).
Keep private correspondence out of the source archive. Include any required
grant wording or attribution with the release. No training dataset is shipped.

## Dependency inventory

The following inventory describes the archived inputs. Some dependencies are test or CLI tools.

| Component | Evidence to retain |
| --- | --- |
| Rapfi | `rapfi/Copying.txt`, AUTHORS and source headers. The main entry point states GPLv3 or later. |
| PyGomo, doctest, FTXUI | MIT notices in `libgomo/LICENSE` and `libgomo/third_party/`. |
| cpptoml, cxxopts, flat.hpp, libnpy | MIT notices under `rapfi/Rapfi/external/`. |
| LZ4 | BSD-2-Clause. Include the copyright, conditions and disclaimer with binaries too. |
| zip and miniz | Keep both zip's UNLICENSE and the separate notices in `zip/src/miniz.h`. |
| SIMDe | Preserve per-file notices, including MIT and CC0-1.0. |
| [BS thread pool](https://github.com/bshoshany/thread-pool) 4.1.0 | The header identifies Barak Shoshany, 2024, MIT. Include the full MIT terms with that attribution. |

## Source scope and release procedure

Rapfi links its compiled dependencies and loads the classical evaluator.
The Worker loads the Rapfi and libgomo glue scripts in one JavaScript
environment. It passes commands, events, counters and the profile between
them. The host and Worker exchange engine-specific requests and buffers.
For [GPLv3 §§1, 4–6, 10](https://gcc.gnu.org/onlinedocs/libstdc%2B%2B/manual/appendix_gpl.html),
cover that integration conservatively. The private review package includes
the entire browser source tree, Worker, engine inputs, Vite configuration,
dependency lock, shell keys and the few server files listed in [LICENSING.md](../LICENSING.md).
The deployed server, authentication infrastructure and database do not
participate in compiling those binaries. The archive cannot
run a standalone server.

- Review the proposed publication boundary with the owner. In particular,
  approve the rights and GPL-compatible terms for the integrated client,
  artwork and pre-existing fork changes before releasing the review package.
  The engine LICENSE does not itself relicense unrelated works.
- With approval, provide a stable versioned download of source.tar.gz,
  source.sha256, LICENSE, NOTICE.md and notices alongside the corresponding
  download instructions, at no extra charge. Keep source available after
  a lease ends. Preserve browser and binary dependency notices. Use separate
  access rules for the engine service and the recipient's rights to copies.
- Verify anonymous access and hashes from origin and Tunnel for the matching
  version when publication is authorized. Never expose the review directory
  wholesale. Its engines directory belongs behind the authorized file route.
  No public route, deployment or production flag change is part of preparation.

## Local browser verification

Express rejects asset paths with hidden directories, including the default
`.local` archive parent. Copy only the staged engine directory to a private
scratch folder. Run from the application root after building client-v2.

```sh
set -eu
stage="$HOME/.local/share/gomoku-vn/review-72b5777a56c7-W5xk7QtE"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
cp -R "$stage/engines" "$scratch/"
export ENGINE_FILES_DIR="$scratch/engines" ENGINE_BUILD_ID=72b5777a56c7
(cd "$ENGINE_FILES_DIR/$ENGINE_BUILD_ID" && sha256sum -c "$stage/SHA256SUMS")
node tools/accuracy-browser-check.js --standard
node tools/accuracy-browser-check.js --wall
node tools/accuracy-browser-check.js --swap2 3
node tools/accuracy-browser-check.js --swap2 5
node tools/accuracy-browser-check.js --watchdog
node tools/accuracy-browser-check.js
```

The harness uses temporary databases and loopback ports 31645–31647.
Run these commands sequentially. The Swap2 runs use the same nine placements
with different opening records. The watchdog run logs out during a single-thread
search and the default run logs out during a multi-thread search. Add
`--complete-all` to the default run to finish every preset on the short replay.
Use `--variant single` or `--variant multi` to repeat just one Worker variant.
The synthetic opening walkthrough uses 31648 by default, also the preview
port. Run that walkthrough on a separate port if the preview is active.

## Candidate review and source offer · 2026-12-15

**Package `dcb888e6851d` approved by the owner and published 2026-12-15 with 7d32bcd9.** All seven
checksums matched through the Tunnel, anonymously, with leases off. The link beside the Accuracy download is
`/source/accuracy/72b5777a56c7/dcb888e6851d/`. The second identifier pins
the source archive, since browser changes can leave the WASM hashes unchanged.
Generate the offer outside the web root from the reviewed package with

```sh
bash tools/stage-accuracy-offer.sh "$HOME/.local/share/gomoku-vn/review-72b5777a56c7-W5xk7QtE"
```

Only the printed leaf directory contains the proposed download files.
Verify with `sha256sum -c checksums.txt` there. Never mount the parent review
tree. The page links the archive, its checksum, engine hashes, GPL text,
change notice and a notices archive. The latter includes the browser report
generated after the original archive was sealed, plus [extra credits](accuracy-client-notices.md).
The generator pins both the archive and browser report, checks the internal
manifest, compares archived integration files to the checkout and checks both
staged engines. It does not establish that a later SPA build matches this source.

### Scope decision · approved 2026-12-15

The owner approved GPL-3.0-or-later for the client and the server files its build
or types use. [LICENSING.md](../LICENSING.md) is the authoritative scope. This
supersedes the open questions in the review notes below. Local changes made:

- The archive drops handlers, leases, access policy, purposes and transports. A clean
  client build from the trimmed set passed.
- The chat classifier weights are gone. Its stage was already disabled, so masking is unchanged
  (82 tests, 21,476 inputs compared). `tools/profanity-training/` is now unused.
- `accuracy-placeholders.js` replaces the Pexels photo in the archive. The stage script
  refuses an archive that contains the original.
- The Accuracy panel shows copyright, no warranty, the license and a source link to
  `/source/accuracy/`. `server/routes/accuracy-source.js` redirects that to the newest entry of its
  `OFFERS` list, anonymously and regardless of the lease flag. It answers 404 until the files are installed:
  copy the offer's `source/accuracy/` contents to `server/source-files/accuracy/` (not in git) or set
  `ACCURACY_SOURCE_DIR`. Do this before enabling leases. After publication, a new package is appended to
  `OFFERS` and older published ones stay. A test ties the last entry to the pin in `stage-accuracy-offer.sh`.
- Tranni22 (another person, 6 commits) has no surviving line in the licensed paths.
  Compared their added lines of 20+ characters, whitespace removed, with the working tree.
  Three matches remain, all in unlicensed server files.
- The owner asked the Rapfi author about distributing the model and the author agreed. No license
  such as CC0 was named, so the notices state permission only.
- The owner wrote the older MINT-P fork changes.
  The file is absent from the 35 commits of `rapfi-networks` on its default branch.
- `dhbloo/rapfi` now redirects to `dotb1ue/rapfi`, GPL-3.0, "version 3 or later" in headers.

Current package, built 2026-12-15 from 531b30fe, under `~/.local/share/gomoku-vn`:
`accuracy-72b5777a56c7-dcb888e6851d.tar.gz`, review directory `review-72b5777a56c7-W5xk7QtE`,
approved offer `offer-72b5777a56c7-2dNlHV4C` (draft label removed, replaces `tnB7x1Cb` and `oQCKTZ8S`). The clean rebuild matched the ten engine hashes and
all seven offer checksums passed. Chromium passed Standard, Swap2 (5), watchdog and default
runs with this engine. Earlier packages and offers have the old scope. Never publish them.
Any later change to the archived files needs a new package and pin.
vn2telex attribution settled 2026-12-15. All four npm releases declare ISC in package.json. Neither they nor the
upstream history contain a license file or copyright line. The 67 copied entries match 1.0.1 exactly. The
[notice](accuracy-client-notices.md) states this and carries the ISC terms. The sealed archive keeps its shorter
version with the same terms, and the offer's `notices.tar.gz` has the new one. No new package is needed.

### Review notes before the decision

Apply [GPLv3 §§1, 4–6 and 10](https://gcc.gnu.org/onlinedocs/libstdc%2B%2B/manual/appendix_gpl.html)
conservatively. The Worker imports both glue scripts and controls searches
through libgomo. The host transfers engine buffers, drives jobs and receives
engine-specific results. Treat these pieces and the browser application as
a combined work for this offer. Seek permission to distribute project-owned
code under GPLv3, preserving upstream later-version options and separate
component notices. This review does not determine the legal boundary conclusively.

- Rapfi main permits GPLv3 or later. The extracted LICENSE matches Copying.txt.
  AUTHORS, including the Stockfish acknowledgement, and dated changes are present.
  Confirm authority for pre-existing MINT-P changes and the client before signing.
- The source includes build scripts, profile, both engine inputs, the client,
  Worker and selected server interfaces. Review disclosure of those server files
  explicitly. Hosted accounts, database and production configuration stay private.
  The archive rebuilds the browser and engine. Running site workflows still needs
  the hosted service. Check any required interface or run scripts before release.
- The eight Vite entries report MIT. Retain the full notices including libgomo,
  Emscripten and its runtime, LZ4, thread pool, zip/miniz and SIMDe source headers.
  The dynamic QR and profanity modules require a manual check beyond npm.
  vn2telex metadata identifies ISC and the author without a license file in the
  upstream root. Attribution since verified, see the scope decision above.
- [Solar](../docs/knowledge/ui-ux/flow-tabs.md) retains attribution and modification
  details. The [four illustrations](../features/home-redesign-v2/planning.md)
  have documented project provenance. The [phone photo](../docs/todo/F418-home-hero-photo-phone.md)
  has [Pexels restrictions on standalone distribution](https://help.pexels.com/hc/en-us/articles/900005880463-What-are-the-Terms-and-Conditions).
  Confirm separate asset treatment in this source offer or replace it in both
  source and shipped client. Do not promise GPL rights to the photograph.
- The separate chat classifier ships as generated weights. Its training script
  identifies disputed offline inputs. Review preferred editable form and rights
  if covering that module. Keep the offline datasets out of this package.
- Model permission is recorded as completed. Confirm the public notice for
  redistribution of the embedded .bin against the owner's grant. No private
  correspondence belongs in the offer.

### Publication checklist

1. Record the owner's scope and license decision. Resolve the items above,
   add approved terms to the archive and visible notices, and remove the draft
   label only for the signed-off package. Rebuild, repin and repeat verification
   after changes. Record the final source hash and matching deployed SPA revision.
2. Obtain publication approval for that exact package. Link the offer beside
   the engine download and provide visible license, warranty and copying details
   in the client. Verify anonymous access through origin and Tunnel including
   after lease expiry. Compare every link and hash, and retain older offers.
3. Keep activation separate. This script installs no files on the site and changes no flag.
