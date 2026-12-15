# Play3CR Accuracy Check · engine notices

Build @BUILD@ · single and multi SIMD128 · 2026-12-14

Rapfi is free software under the GNU General Public License, version 3.
See LICENSE for the complete terms and warranty disclaimer. Retain the
original file headers, including any permission to use a later version.
See rapfi/AUTHORS for contributors and Stockfish acknowledgements.

Play3CR uses the modified MINT-P fork. The fork includes additional board
rules and search changes. On 2026-12-14 Play3CR modified the search engine,
alpha-beta search and Gomocup output to report the first stop reason, final
nodes and elapsed search time. The supplied source already includes these
changes. The same integration added lease-bound loading, ordered replay
analysis and opening attribution in the browser and associated interfaces.
The engine build prepares a brief-mode configuration for both variants.

## Source and reproduction

Extract the matching archive into a writable directory. Activate the
Emscripten SDK, use the versions in versions and run `bash rebuild.sh`.
The script checks output against SHA256SUMS. The archive includes the
Emscripten preloads and CMake flags, libgomo bindings and transport
generator, Rapfi profile, Worker, browser sources and the four server files
used by the client build or its types. The hosted service is not included.
Copy the ten verified output files together into the engine directory
under @BUILD@. Serve the Worker at /js/engine/engine.worker.js.
The normal site supplies the authorized session and job sequence.
The engine rebuild itself needs no account or site credentials.

Use `bash rebuild-client.sh` separately for the browser application.
It installs locked dependencies with npm and uses the archived build stamp.
The browser bundle is outside the ten-file engine manifest.

## Browser client

The Play3CR client, Worker and included server files are licensed under the
GNU General Public License, version 3 or later. LICENSING.md lists the exact
scope. They come without any warranty.

The live site shows a Pexels photograph on its phone home screen. The archive
has neutral images under the same four names. The photograph has no GPL grant,
see public/assets/photos/CREDITS.md. The `?v=` values in the style sheets still
refer to the original files, so the rebuilt asset names differ from the live site.

## Other components

- PyGomo/libgomo (151bf43) uses the MIT license in libgomo/LICENSE.
- The notices directory contains dependency terms, including the LZ4
  binary redistribution notice and Emscripten runtime notices. Retain
  the per-file notices in the third-party trees, including SIMDe and miniz.
- The embedded classical evaluator is Model20260727-V0-FreshValue.bin
  from the Rapfi author (SHA-256
  43df37edecf24ec434b9b966775bf43aba135e1ae3f69bf0a1b5aed169ee4713).
  It is distributed with the author's permission, which the project owner
  confirmed on 2026-12-15 also covers redistribution. No training data is included.
