# Sidekick2

A private software factory built on OpenHands Agent Canvas: one web UI that
drives Claude Code and Codex agents on several machines, plus always-on agents
that review PRs and write specs for `inspectnowai/Inspectai`.

This repo is a copy of [usman087/Sidekick](https://github.com/usman087/Sidekick)
(itself Agent Canvas 1.53.0) with full git history, so upstream releases still
merge cleanly:

```sh
git remote add upstream https://github.com/OpenHands/OpenHands.git  # Agent Canvas lives here
git fetch upstream main && git merge upstream/main
```

## What's ours

| Path                                                                                            | What                                                             |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `SIDEKICK2.md`                                                                                  | This file                                                        |
| `factory/`                                                                                      | Automation definitions and how to install them                   |
| `machines/`                                                                                     | Which machine does what                                          |
| `src/components/features/fleet/`, `src/routes/fleet.tsx`, `src/hooks/query/use-fleet-status.ts` | Fleet sidebar: conversations grouped by machine, Manage machines |
| `scripts/vm/`, `docs/SIDEKICK_VM_BACKEND.md`                                                    | Backend setup for Macs and Linux VMs                             |

Everything else is upstream Agent Canvas. Upstream's GitHub workflows came
along with the history. Most are release, Docker and desktop jobs for
OpenHands; in a private repo they spend Actions minutes, so consider disabling
everything except `ci.yml` under **Actions** in the repo settings.

## Run

Node 24 and `uv` are required.

```sh
npm ci            # or: npm install && git checkout package-lock.json
npm run dev       # UI on http://localhost:8000, agent server :18000, automations :18001
```

Then choose Claude Code or Codex in onboarding. See `machines/README.md` for
the multi-machine setup and `factory/README.md` for the automations.
