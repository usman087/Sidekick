# Machines

How each computer in the factory is set up. The scripts live under
`scripts/vm/` and the full guide is `docs/SIDEKICK_VM_BACKEND.md` (kept in the
upstream layout so upstream merges stay clean).

| Machine                | Role                                                 | Setup                                                                   |
| ---------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------- |
| Mac mini (home Wi-Fi)  | Hub: Agent Canvas UI, automation service, backend #1 | `npm run dev` with `OH_BIND_HOST=0.0.0.0`; always-on service is phase 2 |
| Windows PC (corporate) | Browser only: opens `http://<mac-mini-ip>:8000`      | nothing to install                                                      |
| Linux VM (planned)     | Extra backend                                        | `scripts/vm/setup-backend-vm.sh`                                        |
| Another Mac            | Extra backend                                        | `scripts/vm/setup-backend-mac.sh`                                       |

Every backend runs `agent-canvas --backend-only`, and you add it in the UI under
**Manage machines**. Claude Code on macOS needs `CLAUDE_CODE_OAUTH_TOKEN` (from
`claude setup-token`) saved as a secret, because the Keychain login isn't visible
to the agent subprocess. Codex needs `codex login` once on each machine.
