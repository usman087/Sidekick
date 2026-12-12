#!/usr/bin/env bash
# Sidekick: turn a Mac (e.g. a Mac mini on your home network) into an agent
# backend that your Sidekick UI on another machine can control over the LAN.
#
# What it sets up (idempotent, safe to re-run):
#   - Homebrew packages: node@24, uv, jq
#   - Claude Code CLI (you sign in once, see the guide)
#   - `agent-canvas --backend-only --public --host 0.0.0.0` as a launchd
#     LaunchAgent that starts at login and restarts if it crashes
#   - ~/.sidekick/backend.env with the session API key
#
# Run it as your normal macOS user (NOT with sudo):
#   bash setup-backend-mac.sh
#
# Settings (environment variables):
#   UI_ORIGINS      Browser origin(s) of the Sidekick UI that will control this
#                   Mac. Default: http://localhost:8000,http://127.0.0.1:8000
#                   (the UI running on your Windows PC at localhost:8000).
#   PORT            Port the backend listens on. Default: 8000
#   API_KEY         Session API key. Default: keep existing or generate.
#   SOURCE          npm (default) or git (runs your fork from ~/sidekick-src).
#   CANVAS_VERSION  npm version. Default: 1.50.0
#   REPO_URL        Default: https://github.com/usman087/Sidekick.git
#   REPO_REF        Default: main
#   PREVENT_SLEEP=1 Also run `sudo pmset -c sleep 0` so the Mac never sleeps
#                   on power (asks for your password).
#   SKIP_CLAUDE=1   Do not install Claude Code.

set -euo pipefail

UI_ORIGINS="${UI_ORIGINS:-http://localhost:8000,http://127.0.0.1:8000}"
PORT="${PORT:-8000}"
API_KEY="${API_KEY:-}"
SOURCE="${SOURCE:-npm}"
CANVAS_VERSION="${CANVAS_VERSION:-1.50.0}"
REPO_URL="${REPO_URL:-https://github.com/usman087/Sidekick.git}"
REPO_REF="${REPO_REF:-main}"
PREVENT_SLEEP="${PREVENT_SLEEP:-0}"
SKIP_CLAUDE="${SKIP_CLAUDE:-0}"

LABEL="com.sidekick.backend"
CONF_DIR="$HOME/.sidekick"
ENV_FILE="$CONF_DIR/backend.env"
RUNNER="$CONF_DIR/run-backend.sh"
APP_DIR="$HOME/sidekick-src"
PLIST="$HOME/Library/LaunchAgents/${LABEL}.plist"
LOG_FILE="$HOME/Library/Logs/sidekick-backend.log"

log()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!! %s\033[0m\n' "$*" >&2; }
die()  { printf '\033[1;31mxx %s\033[0m\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------- preflight
[[ "$(uname -s)" == "Darwin" ]] || die "This script is for macOS. Use setup-backend-vm.sh on Linux."
[[ $EUID -ne 0 ]] || die "Run as your normal user, not with sudo (launchd agent + Claude login are per-user)."
case "$SOURCE" in npm|git) ;; *) die "SOURCE must be npm or git." ;; esac

if ! command -v brew >/dev/null; then
  for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do
    [[ -x "$b" ]] && eval "$("$b" shellenv)" && break
  done
fi
command -v brew >/dev/null || die "Homebrew is required. Install it from https://brew.sh then re-run."
BREW_PREFIX="$(brew --prefix)"

# ---------------------------------------------------------------- packages
log "Installing node@24, uv, jq with Homebrew"
brew list node@24 >/dev/null 2>&1 || brew install node@24
brew list uv      >/dev/null 2>&1 || brew install uv
brew list jq      >/dev/null 2>&1 || brew install jq
NODE_BIN="$BREW_PREFIX/opt/node@24/bin"
export PATH="$NODE_BIN:$BREW_PREFIX/bin:$HOME/.local/bin:$PATH"
log "Node $(node -v), uv $(uv --version | awk '{print $2}')"

if [[ "$SKIP_CLAUDE" != "1" ]]; then
  if ! command -v claude >/dev/null; then
    log "Installing Claude Code"
    curl -fsSL https://claude.ai/install.sh | bash
  fi
fi

