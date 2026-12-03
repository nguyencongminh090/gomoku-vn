#!/bin/bash
# PC side (#526): outside probe of production + pm2 restart watch, alerts via ntfy + notify-send.
# Installed as ~/.local/bin/gomoku-uptime-alert.sh, run every 2 min by the user timer gomoku-uptime.timer.
# Silent while the PC sleeps (accepted tradeoff, see docs/knowledge/observability-slo.md).
#
# Config (env or ~/.config/gomoku-vps.env; never in this public repo):
#   NTFY_TOPIC=<secret topic>          required for phone alerts (https://ntfy.sh/<topic>)
#   VPS_HOST=deploy@…                  optional: enables the pm2 restart + metrics check over ssh
#   HEALTH_URL=https://play3cr.win/healthz   NTFY_SERVER=https://ntfy.sh   SLOW_S=3
#
# Alerts on: public /healthz not 200 + JSON {"status":"ok"} (a 200 HTML page = SPA fallback or
# Cloudflare error = DOWN), pm2 restart count went up, uncaught/5xx counters went up, move delay p99 over SLO.
# Each condition alerts once on entry, again every REPEAT_S while it lasts, and once on recovery.
set -uo pipefail
CONF=${GOMOKU_VPS_CONF:-$HOME/.config/gomoku-vps.env}
# shellcheck disable=SC1090
[ -f "$CONF" ] && . "$CONF"
HEALTH_URL=${HEALTH_URL:-https://play3cr.win/healthz}
NTFY_SERVER=${NTFY_SERVER:-https://ntfy.sh}
NTFY_TOPIC=${NTFY_TOPIC:-}
VPS_HOST=${VPS_HOST:-}
METRICS_PORT=${METRICS_PORT:-9464}
SLOW_S=${SLOW_S:-3}
REPEAT_S=${REPEAT_S:-1800}
STATE=${STATE:-${XDG_STATE_HOME:-$HOME/.local/state}/gomoku-uptime}
mkdir -p "$STATE"
now=$(date +%s)
stamp=$(date -Is)

notify() { # $1 priority (default|high|urgent), $2 title, $3 message
  echo "$stamp ALERT[$1] $2: $3"
  if [ -n "$NTFY_TOPIC" ]; then
    curl -s -o /dev/null --max-time 10 -H "Title: $2" -H "Priority: $1" -H "Tags: gomoku" \
      --data-binary "$3" "$NTFY_SERVER/$NTFY_TOPIC" || echo "$stamp ntfy send failed"
  fi
  command -v notify-send >/dev/null && notify-send -u critical "$2" "$3" 2>/dev/null || true
}

# condition NAME BAD(0/1) PRIORITY MESSAGE — edge-triggered with repeat, state in $STATE/NAME
condition() {
  local f="$STATE/$1" since
  if [ "$2" = 1 ]; then
    if [ ! -f "$f" ]; then echo "$now $now" >"$f"; notify "$3" "play3cr: $1" "$4"
    else read -r since last <"$f"
      if [ $((now - last)) -ge "$REPEAT_S" ]; then echo "$since $now" >"$f"
        notify "$3" "play3cr: $1 (still, $(( (now - since) / 60 )) min)" "$4"; fi
    fi
  elif [ -f "$f" ]; then
    read -r since _ <"$f"; rm -f "$f"
    notify default "play3cr: $1 recovered" "after $(( (now - since) / 60 )) min"
  fi
}

# 1. public liveness through Cloudflare (the tunnel is part of what we probe)
body=$(curl -s --max-time 15 -w '\n%{http_code} %{time_total}' -H 'Cache-Control: no-cache' "$HEALTH_URL" || true)
read -r code ttfb <<<"$(tail -n1 <<<"$body")"
payload=$(head -n -1 <<<"$body")
down=0; slow=0
if [ "$code" != 200 ] || ! grep -q '"status":"ok"' <<<"$payload"; then down=1; fi
[ "$down" = 0 ] && awk -v t="$ttfb" -v s="$SLOW_S" 'BEGIN{exit !(t>s)}' && slow=1
condition down "$down" urgent "$HEALTH_URL → HTTP ${code:-000} ($(head -c 80 <<<"$payload" | tr -d '\n'))"
condition slow "$slow" default "$HEALTH_URL took ${ttfb}s (> ${SLOW_S}s)"
log="$stamp public code=${code:-000} t=${ttfb:-0}"

# 2. VPS internals over ssh: pm2 restart count + loopback metrics
if [ -n "$VPS_HOST" ]; then
  remote=$(ssh -o BatchMode=yes -o ConnectTimeout=10 "$VPS_HOST" \
    "pm2 jlist 2>/dev/null | node -e 'let s=\"\";process.stdin.on(\"data\",d=>s+=d).on(\"end\",()=>{const a=JSON.parse(s).find(p=>p.name===\"gomoku\");console.log(a?a.pm2_env.restart_time+\" \"+a.pm2_env.status:\"-1 missing\")})'; curl -s --max-time 5 localhost:$METRICS_PORT/metrics" 2>/dev/null)
  if [ -z "$remote" ]; then
    log="$log ssh=fail"
  else
    read -r restarts pstatus <<<"$(head -n1 <<<"$remote")"
    metrics=$(tail -n +2 <<<"$remote")
    prev=$(cat "$STATE/restarts.last" 2>/dev/null || echo "$restarts")
    echo "$restarts" >"$STATE/restarts.last"
    # a restart the PC did not see (crash loop, OOM 700M) — deploys also count, so priority high not urgent
    if [ "$restarts" -gt "$prev" ] 2>/dev/null; then
      notify high "play3cr: pm2 restarted" "restart_time $prev → $restarts (status $pstatus)"
    fi
    condition pm2-not-online "$([ "$pstatus" = online ] && echo 0 || echo 1)" urgent "pm2 gomoku status=$pstatus"
    if [ -n "$metrics" ]; then
      read -r p99 slo_ok uncaught h5 <<<"$(node -e 'const m=JSON.parse(process.argv[1]);console.log(m.slo.moveDelayP99Ms??"-",m.slo.ok,m.uncaught,m.http5xx)' "$metrics" 2>/dev/null)"
      condition move-p99-over-slo "$([ "$slo_ok" = false ] && echo 1 || echo 0)" default "move delay p99 (handler + event loop) ${p99} ms over SLO"
      for k in uncaught:"$uncaught" http5xx:"$h5"; do
        n=${k#*:}; k=${k%%:*}; [ -n "$n" ] || continue
        p=$(cat "$STATE/$k.last" 2>/dev/null || echo "$n"); echo "$n" >"$STATE/$k.last"
        [ "$n" -gt "$p" ] 2>/dev/null && notify high "play3cr: $k errors" "$k $p → $n since last check (pm2 logs --err)"
      done
      log="$log restarts=$restarts delay_p99=${p99} uncaught=$uncaught 5xx=$h5"
    else
      log="$log restarts=$restarts metrics=none"
    fi
  fi
fi
echo "$log"
[ "$down" = 0 ]
