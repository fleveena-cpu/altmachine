// PreToolUse guard for subagents, wired from their frontmatter `hooks`.
//   node agent-guard.mjs reviewer-bash   -> code-reviewer: read-only git/gh and check commands only
//   node agent-guard.mjs tests-bash      -> test-writer: only the confirmed test commands
//   node agent-guard.mjs tests-write     -> test-writer: write only test and fixture files
// Exit 2 blocks the call; stderr is the reason the agent sees.
import path from "node:path";
import { projectDir, readStdinJson } from "./lib.mjs";

const mode = process.argv[2];
const input = await readStdinJson();
const block = (reason) => {
  process.stderr.write(`Blocked by agent-guard (${mode}): ${reason}\n`);
  process.exit(2);
};

const REVIEWER_BASH = [
  /^git (status|diff|log|show|branch|rev-parse|merge-base|ls-files|blame)\b/,
  /^gh pr (view|diff|checks|list|review|comment)\b/,
  /^pnpm (lint|typecheck|test|test:e2e|rust:lint|rust:test|rust:fmt|format:check)( |$)/,
  /^pnpm plan --check$/,
  /^node scripts\/plan\.mjs --check$/,
];
const TEST_BASH = [
  /^pnpm test( |$)/,
  /^pnpm test:e2e( |$)/,
  /^pnpm rust:test$/,
  /^cargo test( |$)/,
];
const TEST_PATHS = [
  /^tests\//,
  /^fixtures\//,
  /\.test\.(ts|tsx)$/,
  /^apps\/desktop\/src\/mocks\.ts$/,
  /^apps\/desktop\/src-tauri\/tests\//,
];

function checkBash(allowed) {
  const cmd = String(input?.tool_input?.command || "").trim();
  // A single-quoted --body '...' is literal to the shell (no expansion), so its content may hold any characters.
  const shellPart = cmd.replace(/\s--body\s+'[^']*'\s*$/, " --body ''");
  if (/[;&|`$><\n]/.test(shellPart))
    block(
      "chained commands, pipes, redirects and substitutions are not allowed (put PR text in a single-quoted --body '...')",
    );
  if (!allowed.some((re) => re.test(cmd)))
    block(`"${cmd}" is outside this agent's allowed commands`);
}

if (mode === "reviewer-bash") checkBash(REVIEWER_BASH);
else if (mode === "tests-bash") checkBash(TEST_BASH);
else if (mode === "tests-write") {
  const file = input?.tool_input?.file_path;
  if (!file) block("no file path");
  const rel = path
    .relative(projectDir(), path.resolve(projectDir(), file))
    .split(path.sep)
    .join("/");
  if (rel.startsWith("..") || !TEST_PATHS.some((re) => re.test(rel)))
    block(
      `${rel} is outside test-writer's write scope (tests/, fixtures/, *.test.ts(x), src/mocks.ts, src-tauri/tests/)`,
    );
  // Rust unit tests live inside src files; test-writer proposes them to the main session instead.
} else block(`unknown mode ${mode}`);
process.exit(0);
