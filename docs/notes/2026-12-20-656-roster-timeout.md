# 2026-12-20 — Fix mobile roster recovery after search timeout next session
**Related:** #656 · dev merge e7a494f2 · client-v2/src/shared/js/rooms-h.js · client-v2/tests/home.test.tsx
User requests direct implementation next session. Read the full U656 detail. Keep B and the three prior review fixes.
Reproduced in isolated Chromium with mocked replies. Start with 51 online, open the sheet, search “Zed” successfully (zero matches).
Clear search, let the unfiltered first page time out, close and reopen without a presence change. Header says 51, list says “Không có ai online”, zero retries.
onSearch changes roster.q but roster.seen still matches peopleVer after failure. openSheet skips loadRoster(0).
Add a failing test first. Track validity for the current query and presence version. Only matching successful first pages should mark results fresh.
Expect one unfiltered offset-0 retry on reopen, then actual users. Preserve paging, search, preview isolation and pending request deduplication.
Recheck home tests (43 passed before fix), isolated browser repro and cache-bust --write + verify. Add fix-log per AGENTS.md.
