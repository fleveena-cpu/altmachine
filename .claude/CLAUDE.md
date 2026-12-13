# AltMachine

Offline desktop app (Windows + Linux): open SVG/DXF, view and edit, generate G-code for a plotter (M1; laser and CNC in M2),
edit it, send it over USB serial or network, or save it for an SD card. Plan: docs/PLAN.md. Architecture: docs/ARCHITECTURE.md.
UX: docs/ux/. Git: docs/GIT_WORKFLOW.md. Live progress: .plan/STATUS.md.

## Commands

- Install: `pnpm install` · Dev (Tauri window): `pnpm dev` · Dev in browser with mocked backend: `pnpm dev:mock`
- Checks: `pnpm lint` · `pnpm format:check` · `pnpm typecheck` · `pnpm test` · `pnpm test:e2e` · `pnpm rust:fmt` · `pnpm rust:lint` · `pnpm rust:test` · all JS checks: `pnpm check`
- Build: `pnpm build` (web) · `pnpm tauri:build` (installers) · `pnpm staging` (build + `--self-check`)
- Plan: `pnpm plan --update` · `pnpm plan --check` · `pnpm plan --live` · `pnpm plan --watch`

## Architecture map (C-xx in docs/ARCHITECTURE.md)

- `apps/desktop/src` React UI: C-01 Workspace, C-04 2D editor, C-07 G-code editor. `src/lib/ipc.ts` is the only place that calls Rust.
- `packages/core` pure TS: C-02 document model (mm only), C-03 importers, C-06 G-code generator + checks. No file, network or OS access.
- `packages/ui` design tokens (`tokens.css`) and base components. Feature code imports from `@altmachine/ui` only.
- `apps/desktop/src-tauri` Rust: C-05 profiles, C-08 machine link, C-09 logging + health. Commands in `src/lib.rs`.
- Tests: `*.test.ts` next to code; `tests/e2e` Playwright (mocked backend, axe); `fixtures/` (SVG, DXF, golden G-code); cargo tests in Rust modules.

## Conventions

- All lengths are millimetres internally; convert only at import and display. Feeds in mm/min.
- TypeScript strict; no `any` without a comment saying why. Rust: clippy clean with `-D warnings`.
- The G-code generator is a pure, deterministic function; same input gives byte-identical output.
- UI calls Rust only through typed commands; never run a shell; new Tauri permissions need a decision entry.
- Conventional Commits with the task ID: `feat(T-04): parse SVG viewBox units`.

## Do not

- Weaken G-code safety checks (pen up on travel, bounds) or change golden files without a decision entry and the owner's review.
- Log file contents, G-code bodies, paths outside the app folder, or personal data.
- Read or write `.env*` or key files; add secrets anywhere. Names only in `.env.example`.
- Push to main, force-push, use `--no-verify`, or merge with failing CI.
- Add features outside the current task; new ideas go to the backlog in docs/PLAN.md.

## Speed rules

- Small tasks, one PR each. Tests for every acceptance criterion plus the e2e journey and smoke test.
- security-auditor for importers, machine link, Tauri capabilities/commands and new dependencies.
- Independent tasks may run in parallel git worktrees (one per task, never two agents on one branch).
- Permission rules and hooks in .claude/ are a convenience layer, not a security boundary; branch protection and CI are.

## Task loop

- `/next` picks the next ready task and waits for the owner's "go"; `/finish` runs the definition of done, review and PR.
- `/status` shows the live picture; `/learn` turns a repeated mistake into a rule or check.
- The owner's go on a task covers its branch, commits, push, PR and squash auto-merge after CI is green and code-reviewer approved. Tags and releases need the owner.

## Definition of done (checked by /finish)

- Every acceptance criterion met and covered by a test; the core-journey e2e test and smoke test still pass.
- Lint, format, typecheck, unit, e2e, cargo fmt/clippy/test, build, `plan --check`, dependency and secret scans green in CI on Windows and Linux.
- Docs touched by the change updated (ARCHITECTURE.md, docs/ux, README); a decision entry for any significant choice.
- code-reviewer approved ("APPROVED by code-reviewer" comment), findings resolved.
- After merge: the CI run on main builds the staging bundles and `--self-check` passes (checked by /status; a failure becomes a fix task).
- UI tasks also: flow and every screen state from SCREENS.md, tokens and base components only, keyboard access, axe passes, screenshots at 1366x768 and 1920x1080. Visual polish is not part of done.

## Security minimum

- Every import is untrusted: size and entity limits, no external references or script execution, errors not panics.
- Validate every Tauri command argument in Rust. Minimal capabilities. Strict CSP in tauri.conf.json.
- Lockfiles committed (pnpm-lock.yaml, Cargo.lock); Dependabot on; dependency and secret scanning in CI.
- No personal data is stored. If that ever changes, stop and ask: it needs docs/data-protection.md first.

## UX rules

- Feature code uses tokens (`var(--am-*)`) and `@altmachine/ui` components only; ESLint blocks raw colours in apps/.
- A missing component is added to packages/ui and docs/ux/DESIGN_SYSTEM.md first, as its own activity.
- Every screen implements all states in docs/ux/SCREENS.md; flow or screen changes update docs/ux in the same PR.
- Semantic markup, keyboard access for every action, visible focus, labels on inputs, status never colour-only.
- e2e runs axe (WCAG 2.2 AA) on every M1 screen state and saves screenshots; /finish attaches them to the PR.
- Polish (brand, dark mode, motion) waits for M3; usability problems are M1 bugs.

## Architecture rules

- Code follows docs/ARCHITECTURE.md. A change to components, data model, interfaces, sign-in or environments updates that file first, gets the owner's explicit yes and a decision entry, then the code changes.
- code-reviewer flags any diff that departs from ARCHITECTURE.md.

## When stuck

- After two failed attempts at the same problem: record what was tried, what was observed and the best hypothesis in the task's Notes, set Blocked with a reason, and ask the owner.
- Never make a check pass by weakening it: no deleted or skipped tests, no type or lint suppressions, no lowered thresholds, no `--no-verify`. Exceptions need the owner's approval and a recorded reason.
- A task bigger than planned is split: new activities in the same task, or a new task with owner approval. Recorded decisions are not reopened without a new decision entry.

## Plan rules

- docs/PLAN.md is the source of truth; only the main session edits it. Subagents report; the agent working a task updates only that task's activity Status and Steps.
- Never type a % or status. Change facts when they happen: activity In progress before starting, Steps as they finish, Done when its check passes (committed with the work); Started when a task starts; Blocked or Dropped with a reason. Run `pnpm plan --update` after every plan change; hooks and CI run `plan --check`.
- New work inside a task becomes new activities; new tasks are a scope change needing the owner's approval, otherwise backlog.
- A subagent report lists every file changed with a one-line summary, verification run, final status (Done, In review, Blocked) and any blocker.
- A task is Done only when it reaches main with every activity Done; "Definition of done verified" carries the evidence. If verification could not run, leave it open and say why in Notes.
- Requirements are never deleted: mark Dropped with a reason in the change log. Changed requirements keep their ID, get a change-log entry and owner approval.
- Record scope changes, blockers, skill changes and dropped items in the change log. Releases: the owner decides; tag vX.Y.Z and record version and tasks in the plan.
- Before closing a release, confirm every requirement in it is verified or Dropped and report gaps.

## Skills

- Project: /status, /next, /finish, /learn (.claude/skills/). No other Claude skills are confirmed for this project.
- Agents: explorer, code-reviewer, test-writer, ux-reviewer, security-auditor (.claude/agents/).

Scaffold version: 2026-12-12
