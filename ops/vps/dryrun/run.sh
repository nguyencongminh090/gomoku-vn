#!/bin/bash
# F530 dry-run: provision two throwaway containers (OLD, NEW), give OLD a synthetic DB, run migrate.sh --no-switch.
# Never touches prod or the PC DB. Usage: ops/vps/dryrun/run.sh <workdir>   (workdir: scratch dir, e.g. a scratchpad)
# Needs docker. Code under test = the current working tree, snapshotted into a scratch bare repo (no ref in this repo changes).
set -euo pipefail
W=$(realpath "${1:?workdir}"); mkdir -p "$W"
REPO=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
HERE=$REPO/ops/vps/dryrun
log() { echo "== $(date +%T) $*"; }

log "snapshot working tree -> $W/src.git"
rm -rf "$W/src.git" && git init -q --bare "$W/src.git"
export GIT_INDEX_FILE="$W/index.tmp"; rm -f "$GIT_INDEX_FILE"
git -C "$REPO" read-tree HEAD && git -C "$REPO" add -A
SHA=$(git -C "$REPO" commit-tree "$(git -C "$REPO" write-tree)" -p HEAD -m "F530 dry-run snapshot")
unset GIT_INDEX_FILE; rm -f "$W/index.tmp"
git -C "$REPO" push -q "$W/src.git" "$SHA:refs/heads/dryrun"

log "image + containers"
[ -f "$W/id" ] || ssh-keygen -q -t ed25519 -N '' -f "$W/id"
cp "$W/id.pub" "$HERE/id.pub"; docker build -q -t f530-vps "$HERE" >/dev/null; rm -f "$HERE/id.pub"
docker rm -f f530-old f530-new >/dev/null 2>&1 || true
docker run -d --name f530-old -p 127.0.0.1:2201:22 -v "$W/src.git:/src.git:ro" -v "$REPO/ops/vps:/kit:ro" f530-vps >/dev/null
docker run -d --name f530-new -p 127.0.0.1:2202:22 -v "$W/src.git:/src.git:ro" -v "$REPO/ops/vps:/kit:ro" f530-vps >/dev/null
cat >"$W/ssh.cfg" <<CFG
Host old new old-root new-root
  HostName 127.0.0.1
  IdentityFile $W/id
  IdentitiesOnly yes
  StrictHostKeyChecking no
  UserKnownHostsFile /dev/null
  LogLevel ERROR
Host old
  Port 2201
  User deploy
Host new
  Port 2202
  User deploy
CFG

log "provision both (CONTAINER=1), timed"
prov() { docker exec -e CONTAINER=1 -e REPO_URL=/src.git -e BRANCH=dryrun "$1" bash /kit/provision.sh >"$W/provision-$1.log" 2>&1; }
t=$(date +%s); prov f530-old & p1=$!; prov f530-new & p2=$!
wait $p1 || { tail -20 "$W/provision-f530-old.log"; exit 1; }; wait $p2 || { tail -20 "$W/provision-f530-new.log"; exit 1; }
log "provisioned in $(( $(date +%s)-t )) s (both in parallel)"
log "idempotency: rerun provision on NEW"; t=$(date +%s); prov f530-new || { tail -20 "$W/provision-f530-new.log"; exit 1; }; log "rerun ok in $(( $(date +%s)-t )) s"

log "fake .env on both (same dummy secrets), synthetic data on OLD"
ENV="NODE_ENV=production\nPORT=3000\nJWT_SECRET=dryrun-not-a-secret-$(date +%s)\nCORS_ORIGIN=http://localhost:3000\nLISTEN_HOST=127.0.0.1\n"
for c in f530-old f530-new; do docker exec -u deploy "$c" bash -c "printf '$ENV' > ~/gomoku-vn/.env && chmod 600 ~/gomoku-vn/.env"; done
docker exec -u deploy f530-old bash -lc '
  cd ~/gomoku-vn
  # A stand-in for the v2 build, on OLD only: migrate.sh has to carry it to NEW (#647).
  mkdir -p client-v2/dist && echo "<!doctype html><div id=app></div>" > client-v2/dist/index.html && git rev-parse HEAD > client-v2/dist/BUILD_COMMIT
  pm2 start ops/vps/ecosystem.config.cjs >/dev/null && pm2 save --force >/dev/null
  for i in $(seq 1 30); do curl -sf -o /dev/null http://localhost:3000/ && break; sleep 1; done
  for i in $(seq 1 5); do curl -s -o /dev/null -w "register %{http_code}\n" -H "Origin: http://localhost:3000" -H "Content-Type: application/json" \
    -d "{\"username\":\"dry$i\",\"password\":\"Dryrun-pass-$i\",\"displayName\":\"Dry $i\"}" http://localhost:3000/api/auth/register; done
  mkdir -p server/data/avatars server/data/club-images; head -c 2048 /dev/urandom > server/data/avatars/1.webp; head -c 1024 /dev/urandom > server/data/club-images/1.webp
  ~/backup-gomoku.sh && sqlite3 server/db/gomoku.db "select count(*) from users"'

log "migrate.sh --no-switch old -> new"
SSH_OPTS="-F $W/ssh.cfg" bash "$REPO/ops/vps/migrate.sh" --yes --no-switch old new 2>&1 | tee "$W/migrate.log"

log "post-checks on NEW"
docker exec -u deploy f530-new bash -lc 'cd ~/gomoku-vn && sqlite3 server/db/gomoku.db "select count(*) from users" && ls server/data/avatars server/data/club-images && pm2 ls | grep gomoku'
docker exec -u deploy f530-old bash -lc 'pm2 ls | grep gomoku'
log "done; remove with: docker rm -f f530-old f530-new"
