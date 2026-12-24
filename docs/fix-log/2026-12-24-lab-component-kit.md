# 2026-12-24 17:48 — untracked Lab component kit
## Prompt
Review /lab and fix all findings.
## Root cause
Modal handled Escape only. Switch used the track as its hit area. Glass hid idle labels and required 300px inside a 256px strip. CSS and SVG ran separate long transitions.
The gallery centered unequal cards, hardcoded a permanent invalid email and offered little context for counts, filters and notices.
## Fix
Wrap focus in the top dialog, enlarge the switch target, keep labels visible and use the base duration without interpolating width.
Show plain and glass tabs separately, grid stats, editable email, compact counts and four notice tones in Vietnamese examples.
Reasoning from docs/knowledge/mobile-layout-zen-ui.md and docs/knowledge/ui-ux/flow-tabs.md.
## Verification
Cache hashes OK, server typecheck and client build passed. Jest 5015 passed (worker teardown warning). Vitest 1772 passed, 2 skipped.
Chromium e2e/flow-tabs.spec.ts 6 passed on a temporary DB. Checked 320px layout, switch hit area, stat alignment and keyboard focus.
