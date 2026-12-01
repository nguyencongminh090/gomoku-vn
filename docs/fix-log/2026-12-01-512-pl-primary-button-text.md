# 2026-12-01 — #512 primary button text loses --c-on-brand on .pl pages
## Prompt
"Do #512" (found while building #511 candidates).
## Root cause
platform.css `.pl :where(button, input, textarea, select) { font: inherit; color: inherit }` is (0,1,0)
(`.pl` outside :where counts). ui/widget-system moved button variants (.mbtn--primary, .pbtn--*,
.mtbtn, .ptab, .mseg__opt …) into components.css, loaded BEFORE platform.css → equal specificity,
later file wins → button text = page ink, weight/size = parent. Zen light primary text 1.00:1.
## Fix
platform.css:19 → `:where(.pl) :where(…)` = (0,0,0). Only type selector competing is main.css
`input, button… { font-family: inherit }` (same value). No variant re-assertion needed.
## Verification
- Regression test in client/tests/widget-system-css-regressions.test.js (fails on old selector).
- npm test: 301 suites / 5411 passing; cache-bust OK.
- Chromium, 12 .pl pages × 3 skins × 2 modes, computed color/bg/font of 1656 controls (dev vs pre vs post):
  primary text contrast (pz-submit, ed-next/submit, rv-approve, nw-save, dm-challenge, sc-send)
  al 2.91→4.98, ad 3.93→4.90, zl 1.00→17.04, zd 1.00→15.86, bl 2.46→6.29, bd 4.71→5.65.
  Danger variants keep their own red text. Inputs unchanged.
## Side effect (intended by scope "lose to every component class")
Shell nav buttons now render their authored platform-shell.css styles, masked by the reset on dev too:
`.pnav__item` weight 500, `.pnav__me` 600/line-height 1.2, `.pbell__link` text-xs + ink-2.
