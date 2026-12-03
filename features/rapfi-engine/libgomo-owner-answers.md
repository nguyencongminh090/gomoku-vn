# Answers to libgomo feedback (report libgomo-feedback-gomoku-vn-2026-12-02)

Owner decisions 2026-12-02. Reply to the libgomo session.

1. **Builds.** Default = multi-thread (needs cross-origin isolation). Single-thread = fallback. So `canStop` is true on the default path and must be declared false on the fallback.
2. **Lifecycle.** The app owns it (lease, TTL, respawn, expiry). libgomo only encodes, parses and reports state ("stream desynced", "cannot stop, respawn needed"). Reason: lifecycle is tied to server leases and anti-cheat, which libgomo must not know about.
3. **.wasm size.** No hard limit yet; the Rapfi source can be rebuilt (`Rapfi_V3_PTR/dev/rapfi/Rapfi`, has `emscripten/`) if a change helps. Decide a budget after the size spike (item 1).
4. **YXBLOCK.** Root exclusions (rejected engine moves, retried once) and first-move zones. Walls are NOT YXBLOCK: they are cells with value 3 inside YXBOARD. A coordinate list is enough, no named region type.
5. **Black view.** On each `InfoEvent` (needs side to move on the event), not only on the final aggregate.
6. **C API format.** JSON: one JSON document per event or result, UTF-8 string across the C boundary (JSONL only when streamed or logged). No struct ABI, because events cross `postMessage` anyway.
7. **Rapfi version.** V3 only (needs RECTSTART and RULE 8).
8. **Deadlines.** The server is authoritative (lease deadline + grace + fallback move). The client also enforces a soft deadline with a timer inside the Worker (STOP on multi, terminate on single), so a timer-based deadline without `std::thread` is required.
9. **Options.** Grammar-style, profile-driven parsing and encoding: engine output shapes, commands and option schema are data in the profile, so a new engine version changes data, not the platform. This is the purpose of libgomo.
