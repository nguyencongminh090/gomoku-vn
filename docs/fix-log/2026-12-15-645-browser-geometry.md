# 2026-12-15 00:01 — #645 Measure browser content width, visible navigation and icon pixels consistently
## Prompt
Run regression checks before release.
## Root cause
WebKit reserved an 8px scrollbar gutter and captured at 2x. Firefox placed a link at y=539 inside the transparent SVG margin. Both failures reproduced on the prior client.
## Fix
On feature/645-accuracy, e2e/ui-accessibility.spec.ts checks horizontal overflow against clientWidth, samples CSS pixels and checks focus against the raised icon and painted crest. The contrast threshold remains 3:1.
## Verification
All four accessibility tests passed on each of Chromium, WebKit and Firefox. No styles changed.
