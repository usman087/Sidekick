# Factory

The always-on agents that work on the target repository
(`inspectnowai/Inspectai`). They run in the automation service on the Mac mini
hub and show up in Agent Canvas under **Automate**.

| Agent                   | Source                                                          | Trigger                                    | Suggested agent profile |
| ----------------------- | --------------------------------------------------------------- | ------------------------------------------ | ----------------------- |
| PR reviewer             | Built-in template **Automate → Templates → GitHub code review** | scheduled scan, every 5-10 min             | Codex                   |
| Issue to spec           | `automations/issue-to-spec.automation.json` (ours)              | every 10 min, issues labelled `needs-spec` | Claude Code             |
| Issue triage (optional) | Built-in template **GitHub issue triage**                       | schedule                                   | Claude Code             |
| Issue to PR (later)     | Built-in template **GitHub issue to PR**                        | schedule                                   | Claude Code             |

Agent Canvas already ships a mature GitHub code review template (it polls,
skips PRs whose checks aren't green, limits new reviews per scan, and keeps
per-repo state), so we use it instead of writing our own. Only the spec writer
is custom, because there is no GitHub "issue to spec" template.

## Why polling

GitHub event triggers need GitHub to reach the automation service over the
internet. The hub sits on home Wi-Fi, so everything starts as schedules that use
the GitHub API and labels to find work, and exits immediately when there is
nothing to do. Instant event triggers can come later through a tunnel to the
hub's `/api/automation/v1/events/...` endpoint.

## Labels on the target repo

- `needs-spec` (you add it) → spec writer comments a spec → `spec-ready`
- `needs-info`: set by the spec writer when an issue is too vague to spec
- `openhands-review` (template default trigger label): forces a review of a PR

## Install on the hub

1. Add the secret `GITHUB_PERSONAL_ACCESS_TOKEN` in Agent Canvas: a
   fine-grained token with access to `inspectnowai/Inspectai` (Contents: read,
   Pull requests: read and write, Issues: read and write). Both automations read
   this name.
2. Create the agent profiles you want (Claude Code, Codex) under **Agents**.
3. PR reviewer: **Automate → Templates → GitHub code review**, pick
   `inspectnowai/Inspectai`, the Codex profile, and a 5 or 10 minute schedule.
4. Spec writer: **Automate → Add Automation → Import automation**, choose
   `automations/issue-to-spec.automation.json`. Imports arrive disabled: set the
   Claude Code profile, then turn it on.
5. Optional: put them in a Factory called "sidekick2 factory".

`__tests__/factory/automation-files.test.ts` checks that the files in
`automations/` still parse with Agent Canvas's import format.
