---
name: finish
description: "Finish the current AltMachine task: definition of done, rebase, full checks, code-reviewer approval, evidence, PR with squash auto-merge."
disable-model-invocation: true
---

1. Check the definition of done in CLAUDE.md item by item. Anything failing goes back to /next step 4.
2. `git fetch` and `git rebase origin/main`; then run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`,
   `pnpm test:e2e`, `pnpm rust:fmt`, `pnpm rust:lint`, `pnpm rust:test`, `pnpm build` and `pnpm plan --check`. Fix failures
   (never by weakening a check).
3. Dispatch code-reviewer (and ux-reviewer for UI, security-auditor where CLAUDE.md requires) on the branch. Fix findings until
   code-reviewer approves.
4. Set "Definition of done verified" to Done and append the evidence after "evidence:" (commands run and results, review result,
   CI run link once available). Run `pnpm plan --update` and commit `chore(T-xx): definition of done verified`.
5. Push the branch (`git push -u origin <branch>`), open the PR with `.github/pull_request_template.md` filled in (task ID, what,
   why, requirements, how verified, screenshots for UI), put the PR link in the task's `PR:` field, and ask code-reviewer to post
   its "APPROVED by code-reviewer" comment on the PR.
6. Enable squash auto-merge (`gh pr merge <n> --squash --auto`, which asks first) so it merges once CI is green.
7. After merge, run /status: the task shows Done and the CI run on main produces the staging bundles.
