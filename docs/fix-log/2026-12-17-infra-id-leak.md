# 2026-12-17 11:45 — untracked Origin identifiers committed to the public repo
## Prompt
"IP có bị lộ ở git repo?" → "xóa và cập nhật các biện pháp bảo mật repo".
## Root cause
Design notes recorded real origin values (old VPS IP, origin hostnames, CloudFront ID; a home IP in two older docs).
The grey-cloud origin record with a committed name was repointed to the new VPS, so the name resolved to the new IP.
The pre-commit scan (#529) only knew credential patterns.
## Fix
DNS record deleted. Values replaced by placeholders (git history still holds them). `scripts/secret-scan.js` now blocks
public IPv4, origin hostnames and CloudFront distribution IDs in added lines (only the IP rule skips lockfiles and SVG).
Follow-up (security review): test files are now scanned for infrastructure identifiers too.
## Verification
New tests in `server/tests/secret-scan.test.js` (5 failed before, pass after); `npm test` 4902/4902.
Not covered: history rewrite (not done), `main` still shows the old values.
