#!/usr/bin/env bash
# Sidekick: turn a fresh Ubuntu VM into a remote agent backend.
#
# What it sets up (idempotent, safe to re-run):
#   - Node.js 24, uv, git, nginx, certbot
#   - a dedicated, unprivileged service user (default: sidekick)
#   - Claude Code CLI for that user (you sign in once, see the guide)
#   - `agent-canvas --backend-only --public` as a systemd service
#       agent-server + automation backend behind the ingress on 127.0.0.1:8000
#   - nginx + Let's Encrypt TLS in front of the ingress
#   - optional ufw rules (SSH, 80, 443 only)
#
# Usage (as root):
#   DOMAIN=vm1.example.com EMAIL=you@example.com bash setup-backend-vm.sh
#
# Settings (environment variables):
#   DOMAIN          Public DNS name of this VM. Required unless SKIP_TLS=1.
#   EMAIL           Email for Let's Encrypt. Required unless SKIP_TLS=1.
#   UI_ORIGINS      Comma-separated browser origins of the Sidekick UI that
#                   will talk to this backend.
#                   Default: http://localhost:8000,http://127.0.0.1:8000
#                   Add your hosted UI too, e.g. https://sidekick.example.com
#   API_KEY         Session API key. Default: keep the existing one, or
#                   generate a new one on first run.
#   SOURCE          npm (default) or git.
#                     npm: runs @openhands/agent-canvas@$CANVAS_VERSION
#                     git: clones $REPO_URL at $REPO_REF into /opt/sidekick
#   CANVAS_VERSION  npm version to run. Default: 1.50.0 (what Sidekick forks).
#   REPO_URL        Default: https://github.com/usman087/Sidekick.git
#   REPO_REF        Default: main
#   SERVICE_USER    Default: sidekick
#   SKIP_TLS=1      Skip nginx/certbot (use an SSH tunnel instead).
#   ENABLE_UFW=0    Do not touch ufw (default 1: allow SSH/80/443, deny rest).
#   SKIP_CLAUDE=1   Do not install Claude Code.

set -euo pipefail

DOMAIN="${DOMAIN:-}"
EMAIL="${EMAIL:-}"
UI_ORIGINS="${UI_ORIGINS:-http://localhost:8000,http://127.0.0.1:8000}"
API_KEY="${API_KEY:-}"
SOURCE="${SOURCE:-npm}"
CANVAS_VERSION="${CANVAS_VERSION:-1.50.0}"
REPO_URL="${REPO_URL:-https://github.com/usman087/Sidekick.git}"
REPO_REF="${REPO_REF:-main}"
SERVICE_USER="${SERVICE_USER:-sidekick}"
SKIP_TLS="${SKIP_TLS:-0}"
ENABLE_UFW="${ENABLE_UFW:-1}"
SKIP_CLAUDE="${SKIP_CLAUDE:-0}"

SERVICE_NAME="sidekick-backend"
ENV_DIR="/etc/sidekick"
ENV_FILE="$ENV_DIR/backend.env"
APP_DIR="/opt/sidekick"
INGRESS_PORT=8000

log()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!! %s\033[0m\n' "$*" >&2; }
die()  { printf '\033[1;31mxx %s\033[0m\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------- preflight
[[ $EUID -eq 0 ]] || die "Run as root (sudo -E bash $0)."
command -v apt-get >/dev/null || die "This script supports Debian/Ubuntu (apt) only."
case "$SOURCE" in npm|git) ;; *) die "SOURCE must be npm or git." ;; esac
if [[ "$SKIP_TLS" != "1" ]]; then
  [[ -n "$DOMAIN" ]] || die "Set DOMAIN=your.vm.domain (or SKIP_TLS=1)."
  [[ -n "$EMAIL"  ]] || die "Set EMAIL=you@example.com for Let's Encrypt (or SKIP_TLS=1)."
fi

host_of() { # https://a.b:123/x -> a.b
  local u="${1#*://}"; u="${u%%/*}"; u="${u%%:*}"; printf '%s' "${u,,}"
}
is_loopback_host() { [[ "$1" == "localhost" || "$1" == 127.* || "$1" == "::1" || "$1" == *.localhost ]]; }

# ---------------------------------------------------------------- packages
log "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl git openssl gnupg tmux jq
if [[ "$SKIP_TLS" != "1" ]]; then
  apt-get install -y nginx certbot python3-certbot-nginx
fi

node_major() { node -v 2>/dev/null | sed -E 's/^v([0-9]+).*/\1/' || echo 0; }
if [[ "$(node_major)" -lt 24 ]]; then
  log "Installing Node.js 24 (NodeSource)"
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
log "Node $(node -v), npm $(npm -v)"

# ---------------------------------------------------------------- user
if ! id "$SERVICE_USER" >/dev/null 2>&1; then
  log "Creating service user $SERVICE_USER"
  useradd --create-home --shell /bin/bash "$SERVICE_USER"
