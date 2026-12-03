# Prompt: feedback request to libgomo (PyGomo)

Sent by the user to the libgomo agent; its reply comes back here. Target model: Claude. Written 2026-12-02.

```
You are the maintainer of libgomo (the PyGomo repository), a C++23 library that connects applications to Gomoku engines through EnginePort, protocol adapters (Gomocup/Piskvork, GTP, KataGomo gom mode), an engine profile, and typed search events.

<context>
A real application wants to reuse libgomo instead of keeping its own hand-written engine layer. The application is gomoku-vn, an online Gomoku/Caro site with a Node.js/Express server and a vanilla ES-module browser client.

What the application does today:
- It runs the Rapfi engine as WebAssembly inside a browser Web Worker, on the player's own device. The server does not run the engine. The server grants a short-lived lease, then validates every engine move against its own game rules, because the client cannot be trusted.
- The site's own code (not a library) builds the engine commands: START, RECTSTART, RULE (including RULE 8 for Caro), BOARD blocks, INFO settings (STRENGTH, STYLE, MAX_NODE, THREAD_NUM, SHOW_DETAIL), and YXBLOCK for walls, portals, torus boards and first-move zones. The same code parses the engine output (multi-PV analysis lines, evaluation, win rate, mate scores) and normalizes the evaluation to Black's point of view.
- Engine purposes: AI opponent with difficulty levels, multi-PV analysis, move verification, and hints. Each purpose needs a different configuration and a different deadline.

Facts about the Rapfi WebAssembly build that the library must cope with:
- The module exposes a sendCommand function that runs exactly one command per call. A YXBOARD ... DONE block that is split across calls makes the engine exit, so a board block must be sent as one unit.
- The single-thread build cannot hear YXSTOP, so stopping a search means terminating and respawning the worker. The multi-thread build can stop, but it needs a cross-origin isolated page (SharedArrayBuffer).
- The newest build is multi-thread only (rapfi-multi-simd128.wasm and a relaxed-SIMD variant). The model and config.toml are embedded in its .data file. The Rapfi config sets message_mode to ucilike.
- The engine reports an error as the line "ERROR Unknown command: <n>" when the command stream gets out of sync.

Idea under evaluation: compile libgomo to WebAssembly with a thin C API and run it in the same Web Worker as the engine, with a small JavaScript Transport between the two modules. libgomo would then own command encoding and output parsing, and the server would only grant leases and validate moves.

Gaps the application owner already suspects, based on your own planning documents:
- features/language-bindings: a stable C API, a WASM build, a Web Worker Transport (planning only).
- features/single-thread-event-model: the host pushes lines into the adapter, with no reader thread (planning only).
- features/engine-capabilities-options: declared capabilities such as "cannot stop mid-search", rectangular boards, multi-PV, and a typed option schema.
</context>

<task>
Give feedback, not code. Do not change any file. Read your own repository first (README, docs, features/*, docs/todo, the engine profile and adapters, the public headers) so that every answer reflects what libgomo actually does today, not what the text above assumes.

Then tell the application owner which features libgomo needs, or needs to change, so that an application like the one described can use it for real. Cover at least these needs, and add any others you think a real application would hit:

1. Running in a browser: a C API, an Emscripten/WASM build, how the library is driven without threads, how events reach JavaScript, and the expected .wasm size. Say whether a size spike is worth doing first.
2. Rules beyond plain gomoku: Caro (RULE 8), rectangular boards, walls, portals, torus boards, first-move zones, and engine-specific INFO settings. Say whether the engine profile can express them today, or what would be missing.
3. Engine quirks: one command per call, multi-line blocks that must stay whole, no stop on some builds, a desynchronized command stream. Say how the adapter and profile should model them.
4. Search results: multi-PV with several lines per iteration, evaluation, win rate, mate scores, depth, nodes, and a side-to-move versus Black-view perspective. Say what the typed events carry today and what they lack.
5. Search control: per-search configuration (difficulty, strength, node limit), deadlines, stop and cancel, and what happens when the engine is slow or sends an illegal move.
6. Trust and testing: how an application can validate engine output it does not trust, and what the library offers for scripted or fake engines in tests.
7. Anything in the current public API that makes adoption by a JavaScript or Node.js application awkward.
</task>

<output_format>
Answer in plain prose with one section per need above, in this order. In each section state the current status as one of: already supported, partly supported, missing, or needs a design decision. Name the files, headers, or features you based it on. Be honest about anything you could not verify.

End with a table of the missing items: item, proposed size (S, M, or L), the existing feature or todo it belongs to, and a suggested order of work with a one-line reason for the order. Then list the open questions only the application owner can answer.
</output_format>
```
