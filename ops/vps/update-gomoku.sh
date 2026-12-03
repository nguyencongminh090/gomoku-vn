#!/bin/bash
# Update gomoku-vn on the VPS: backup -> git pull --ff-only -> npm ci (only if lockfile changed) -> pm2 restart -> health check.
# WARNING: pm2 restart drops all in-memory rooms and games in progress, unless .env has GRACEFUL_DRAIN=1 (F525:
# ongoing games are saved on SIGTERM and restored at boot; waiting rooms still close). Use -y to skip the confirmation.
set -euo pipefail
# Repo copy of the live VPS ~/update-gomoku.sh (F530). Only APP/NAME/URL/BACKUP became env overrides.
APP=${APP:-$HOME/gomoku-vn}
NAME=${NAME:-gomoku}
URL=${URL:-http://localhost:3000/}
BACKUP=${BACKUP:-$HOME/backup-gomoku.sh}
cd "$APP"
exec 9>/tmp/update-gomoku.lock
flock -n 9 || { echo "Another update is running." >&2; exit 1; }
fail() { echo "FAILED: $1 (nothing further was done; app still on $(git rev-parse --short HEAD))" >&2; exit 1; }

if grep -qE '^GRACEFUL_DRAIN=(1|true)' "$APP/.env" 2>/dev/null; then
  echo "!! GRACEFUL_DRAIN on: games in progress resume after the restart; waiting rooms close."
else
  echo "!! Restarting the app DROPS all rooms and games being played right now."
fi
if [ "${1:-}" != "-y" ]; then read -r -p "Continue? [y/N] " a; [ "$a" = y ] || { echo "Cancelled."; exit 0; }; fi

[ -z "$(git status --porcelain --untracked-files=no)" ] || { git status -s; fail "working tree has local changes"; }
OLD=$(git rev-parse HEAD)

echo "== 1/5 backup"; "$BACKUP" || fail "backup"

echo "== 2/5 git pull --ff-only"
git pull --ff-only || fail "git pull (conflict/diverged? resolve by hand)"
NEW=$(git rev-parse HEAD)
if [ "$OLD" = "$NEW" ]; then echo "Already up to date ($(git rev-parse --short HEAD)); nothing to restart."; exit 0; fi
git log --oneline "$OLD..$NEW" | head -20

echo "== 3/5 npm ci (only if package-lock.json changed)"
if ! git diff --quiet "$OLD" "$NEW" -- package-lock.json package.json; then npm ci --omit=dev || fail "npm ci (code already pulled to $NEW; rollback: git reset --hard $OLD && npm ci --omit=dev)"; else echo "lockfile unchanged, skipped"; fi

echo "== 4/5 pm2 restart"
pm2 restart "$NAME" --update-env >/dev/null || fail "pm2 restart"

echo "== 5/5 health check"
ok=0
for i in $(seq 1 20); do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$URL" || true)
  [ "$code" = 200 ] && { ok=1; break; }; sleep 1
done
echo "--- last log lines"; pm2 logs "$NAME" --lines 15 --nostream 2>&1 | tail -25
[ "$ok" = 1 ] || { echo "HEALTH CHECK FAILED (GET / = $code). Rollback: cd $APP && git reset --hard $OLD && npm ci --omit=dev && pm2 restart $NAME" >&2; exit 1; }
echo "OK: $(git rev-parse --short "$OLD") -> $(git rev-parse --short "$NEW"), GET / = 200"
