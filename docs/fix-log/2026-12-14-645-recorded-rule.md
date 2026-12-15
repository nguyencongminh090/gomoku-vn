# 2026-12-14 12:36 — #645 Require a recorded winning rule for Accuracy Check
## Prompt
Review #645 (done/not yet). Continue if not done yet.
## Root cause
Migration 029 leaves older winning rules null. JobFactory defaults missing rules to Freestyle.
Replay offered Accuracy even when no supported rule was known.
## Fix
On feature/645-accuracy, require an explicit supported rule in Accuracy authorization and replay.
Preserve replay viewing and internal analysis. No changes to engine files or default access.
## Verification
The server granted a null-rule fixture before the fix. Four UI cases also failed before the fix.
Added regular and tournament checks and jsdom coverage of rule visibility, presets and graph gaps.
Chromium passed on both builds using synthetic Freestyle moves. No production testing.
