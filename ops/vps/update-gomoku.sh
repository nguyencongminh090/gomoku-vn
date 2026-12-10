#!/bin/bash
# Update gomoku-vn on the VPS: backup -> fast-forward to the fetched upstream -> npm ci (only if lockfile changed)
# -> v2 build swap -> pm2 restart -> health check.
# WARNING: pm2 restart drops all in-memory rooms and games in progress, unless .env has GRACEFUL_DRAIN=1 (F525:
# ongoing games are saved on SIGTERM and restored at boot; waiting rooms still close). Use -y to skip the confirmation.
#
# v2 SPA (#599): the VPS never builds it. The PC uploads client-v2/dist.incoming (ops/vps/push-v2-dist.sh) stamped
# with the commit it was built from. When dist.incoming exists or .env has V2_ROOT=true, the stamp must equal the
# commit being deployed, checked BEFORE anything changes; a mismatch stops the update with the app untouched.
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

V2=client-v2
IN=$V2/dist.incoming
stamp() { tr -d '[:space:]' 2>/dev/null < "$1/BUILD_COMMIT" || true; }
v2_root_on() { grep -qE '^V2_ROOT=true' "$APP/.env" 2>/dev/null; }

if grep -qE '^GRACEFUL_DRAIN=(1|true)' "$APP/.env" 2>/dev/null; then
  echo "!! GRACEFUL_DRAIN on: games in progress resume after the restart; waiting rooms close."
else
  echo "!! Restarting the app DROPS all rooms and games being played right now."
fi
if [ "${1:-}" != "-y" ]; then read -r -p "Continue? [y/N] " a; [ "$a" = y ] || { echo "Cancelled."; exit 0; }; fi

[ -z "$(git status --porcelain --untracked-files=no)" ] || { git status -s; fail "working tree has local changes"; }
OLD=$(git rev-parse HEAD)

echo "== 1/6 fetch + v2 build check"
git fetch --quiet || fail "git fetch"
TARGET=$(git rev-parse '@{u}')
if [ -d "$IN" ]; then
  S=$(stamp "$IN")
  [ "$S" = "$TARGET" ] || fail "v2 build in $IN is ${S:-unstamped/partial}, deploying $TARGET: rerun ops/vps/push-v2-dist.sh on the PC at that commit"
  echo "v2 build $TARGET ready in $IN"
elif v2_root_on; then
  S=$(stamp "$V2/dist")
  [ "$S" = "$TARGET" ] || fail "V2_ROOT is on, live v2 build is ${S:-missing}, deploying $TARGET and no $IN: run ops/vps/push-v2-dist.sh on the PC first"
  echo "v2 build already $TARGET"
else
  echo "v2 not served at / (V2_ROOT off) and no new build: skipped"
fi

# Old dist -> dist.prev, dist.incoming -> dist. Chunks of replaced builds are carried over for 7 days, so tabs opened
# before the swap still lazy-load their pages (Vite file names never collide). The 7 days count from the swap that
# retired a chunk, not from its build (rsync keeps build mtimes): every chunk of the live build is carried with its
# mtime set to now; a chunk carried earlier keeps that mtime and drops out after 7 days. OWN_ASSETS (dist root, not
# served) lists a build's own chunks; a live build without it counts all its chunks as its own.
OWN=OWN_ASSETS
swap_v2() {
  [ -d "$IN" ] || return 0
  if [ -d "$IN/assets" ]; then (cd "$IN/assets" && find . -type f) > "$IN/$OWN"; else : > "$IN/$OWN"; fi
  if [ -d "$V2/dist/assets" ]; then
    (cd "$V2/dist/assets" && find . -type f) | while IFS= read -r f; do
      [ -e "$IN/assets/$f" ] && continue
      if [ ! -f "$V2/dist/$OWN" ] || grep -qxF "$f" "$V2/dist/$OWN"; then retired_now=1
      elif [ -n "$(find "$V2/dist/assets/$f" -mtime -7)" ]; then retired_now=0
      else continue; fi
      mkdir -p "$(dirname "$IN/assets/$f")"
      cp -p "$V2/dist/assets/$f" "$IN/assets/$f"
      if [ "$retired_now" = 1 ]; then touch "$IN/assets/$f"; fi
    done
  fi
  rm -rf "$V2/dist.prev"
  if [ -d "$V2/dist" ]; then mv "$V2/dist" "$V2/dist.prev"; fi
  mv "$IN" "$V2/dist"
  echo "v2 build swapped in: $(stamp "$V2/dist")$([ -d "$V2/dist.prev" ] && echo " (previous: $(stamp "$V2/dist.prev"), in $V2/dist.prev)")"
}
ROLLBACK_V2=""
# First v2 deploy: no previous build to put back; without a dist the root pages step aside and v1 serves `/`.
if [ -d "$IN" ] && [ -d "$V2/dist" ]; then ROLLBACK_V2=" && rm -rf $V2/dist && mv $V2/dist.prev $V2/dist"
elif [ -d "$IN" ]; then ROLLBACK_V2=" && rm -rf $V2/dist"; fi

echo "== 2/6 backup"; "$BACKUP" || fail "backup"

echo "== 3/6 fast-forward to $TARGET"
git merge --ff-only --quiet "$TARGET" || fail "fast-forward to $TARGET (diverged? resolve by hand)"
NEW=$(git rev-parse HEAD)
if [ "$OLD" = "$NEW" ]; then
  if [ -d "$IN" ]; then swap_v2; echo "Code already up to date ($(git rev-parse --short HEAD)); v2 build swapped, no restart needed (the server re-reads it)."; exit 0; fi
  echo "Already up to date ($(git rev-parse --short HEAD)); nothing to restart."; exit 0
fi
# -20 in git, not `| head -20`: under pipefail git's SIGPIPE (141) ended the deploy here, code pulled, no restart.
git --no-pager log --oneline -20 "$OLD..$NEW"

echo "== 4/6 npm ci (only if package-lock.json changed)"
if ! git diff --quiet "$OLD" "$NEW" -- package-lock.json package.json; then npm ci --omit=dev || fail "npm ci (code already pulled to $NEW; rollback: git reset --hard $OLD && npm ci --omit=dev)"; else echo "lockfile unchanged, skipped"; fi

echo "== 5/6 v2 swap + pm2 restart"
swap_v2
pm2 restart "$NAME" --update-env >/dev/null || fail "pm2 restart"

echo "== 6/6 health check"
ok=0
for i in $(seq 1 20); do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$URL" || true)
  [ "$code" = 200 ] && { ok=1; break; }; sleep 1
done
echo "--- last log lines"; pm2 logs "$NAME" --lines 15 --nostream 2>&1 | tail -25
ROLLBACK="cd $APP && git reset --hard $OLD && npm ci --omit=dev$ROLLBACK_V2 && pm2 restart $NAME"
[ "$ok" = 1 ] || { echo "HEALTH CHECK FAILED (GET / = $code). Rollback: $ROLLBACK" >&2; exit 1; }
if v2_root_on; then
  live=$(curl -s -o /dev/null -D - --max-time 3 "$URL" | tr -d '\r' | sed -n 's/^[Xx]-[Vv]2-[Bb]uild: *//p')
  [ "$live" = "$NEW" ] || { echo "HEALTH CHECK FAILED: V2_ROOT is on but / serves v2 build '${live:-none: v1 fallback}', expected $NEW. Rollback: $ROLLBACK" >&2; exit 1; }
  echo "v2 at /: build $live"
fi
echo "OK: $(git rev-parse --short "$OLD") -> $(git rev-parse --short "$NEW"), GET / = 200"
