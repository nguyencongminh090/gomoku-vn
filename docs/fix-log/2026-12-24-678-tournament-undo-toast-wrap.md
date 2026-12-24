# 2026-12-24 11:54 — #678 Tournament undo toast button label wraps
## Prompt
"Do #678"
## Root cause
`.v2-tourn-toast button` was a shrinkable flex item that also inherits `word-break: break-word` from the toast
(shared/css/main.css), so long toast text squeezed it until even "Undo" split mid-word. Lost in the v2 port (v1 #557).
## Fix
client-v2/src/pages/tournament.css: `flex: none; white-space: nowrap` on the button. No `?v=` (outside rule 4 paths).
Branch fix/678-680-tournament-undo-toast (off dev).
## Verification
tests/css-page-guards.test.ts: `test.fails` -> `test`, 50/50 pass. Headless Chrome, static page with the real CSS,
360 px, long name: "Hoàn tác"/"Undo" 2 lines before (45/32 px), 1 after (71/48 px). NOT verified on the live page.
Separate bug left open: #680 (button shows the raw key).
