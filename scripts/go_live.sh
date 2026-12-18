#!/usr/bin/env bash
# Public demo: puts the app on the internet at a FIXED address through Tailscale Funnel
# (https://<host>.<tailnet>.ts.net). Falls back to a Cloudflare quick tunnel (address changes on every
# start) with CDSS_LIVE_TUNNEL=cloudflare.
#   - runs its own copy of the app on port 8002 with its OWN database (database/demo.db), so the real
#     case database (database/cases.db, real patient names) is never reachable from outside
#   - login cookies are HTTPS-only (CDSS_SECURE_COOKIE=1); both tunnels serve https
#   - checks every 20 s and restarts the app or the tunnel if either stops; the public address
#     is written to logs/live/public_url.txt
#   - Tailscale runs as this user, no root: binaries in ~/.local/bin, state in ~/.local/share/tailscale
#     (one-time set-up: log in with `tailscale up`, enable Funnel for the tailnet)
#   - keeps the laptop from sleeping while it runs (systemd-inhibit), when started with:
#         scripts/go_live.sh start      (runs in the background, survives closing the terminal)
#         scripts/go_live.sh url        (prints the public address)
#         scripts/go_live.sh stop
set -u
cd "$(dirname "$0")/.."
PORT=${CDSS_LIVE_PORT:-8002}
DB=${CDSS_LIVE_DB:-database/demo.db}
CF=${CLOUDFLARED:-$HOME/.local/bin/cloudflared}
TUNNEL=${CDSS_LIVE_TUNNEL:-tailscale}
TSDIR=$HOME/.local/share/tailscale
TS="$HOME/.local/bin/tailscale --socket=$TSDIR/tailscaled.sock"
METRICS=${CDSS_LIVE_METRICS:-20241}  # cloudflared's local status page: /ready is 200 while connected to Cloudflare
LOG=logs/live
mkdir -p "$LOG"

alive() { [ -f "$1" ] && kill -0 "$(cat "$1")" 2>/dev/null; }
say() { echo "$(date '+%F %T') $*" >> "$LOG/supervisor.log"; }

start_app() {
  CDSS_DB="$DB" CDSS_PORT="$PORT" CDSS_NO_BROWSER=1 CDSS_SECURE_COOKIE=1 CDSS_STATIC_MAX_AGE=600 python3 run.py >> "$LOG/app.log" 2>&1 &
  echo $! > "$LOG/app.pid"
  for _ in $(seq 90); do curl -s -m 2 "http://localhost:$PORT/api/health" > /dev/null && break; sleep 1; done
  say "app started (pid $(cat "$LOG/app.pid"))"
}

ts_ready() { $TS status --json 2>/dev/null | python3 -c "import json,sys; sys.exit(json.load(sys.stdin)['BackendState'] != 'Running')"; }

start_tailscale() {
  if ! alive "$LOG/tailscaled.pid" && ! pgrep -u "$USER" -x tailscaled > /dev/null; then
    "$HOME/.local/bin/tailscaled" --tun=userspace-networking --statedir="$TSDIR" --socket="$TSDIR/tailscaled.sock" \
      >> "$LOG/tailscaled.log" 2>&1 &
    echo $! > "$LOG/tailscaled.pid"
  fi
  for _ in $(seq 60); do ts_ready && break; sleep 1; done
  $TS funnel --bg "$PORT" >> "$LOG/tunnel.log" 2>&1 < /dev/null
  url="https://$($TS status --json | python3 -c "import json,sys; print(json.load(sys.stdin)['Self']['DNSName'].rstrip('.'))")"
  echo "$url" > "$LOG/public_url.txt"; say "tailscale funnel on: $url"
}

start_tunnel() {
  [ "$TUNNEL" = tailscale ] && { start_tailscale; return; }
  : > "$LOG/tunnel.log"
  "$CF" tunnel --no-autoupdate --metrics "127.0.0.1:$METRICS" --url "http://localhost:$PORT" >> "$LOG/tunnel.log" 2>&1 &
  echo $! > "$LOG/tunnel.pid"
  for _ in $(seq 60); do
    url=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOG/tunnel.log" | head -1)
    if [ -n "$url" ]; then echo "$url" > "$LOG/public_url.txt"; say "tunnel started: $url"; return; fi
    sleep 1
  done
  say "tunnel started but no address yet"
}

supervise() {
  echo $$ > "$LOG/supervisor.pid"
  say "supervisor started"
  fails=0
  [ "$TUNNEL" = tailscale ] && start_tunnel  # turns Funnel on (scripts/go_live.sh stop turns it off)
  while true; do
    alive "$LOG/app.pid" || start_app
    curl -s -m 10 "http://localhost:$PORT/api/health" > /dev/null || { say "app not answering, restarting"; kill "$(cat "$LOG/app.pid")" 2>/dev/null; sleep 3; start_app; }
    if [ "$TUNNEL" = tailscale ]; then
      { pgrep -u "$USER" -x tailscaled > /dev/null && ts_ready; } || { say "tailscale not running, restarting"; start_tunnel; }
      sleep 20; continue
    fi
    alive "$LOG/tunnel.pid" || { start_tunnel; fails=0; }
    # Health: the app answers locally, and the tunnel reports itself connected. (Not checked through the
    # public address: a brand-new address takes minutes to appear in DNS, and a restart would change it.)
    if ! curl -s -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$METRICS/ready" | grep -q 200; then
      fails=$((fails + 1)); say "tunnel not ready ($fails)"
      if [ $fails -ge 9 ]; then kill "$(cat "$LOG/tunnel.pid")" 2>/dev/null; sleep 2; start_tunnel; fails=0; fi
    else
      fails=0
    fi
    sleep 20
  done
}

stop_all() {
  [ "$TUNNEL" = tailscale ] && $TS funnel --https=443 off > /dev/null 2>&1  # Tailscale keeps running; the site is offline
  for f in supervisor tunnel app; do alive "$LOG/$f.pid" && kill "$(cat "$LOG/$f.pid")" 2>/dev/null; rm -f "$LOG/$f.pid"; done
  pkill -f "systemd-inhibit .*CDSS public demo" 2>/dev/null
  echo "stopped"
}

case "${1:-}" in
  start)
    alive "$LOG/supervisor.pid" && { echo "already running: $(cat "$LOG/public_url.txt" 2>/dev/null)"; exit 0; }
    rm -f "$LOG/public_url.txt"
    setsid nohup systemd-inhibit --what=idle:sleep:handle-lid-switch --who="CDSS" --why="CDSS public demo" \
      "$0" supervise > /dev/null 2>&1 < /dev/null &
    for _ in $(seq 150); do [ -s "$LOG/public_url.txt" ] && break; sleep 1; done
    echo "public address: $(cat "$LOG/public_url.txt" 2>/dev/null)";;
  supervise) supervise;;
  url) cat "$LOG/public_url.txt";;
  stop) stop_all;;
  *) echo "usage: scripts/go_live.sh start | url | stop"; exit 1;;
esac
