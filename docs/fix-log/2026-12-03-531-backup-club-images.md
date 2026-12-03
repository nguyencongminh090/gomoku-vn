# 2026-12-03 14:03 — #531 Daily VPS backup omits server/data/club-images
## Prompt
"Do #531"
## Root cause
`ops/vps/backup-gomoku.sh` (copy of live `~/backup-gomoku.sh`) tarred only `server/data/avatars`; club-images was added later and never joined the backup list. PC pull retention glob only knew `avatars-*.tgz`.
## Fix
- `backup-gomoku.sh`: loop over `avatars club-images` → `<dir>-<TS>.tgz` each; KEEP retention loop covers `club-images-*.tgz`. DB part untouched. Separate archive (not renamed) so existing restore steps for `avatars-*.tgz` still work.
- `pull-gomoku-backups.sh`: 60-newest retention also for `club-images-*.tgz`. `ops/vps/README.md` gap note updated.
- Branch `fix/531-backup-club-images` off `dev` (scripts exist only on dev).
## Verification
- New `server/tests/vps-backup-script.test.js` runs the real script against a temp APP/DEST: both archives list their file; KEEP retention trims club-images. Failed before the fix, passes after.
- NOT yet verified: install on the VPS + listing the newest prod archive; PC `~/.local/bin` copy not reinstalled.