fi
USER_HOME="$(getent passwd "$SERVICE_USER" | cut -d: -f6)"
as_user() { sudo -u "$SERVICE_USER" -H bash -lc "$*"; }

log "Installing uv for $SERVICE_USER"
if ! as_user 'command -v uv >/dev/null || test -x ~/.local/bin/uv'; then
  as_user 'curl -LsSf https://astral.sh/uv/install.sh | sh'
fi

if [[ "$SKIP_CLAUDE" != "1" ]]; then
  log "Installing Claude Code for $SERVICE_USER"
  if ! as_user 'test -x ~/.local/bin/claude || command -v claude >/dev/null'; then
    as_user 'curl -fsSL https://claude.ai/install.sh | bash'
  fi
fi
# Make ~/.local/bin visible in interactive shells of the service user.
grep -q 'HOME/.local/bin' "$USER_HOME/.bashrc" 2>/dev/null || \
  echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$USER_HOME/.bashrc"

# ---------------------------------------------------------------- app
if [[ "$SOURCE" == "git" ]]; then
  log "Fetching $REPO_URL@$REPO_REF into $APP_DIR"
  if [[ -d "$APP_DIR/.git" ]]; then
    git -C "$APP_DIR" fetch --depth 1 origin "$REPO_REF"
    git -C "$APP_DIR" checkout -f FETCH_HEAD
  else
    git clone --depth 1 --branch "$REPO_REF" "$REPO_URL" "$APP_DIR"
  fi
  chown -R "$SERVICE_USER:$SERVICE_USER" "$APP_DIR"
  # Use the npm version the repo pins: older npm rejects its lockfile.
  npm_pin="$(jq -r '.packageManager // "npm@11" | sub("^npm@"; "")' "$APP_DIR/package.json")"
  as_user "cd '$APP_DIR' && npx -y npm@${npm_pin} ci --omit=dev --ignore-scripts --no-audit --no-fund"
  LAUNCH_CMD="/usr/bin/node $APP_DIR/bin/agent-canvas.mjs --backend-only --public"
else
  LAUNCH_CMD="$(command -v npx) -y @openhands/agent-canvas@$CANVAS_VERSION --backend-only --public"
fi

# ---------------------------------------------------------------- config
log "Writing $ENV_FILE"
mkdir -p "$ENV_DIR"
if [[ -z "$API_KEY" && -f "$ENV_FILE" ]]; then
  API_KEY="$(sed -n 's/^LOCAL_BACKEND_API_KEY=//p' "$ENV_FILE" | head -1)"
fi
NEW_KEY=0
if [[ -z "$API_KEY" ]]; then
  API_KEY="$(openssl rand -base64 32 | tr -d '\n')"
  NEW_KEY=1
fi

# Hostnames the loopback ingress must accept in Host/Origin headers: this VM's
# public name (nginx forwards it as Host) and any non-loopback UI origin.
allowed_hosts=()
[[ -n "$DOMAIN" ]] && allowed_hosts+=("${DOMAIN,,}")
cors_lines=()
i=0
IFS=',' read -ra origins <<< "$UI_ORIGINS"
for o in "${origins[@]}"; do
  o="$(echo "$o" | xargs)"; [[ -z "$o" ]] && continue
  h="$(host_of "$o")"
  if ! is_loopback_host "$h"; then
    allowed_hosts+=("$h")
    # agent-server always allows localhost; other origins must be listed.
    cors_lines+=("OH_ALLOW_CORS_ORIGINS_${i}=${o}")
    i=$((i + 1))
  fi
done

umask 027
{
  echo "# Managed by scripts/vm/setup-backend-vm.sh. Re-run the script to change it."
  echo "LOCAL_BACKEND_API_KEY=${API_KEY}"
  echo "OH_ALLOWED_HOSTS=$(IFS=,; echo "${allowed_hosts[*]:-}")"
  echo "AUTOMATION_CORS_ORIGINS=${UI_ORIGINS// /}"
  for l in "${cors_lines[@]:-}"; do [[ -n "$l" ]] && echo "$l"; done
  echo "PATH=${USER_HOME}/.local/bin:/usr/local/bin:/usr/bin:/bin"
  echo "HOME=${USER_HOME}"
} > "$ENV_FILE"
umask 022
chown root:"$SERVICE_USER" "$ENV_FILE"
chmod 0640 "$ENV_FILE"

# ---------------------------------------------------------------- systemd
log "Installing systemd unit $SERVICE_NAME"
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Sidekick agent backend (agent-canvas --backend-only)
After=network-online.target
Wants=network-online.target

