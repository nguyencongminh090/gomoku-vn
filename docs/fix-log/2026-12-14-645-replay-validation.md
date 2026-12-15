# 2026-12-14 11:17 — #645 Reject conflicting replay cells and colors
## Prompt
Review #645 and continue if unfinished.
## Root cause
The eligibility check seeded a set with walls, hiding duplicates and missing both portal endpoints.
Conversion dropped recorded colors before checking whether libgomo could reproduce the turn order.
## Fix
Check explicit colors before conversion. Require unique cells across walls, portal endpoints and moves.
Legacy records without colors retain the existing alternating convention.
## Verification
The overlap regression accepted a duplicate wall before the fix. All 129 focused tests passed afterward,
including both replay sources and a valid mixed layout. Chromium checked both builds on a disposable DB.
