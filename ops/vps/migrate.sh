#!/bin/bash
# F530 migrate.sh: cut production over from OLD to NEW VPS. Run from the PC, in an announced window.
#
#   ops/vps/migrate.sh [--yes] [--no-switch] OLD NEW
#     OLD, NEW   ssh targets for the deploy user (e.g. deploy@203.0.113.5 or an ssh-config alias). Required, no defaults.
#     --no-switch  stop after the new app answers 200 locally (dry-run / staged cutover): no tunnel/DNS change.
#     --yes        skip the confirmations (dry-run only).
#   Env: SSH_OPTS (extra ssh/scp options, e.g. "-F cfg"), OLD_ROOT / NEW_ROOT (root ssh targets for the
#        cloudflared/caddy switch, NEW_ROOT also for its pm2 unit; default root@<host of OLD/NEW>), APP_DIR (default gomoku-vn, relative to ~deploy).
#
# Order (two writers never): preflight (incl. copying OLD's v2 build to NEW) -> stop OLD app -> final backup on OLD -> copy -> verify + restore on NEW
# -> start NEW under its pm2 systemd unit, 200 -> stop+disable OLD cloudflared/caddy -> start NEW cloudflared/caddy -> user moves origin DNS.
# OLD is stopped, never wiped: rollback = reverse the switch and `pm2 start` on OLD (only clean if nothing was written on NEW).
set -euo pipefail
YES=0; SWITCH=1
while [[ "${1:-}" == --* ]]; do case "$1" in --yes) YES=1;; --no-switch) SWITCH=0;; *) echo "unknown $1" >&2; exit 2;; esac; shift; done
[ $# = 2 ] || { sed -n 4,9p "$0" >&2; exit 2; }
OLD=$1; NEW=$2
APP=${APP_DIR:-gomoku-vn}
read -r -a SO <<<"${SSH_OPTS:-}"
OLD_ROOT=${OLD_ROOT:-root@${OLD#*@}}; NEW_ROOT=${NEW_ROOT:-root@${NEW#*@}}
TS=$(date -u +%Y%m%dT%H%M%SZ)
WORK=migrate-$TS          # in ~deploy on both boxes
ron() { ssh "${SO[@]}" -o BatchMode=yes "$1" "$2"; }
say() { echo; echo "== $(date +%T) $*"; }
die() { echo "ABORT: $*" >&2; exit 1; }
confirm() { [ "$YES" = 1 ] && return 0; read -r -p "$1 Type yes: " a; [ "$a" = yes ] || die "not confirmed"; }
health() { ron "$1" 'for i in $(seq 1 30); do c=$(curl -s -o /dev/null -w "%{http_code}" --max-time 3 http://localhost:3000/ || true); [ "$c" = 200 ] && { echo 200; exit 0; }; sleep 1; done; echo "$c"; exit 1'; }

say "0/6 preflight"
for h in "$OLD" "$NEW"; do ron "$h" true || die "ssh $h"; done
ron "$OLD" "cd $APP && pm2 describe gomoku >/dev/null" || die "OLD has no pm2 app gomoku"
[ "$(ron "$OLD" "node -v | cut -d. -f1")" = "$(ron "$NEW" "node -v | cut -d. -f1")" ] || die "node major differs"
o=$(ron "$OLD" "git -C $APP rev-parse HEAD"); n=$(ron "$NEW" "git -C $APP rev-parse HEAD")
[ "$o" = "$n" ] || die "code differs: OLD $o NEW $n (put NEW on OLD's commit first)"
# #647: NEW answers 503 without client-v2/dist (git-ignored, never built on a VPS). OLD's live build matches this code.
stamp() { ron "$1" "cat $APP/client-v2/dist/BUILD_COMMIT 2>/dev/null || true" | tr -d '[:space:]'; }
[ "$(stamp "$OLD")" = "$o" ] || die "OLD: client-v2/dist is not the build of ${o:0:8}; nothing was stopped"
ron "$NEW" "test -f $APP/.env && [ \$(stat -c %a $APP/.env) = 600 ]" || die "NEW $APP/.env missing or not chmod 600 (user copies it)"
# Secret parity without printing: compare hashes of each line. A mismatch = users re-log / direct sockets fail.
for k in JWT_SECRET GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET DIRECT_EDGE_SECRET CORS_ORIGIN CANONICAL_ORIGIN DIRECT_SOCKET_URL LISTEN_HOST; do
  ho=$(ron "$OLD" "grep -m1 '^$k=' $APP/.env | sha256sum | cut -c1-16"); hn=$(ron "$NEW" "grep -m1 '^$k=' $APP/.env | sha256sum | cut -c1-16")
  [ "$ho" = "$hn" ] || die ".env $k differs between OLD and NEW (hash only compared)"
done
ron "$NEW" "pm2 describe gomoku 2>/dev/null | grep -q 'status.*online'" && die "NEW already runs gomoku: stop it first"
# #647: step 5 hands pm2 on NEW to its systemd unit. Check that it can be done while OLD still serves.
UNIT=
# Answered in words: a lost ssh connection must not read as "no systemd" and skip the hand-over.
sd=$(ron "$NEW" 'test -d /run/systemd/system && echo yes || echo no') || die "NEW: systemd probe failed; nothing was stopped"
if [ "$sd" = yes ]; then
  UNIT=pm2-$(ron "$NEW" 'id -un').service
  ron "$NEW_ROOT" "systemctl cat $UNIT >/dev/null" || die "NEW: no root ssh ($NEW_ROOT) or no $UNIT (provision.sh step 13); nothing was stopped"
elif [ "$sd" != no ]; then
  die "NEW: unexpected systemd probe answer '$sd'; nothing was stopped"
fi
ron "$OLD" "tar -C $APP/client-v2/dist -cf - ." | ron "$NEW" "set -e; cd $APP/client-v2; rm -rf dist.migrate; mkdir dist.migrate
  tar -C dist.migrate -xf -; test -f dist.migrate/index.html; rm -rf dist; mv dist.migrate dist" \
  || die "copying client-v2/dist OLD -> NEW failed; nothing was stopped"
[ "$(stamp "$NEW")" = "$o" ] || die "NEW: client-v2/dist is not the build of ${o:0:8} after the copy; nothing was stopped"
echo "OK: same code ${o:0:8} and v2 build, same secrets, NEW idle"

say "1/6 freeze OLD"
confirm "Stops the app on OLD: every room/game in progress is lost and players are disconnected."
T0=$(date +%s)
ron "$OLD" "pm2 stop gomoku >/dev/null && pm2 save --force >/dev/null"
echo "OLD app stopped (t=0)"

say "2/6 final backup on OLD"
ron "$OLD" "set -e; umask 077; mkdir -p ~/$WORK; cd ~/$WORK
  sqlite3 ~/$APP/server/db/gomoku.db '.timeout 10000' \".backup 'gomoku-final-$TS.db'\"
  [ \"\$(sqlite3 gomoku-final-$TS.db 'PRAGMA integrity_check;')\" = ok ] || { echo integrity_check failed >&2; exit 1; }
  gzip gomoku-final-$TS.db
  tar -czf data-$TS.tgz -C ~/$APP/server data
  sha256sum gomoku-final-$TS.db.gz data-$TS.tgz > SHA256SUMS
  echo 'server/data entries per top dir:'; tar -tzf data-$TS.tgz | awk -F/ 'NF>2&&\$3!=\"\"{print \$2}' | sort | uniq -c"

say "3/6 copy OLD -> NEW (through this PC)"
ron "$NEW" "umask 077; mkdir -p ~/$WORK"
for f in "gomoku-final-$TS.db.gz" "data-$TS.tgz" SHA256SUMS; do scp "${SO[@]}" -q -3 "$OLD:$WORK/$f" "$NEW:$WORK/$f"; done
ron "$NEW" "cd ~/$WORK && sha256sum -c --quiet SHA256SUMS" || die "checksum mismatch after copy"
echo "copied, checksums match"

say "4/6 verify + restore on NEW"
ron "$NEW" "set -e; cd ~/$APP; pm2 stop gomoku >/dev/null 2>&1 || true
  node scripts/verify-backup.js ~/$WORK/gomoku-final-$TS.db.gz
  mkdir -p server/db; for f in server/db/gomoku.db server/db/gomoku.db-wal server/db/gomoku.db-shm; do [ -e \$f ] && mv \$f \$f.pre-migrate-$TS; done; true
  gunzip -c ~/$WORK/gomoku-final-$TS.db.gz > server/db/gomoku.db; chmod 600 server/db/gomoku.db
  [ \"\$(sqlite3 server/db/gomoku.db 'PRAGMA integrity_check;')\" = ok ]
  [ -d server/data ] && mv server/data server/data.pre-migrate-$TS; tar -xzf ~/$WORK/data-$TS.tgz -C server
  echo restored"

say "5/6 start NEW"
ron "$NEW" "cd ~/$APP && { pm2 describe gomoku >/dev/null 2>&1 && pm2 restart gomoku --update-env >/dev/null || pm2 start ops/vps/ecosystem.config.cjs >/dev/null; } && pm2 save --force >/dev/null"
if [ -n "$UNIT" ]; then
  # #647: that pm2 daemon lives in this ssh login session, and a reboot would kill the app before its drain. Restart it
  # from the unit, with no pm2 command in between: any of them would start a daemon in an ssh session again.
  ron "$NEW" "pm2 kill >/dev/null"
  ron "$NEW_ROOT" "systemctl restart $UNIT" || die "$UNIT did not start on NEW. Rollback: ssh $OLD 'pm2 start gomoku' (nothing was switched yet)"
  ron "$NEW" "for i in \$(seq 1 10); do grep -qs '$UNIT' /proc/\$(pm2 pid gomoku)/cgroup && exit 0; sleep 1; done; exit 1" \
    || die "gomoku on NEW is not in $UNIT. Rollback: ssh $OLD 'pm2 start gomoku' (nothing was switched yet)"
else
  echo "UNVERIFIED: no systemd on NEW (container dry run), pm2 was not handed to a systemd unit."
fi
code=$(health "$NEW") || die "NEW health GET / = $code. Rollback: ssh $OLD 'pm2 start gomoku' (nothing was switched yet)"
T1=$(date +%s)
echo "NEW app GET / = 200; app downtime so far $((T1-T0)) s (OLD stop -> NEW 200 locally)"

if [ "$SWITCH" = 0 ]; then
  say "--no-switch: stopping here. OLD app stays stopped; to undo: ssh $OLD 'pm2 start gomoku' and ssh $NEW 'pm2 stop gomoku'."
  exit 0
fi

say "6/6 switch traffic (root on both boxes)"
confirm "Stops+disables cloudflared/caddy on OLD, then starts them on NEW."
ron "$OLD_ROOT" "systemctl disable --now cloudflared; systemctl disable --now caddy 2>/dev/null || true"
echo "OLD tunnel stopped. NEW: user enters the tunnel token (not stored in any script):"
ssh "${SO[@]}" -t "$NEW_ROOT" 'systemctl is-active --quiet cloudflared || { read -rsp "GomokuVPS tunnel token: " t; echo; cloudflared service install "$t"; }; systemctl is-active cloudflared'
ron "$NEW_ROOT" "test -s /etc/caddy/cf-token.env && systemctl enable --now caddy && systemctl is-active caddy || echo 'caddy not started (no /etc/caddy/cf-token.env or no direct route)'"
ron "$OLD" "pm2 delete gomoku >/dev/null && pm2 save --force >/dev/null"   # a reboot of OLD must not resurrect a second writer
T2=$(date +%s)
cat <<EOF

DONE at +$((T2-T0)) s from OLD stop. Now, by hand:
 1. Direct route (#415): point the grey-cloud origin DNS record (agent memory) at NEW's IP; Caddy already holds the wildcard cert.
 2. Verify on the public URL (skill vps-deploy §3): curl 200, POST /api/auth/guest, ws-check.js, pm2 logs --err on NEW.
 3. PC backup pull: set VPS_HOST in ~/.config/gomoku-vps.env to NEW's address.
 4. OLD keeps the DB + backups untouched (~/$WORK, ~/backups). Wipe only after N days and the user's go.
Rollback (only clean if nothing was written on NEW): ssh $NEW_ROOT 'systemctl disable --now cloudflared caddy';
  ssh $OLD_ROOT 'systemctl enable --now cloudflared caddy'; ssh $OLD 'cd $APP && pm2 start ops/vps/ecosystem.config.cjs && pm2 save'; DNS back.
EOF
