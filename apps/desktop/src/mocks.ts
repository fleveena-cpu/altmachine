import { mockIPC } from "@tauri-apps/api/mocks";
import type { MachineProfile, PlotterProcessProfile } from "@altmachine/core";
import type { Health } from "./lib/ipc";

/** Backend mocks for end-to-end tests in the browser (vite --mode e2e). Not bundled in production. */
export function installMocks(): void {
  // In-memory profile store so save/delete are reflected in subsequent lists.
  const machineProfiles: MachineProfile[] = [];
  const plotterProfiles: PlotterProcessProfile[] = [];

  mockIPC((cmd, args) => {
    const a = (args ?? {}) as Record<string, unknown>;

    if (cmd === "list_machine_profiles") return machineProfiles;
    if (cmd === "list_plotter_profiles") {
      return plotterProfiles.filter((p) => p.machineProfileId === a.machineId);
    }
    if (cmd === "save_machine_profile") {
      const profile = a.profile as MachineProfile;
      const i = machineProfiles.findIndex((p) => p.id === profile.id);
      if (i >= 0) machineProfiles[i] = profile;
      else machineProfiles.push(profile);
      return profile;
    }
    if (cmd === "save_plotter_profile") {
      const profile = a.profile as PlotterProcessProfile;
      const i = plotterProfiles.findIndex((p) => p.id === profile.id);
      if (i >= 0) plotterProfiles[i] = profile;
      else plotterProfiles.push(profile);
      return profile;
    }
    if (cmd === "delete_machine_profile") {
      const i = machineProfiles.findIndex((p) => p.id === a.profileId);
      if (i >= 0) machineProfiles.splice(i, 1);
      return null;
    }
    if (cmd === "delete_plotter_profile") {
      const i = plotterProfiles.findIndex((p) => p.id === a.profileId);
      if (i >= 0) plotterProfiles.splice(i, 1);
      return null;
    }
    if (cmd === "validate_machine_profile" || cmd === "validate_plotter_profile") {
      // The real backend returns an error string on failure; the mock accepts.
      return null;
    }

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
