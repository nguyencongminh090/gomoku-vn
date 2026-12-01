# 2026-12-02 — #519 C: sentence case for table headers and stat labels
## Prompt
"Chỉ sử dụng in hoa để nhấn mạnh nội dung, ngoài ra, không sử dụng in hoa" + "1. yes for English as well", "add test"
## Root cause
16 CSS rules (`th`, `dt`, bracket/podium labels, admin h3 — group T) uppercased column/stat labels with wide tracking.
## Fix
Removed `text-transform: uppercase` + matching `letter-spacing`. Guard test `no-uppercase-text.test.js` now has no
PENDING list: uppercase only on 6 allowlisted selectors (codes, VS, CP, VI/EN, ::first-letter); rankings.js name guard.
Same rule for English (no `:lang` split). cache-bust --write.
## Verification
Full npm test green (5443). NOT verified in a real browser: before/after screenshots across 6 themes still to do.