[Service]
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${USER_HOME}
EnvironmentFile=${ENV_FILE}
ExecStart=${LAUNCH_CMD}
Restart=on-failure
RestartSec=5
# First start downloads agent-server via uvx; give it time.
TimeoutStartSec=600
KillMode=control-group

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "$SERVICE_NAME" >/dev/null
systemctl restart "$SERVICE_NAME"

# ---------------------------------------------------------------- nginx/TLS
if [[ "$SKIP_TLS" != "1" ]]; then
  log "Configuring nginx for $DOMAIN"
  SITE="/etc/nginx/sites-available/${DOMAIN}"
  if [[ ! -f "$SITE" ]] || ! grep -q "managed-by-sidekick" "$SITE"; then
    cat > "$SITE" <<EOF
# managed-by-sidekick
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};

    client_max_body_size 100m;

    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }

    location / {
        proxy_pass http://127.0.0.1:${INGRESS_PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;

        # WebSocket / SSE: required for live agent events.
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}
EOF
  fi
  ln -sf "$SITE" "/etc/nginx/sites-enabled/${DOMAIN}"
  rm -f /etc/nginx/sites-enabled/default
  nginx -t
  systemctl reload nginx

  if [[ ! -d "/etc/letsencrypt/live/${DOMAIN}" ]]; then
    log "Requesting a Let's Encrypt certificate"
    pub_ip="$(curl -fsS4 https://api.ipify.org || true)"
    dns_ip="$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}' || true)"
    if [[ -n "$pub_ip" && "$pub_ip" != "$dns_ip" ]]; then
      warn "DNS for $DOMAIN resolves to '${dns_ip:-nothing}', this VM is $pub_ip. certbot may fail."
    fi
    certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos \
      --email "$EMAIL" --redirect || warn "certbot failed. Fix DNS/port 80 and re-run this script."
  fi
fi

# ---------------------------------------------------------------- firewall
if [[ "$ENABLE_UFW" == "1" ]] && command -v ufw >/dev/null; then
  log "Configuring ufw (SSH, 80, 443 only)"
  ufw allow OpenSSH >/dev/null
  if [[ "$SKIP_TLS" != "1" ]]; then
    ufw allow 80/tcp >/dev/null
    ufw allow 443/tcp >/dev/null
  fi
  ufw default deny incoming >/dev/null
  ufw --force enable >/dev/null
fi

# ---------------------------------------------------------------- health
log "Waiting for the backend to come up (first start downloads agent-server)"
ok=0
for _ in $(seq 1 90); do
  code="$(curl -s -o /dev/null -w '%{http_code}' \
    -H "X-Session-API-Key: ${API_KEY}" "http://127.0.0.1:${INGRESS_PORT}/api/settings" || true)"
  if [[ "$code" == "200" ]]; then ok=1; break; fi
  sleep 5
done
if [[ "$ok" == "1" ]]; then
  log "Backend is up on 127.0.0.1:${INGRESS_PORT}"
else
  warn "Backend did not answer yet. Check: journalctl -u ${SERVICE_NAME} -f"
fi

if [[ "$SKIP_TLS" != "1" && "$ok" == "1" ]]; then
  code="$(curl -s -o /dev/null -w '%{http_code}' -H "X-Session-API-Key: ${API_KEY}" \
    -H "Origin: http://localhost:8000" "https://${DOMAIN}/api/settings" || true)"
  [[ "$code" == "200" ]] && log "HTTPS check OK: https://${DOMAIN}/api/settings" \
    || warn "HTTPS check returned ${code}. See the troubleshooting section of the guide."
fi

claude_state="not installed"
if [[ "$SKIP_CLAUDE" != "1" ]]; then
  if as_user 'test -s ~/.claude/.credentials.json'; then
    claude_state="signed in"
  else
    claude_state="NOT signed in yet"
  fi
fi

cat <<EOF

=====================================================================
 Sidekick backend ready
---------------------------------------------------------------------
 Backend URL : $( [[ "$SKIP_TLS" == "1" ]] && echo "http://localhost:${INGRESS_PORT} (via SSH tunnel)" || echo "https://${DOMAIN}" )
 API key     : ${API_KEY}$( [[ "$NEW_KEY" == "1" ]] && echo "   (new, save it in a password manager)" )
 Claude Code : ${claude_state}
 Service     : systemctl status ${SERVICE_NAME}   |   journalctl -u ${SERVICE_NAME} -f
 Config      : ${ENV_FILE}

 Next:
  1. Sign Claude Code in (once per VM), as the service user:
       sudo -u ${SERVICE_USER} -i claude        # then /login, then /exit
     or headless: sudo -u ${SERVICE_USER} -i claude setup-token
       and save the token as CLAUDE_CODE_OAUTH_TOKEN under Settings > Secrets.
  2. In Sidekick: Manage backends > Add a backend
       Host Name: $(hostname -s)   Host: the Backend URL above   Session API key: above
  3. Settings > Agent > ACP > Claude Code.
=====================================================================
EOF
