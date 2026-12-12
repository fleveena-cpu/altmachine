// SessionStart: check the plan, refresh the live view, and give Claude the progress summary as context.
import fs from "node:fs";
import path from "node:path";
import { projectDir, runPlan } from "./lib.mjs";

const check = runPlan(["--check"]);
runPlan(["--live"]);
const lines = [];
lines.push(
  check.status === 0 ? "plan --check: OK" : `plan --check FAILED:\n${check.stderr.trim()}`,
);
try {
  const status = fs.readFileSync(path.join(projectDir(), ".plan", "STATUS.md"), "utf8");
  const head = status.split("## Requirements")[0];
  lines.push(head.trim());
} catch {
  // no live view yet
}
lines.push("Next: run /status for the full picture or /next to start the next ready task.");
process.stdout.write(lines.join("\n\n").slice(0, 9000) + "\n");
process.exit(0);
