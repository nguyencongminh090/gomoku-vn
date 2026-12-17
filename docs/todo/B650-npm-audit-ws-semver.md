# B650 — npm audit: ws (high) in client-v2, semver (moderate) in the server
**Status:** ✅ FIXED 2026-12-17 — see `docs/fix-log/2026-12-17-b650-npm-audit-ws-semver.md`
**Area:** `package-lock.json`, `client-v2/package-lock.json`
**From:** first run of the weekly audit workflow (#648)   **Depends:** —

## Problem
GHSA-37g9-w4hg-h9qr (ws <= 8.22.2) and GHSA-rfgr-cjwv-66j6 (semver <= 7.8.5) made the audit red.
