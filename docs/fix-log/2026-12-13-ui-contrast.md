# 2026-12-13 15:31 — untracked Increase light Home icon contrast
## Prompt
$ui-fix (2026-12-13 F2)
## Root cause
The house silhouette used half opacity over the amber glow.
## Fix
assets/solar-nav.svg:5 and shared/css/flow-tabs.css:183 set light selection opacity to 65%.
See docs/knowledge/ui-ux/vbase-color.md.
## Verification
At 375×812 the audit pixels measured 4.34:1. e2e/ui-accessibility.spec.ts
