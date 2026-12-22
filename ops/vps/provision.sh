#!/bin/bash
# F530 provision.sh: turn a fresh Ubuntu 24.04 box into a gomoku-vn host. Run as root; idempotent (safe to rerun).
#
#   scp ops/vps/provision.sh root@NEW: && ssh root@NEW 'bash provision.sh'
#
# It does NOT: copy .env or any secret, restore the DB, start the app, or start cloudflared
# (a second box running the prod tunnel token would split live traffic). Those happen in migrate.sh.
#
# Env (all optional):
#   REPO_URL   default https://github.com/nguyencongminh090/gomoku-vn.git     BRANCH  default dev
#   DEPLOY_USER default deploy   NODE_MAJOR 22 (prod: v22.23.5)   PM2_VERSION 7.1.2   TZ_NAME Asia/Ho_Chi_Minh
#   SWAP_GB 2
#   ENABLE_DIRECT=1  install the #415 direct route (Caddy + cloudflare DNS module, ufw-cloudfront-sync).
#                    Needs ZONE=<apex zone> and ORIGIN_HOST=<origin hostname> (from agent memory / user, never the repo).
#   CONTAINER=1      dry-run inside a container: skip swap, ufw, timedatectl, systemd units, pm2 startup.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "run as root" >&2; exit 1; }

