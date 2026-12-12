---
name: next
description: Pick the next ready AltMachine task (or the task ID given), show it for the owner's go, then start it on its own branch and work it through its activities.
disable-model-invocation: true
argument-hint: "[task ID, or 'go for the next N']"
---

1. Pick the next ready task: Status Not started, every dependency Done (a `Depends: M1` means every M1 task), lowest ID first;
   or the task ID in $ARGUMENTS. Refuse to start while another task is In progress or In review, unless it is Blocked or the
   owner approves parallel work in separate worktrees with no overlapping likely files.
2. Show: task ID and title, acceptance criteria, trace (R/C/S), proposed owner, branch name `feat/T-xx-short-name`
   (`fix/`, `docs/`, `chore/` as fits), likely files. Wait for the owner's OK ("go"). A batch OK ("go for the next 3")
   is recorded in the decision log of docs/PLAN.md.
3. On OK: `git fetch` and branch from an up-to-date `origin/main` (`git switch -c <branch> origin/main`), or create a worktree
   for parallel work. Set `Started: <YYYY-MM-DD>` and `Branch:` in the task file, write the Approach (5 lines or fewer),
   run `pnpm plan --update`, commit `chore(T-xx): start task`.
4. Work: tests first where the task allows (dispatch test-writer for acceptance-criteria tests). Update activity facts as
   they happen: In progress before starting an activity, Steps as each step completes, Blocked with a reason in Notes the moment
   work stops, Done as soon as its check passes. Commit each status change together with the work it describes.
   UI tasks follow docs/ux and use only tokens and @altmachine/ui components. Security-sensitive changes go to security-auditor.
   After two failed attempts at the same problem, stop and follow "When stuck" in CLAUDE.md.
5. When every activity except the last is Done, run /finish. Record the outcome in the task file's Notes.

The owner's OK on a task covers its branch, commits, push, PR and squash auto-merge once CI is green and code-reviewer has approved.
Tags and releases always need the owner.
