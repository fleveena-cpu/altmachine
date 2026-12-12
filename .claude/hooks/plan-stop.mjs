// Stop: recalculate the plan summary, then refresh the live view. No change when nothing changed.
import { runPlan } from "./lib.mjs";

runPlan(["--update"]);
runPlan(["--live"]);
process.exit(0);
