# Git workflow

## 0. Repository

- Host: GitHub. Repository: https://github.com/fleveena-cpu/altmachine (owner `fleveena-cpu`), private (TBD: confirm visibility).
- Default branch: `main`. Git author: the name and email in your local git config (TBD: record them here).
- Agents use no GitHub account of their own. code-reviewer approves with a PR comment (D-05).
- Authentication is set up outside the repository (Git Credential Manager or `gh auth login`). Never tokens or passwords in files.

## 1. Branching model

Trunk-based. `main` is always releasable. Short-lived branches named `type/T-xx-short-name`:
`feat/T-04-svg-import`, `fix/T-20-...`, `docs/T-31-...`, `chore/...`, `hotfix/...`.

## 2. When to branch

At the start of every task, from an up-to-date `origin/main` (`/next` does this). One branch per task; never work on main.

## 3. Commits

After each small working step with relevant tests passing. One concern per commit. Conventional Commits with the task ID:
`feat(T-12): add character-counting streamer`. No secrets or generated files (.plan/, target/, dist/).

## 4. Pushing

After the first working commit and before review; open a draft PR early if useful. Force-push only your own task branch,
with `--force-with-lease`.

## 5. PRs and review

Everything reaches main through a PR of one task. The description states what, why, requirement and task IDs, and how it
was verified (template in .github/pull_request_template.md). There is no human PR approval: code-reviewer reviews every PR.
GitHub does not let a PR's author approve it, and the agent has no account of its own, so code-reviewer posts a comment starting
"APPROVED by code-reviewer", the evidence is recorded in the task file, and branch protection requires 0 approvals (D-05).

## 6. Merge to main only when

Verification has run and the evidence is in the task file; CI is green on Windows and Linux; code-reviewer approved with no open
comments; the branch is up to date with main; affected docs are updated. Merge method: squash. Use GitHub auto-merge
(`gh pr merge --squash --auto`) so the PR merges as soon as CI passes.

## 7. Never

Push to main; force-push main or shared branches; rewrite shared history; commit secrets; merge with failing CI; use `--no-verify`.

## 8. Releases and tags

Semantic Versioning with annotated tags `vMAJOR.MINOR.PATCH` on the release commit on main, starting at `v0.1.0`; `v1.0.0` is the
first stable release (owner decides). MAJOR for breaking changes, MINOR for features, PATCH for fixes (Conventional Commits:
`!`/BREAKING CHANGE -> major, feat -> minor, fix -> patch). Pre-releases: `v0.2.0-rc.1`. Tags are never moved or deleted.
The version in package.json, apps/desktop/src-tauri/Cargo.toml and tauri.conf.json matches the tag (the release workflow checks).
A tag builds the installers into a **draft** GitHub Release; only the owner publishes it.

## 9. Hotfixes and rollback

Branch `hotfix/...` from the released tag, same PR rules with faster review, merge back to main, tag a new patch version.
Roll back by reverting commits on main or pointing users to the previous release's installers (README, Deploy flow).

## 10. Rules for Claude Code

- One task, one branch. Subagents never commit or push.
- The owner's OK on a task in /next covers its branch, commits, push, PR and squash auto-merge once CI is green and code-reviewer
  has approved. Outside /next, the main session commits and pushes only when asked. Tags and releases always need the owner.
- Branch protection on main (required CI checks, no direct pushes, auto-merge allowed, 0 required approvals) is set in GitHub
  because local settings cannot enforce it. .claude/settings.json deny rules and hooks are a second layer.

## 11. Open items

- Confirm repository visibility and record the git author name/email here.
- Branch protection and auto-merge must be enabled by the owner in GitHub (README, After the first push).
