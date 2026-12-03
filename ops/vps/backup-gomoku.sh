#!/bin/bash
# 12-hourly SQLite backup for gomoku-vn (online .backup, safe under WAL). Keeps 14 newest = 7 days (#537).
set -euo pipefail
# Repo copy of the live VPS ~/backup-gomoku.sh (F530). Only APP/DB/DEST/KEEP became env overrides.
# #531: also archives server/data/club-images (was missing before).
APP=${APP:-$HOME/gomoku-vn}
DB=${DB:-$APP/server/db/gomoku.db}
DEST=${DEST:-$HOME/backups}
KEEP=${KEEP:-14}
umask 077
mkdir -p "$DEST"; chmod 700 "$DEST"
TS=$(date -u +%Y%m%dT%H%M%SZ)
TMP="$DEST/gomoku-$TS.db.tmp"
sqlite3 "$DB" ".timeout 10000" ".backup '$TMP'"
[ "$(sqlite3 "$TMP" 'PRAGMA integrity_check;')" = "ok" ] || { echo "integrity_check failed" >&2; rm -f "$TMP"; exit 1; }
gzip -f "$TMP"
mv "$TMP.gz" "$DEST/gomoku-$TS.db.gz"
for d in avatars club-images; do
  if [ -d "$APP/server/data/$d" ]; then tar -czf "$DEST/$d-$TS.tgz" -C "$APP/server/data" "$d"; fi
done
for p in 'gomoku-*.db.gz' 'avatars-*.tgz' 'club-images-*.tgz'; do
  { ls -1t "$DEST"/$p 2>/dev/null || true; } | tail -n +$((KEEP+1)) | xargs -r rm -f
done
echo "$(date -u +%FT%TZ) ok $DEST/gomoku-$TS.db.gz"
