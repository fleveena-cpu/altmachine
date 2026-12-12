// PostToolUse (Edit/Write): format the changed file and lint it quickly. Exit 2 shows problems to Claude.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { projectDir, readStdinJson } from "./lib.mjs";

const input = await readStdinJson();
const file = input?.tool_input?.file_path;
if (!file || !fs.existsSync(file)) process.exit(0);

const root = projectDir();
const rel = path.relative(root, file);
if (rel.startsWith("..") || /(^|[\\/])(node_modules|target|dist|\.plan)[\\/]/.test(rel))
  process.exit(0);

// Run the tools' JS entry points with this Node binary: no shell, works the same on Windows and Linux.
const PRETTIER = path.join(root, "node_modules", "prettier", "bin", "prettier.cjs");
const ESLINT = path.join(root, "node_modules", "eslint", "bin", "eslint.js");
const run = (cmd, args) => spawnSync(cmd, args, { cwd: root, encoding: "utf8", windowsHide: true });

const problems = [];
if (/\.(ts|tsx|js|mjs|json|css|md|ya?ml)$/.test(file)) {
  const r = run(process.execPath, [PRETTIER, "--write", "--log-level", "warn", file]);
  if (r.status !== 0) problems.push(r.stderr || r.stdout);
}
if (/\.(ts|tsx|js|mjs)$/.test(file)) {
  const r = run(process.execPath, [ESLINT, "--max-warnings=0", file]);
  if (r.status !== 0) problems.push(r.stdout || r.stderr);
}
if (file.endsWith(".rs")) {
  const r = run("rustfmt", ["--edition", "2024", file]);
  if (r.status !== 0) problems.push(r.stderr);
}
if (problems.length) {
  process.stderr.write(`Lint/format problems in ${rel}:\n${problems.join("\n")}\n`);
  process.exit(2);
}
process.exit(0);
