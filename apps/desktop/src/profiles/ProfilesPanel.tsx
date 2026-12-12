import { useState } from "react";
import type { MachineProfile, PlotterProcessProfile } from "@altmachine/core";
import { useProfiles } from "./useProfiles";
import { MachineProfileForm } from "./MachineProfileForm";
import { PlotterProfileForm } from "./PlotterProfileForm";
import styles from "./ProfilesPanel.module.css";

type ViewMode = "list" | "edit-machine" | "edit-plotter";

export function ProfilesPanel() {
  const [state, actions] = useProfiles();
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [editingMachineProfile, setEditingMachineProfile] = useState<MachineProfile | null>(null);
  const [editingPlotterProfile, setEditingPlotterProfile] = useState<PlotterProcessProfile | null>(
    null,
  );

  const handleNewMachineProfile = () => {
    setEditingMachineProfile({
      id: `machine-${Date.now()}`,
      name: "",
      type: "plotter",
      controller: "grbl",
      workArea: { width: 100, height: 100 },
      maxFeed: 1000,
      connection: { type: "serial", port: "COM1", baudRate: 115200 },
    });
    setViewMode("edit-machine");
  };

  const handleEditMachineProfile = (profile: MachineProfile) => {
    setEditingMachineProfile(profile);
    setViewMode("edit-machine");
  };

  const handleSaveMachineProfile = async (profile: MachineProfile) => {
    try {
      await actions.saveMachineProfile(profile);
      setViewMode("list");
      setEditingMachineProfile(null);
    } catch (e) {
      console.error("Failed to save machine profile:", e);
    }
  };

  const handleDuplicateMachineProfile = async (profile: MachineProfile) => {
    const newProfile: MachineProfile = {
      ...profile,
      id: `machine-${Date.now()}`,
      name: `${profile.name} (copy)`,
    };
    setEditingMachineProfile(newProfile);
    setViewMode("edit-machine");
  };

  const handleDeleteMachineProfile = async (profileId: string) => {
    if (window.confirm("Are you sure you want to delete this profile?")) {
      try {
        await actions.deleteMachineProfile(profileId);
      } catch (e) {
        console.error("Failed to delete machine profile:", e);
      }
    }
  };

  const handleNewPlotterProfile = () => {
    if (!state.selectedMachineId) return;
    setEditingPlotterProfile({
      id: `process-${Date.now()}`,
      machineProfileId: state.selectedMachineId,
      name: "",
      penControl: "z-axis",
      penUp: 5,
      penDown: 0,
      dwellMs: 100,
      drawFeed: 100,
      travelFeed: 500,
    });
    setViewMode("edit-plotter");
  };

  const handleEditPlotterProfile = (profile: PlotterProcessProfile) => {
    setEditingPlotterProfile(profile);
    setViewMode("edit-plotter");
  };

  const handleSavePlotterProfile = async (profile: PlotterProcessProfile) => {
    try {
      await actions.savePlotterProfile(profile);
      setViewMode("list");
      setEditingPlotterProfile(null);
    } catch (e) {
      console.error("Failed to save plotter profile:", e);
    }
  };

  const handleDuplicatePlotterProfile = async (profile: PlotterProcessProfile) => {
    const newProfile: PlotterProcessProfile = {
      ...profile,
      id: `process-${Date.now()}`,
      name: `${profile.name} (copy)`,
    };
    setEditingPlotterProfile(newProfile);
    setViewMode("edit-plotter");
  };

  const handleDeletePlotterProfile = async (profileId: string) => {
    if (window.confirm("Are you sure you want to delete this profile?")) {
      try {
        await actions.deletePlotterProfile(profileId);
      } catch (e) {
        console.error("Failed to delete plotter profile:", e);
      }
    }
  };

  if (state.loading) {
    return <div className={styles.panel}>Loading profiles...</div>;
  }

  if (state.error) {
    return <div className={styles.panel}>Error: {state.error}</div>;
  }

  // Guided first profile flow
  if (state.machineProfiles.length === 0 && viewMode === "list") {
    return (
      <div className={styles.panel}>
        <div className={styles.guidedFlow}>
          <h2>Create Your First Profile</h2>
          <p>
            Profiles store your machine settings and process parameters. Let's create a machine
            profile first.
          </p>
          <button className={styles.primaryButton} onClick={handleNewMachineProfile}>
            Create First Machine Profile
          </button>
        </div>
      </div>
    );
  }

  if (viewMode === "edit-machine" && editingMachineProfile) {
    return (
      <div className={styles.panel}>
        <button
          className={styles.backButton}
          onClick={() => {
            setViewMode("list");
            setEditingMachineProfile(null);
          }}
        >
          ← Back
        </button>
        <MachineProfileForm
          profile={editingMachineProfile}
          onSave={handleSaveMachineProfile}
          onCancel={() => {
            setViewMode("list");
            setEditingMachineProfile(null);
          }}
          validate={actions.validateMachineProfile}
        />
      </div>
    );
  }

  if (viewMode === "edit-plotter" && editingPlotterProfile) {
    return (
      <div className={styles.panel}>
        <button
          className={styles.backButton}
          onClick={() => {
            setViewMode("list");
            setEditingPlotterProfile(null);
          }}
        >
          ← Back
        </button>
        <PlotterProfileForm
          profile={editingPlotterProfile}
          onSave={handleSavePlotterProfile}
          onCancel={() => {
            setViewMode("list");
            setEditingPlotterProfile(null);
          }}
          validate={actions.validatePlotterProfile}
        />
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <h2>Machine Profiles</h2>
        <button className={styles.primaryButton} onClick={handleNewMachineProfile}>
          + New Machine
        </button>
      </div>

      <div className={styles.machineList}>
        {state.machineProfiles.map((profile) => (
          <div
            key={profile.id}
            className={`${styles.machineItem} ${
              state.selectedMachineId === profile.id ? styles.selected : ""
            }`}
            role="button"
            tabIndex={0}
            onClick={() => actions.selectMachine(profile.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                actions.selectMachine(profile.id);
              }
            }}
          >
            <div className={styles.profileHeader}>
              <h3>{profile.name}</h3>
              <span className={styles.type}>{profile.type}</span>
            </div>
            <p className={styles.details}>
              Work Area: {profile.workArea.width}mm × {profile.workArea.height}
              mm
            </p>
            <div className={styles.actions}>
              <button
                className={styles.iconButton}
                onClick={(e) => {
                  e.stopPropagation();
                  handleEditMachineProfile(profile);
                }}
                title="Edit"
              >
                ✎
              </button>
              <button
                className={styles.iconButton}
                onClick={(e) => {
                  e.stopPropagation();
                  handleDuplicateMachineProfile(profile);
                }}
                title="Duplicate"
              >
                ⎘
              </button>
              <button
                className={styles.iconButton}
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteMachineProfile(profile.id);
                }}
                title="Delete"
              >
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>

      {state.selectedMachineId && (
        <div className={styles.section}>
          <div className={styles.header}>
            <h2>Plotter Profiles</h2>
            <button className={styles.primaryButton} onClick={handleNewPlotterProfile}>
              + New Process
            </button>
          </div>

          <div className={styles.plotterList}>
            {state.plotterProfiles.length === 0 ? (
              <p className={styles.empty}>No plotter profiles yet. Create one to get started.</p>
            ) : (
              state.plotterProfiles.map((profile) => (
                <div key={profile.id} className={styles.plotterItem}>
                  <div className={styles.profileHeader}>
                    <h3>{profile.name}</h3>
                    <span className={styles.penControl}>{profile.penControl}</span>
                  </div>
                  <p className={styles.details}>
                    Draw: {profile.drawFeed} mm/min | Travel: {profile.travelFeed} mm/min | Dwell:{" "}
                    {profile.dwellMs}ms
                  </p>
                  <div className={styles.actions}>
                    <button
                      className={styles.iconButton}
                      onClick={() => handleEditPlotterProfile(profile)}
                      title="Edit"
                    >
                      ✎
                    </button>
                    <button
                      className={styles.iconButton}
                      onClick={() => handleDuplicatePlotterProfile(profile)}
                      title="Duplicate"
                    >
                      ⎘
                    </button>
                    <button
                      className={styles.iconButton}
                      onClick={() => handleDeletePlotterProfile(profile.id)}
                      title="Delete"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
