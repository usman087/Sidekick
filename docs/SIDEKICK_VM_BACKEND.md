# Add a machine as a Sidekick backend (Claude Code agent)

Sidekick's UI can drive agents on other machines. Each machine runs **only
the agent backend** (`agent-canvas --backend-only`) with Claude Code signed
in, and you register it in the UI under **Manage backends**. One UI, many
machines; the backend switcher picks which one you are talking to.

- **[Part A: a Mac on your home network](#part-a-a-mac-mini-on-your-home-network)**
  (e.g. a Mac mini on the same Wi-Fi as the Windows PC running the UI).
  No domain, no nginx, ten minutes.
- **[Part B: a Linux VM in the cloud](#part-b-a-linux-vm-in-the-cloud)**
  with nginx + Let's Encrypt TLS.

> [!WARNING]
> The agent runs **directly on that machine** as the user that starts it, with
> that user's files, shell and network. Anyone who has the API key and can
> reach the port gets the same. Use a machine (or a macOS user account) you are
> happy to dedicate to agent work, and keep the key secret.

## Part A: a Mac mini on your home network

```mermaid
flowchart LR
    subgraph win["Windows PC"]
        ui["Sidekick UI<br/>http://localhost:8000"]
    end
    subgraph mac["Mac mini (192.168.1.50)"]
        ingress["ingress 0.0.0.0:8000"]
        agent["agent-server 127.0.0.1:18000"]
        auto["automation 127.0.0.1:18001"]
        cc["Claude Code (ACP)"]
        ingress --> agent
        ingress --> auto
        agent -- spawns --> cc
    end
    ui -- "HTTP over home LAN<br/>+ X-Session-API-Key" --> ingress
```

Yes, you install the backend on the Mac mini once (the script below does it);
after that you control it entirely from the Sidekick UI on Windows. You do
not need the Sidekick UI on the Mac.

### A1. Prepare the Mac

1. Sign in to the Mac with the account the agent should run as. A separate
   standard account (e.g. `sidekick`) is safer than your personal one, since
   the agent can touch everything that account can.
2. Install Homebrew if you don't have it: see <https://brew.sh>.
3. Keep it awake and reachable:
   - **System Settings → Energy** (or Battery → Options): turn on _Prevent
     automatic sleeping when the display is off_ and _Wake for network access_.
     Or run the script with `PREVENT_SLEEP=1`.
   - **System Settings → Users & Groups → Automatically log in as** that
     account, so the backend comes back after a power cut or reboot (it runs
     as a per-user LaunchAgent, which needs a logged-in session).
4. Give it a stable address: in your router, add a DHCP reservation for the
   Mac mini, so its IP (e.g. `192.168.1.50`) never changes. The Bonjour name
   (`<name>.local`, shown in System Settings → General → Sharing) also works
   from Windows 10/11 in most home networks; the IP is the most reliable.

### A2. Run the setup script on the Mac

Open Terminal on the Mac (or SSH in after enabling _Remote Login_ under
Sharing) and run, as that user, **without sudo**:

```bash
curl -fsSLO https://raw.githubusercontent.com/usman087/Sidekick/main/scripts/vm/setup-backend-mac.sh
less setup-backend-mac.sh            # read it first
bash setup-backend-mac.sh
```

> Until this is merged, use the branch URL:
> `https://raw.githubusercontent.com/usman087/Sidekick/claude/project-thread-3ffb0m/scripts/vm/setup-backend-mac.sh`

It installs `node@24`, `uv`, `jq` and Claude Code, writes
`~/.sidekick/backend.env` with a new API key, and installs a LaunchAgent
(`com.sidekick.backend`) that runs
`npx @openhands/agent-canvas@1.50.0 --backend-only --public --host 0.0.0.0`,
starts at login and restarts on crash. At the end it prints the **Backend
URL** (e.g. `http://192.168.1.50:8000`) and the **API key**. Save the key.

If macOS pops up _Do you want the application "node" to accept incoming
network connections?_, click **Allow**.

Options: `PORT=8100`, `API_KEY=...` (set or rotate), `UI_ORIGINS=...` (only
if your UI is not at `http://localhost:8000`), `SOURCE=git` to run your fork
instead of the npm package. Re-running is safe and keeps the key.

### A3. Sign Claude Code in on the Mac

In Terminal on the Mac, as the same user:

```bash
claude          # then type /login, finish in the browser, then /exit
claude auth status
```

On macOS the login is kept in the Keychain and the backend picks it up
automatically. If a conversation later says authentication is required (for
example, when you only ever log in over SSH and the Keychain is locked), use
a token instead: run `claude setup-token`, then in the UI (with the Mac
selected as the active backend) add a secret named `CLAUDE_CODE_OAUTH_TOKEN`
under **Settings → Secrets**.

### A4. Add the Mac in Sidekick on Windows

1. Check the Mac is reachable from Windows. In PowerShell:
   `curl.exe http://192.168.1.50:8000/server_info` should print JSON
   (a 401 also proves it's reachable).
2. In the Sidekick UI, open **Manage backends → Add a backend**:
   - **Host Name**: `mac-mini`
   - **Host**: `http://192.168.1.50:8000`
   - **Session API key**: the key from A2
3. Save. It should show **Connected**. If Chrome/Edge asks to allow access
   to devices on your local network, allow it.
4. Switch to `mac-mini` in the backend switcher, then **Settings → Agent**:
   Agent **ACP**, Preset **Claude Code**, Model _Agent default_. Save.
5. Start a conversation: "run `hostname` and `sw_vers`". It should answer
   from the Mac.

The LAN setup was checked against the backend-only stack bound to
`0.0.0.0`: requests to the machine's IP with the key return 200, without it
401, and the CORS preflight from `http://localhost:8000` is allowed for both
the agent-server and the automation backend.

### A5. Running it

```bash
tail -f ~/Library/Logs/sidekick-backend.log                # logs
launchctl kickstart -k gui/$(id -u)/com.sidekick.backend    # restart
launchctl bootout gui/$(id -u)/com.sidekick.backend         # stop until next login/re-run
bash setup-backend-mac.sh                                   # upgrade / repair
```

Conversations, settings and secrets live in `~/.openhands/` on the Mac.

### Do I need nginx / TLS on the LAN?

Not to get started. On your home network the backend speaks plain HTTP and
the API key travels unencrypted across your Wi-Fi, which is acceptable if
you trust the devices on it. Add encryption when:

- you want to reach the Mac **from outside your home**. Do not port-forward
  8000 on your router. Install [Tailscale](https://tailscale.com) on both the
  Windows PC and the Mac and use the Mac's Tailscale IP or name as the Host;
  traffic is encrypted and nothing is exposed to the internet. Run the script
  with `UI_ORIGINS` unchanged; nothing else differs.
- the network is shared (office, guest Wi-Fi, roommates), or
- you host the Sidekick UI itself on HTTPS. A page served over HTTPS cannot
  call an `http://` backend (mixed content), so every backend then needs
  HTTPS: use Part B's nginx + certbot, or `tailscale serve`.

## Part B: a Linux VM in the cloud

The VM gets a DNS name and nginx + Let's Encrypt in front of the backend.
It builds on [SELF_HOSTING.md](SELF_HOSTING.md) and
[ACP_AGENTS.md](ACP_AGENTS.md).

```mermaid
flowchart LR
    ui["Sidekick UI<br/>(laptop: http://localhost:8000)"]
    subgraph vm["VM: vm1.example.com"]
        nginx["nginx :443 (TLS)"]
        ingress["ingress 127.0.0.1:8000"]
        agent["agent-server :18000"]
        auto["automation :18001"]
        cc["Claude Code<br/>(ACP subprocess)"]
        nginx --> ingress
        ingress -- "/api, /sockets, /server_info" --> agent
        ingress -- "/api/automation" --> auto
        agent -- spawns --> cc
    end
    ui -- "HTTPS + X-Session-API-Key" --> nginx
```

### What you need

- An Ubuntu 22.04 / 24.04 VM (2 vCPU / 4 GB RAM is fine for one or two
  concurrent agents; more for parallel work), with SSH access as a sudoer.
- A DNS name for it, e.g. `vm1.example.com`, with an `A` record pointing to
  the VM's public IP. Check with `dig +short vm1.example.com`.
- A Claude Pro/Max subscription (or an Anthropic API key).
- Sidekick running somewhere you can open in a browser (see the project
  README; `npx @openhands/agent-canvas` on your laptop gives you
  `http://localhost:8000`).

### 1. Firewall at the cloud provider

In your provider's firewall (AWS security group, DigitalOcean Cloud
Firewall, Hetzner firewall, etc.) allow inbound:

| Port | From                                   | Why                                                   |
| ---- | -------------------------------------- | ----------------------------------------------------- |
| 22   | your IP                                | SSH                                                   |
| 80   | anywhere                               | Let's Encrypt HTTP-01 challenge, then redirect to 443 |
| 443  | your IP if you can, otherwise anywhere | the backend API                                       |

Everything else: deny. The script also enables `ufw` with the same rules
(set `ENABLE_UFW=0` to skip). Ports 8000, 18000 and 18001 bind to
`127.0.0.1` and must never be opened.

### 2. Run the setup script

SSH in and run (replace the domain and email):

```bash
curl -fsSLO https://raw.githubusercontent.com/usman087/Sidekick/main/scripts/vm/setup-backend-vm.sh
less setup-backend-vm.sh            # read it first
sudo DOMAIN=vm1.example.com EMAIL=you@example.com bash setup-backend-vm.sh
```

> Until this is merged, fetch it from the branch instead:
> `.../usman087/Sidekick/claude/project-thread-3ffb0m/scripts/vm/setup-backend-vm.sh`

It is idempotent: re-run it any time to change settings or repair the VM. It
keeps the existing API key unless you pass `API_KEY=...`.

What it does:

1. Installs Node.js 24, git, jq, nginx, certbot.
2. Creates an unprivileged `sidekick` user and installs `uv` and Claude Code
   for that user.
3. Writes `/etc/sidekick/backend.env` (mode 0640) with the API key and the
   host/CORS allow-lists (see [Why the allow-lists](#why-the-allow-lists)).
4. Installs the `sidekick-backend` systemd service running
   `npx @openhands/agent-canvas@1.50.0 --backend-only --public`.
5. Writes the nginx site, gets a Let's Encrypt certificate, redirects HTTP
   to HTTPS.
6. Waits for the backend and checks `https://<domain>/api/settings`.
7. Prints the **Backend URL** and **API key**. Save the key in a password
   manager now.

The first start takes a few minutes, because `uvx` downloads the
agent-server and automation packages.

#### Options

| Variable         | Default                                       | Use                                                                                                                                 |
| ---------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `UI_ORIGINS`     | `http://localhost:8000,http://127.0.0.1:8000` | Browser origin(s) of your Sidekick UI. Add a hosted UI, e.g. `UI_ORIGINS=http://localhost:8000,https://sidekick.example.com`.       |
| `SOURCE`         | `npm`                                         | `git` runs your fork (`REPO_URL`, `REPO_REF`) from `/opt/sidekick` instead of the npm package. Use it once you change the launcher. |
| `CANVAS_VERSION` | `1.50.0`                                      | npm version for `SOURCE=npm`.                                                                                                       |
| `API_KEY`        | keep / generate                               | Set or rotate the session API key.                                                                                                  |
| `SKIP_TLS=1`     | off                                           | No nginx/certbot; reach the VM over an SSH tunnel (see below).                                                                      |
| `SERVICE_USER`   | `sidekick`                                    | Account the agent runs as.                                                                                                          |

### 3. Sign Claude Code in on the VM (once per VM)

The agent-server starts Claude Code (`claude-agent-acp`) as the `sidekick`
user, so the login must belong to that user. Pick one:

**A. Subscription login (recommended)**

```bash
sudo -u sidekick -i claude
# inside Claude Code: /login → open the URL on your laptop → paste the code back
# then /exit
sudo -u sidekick -i claude auth status   # should say you're signed in
```

This writes `~sidekick/.claude/.credentials.json`, which Sidekick picks up
automatically. No restart needed.

**B. Long-lived token**

```bash
sudo -u sidekick -i claude setup-token
```

Copy the token. After step 4, with this VM selected as the active backend,
open **Settings → Secrets** and add `CLAUDE_CODE_OAUTH_TOKEN` with that value
(or paste it in the Claude Code credentials step of onboarding). Secrets are
stored per backend, so do this on each VM. Do not also set
`ANTHROPIC_BASE_URL`.

**C. API key**: add `ANTHROPIC_API_KEY` under **Settings → Secrets** the same
way. A subscription login, if present, takes priority over the key.

### 4. Add the VM in Sidekick

In your Sidekick UI:

1. Open **Manage backends → Add a backend**.
   - **Host Name**: something memorable, e.g. `vm1`.
   - **Host**: `https://vm1.example.com` (no trailing path).
   - **Session API key**: the key the script printed.
2. Save. The backend turns **Connected** (green) within a few seconds.
3. Pick `vm1` in the backend switcher.
4. **Settings → Agent**: Agent = **ACP**, Preset = **Claude Code**, Model =
   Agent default (or pick one). Save. If the login from step 3 worked,
   the credentials section shows that you're already signed in.
5. Start a conversation and ask something like "what machine are you on?
   run `hostname`". It should answer with the VM's hostname.

For each extra VM, repeat steps 1 to 4 with a new domain (`vm2...`). The UI
keeps all of them in the switcher; one backend is active at a time.

### Without a domain: SSH tunnel

Run the script with `SKIP_TLS=1`, then on your laptop:

```bash
ssh -N -L 8100:127.0.0.1:8000 ubuntu@<vm-ip>
```

Add the backend with Host `http://localhost:8100`. Use a different local port
per VM. If your UI is on 8000, that's the only constraint.

### Day-2 operations

```bash
systemctl status sidekick-backend          # is it running?
journalctl -u sidekick-backend -f          # live logs
sudo systemctl restart sidekick-backend    # after editing /etc/sidekick/backend.env
sudo DOMAIN=... EMAIL=... bash setup-backend-vm.sh   # upgrade / repair / reconfigure
sudo API_KEY="$(openssl rand -base64 32)" DOMAIN=... EMAIL=... bash setup-backend-vm.sh  # rotate key
```

- **Upgrade**: re-run with `CANVAS_VERSION=<new>` (or `SOURCE=git` after
  syncing the fork). Agent-server/automation versions come from that
  release's `config/defaults.json`.
- **Data**: conversations, settings and secrets live in
  `~sidekick/.openhands/`. Back that up if you care about history.
- **Workspaces**: the agent works under `~sidekick/.openhands/agent-canvas/workspaces`
  by default; clone repos there or point conversations at another directory
  the `sidekick` user owns.
- **Git push from the VM**: as the `sidekick` user, set up an SSH deploy key
  or `gh auth login` so the agent can push branches.
- **Certificates** renew automatically (certbot's systemd timer).

### Why the allow-lists

The ingress on `127.0.0.1:8000` refuses requests whose `Host` (or, for
writes and WebSockets, `Origin`) is not loopback, to block DNS rebinding.
nginx forwards your domain as `Host`, so without
`OH_ALLOWED_HOSTS=vm1.example.com` every request through nginx gets
**403 Forbidden**. The plain nginx example in SELF_HOSTING.md does not
mention this.

The script sets, in `/etc/sidekick/backend.env`:

- `OH_ALLOWED_HOSTS`: this VM's domain plus the host of every non-localhost
  entry in `UI_ORIGINS`.
- `OH_ALLOW_CORS_ORIGINS_<n>`: non-localhost UI origins, for the agent-server
  (localhost is always allowed).
- `AUTOMATION_CORS_ORIGINS`: all of `UI_ORIGINS`, for the automation backend.

These were checked against the backend-only stack with a forwarded
`Host: vm1.example.com`: authorized requests return 200, a wrong key 401, an
unlisted host 403, a write from a foreign `Origin` 403, and the CORS
preflight from `http://localhost:8000` is allowed.

## Troubleshooting

| Symptom                                         | Fix                                                                                                                                                                                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mac: Windows can't reach `http://<mac-ip>:8000` | Same Wi-Fi network (not a guest network with client isolation)? macOS firewall blocking `node` (System Settings → Network → Firewall → Options)? Is the service up: `curl http://127.0.0.1:8000/server_info` on the Mac. |
| Mac: backend gone after a reboot                | The LaunchAgent needs a logged-in session: turn on automatic login (A1).                                                                                                                                                 |
| Mac: agent stops overnight                      | The Mac slept. See A1 step 3.                                                                                                                                                                                            |
| Backend stays red in Manage backends            | Open `https://<domain>/server_info` in the browser; check the API key; check the browser console for CORS errors and add your UI origin to `UI_ORIGINS`, then re-run.                                                    |
| `403 Forbidden` from the domain                 | Domain missing from `OH_ALLOWED_HOSTS`. Re-run the script with the right `DOMAIN`.                                                                                                                                       |
| `502 Bad Gateway`                               | The service is down or still starting: `journalctl -u sidekick-backend -f`.                                                                                                                                              |
| certbot failed                                  | DNS not pointing at the VM yet, or port 80 closed. Fix and re-run.                                                                                                                                                       |
| Claude Code says authentication required        | Do step 3 as the `sidekick` user, not as root/ubuntu.                                                                                                                                                                    |
| Agent seems disconnected mid-run                | WebSockets blocked by something in front of nginx (e.g. a CDN proxy). Use DNS-only mode.                                                                                                                                 |
