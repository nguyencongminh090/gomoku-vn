#!/bin/bash
# v2-switch.sh on|off — run on the VPS (#599). Serves the v2 SPA at `/` (on) or v1's client/ again (off, the rollback):
# sets V2_ROOT in .env (backup .env.bak-v2-switch first), pm2 restart --update-env, then proves which client `/` serves.
# Same DB, same code: nothing to migrate either way. The restart drops in-memory rooms unless GRACEFUL_DRAIN=1.
# Env overrides as update-gomoku.sh: APP, NAME, URL.  -y skips the confirmation.
set -euo pipefail
APP=${APP:-$HOME/gomoku-vn}
NAME=${NAME:-gomoku}
URL=${URL:-http://localhost:3000/}
MODE=${1:-}
cd "$APP"
case "$MODE" in on) VAL=true ;; off) VAL=false ;; *) echo "usage: $0 on|off [-y]" >&2; exit 2 ;; esac
exec 9>/tmp/update-gomoku.lock
flock -n 9 || { echo "An update is running." >&2; exit 1; }
HEAD=$(git rev-parse HEAD)
LIVE=$(tr -d '[:space:]' 2>/dev/null < client-v2/dist/BUILD_COMMIT || true)
if [ "$MODE" = on ] && [ "$LIVE" != "$HEAD" ]; then
  echo "REFUSED: v2 build is '${LIVE:-missing}', code is $HEAD. Deploy a matching build first (push-v2-dist.sh + update-gomoku.sh)." >&2; exit 1
fi
echo "!! V2_ROOT=$VAL: pm2 restart. Rooms in RAM close unless GRACEFUL_DRAIN=1."
if [ "${2:-}" != "-y" ]; then read -r -p "Continue? [y/N] " a; [ "$a" = y ] || { echo "Cancelled."; exit 0; }; fi

# A rerun with V2_ROOT already at $VAL changes nothing, so it keeps the backup of the .env before the switch.
if ! grep -qx "V2_ROOT=$VAL" .env; then
  cp -p .env .env.bak-v2-switch
  if grep -qE '^V2_ROOT=' .env; then sed -i "s/^V2_ROOT=.*/V2_ROOT=$VAL/" .env
  else
    # Without a final newline the append would glue V2_ROOT onto the last variable (GRACEFUL_DRAIN=1V2_ROOT=true).
    if [ -s .env ] && [ -n "$(tail -c1 .env)" ]; then echo >> .env; fi
    echo "V2_ROOT=$VAL" >> .env
  fi
fi
pm2 restart "$NAME" --update-env >/dev/null
for i in $(seq 1 20); do
  hdr=$(curl -s -o /dev/null -D - --max-time 3 "$URL" || true)
  echo "$hdr" | head -1 | grep -q ' 200' && break; sleep 1
done
code=$(echo "$hdr" | head -1 | tr -d '\r')
build=$(echo "$hdr" | tr -d '\r' | sed -n 's/^[Xx]-[Vv]2-[Bb]uild: *//p')
if [ "$MODE" = on ] && [ "$build" = "$HEAD" ]; then echo "OK: / serves v2 build $build ($code)"; exit 0; fi
if [ "$MODE" = off ] && [ -z "$build" ] && echo "$code" | grep -q ' 200'; then echo "OK: / serves v1 ($code)"; exit 0; fi
echo "CHECK FAILED: '$code', X-V2-Build '${build:-none}'. Previous .env: .env.bak-v2-switch (cp -p .env.bak-v2-switch .env && pm2 restart $NAME --update-env)" >&2
exit 1
