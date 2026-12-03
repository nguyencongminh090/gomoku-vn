#!/bin/bash
# PC side: pull the VPS SQLite/avatar/club-image backups (no --delete: the PC keeps history beyond the VPS's 14).
# Installed as ~/.local/bin/pull-gomoku-backups.sh, run by the systemd user timer gomoku-backup-pull.timer (04:30, 16:30; scripts/systemd/).
# The VPS address is NOT in this public repo: VPS_HOST (e.g. deploy@203.0.113.5) comes from the env
# or from ~/.config/gomoku-vps.env (one line: VPS_HOST=deploy@...). Change that file when the VPS moves.
set -euo pipefail
CONF=${GOMOKU_VPS_CONF:-$HOME/.config/gomoku-vps.env}
# shellcheck disable=SC1090
[ -n "${VPS_HOST:-}" ] || { [ -f "$CONF" ] && . "$CONF"; }
[ -n "${VPS_HOST:-}" ] || { echo "$(date -Is) FAIL VPS_HOST unset (env or $CONF)" >&2; exit 1; }
# Lives on the Data disk (root disk is tight). Refuse to run if it is not mounted, so rsync never fills /.
DATA=${DATA:-/run/media/ngmint/Data}
mountpoint -q "$DATA" || { echo "$(date -Is) FAIL $DATA not mounted" >&2; exit 1; }
DEST=${DEST:-$DATA/Backup/gomoku-vps-backups}
[ -d "$DEST" ] || { echo "$(date -Is) FAIL $DEST missing" >&2; exit 1; }
rsync -a --partial -e "ssh -o BatchMode=yes -o ConnectTimeout=15" "$VPS_HOST:backups/" "$DEST/"
# keep 120 newest of each kind locally (= 60 days at 2/day, #537)
for p in 'gomoku-*.db.gz' 'avatars-*.tgz' 'club-images-*.tgz'; do { ls -1t "$DEST"/$p 2>/dev/null || true; } | tail -n +121 | xargs -r rm -f; done
echo "$(date -Is) ok $(ls "$DEST" | wc -l) files ($VPS_HOST)"
