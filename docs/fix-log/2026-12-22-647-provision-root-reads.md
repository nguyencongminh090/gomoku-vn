# 2026-12-22 12:00 — #647 provision.sh: root read files from the deploy-owned clone
## Prompt
Commit security review of 828965cf (medium); owner approved the fix.
## Root cause
The app clone belongs to `deploy`, which runs the public app. Root read from it: the direct route when `provision.sh`
was copied alone (installs and runs `ufw-cloudfront-sync`), README step 11 (ran a script cut from it), and step 12
(`install` as root follows a symlink, handing `deploy` any file).
## Fix
- `ops/vps/provision.sh`: files missing beside the script → root clones into its own `mktemp -d`; step 12 reads as `deploy`.
- `ops/vps/README.md` step 11: copy `ops/vps` from the PC to `/root/kit`. Branch `fix/vps-provision-root-reads-647`.
## Verification
- `server/tests/vps-provision-script.test.js`: 2 new cases failed before; `vps-*` 22/22 after.
- Containers: dry run passed; `provision.sh` alone with `ENABLE_DIRECT=1` finished, scripts and crontab installed.
- NOT verified: a real box (`ufw`/cron install is skipped in containers).
