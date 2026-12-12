# AltMachine

Offline desktop app for Windows and Linux. Open an SVG or DXF drawing, view and edit it, generate G-code for a pen plotter
(laser and CNC come in M2), edit the G-code, and send it to a GRBL machine over USB serial or the network, or save it for an SD card.

> Generator safety checks are advisory and do not replace your machine's own safeguards. Always be ready to stop the machine.

## Start here (Claude Code in VS Code)

1. Open this folder in VS Code and install the recommended extensions when prompted.
2. When VS Code asks to allow automatic tasks, allow it: the `plan:watch` task keeps `.plan/STATUS.md` live.
3. Open `.plan/STATUS.md` and run **Markdown: Open Locked Preview to the Side** to watch progress update.
4. Start Claude Code and paste:

   > Read CLAUDE.md, docs/PLAN.md, docs/ARCHITECTURE.md and docs/ux/. Then run /status and /next.

5. Before the first feature task, ask Claude Code to repeat the scaffold review with the project's own agent:
   > Use the code-reviewer agent to review the whole scaffold against docs/PLAN.md (Gate A/B decisions) and report findings.

## Run locally

Prerequisites (install once):

| Tool                              | Windows                                                                                                  | Linux (Ubuntu 22.04+)                                                                                                                                |
| --------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js 22 LTS or newer + pnpm 10 | nodejs.org installer, then `corepack enable`                                                             | same                                                                                                                                                 |
| Rust (stable, via rustup)         | rustup-init.exe (MSVC toolchain)                                                                         | `curl https://sh.rustup.rs -sSf \| sh`                                                                                                               |
| Build tools                       | Visual Studio C++ Build Tools ("Desktop development with C++"), WebView2 (preinstalled on Windows 10/11) | `sudo apt install libwebkit2gtk-4.1-dev build-essential libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev libudev-dev pkg-config file` |
| Git                               | Git for Windows (includes Git Bash, used by hooks)                                                       | `sudo apt install git`                                                                                                                               |

Commands:

| What                                            | Command                                                      |
| ----------------------------------------------- | ------------------------------------------------------------ |
| Install dependencies (also installs git hooks)  | `pnpm install`                                               |
| Run the app (Tauri window, Vite on port 1420)   | `pnpm dev`                                                   |
| Run the UI in a browser with the backend mocked | `pnpm dev:mock`                                              |
| All JS checks                                   | `pnpm check`                                                 |
| Unit / e2e / Rust tests                         | `pnpm test` · `pnpm test:e2e` · `pnpm rust:test`             |
| Build installers for this OS                    | `pnpm tauri:build`                                           |
| Local staging: build + health self-check        | `pnpm staging`                                               |
| Health check of a built app                     | `altmachine --self-check` (prints JSON, exit 0 when healthy) |

The first `pnpm test:e2e` needs `pnpm exec playwright install chromium`.

Serial ports: on Linux add yourself to the `dialout` group (`sudo usermod -aG dialout $USER`, then log out and in).
On Windows, CH340/CP210x USB adapters may need the vendor driver.

Logs: Windows `%LOCALAPPDATA%\com.altmachine.app\logs`, Linux `~/.local/share/com.altmachine.app/logs`.

## Environment variables

None are required. See `.env.example` for optional names (`ALTMACHINE_LOG`, `TAURI_DEV_HOST`). There are no secrets.

## Environments and deploy flow

| Environment | Where                                                                                                         | URL                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Local       | `pnpm dev`                                                                                                    | http://localhost:1420 (inside the Tauri window)     |
| Staging     | Bundles from the latest green CI run on `main` (GitHub > Actions > ci > artifacts), or `pnpm staging` locally | No URL (desktop app)                                |
| Production  | Installers in a published GitHub Release                                                                      | https://github.com/fleveena-cpu/altmachine/releases |

Flow: PR -> CI (Windows + Linux) -> squash merge to main -> CI builds the staging bundles -> owner tags `vX.Y.Z` ->
release workflow builds a **draft** release -> owner tests and publishes it. Rollback: point users to the previous release.

## After the first push (owner steps in GitHub)

1. Settings > Branches > Add rule for `main`: require a pull request (0 approvals), require status checks
   (the `checks`, `secret scan`, `dependency audit (cargo)` and `rust checks + bundles` jobs for both OSes, once they have run once),
   block force pushes. Settings > General: allow auto-merge and squash merging.
2. Settings > Code security: enable Dependabot alerts and security updates.
3. No secrets are needed. Code signing (backlog) will add secret names here when it is planned.

## Docs

- docs/PLAN.md: scope, requirements, progress summary, decisions
- docs/tasks/: one file per task with activities
- docs/ARCHITECTURE.md · docs/ux/ · docs/GIT_WORKFLOW.md · CLAUDE.md
