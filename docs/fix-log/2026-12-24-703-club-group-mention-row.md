# 2026-12-24 15:37 — #703 Club chat: @all / @officers does not mark the message row
## Prompt
"Work through the open TODO items" (#703)
## Root cause
The server puts in `mentioned` the words delivered to the viewer (`ClubService` recipients: `all`+`tatca`,
`officers`, or the viewer's own username). `mentionsMe` in `club-chat.tsx` looked only for the username,
so a group delivery highlighted the word (`Text`) but not the row.
## Fix
`client-v2/src/club-chat.tsx:mentionsMe`: non-empty `mentioned` means me. Own messages and system rows are
still excluded; the text-scan fallback for a missing `mentioned` is unchanged. Branch
`fix/703-club-group-mention-row`. No `?v=` bump (nothing under `shared/`).
## Verification
`club-guards.test.tsx`: `@all`, `@officers`, `@mem` delivered mark the row (the two group cases failed
before the fix); undelivered `@officers`, own message and pin row do not. `club-guards` + `clubs` vitest:
114 passed, 2 expected fail (other items). client-v2 build OK. Not verified: real browser.
