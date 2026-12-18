# B651 — VPS clock was 10.8 s behind: NTP (UDP 123) blocked
**Status:** ✅ CLOSED 2026-12-18 (owner decision). Clock fixed and verified green (minhPC, drift -0.32 ms/min). NOT done, left open on purpose: scope steps 4-6 (2 s step threshold, provision.sh, ask provider about UDP 123).
**Area:** VPS (`/usr/local/sbin/sync-time-https.sh`, deploy crontab, sudoers.d), `ops/vps/provision.sh`; reads `server/` clock-sync code only
**From:** nguyenminh /diagnostic.html report 2026-12-18 22:01 (clock verdict red); **Depends:** —

## Problem
Report 41acea97: `clockOffsetMs.p50 = -10787`, drift -18 ms/min (estimate). PC 15:02:51 vs VPS 15:02:40.7, PC NTP-synced.
VPS `timedatectl`: synchronized no; timesyncd `Packet count: 0`. From the VPS, UDP 123 to time.cloudflare.com,
pool.ntp.org, ntp.ubuntu.com, time.google.com all time out (provider blocks it; no provider NTP found), so changing the
NTP source cannot work. HTTPS to www.cloudflare.com works. Effect on room clocks not measured.
## Scope
1. DONE 2026-12-18: `/usr/local/sbin/sync-time-https.sh` (root, 755): reads the HTTPS `Date` header, steps the clock, refuses
   if off by more than 300 s. `/etc/sudoers.d/sync-time-https`: NOPASSWD for deploy, that script only. First run stepped 11 s.
2. DONE 2026-12-18: deploy crontab `*/10 * * * * sudo -n /usr/local/sbin/sync-time-https.sh >/dev/null 2>&1`.
3. DONE 2026-12-18 ~22:30: VPS vs PC offset -0.22 s. Reports after the first step: nguyenminhPC offset -534 ms (yellow), Ngminhmobile -166 ms (green). Cron's own run not seen directly.
   minhPC 23:08 (+07): clock green, offset -342 ms, drift -0.32 ms/min (was -18/-320): the cron is holding the clock.
4. TODO: add the script, sudoers and cron to `ops/vps/provision.sh` so a rebuilt box keeps it.
5. TODO: step only when off by >= 2 s (a manual run stepped 1 s from header truncation; avoid +-1 s jumps every 10 min).
6. Optional: ask the provider to allow UDP 123 or name their NTP server; then use real NTP and drop the cron.
## Don't
- Do not restart the app for this; no sudo password is stored, the user runs sudo.
## Traps
- Header `Date` has 1 s resolution: the clock stays within about 1 s, not NTP-grade.
- The cron discards output, so a failing script leaves no trace: check offset, not the log.
- Stepping the clock moves it by seconds: do it with no live game (first run was done with none checked).
## Why this way
Server time is the room-clock authority (`.claude/rules/diagnostic-page-sync.md`), so fix the source. NTP rejected: UDP 123 blocked.
## Done when
- A fresh /diagnostic.html run shows clock verdict not red and offset p50 within about 1 s; provision.sh updated.
