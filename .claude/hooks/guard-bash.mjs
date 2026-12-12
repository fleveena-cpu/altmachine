// PreToolUse (Bash): block --no-verify, force pushes and pushes to main. Exit 2 blocks the call;
// stderr is the reason Claude sees. Convenience layer only: branch protection and CI are the real gate.
import { currentBranch, readStdinJson } from "./lib.mjs";

const input = await readStdinJson();
const cmd = String(input?.tool_input?.command || "");

const block = (reason) => {
  process.stderr.write(
    `Blocked by .claude/hooks/guard-bash.mjs: ${reason}. See docs/GIT_WORKFLOW.md.\n`,
  );
  process.exit(2);
};

if (/--no-verify\b/.test(cmd))
  block("--no-verify skips the git hooks; fix the failing check instead");
for (const part of cmd.split(/&&|\|\||;|\n/)) {
  const p = part.trim();
  if (!/^git(\s+-C\s+\S+|\s+-c\s+\S+)*\s+push\b/.test(p)) continue;
  if (/(^|\s)(--force|-f)(\s|$)/.test(p) || /\s\+\S+/.test(p))
    block("force-push is not allowed (use --force-with-lease on your own task branch only)");
  if (/(^|[\s:])(refs\/heads\/)?main(\s|$)/.test(p))
    block("pushing to main is not allowed; open a PR");
  if (/--force-with-lease/.test(p) && currentBranch() === "main") block("never rewrite main");
  if (/\bpush(\s+(-u|--set-upstream))?(\s+origin)?\s*$/.test(p) && currentBranch() === "main")
    block("you are on main; create a task branch and open a PR");
}
process.exit(0);
