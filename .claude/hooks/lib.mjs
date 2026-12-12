// Shared helpers for Claude Code hooks. Node standard library only; runs on Windows and Linux.
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";

export function projectDir() {
  return process.env.CLAUDE_PROJECT_DIR || process.cwd();
}

export async function readStdinJson() {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  try {
    return JSON.parse(data || "{}");
  } catch {
    return {};
  }
}

export function runPlan(args) {
  return spawnSync(process.execPath, [path.join(projectDir(), "scripts", "plan.mjs"), ...args], {
    cwd: projectDir(),
    encoding: "utf8",
    windowsHide: true,
  });
}

export function currentBranch() {
  try {
    return execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: projectDir(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    }).trim();
  } catch {
    return "";
  }
}
