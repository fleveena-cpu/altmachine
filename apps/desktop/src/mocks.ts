import { mockIPC } from "@tauri-apps/api/mocks";
import type { Health } from "./lib/ipc";

/** Backend mocks for end-to-end tests in the browser (vite --mode e2e). Not bundled in production. */
export function installMocks(): void {
  mockIPC((cmd) => {
    if (cmd === "health") {
      const health: Health = {
        status: "ok",
        version: "0.1.0",
        runId: "e2e",
        checks: [
          { name: "log_dir_writable", ok: true, detail: "mock" },
          { name: "serial_enumeration", ok: true, detail: "0 ports (mock)" },
        ],
      };
      return health;
    }
    if (cmd === "log_frontend_error") return null;
    throw new Error(`Unmocked command: ${cmd}`);
  });
}