# ---------------------------------------------------------------- app
mkdir -p "$CONF_DIR" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
chmod 700 "$CONF_DIR"
if [[ "$SOURCE" == "git" ]]; then
  log "Fetching $REPO_URL@$REPO_REF into $APP_DIR"
  if [[ -d "$APP_DIR/.git" ]]; then
    git -C "$APP_DIR" fetch --depth 1 origin "$REPO_REF"
    git -C "$APP_DIR" checkout -f FETCH_HEAD
  else
    git clone --depth 1 --branch "$REPO_REF" "$REPO_URL" "$APP_DIR"
  fi
  npm_pin="$(jq -r '.packageManager // "npm@11" | sub("^npm@"; "")' "$APP_DIR/package.json")"
  (cd "$APP_DIR" && npx -y "npm@${npm_pin}" ci --omit=dev --ignore-scripts --no-audit --no-fund)
  LAUNCH="node \"$APP_DIR/bin/agent-canvas.mjs\""
else
  LAUNCH="npx -y @openhands/agent-canvas@${CANVAS_VERSION}"
fi

# ---------------------------------------------------------------- config
if [[ -z "$API_KEY" && -f "$ENV_FILE" ]]; then
  API_KEY="$(sed -n 's/^LOCAL_BACKEND_API_KEY=//p' "$ENV_FILE" | head -1)"
fi
NEW_KEY=0
if [[ -z "$API_KEY" ]]; then
  API_KEY="$(openssl rand -base64 32 | tr -d '\n')"
  NEW_KEY=1
fi

log "Writing $ENV_FILE"
umask 077
{
  echo "# Managed by scripts/vm/setup-backend-mac.sh. Re-run the script to change it."
  echo "LOCAL_BACKEND_API_KEY=${API_KEY}"
  echo "AUTOMATION_CORS_ORIGINS=${UI_ORIGINS// /}"
  i=0
  IFS=',' read -ra origins <<< "$UI_ORIGINS"
  for o in "${origins[@]}"; do
    o="$(echo "$o" | xargs)"
    case "$o" in ""|http://localhost*|http://127.*) ;; *)
      echo "OH_ALLOW_CORS_ORIGINS_${i}=${o}"; i=$((i + 1)) ;;
    esac
  done
} > "$ENV_FILE"

cat > "$RUNNER" <<EOF
#!/bin/bash
# Started by launchd ($LABEL). Edit $ENV_FILE, then:
#   launchctl kickstart -k gui/\$(id -u)/$LABEL
export PATH="$NODE_BIN:$BREW_PREFIX/bin:\$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
set -a; source "$ENV_FILE"; set +a
cd "\$HOME"
exec $LAUNCH --backend-only --public --host 0.0.0.0 --port $PORT
EOF
chmod 700 "$RUNNER"
umask 022

# ---------------------------------------------------------------- launchd
log "Installing LaunchAgent $LABEL"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>${RUNNER}</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>${LOG_FILE}</string>
  <key>StandardErrorPath</key><string>${LOG_FILE}</string>
</dict>
</plist>
EOF
launchctl bootout "gui/$(id -u)/${LABEL}" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl kickstart -k "gui/$(id -u)/${LABEL}"

if [[ "$PREVENT_SLEEP" == "1" ]]; then
  log "Disabling sleep on power (sudo)"
  sudo pmset -c sleep 0 disksleep 0
fi

# ---------------------------------------------------------------- health
log "Waiting for the backend (first start downloads agent-server, a few minutes)"
ok=0
for _ in $(seq 1 90); do
  code="$(curl -s -o /dev/null -w '%{http_code}' \
    -H "X-Session-API-Key: ${API_KEY}" "http://127.0.0.1:${PORT}/api/settings" || true)"
  [[ "$code" == "200" ]] && { ok=1; break; }
  sleep 5
done
[[ "$ok" == "1" ]] && log "Backend is up" || warn "Not answering yet. Watch: tail -f $LOG_FILE"

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo '<this-mac-ip>')"
MDNS="$(scutil --get LocalHostName 2>/dev/null || hostname -s).local"
claude_state="not installed"
if command -v claude >/dev/null; then
  if claude auth status >/dev/null 2>&1; then claude_state="signed in"; else claude_state="NOT signed in yet: run 'claude' then /login"; fi
fi

cat <<EOF

=====================================================================
 Sidekick backend ready on this Mac
---------------------------------------------------------------------
 Backend URL : http://${LAN_IP}:${PORT}      (or http://${MDNS}:${PORT})
 API key     : ${API_KEY}$( [[ "$NEW_KEY" == "1" ]] && echo "   (new, save it in a password manager)" )
 Claude Code : ${claude_state}
 Logs        : tail -f ${LOG_FILE}
 Restart     : launchctl kickstart -k gui/\$(id -u)/${LABEL}
 Config      : ${ENV_FILE}

 Next, on your Windows PC in Sidekick:
   Manage backends > Add a backend
     Host Name: mac-mini   Host: the Backend URL above   Session API key: above
   Then Settings > Agent > ACP > Claude Code.
 If macOS asks whether "node" may accept incoming connections, click Allow.
=====================================================================
EOF
