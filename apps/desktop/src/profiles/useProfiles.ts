import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState, useCallback } from "react";
import type {
  MachineProfile,
  PlotterProcessProfile,
  ProfileValidationError,
} from "@altmachine/core";

export interface UseProfilesState {
  machineProfiles: MachineProfile[];
  plotterProfiles: PlotterProcessProfile[];
  selectedMachineId: string | null;
  selectedPlotterId: string | null;
  loading: boolean;
  error: string | null;
}

export interface UseProfilesActions {
  loadProfiles: () => Promise<void>;
  saveMachineProfile: (profile: MachineProfile) => Promise<MachineProfile>;
  savePlotterProfile: (profile: PlotterProcessProfile) => Promise<PlotterProcessProfile>;
  deleteMachineProfile: (profileId: string) => Promise<void>;
  deletePlotterProfile: (profileId: string) => Promise<void>;
  selectMachine: (machineId: string | null) => void;
  selectPlotter: (plotterId: string | null) => void;
  validateMachineProfile: (profile: MachineProfile) => Promise<ProfileValidationError[]>;
  validatePlotterProfile: (profile: PlotterProcessProfile) => Promise<ProfileValidationError[]>;
}

export function useProfiles(): [UseProfilesState, UseProfilesActions] {
  const [machineProfiles, setMachineProfiles] = useState<MachineProfile[]>([]);
  const [plotterProfiles, setPlotterProfiles] = useState<PlotterProcessProfile[]>([]);
  const [selectedMachineId, setSelectedMachineId] = useState<string | null>(null);
  const [selectedPlotterId, setSelectedPlotterId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProfiles = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const machines = await invoke<MachineProfile[]>("list_machine_profiles");
      setMachineProfiles(machines);
      if (machines.length > 0 && !selectedMachineId) {
        setSelectedMachineId(machines[0].id);
      }
    } catch (e) {
      setError(String(e));
      console.error("Failed to load profiles:", e);
    } finally {
      setLoading(false);
    }
  }, [selectedMachineId]);

  const loadPlotterProfiles = useCallback(async (machineId: string) => {
    try {
      const plotters = await invoke<PlotterProcessProfile[]>("list_plotter_profiles", {
        machineId,
      });
      setPlotterProfiles(plotters);
      // Keep the selection valid for this machine: auto-pick the first process profile, and
      // clear it if the one selected no longer exists (deleted, or the machine changed).
      setSelectedPlotterId((prev) =>
        prev && plotters.some((p) => p.id === prev) ? prev : (plotters[0]?.id ?? null),
      );
    } catch (e) {
      console.error("Failed to load plotter profiles:", e);
    }
  }, []);

  useEffect(() => {
    // Wrap async operation in an IIFE to avoid calling async useEffect directly
    void (async () => {
      await loadProfiles();
    })();
  }, [loadProfiles]);

  useEffect(() => {
    if (selectedMachineId) {
      void (async () => {
        await loadPlotterProfiles(selectedMachineId);
      })();
    }
  }, [selectedMachineId, loadPlotterProfiles]);

  const saveMachineProfile = useCallback(
    async (profile: MachineProfile): Promise<MachineProfile> => {
      try {
        const saved = await invoke<MachineProfile>("save_machine_profile", {
          profile,
        });
        await loadProfiles();
        return saved;
      } catch (e) {
        const errorMsg = String(e);
        setError(errorMsg);
        throw e;
      }
    },
    [loadProfiles],
  );

  const savePlotterProfile = useCallback(
    async (profile: PlotterProcessProfile): Promise<PlotterProcessProfile> => {
      try {
        const saved = await invoke<PlotterProcessProfile>("save_plotter_profile", { profile });
        if (selectedMachineId) {
          await loadPlotterProfiles(selectedMachineId);
        }
        return saved;
      } catch (e) {
        const errorMsg = String(e);
        setError(errorMsg);
        throw e;
      }
    },
    [selectedMachineId, loadPlotterProfiles],
  );

  const deleteMachineProfile = useCallback(
    async (profileId: string) => {
      try {
        await invoke("delete_machine_profile", { profileId });
        await loadProfiles();
      } catch (e) {
        setError(String(e));
        throw e;
      }
    },
    [loadProfiles],
  );

  const deletePlotterProfile = useCallback(
    async (profileId: string) => {
      try {
        await invoke("delete_plotter_profile", { profileId });
        if (selectedMachineId) {
          await loadPlotterProfiles(selectedMachineId);
        }
      } catch (e) {
        setError(String(e));
        throw e;
      }
    },
    [selectedMachineId, loadPlotterProfiles],
  );

  const validateMachineProfile = useCallback(
    async (profile: MachineProfile): Promise<ProfileValidationError[]> => {
      try {
        await invoke("validate_machine_profile", { profile });
        return [];
      } catch (e) {
        const errorStr = String(e);
        try {
          return JSON.parse(errorStr);
        } catch {
          return [{ field: "name", message: errorStr }];
        }
      }
    },
    [],
  );

  const validatePlotterProfile = useCallback(
    async (profile: PlotterProcessProfile): Promise<ProfileValidationError[]> => {
      try {
        await invoke("validate_plotter_profile", { profile });
        return [];
      } catch (e) {
        const errorStr = String(e);
        try {
          return JSON.parse(errorStr);
        } catch {
          return [{ field: "name", message: errorStr }];
        }
      }
    },
    [],
  );

  return [
    {
      machineProfiles,
      plotterProfiles,
      selectedMachineId,
      selectedPlotterId,
      loading,
      error,
    },
    {
      loadProfiles,
      saveMachineProfile,
      savePlotterProfile,
      deleteMachineProfile,
      deletePlotterProfile,
      selectMachine: setSelectedMachineId,
      selectPlotter: setSelectedPlotterId,
      validateMachineProfile,
      validatePlotterProfile,
    },
  ];
}
