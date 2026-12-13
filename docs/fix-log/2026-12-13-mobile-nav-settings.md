# 2026-12-13 16:25 — #641 Mobile nav: Me stays lit on Settings, no stuck raised icon
## Prompt
"UI trang settings có lỗi (thanh nav)" — mobile screenshot: Me icon raised, no glass crest. Then "rà soát các lỗi tương tự".
## Root cause
FlowGlass sets inline --lift on tabs but never cleared it; it unmounts when no tab is lit, so the last lit tab stayed raised.
activeTab() (nav.tsx) and server/v2/shell.js ACTIVE had no entry for settings/social/admin, so no tab was lit there.
## Fix
flow-glass.tsx: effect cleanup removes --lift. nav.tsx + shell.js: settings/social/admin → 'me' (account-menu pages).
Left alone: clubs/learn/room/lab/replay stay unlit on mobile (no tab for them). Branch fix/mobile-nav-settings-lift off dev.
## Verification
New shell tests (--lift cleared on tab→non-tab route; settings/social/admin → me); "same nodes" test now snapshots lit tabs before render.
vitest 474, jest server 4701, cache-bust OK. Not verified in a real phone browser.