REPO_URL=${REPO_URL:-https://github.com/nguyencongminh090/gomoku-vn.git}
BRANCH=${BRANCH:-dev}
DU=${DEPLOY_USER:-deploy}
NODE_MAJOR=${NODE_MAJOR:-22}
PM2_VERSION=${PM2_VERSION:-7.1.2}
TZ_NAME=${TZ_NAME:-Asia/Ho_Chi_Minh}
SWAP_GB=${SWAP_GB:-2}
CONTAINER=${CONTAINER:-0}
ENABLE_DIRECT=${ENABLE_DIRECT:-0}
HOME_DU=/home/$DU
APP=$HOME_DU/gomoku-vn
export DEBIAN_FRONTEND=noninteractive
step() { echo; echo "== $*"; }
as_du() { sudo -u "$DU" -H bash -lc "$1"; }

step "1 packages"
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg git sqlite3 rsync sudo python3 build-essential \
  unattended-upgrades ufw cron tzdata >/dev/null

step "2 timezone $TZ_NAME (backup cron 03:30 is local time)"
if [ "$CONTAINER" = 1 ]; then ln -sf "/usr/share/zoneinfo/$TZ_NAME" /etc/localtime; echo "$TZ_NAME" >/etc/timezone
else timedatectl set-timezone "$TZ_NAME"; fi

step "3 user $DU"
id "$DU" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$DU"
usermod -aG sudo "$DU"   # sudo asks for a password: the user sets it with `passwd $DU`, never this script
install -d -m 700 -o "$DU" -g "$DU" "$HOME_DU/.ssh" "$HOME_DU/backups"
if [ ! -s "$HOME_DU/.ssh/authorized_keys" ] && [ -s /root/.ssh/authorized_keys ]; then
  install -m 600 -o "$DU" -g "$DU" /root/.ssh/authorized_keys "$HOME_DU/.ssh/authorized_keys"
fi

step "4 swap ${SWAP_GB}G"
if [ "$CONTAINER" = 1 ]; then echo "skipped (container)"
elif swapon --show | grep -q .; then echo "swap already on"
else
  fallocate -l "${SWAP_GB}G" /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi

step "5 node $NODE_MAJOR.x"
if ! node -v 2>/dev/null | grep -q "^v$NODE_MAJOR\."; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
node -v

step "6 pm2 $PM2_VERSION"
[ "$(pm2 -v 2>/dev/null | tail -1)" = "$PM2_VERSION" ] || npm i -g --silent "pm2@$PM2_VERSION" >/dev/null
pm2 -v | tail -1

step "7 cloudflared + http2 drop-in (installed, NOT started: migrate.sh starts it at cutover)"
if ! command -v cloudflared >/dev/null; then
  install -d -m 755 /usr/share/keyrings
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /usr/share/keyrings/cloudflare-main.gpg
  echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" \
    >/etc/apt/sources.list.d/cloudflared.list
  apt-get update -qq && apt-get install -y -qq cloudflared >/dev/null
fi
cloudflared --version | head -1
# The provider network drops QUIC (UDP): without http2 `cloudflared service install` times out and removes the token
# file (#647). The drop-in must exist before that install, which is run by hand or by migrate.sh.
install -d /etc/systemd/system/cloudflared.service.d
printf '[Service]\nEnvironment=TUNNEL_TRANSPORT_PROTOCOL=http2\n' >/etc/systemd/system/cloudflared.service.d/protocol.conf
[ "$CONTAINER" = 1 ] || systemctl daemon-reload

step "8 unattended-upgrades"
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' >/etc/apt/apt.conf.d/20auto-upgrades

step "9 firewall (ufw: SSH; 443 only to CloudFront when ENABLE_DIRECT=1)"
if [ "$CONTAINER" = 1 ]; then echo "skipped (container)"
else
  ufw default deny incoming >/dev/null; ufw default allow outgoing >/dev/null
  ufw allow OpenSSH >/dev/null; ufw --force enable >/dev/null; ufw status | head -5
fi

step "10 app clone ($BRANCH) + npm ci"
[ -d "$APP/.git" ] || as_du "git clone -q --branch '$BRANCH' '$REPO_URL' '$APP'"
as_du "cd '$APP' && git fetch -q origin && git checkout -q '$BRANCH' && git pull -q --ff-only && npm ci --omit=dev --no-audit --no-fund --loglevel=error"
as_du "mkdir -p '$APP/server/data'"

if [ "$ENABLE_DIRECT" = 1 ]; then
  step "11 #415 direct route: ufw-cloudfront-sync + Caddy"
  : "${ZONE:?ENABLE_DIRECT=1 needs ZONE}" "${ORIGIN_HOST:?ENABLE_DIRECT=1 needs ORIGIN_HOST}"
  SRC=$(cd "$(dirname "$0")" && pwd)
  if [ ! -f "$SRC/Caddyfile.template" ]; then
    # provision.sh copied alone. Not from $APP: it is $DU's, and $DU runs the public app; root installs and runs these.
    KIT=$(mktemp -d)
    git clone -q --depth 1 --branch "$BRANCH" "$REPO_URL" "$KIT"
    SRC=$KIT/ops/vps
  fi
  if [ "$CONTAINER" != 1 ]; then
    install -m 755 "$SRC/ufw-cloudfront-sync" /usr/local/sbin/ufw-cloudfront-sync
    install -m 644 "$SRC/cron.d-ufw-cloudfront-sync" /etc/cron.d/ufw-cloudfront-sync
    /usr/local/sbin/ufw-cloudfront-sync   # now, not next Monday: else 443 stays shut and direct sockets fail
  fi
  if ! command -v caddy >/dev/null; then
    curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt >/etc/apt/sources.list.d/caddy-stable.list
    apt-get update -qq && apt-get install -y -qq caddy >/dev/null
  fi
  caddy list-modules 2>/dev/null | grep -q '^dns.providers.cloudflare' || caddy add-package github.com/caddy-dns/cloudflare
  caddy list-modules | grep -q '^dns.providers.cloudflare' || { echo "caddy lacks dns.providers.cloudflare" >&2; exit 1; }
  apt-mark hold caddy >/dev/null   # an apt upgrade would replace the custom build
  sed -e "s/__ZONE__/$ZONE/g" -e "s/__ORIGIN_HOST__/$ORIGIN_HOST/g" "$SRC/Caddyfile.template" >/etc/caddy/Caddyfile
  install -d /etc/systemd/system/caddy.service.d
  printf '[Service]\nEnvironmentFile=/etc/caddy/cf-token.env\n' >/etc/systemd/system/caddy.service.d/cf-token.conf
  if [ "$CONTAINER" != 1 ]; then
    systemctl daemon-reload
    if [ -s /etc/caddy/cf-token.env ]; then chmod 600 /etc/caddy/cf-token.env; systemctl enable --now caddy; systemctl restart caddy
    else systemctl stop caddy || true; echo "!! /etc/caddy/cf-token.env missing: user creates it (CF_API_TOKEN=..., chmod 600), then: systemctl enable --now caddy"; fi
  fi
fi

step "12 deploy scripts + backup cron"
# As $DU, not root: a symlink planted in the clone would otherwise hand $DU a copy of any file on the box.
as_du "install -m 700 '$APP/ops/vps/update-gomoku.sh' '$APP/ops/vps/backup-gomoku.sh' '$HOME_DU/'"
{ crontab -u "$DU" -l 2>/dev/null | grep -v 'backup-gomoku.sh' || true; as_du "grep -v '^#' '$APP/ops/vps/crontab.deploy'"; } | crontab -u "$DU" -

step "13 pm2 startup unit (app itself is started by migrate.sh after the DB restore)"
if [ "$CONTAINER" = 1 ]; then echo "skipped (container)"
else env PATH="$PATH:/usr/bin" pm2 startup systemd -u "$DU" --hp "$HOME_DU" >/dev/null; systemctl is-enabled "pm2-$DU"; fi

echo
echo "PROVISIONED. Next (user): copy .env to $APP/.env (chmod 600), set 'passwd $DU', then run ops/vps/migrate.sh from the PC."
