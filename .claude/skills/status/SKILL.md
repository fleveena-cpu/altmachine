---
name: status
description: Show AltMachine's live progress (milestones, requirements, tasks, activities), open PRs with CI and review state, and flags. Use when the user asks for status or progress.
allowed-tools: Read Grep Glob Bash(node scripts/plan.mjs *) Bash(pnpm plan *) Bash(gh pr list *) Bash(gh pr view *) Bash(gh pr checks *) Bash(git log *) Bash(git branch *) Bash(git fetch *) Bash(git tag *)
---

Only the main session runs this.

1. Run `pnpm plan --check`, then `pnpm plan --live --fetch`. This reads docs/tasks/ from every local worktree (uncommitted edits too),
   local and remote task branches, and main, and refreshes `.plan/STATUS.md`.
2. Read GitHub: `gh pr list --state open --json number,title,headRefName,statusCheckRollup,reviewDecision,url`,
   PRs merged since the last update, branches per task, the latest tag (`git tag --sort=-v:refname`), and the
   latest CI run on main (staging bundles). If `gh` is not signed in, say so and continue with git only.
3. Compute live status and % per task from its newest version (its branch if unmerged, else main), exactly as
   `.plan/STATUS.md` shows. Flag: open PR with failing CI or requested changes; branch without Started; 100% with no PR;
   merged task with empty evidence in "Definition of done verified"; Blocked for over two days; an In progress
   activity with no change for over a day; CI on main failing (staging bundles broken).
4. Record facts only (PR links in the task's PR field, evidence) in the task files on the right branch, then run `pnpm plan --update`.
5. Report, briefly: overall, milestone and requirement %; counts per status; in flight with %; blocked and why; flags;
   the next ready task; and which files you changed.
