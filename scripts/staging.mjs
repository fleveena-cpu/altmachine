// Local staging: build the installers for this OS, then run the built app's --self-check (health JSON, exit 0 when healthy).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = (command) => {
  // One command string with shell: true (pnpm is a .cmd shim on Windows); no user input is interpolated.
  const r = spawnSync(command, { cwd: root, stdio: "inherit", shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

run("pnpm tauri:build");
const exe = path.join(
  root,
  "apps",
  "desktop",
  "src-tauri",
  "target",
  "release",
  process.platform === "win32" ? "altmachine.exe" : "altmachine",
);
if (!fs.existsSync(exe)) {
  console.error(`staging: built app not found at ${exe}`);
  process.exit(1);
}
console.log(`staging: running ${exe} --self-check`);
const r = spawnSync(exe, ["--self-check"], { stdio: "inherit" });
console.log(r.status === 0 ? "staging: health OK" : "staging: health check FAILED");
const bundles = path.join(root, "apps", "desktop", "src-tauri", "target", "release", "bundle");
console.log(`staging: installers are in ${bundles}`);
process.exit(r.status ?? 1);
