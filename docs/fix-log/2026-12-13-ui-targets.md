# 2026-12-13 15:31 — untracked Expand mobile Home tap targets
## Prompt
$ui-fix (2026-12-13 F4)
## Root cause
Inline text limited feature and guide hit areas. Header pills sized to content.
## Fix
shared/css/home-hero.css:53 and pages/home.css:50–54 give header and guide links 44px minima and extend links across cards.
See docs/knowledge/ui-ux/vbase-layout-spacing.md.
## Verification
Measured header and guide heights and hit-tested all descriptions. e2e/ui-accessibility.spec.ts
