# 2026-12-15 00:01 — #645 Keep the local Turnstile fixture working across browser engines
## Prompt
Run regression checks before release.
## Root cause
Firefox blocked the mock script under require-corp. The real endpoint supplied CORP. WebKit sometimes loaded the remote widget during immediate post-login navigation.
## Fix
On feature/645-accuracy, e2e/helpers/fixtures.ts mirrors CORP and preloads the fixture on WebKit. It checks loopback, the fixture site key and the socket_ticket action. No production changes.
## Verification
The existing board-keyboard and room creation flows passed across Chromium, Firefox and WebKit. The real challenge service was outside the test.
