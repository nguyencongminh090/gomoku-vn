#!/bin/bash
# push-v2-dist.sh — run on the PC (#599). Builds the v2 SPA at exactly the commit the VPS will deploy and uploads it to
# the VPS's client-v2/dist.incoming/. Nothing goes live here: update-gomoku.sh checks the stamp against the commit it
# pulls, then swaps dist.incoming into place before the restart (the previous build stays as dist.prev for rollback).
#
#   ops/vps/push-v2-dist.sh [deploy@host]        (default: VPS_HOST from ~/.config/gomoku-vps.env)
#
# --prebuilt (first argument): upload the existing client-v2/dist instead of building. Used by deploy.yml (#648), where
# the build runs in a job without the SSH key. The stamp must still equal the VPS upstream tip.
#
# Env overrides: APP (VPS checkout, default ~/gomoku-vn), SSH (ssh command, e.g. for the PC dry run).
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -f "$HOME/.config/gomoku-vps.env" ] && . "$HOME/.config/gomoku-vps.env"
PREBUILT=0
if [ "${1:-}" = --prebuilt ]; then PREBUILT=1; shift; fi
HOST=${1:-${VPS_HOST:-}}
APP=${APP:-gomoku-vn}
SSH=${SSH:-ssh}
[ -n "$HOST" ] || { echo "usage: $0 deploy@host (or VPS_HOST in ~/.config/gomoku-vps.env)" >&2; exit 2; }
fail() { echo "FAILED: $1" >&2; exit 1; }

# The branch the VPS checkout tracks (origin/dev or origin/main): the build must be that branch's tip.
UP=$($SSH "$HOST" "git -C $APP rev-parse --abbrev-ref --symbolic-full-name @{u}") || fail "cannot read the VPS upstream branch"
git fetch --quiet origin || fail "git fetch"
SHA=$(git rev-parse HEAD)
if [ "$PREBUILT" = 1 ]; then
  [ "$SHA" = "$(git rev-parse "$UP^{commit}")" ] || fail "HEAD is not $UP (the branch moved since the build)"
else
  node scripts/build-v2.js --expect "$UP" || fail "build"
fi
[ "$(tr -d '[:space:]' < client-v2/dist/BUILD_COMMIT)" = "$SHA" ] || fail "client-v2/dist is not stamped $SHA"

echo "== upload $SHA -> $HOST:$APP/client-v2/dist.incoming/"
# rsync creates only the last path level: a VPS checkout older than client-v2/ has no parent for dist.incoming.
$SSH "$HOST" "mkdir -p $APP/client-v2" || fail "mkdir $APP/client-v2 on the VPS"
# Files first, without the stamp (--delete-excluded also drops an old one), then the stamp: an interrupted upload never
# carries a valid stamp, and update-gomoku.sh refuses a dist.incoming without one.
rsync -a --delete --delete-excluded --exclude BUILD_COMMIT -e "$SSH" client-v2/dist/ "$HOST:$APP/client-v2/dist.incoming/" \
  || { echo "FAILED: rsync (dist.incoming is partial and has no stamp: update-gomoku.sh refuses it; rerun)" >&2; exit 1; }
rsync -a -e "$SSH" client-v2/dist/BUILD_COMMIT "$HOST:$APP/client-v2/dist.incoming/BUILD_COMMIT" || fail "stamp upload"
$SSH "$HOST" "cd $APP/client-v2/dist.incoming && test -f index.html && cat BUILD_COMMIT" | grep -qx "$SHA" || fail "remote stamp check"
echo "OK: $HOST has v2 build $SHA in dist.incoming. Next: ssh $HOST '~/update-gomoku.sh'"
