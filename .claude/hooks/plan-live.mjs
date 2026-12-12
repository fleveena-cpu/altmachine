// PostToolUse (Edit/Write/Bash) and SubagentStop: refresh .plan/STATUS.md. Local only, never blocks.
import { runPlan } from "./lib.mjs";

runPlan(["--live"]);
process.exit(0);
