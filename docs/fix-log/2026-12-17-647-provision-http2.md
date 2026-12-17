# 2026-12-17 12:07 — #647 provision.sh left no http2 drop-in for cloudflared; no restore path without the old box
## Prompt
"#647 items 1 and 2 (VPS kit)".
## Root cause
The kit was written and dry-run against a box whose network passed QUIC and an OLD box that answered SSH. The
2026-12-17 box drops QUIC, so `cloudflared service install` timed out and removed its token file, and the only
documented restore (`migrate.sh`) needs SSH to OLD, which had been deleted.
## Fix
`provision.sh` step 7 writes `cloudflared.service.d/protocol.conf` (http2) before any `service install`.
`ops/vps/README.md` gains "Restore without OLD (box gone)".
## Verification
`server/tests/vps-provision-script.test.js` (red without the fix); `npm test` 212 suites / 4906 tests.
Containers: provision twice, drop-in present on both. `dryrun/run.sh` **exits 1** at `migrate.sh` step 5 (503, no
v2 build): older than this change, F647 item 6. A first run also died on a transient `npm ci` ECONNRESET.
Restore section, by hand on those containers: step 2 with the containers' own backups; step 3; step 6 as a stand-in
(rsync + stamp, `push-v2-dist.sh` not run); step 7 (a session survives a new `JWT_SECRET`); step 8 with `sshd -T`,
no reload; step 11 with `CONTAINER=1`: Caddy, Caddyfile, `cf-token.conf` only (ufw sync, cron, systemctl skipped).
Not verified: a real box, steps 1, 5 and 9, tunnel token, CloudFront.
