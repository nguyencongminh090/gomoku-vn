#!/bin/bash
# Daily SQLite backup for gomoku-vn (online .backup, safe under WAL). Keeps 7 newest.
set -euo pipefail
# Repo copy of the live VPS ~/backup-gomoku.sh (F530). Only APP/DB/DEST/KEEP became env overrides.
# Known gap: server/data/club-images is not archived (filed as its own todo).
APP=${APP:-$HOME/gomoku-vn}
DB=${DB:-$APP/server/db/gomoku.db}
DEST=${DEST:-$HOME/backups}
KEEP=${KEEP:-7}
umask 077
mkdir -p "$DEST"; chmod 700 "$DEST"
TS=$(date -u +%Y%m%dT%H%M%SZ)
TMP="$DEST/gomoku-$TS.db.tmp"
sqlite3 "$DB" ".timeout 10000" ".backup '$TMP'"
[ "$(sqlite3 "$TMP" 'PRAGMA integrity_check;')" = "ok" ] || { echo "integrity_check failed" >&2; rm -f "$TMP"; exit 1; }
gzip -f "$TMP"
mv "$TMP.gz" "$DEST/gomoku-$TS.db.gz"
if [ -d "$APP/server/data/avatars" ]; then tar -czf "$DEST/avatars-$TS.tgz" -C "$APP/server/data" avatars; fi
{ ls -1t "$DEST"/gomoku-*.db.gz 2>/dev/null || true; } | tail -n +$((KEEP+1)) | xargs -r rm -f
{ ls -1t "$DEST"/avatars-*.tgz 2>/dev/null || true; } | tail -n +$((KEEP+1)) | xargs -r rm -f
echo "$(date -u +%FT%TZ) ok $DEST/gomoku-$TS.db.gz"
