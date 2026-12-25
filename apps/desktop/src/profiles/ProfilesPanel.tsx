import { useState } from "react";
import { ArrowLeft, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { AmDialog, Button, IconButton } from "@altmachine/ui";
import type {
  CncProcessProfile,
  LaserProcessProfile,
  MachineProfile,
  PlotterProcessProfile,
} from "@altmachine/core";
import type { UseProfilesActions, UseProfilesState } from "./useProfiles";
import { MachineProfileForm } from "./MachineProfileForm";
import { PlotterProfileForm } from "./PlotterProfileForm";
import { LaserProfileForm } from "./LaserProfileForm";
import { CncProfileForm } from "./CncProfileForm";
import styles from "./ProfilesPanel.module.css";

type ViewMode = "list" | "edit-machine" | "edit-plotter" | "edit-laser" | "edit-cnc";

type PendingDelete = { kind: "machine" | "plotter" | "laser" | "cnc"; id: string };

export interface ProfilesPanelProps {
  state: UseProfilesState;
  actions: UseProfilesActions;
}

/** S-02 Profiles panel (C-05): machine and process profiles, with selection for S-03/S-04. */
export function ProfilesPanel({ state, actions }: ProfilesPanelProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [editingMachineProfile, setEditingMachineProfile] = useState<MachineProfile | null>(null);
  const [isNewMachineProfile, setIsNewMachineProfile] = useState(false);
  const [editingPlotterProfile, setEditingPlotterProfile] = useState<PlotterProcessProfile | null>(
    null,
  );
  const [editingLaserProfile, setEditingLaserProfile] = useState<LaserProcessProfile | null>(null);
  const [editingCncProfile, setEditingCncProfile] = useState<CncProcessProfile | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const newId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

  const selectedMachine =
    state.machineProfiles.find((m) => m.id === state.selectedMachineId) ?? null;

  const handleNewMachineProfile = () => {
    setEditingMachineProfile({
      id: newId("machine"),
      name: "",
      type: "plotter",
      controller: "grbl",
      workArea: { width: 100, height: 100 },
      maxFeed: 1000,
      connection: { type: "serial", port: "COM1", baudRate: 115200 },
    });
    setIsNewMachineProfile(true);
    setViewMode("edit-machine");
  };

  const handleEditMachineProfile = (profile: MachineProfile) => {
    setEditingMachineProfile(profile);
    setIsNewMachineProfile(false);
    setViewMode("edit-machine");
  };

  const handleSaveMachineProfile = async (profile: MachineProfile) => {
    await actions.saveMachineProfile(profile);
    setViewMode("list");
    setEditingMachineProfile(null);
  };

  const handleDuplicateMachineProfile = (profile: MachineProfile) => {
    setEditingMachineProfile({ ...profile, id: newId("machine"), name: `${profile.name} (copy)` });
    setIsNewMachineProfile(true);
    setViewMode("edit-machine");
  };

  const handleNewPlotterProfile = () => {
    if (!state.selectedMachineId) return;
    setEditingPlotterProfile({
      id: newId("process"),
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
    await actions.savePlotterProfile(profile);
    setViewMode("list");
    setEditingPlotterProfile(null);
  };

  const handleDuplicatePlotterProfile = (profile: PlotterProcessProfile) => {
    setEditingPlotterProfile({ ...profile, id: newId("process"), name: `${profile.name} (copy)` });
    setViewMode("edit-plotter");
  };

  const handleNewLaserProfile = () => {
    if (!state.selectedMachineId) return;
    setEditingLaserProfile({
      processType: "laser",
      id: newId("process"),
      machineProfileId: state.selectedMachineId,
      name: "",
      cutPower: 50,
      cutFeed: 500,
      travelFeed: 1500,
      dwellMs: 0,
    });
    setViewMode("edit-laser");
  };

  const handleEditLaserProfile = (profile: LaserProcessProfile) => {
    setEditingLaserProfile(profile);
    setViewMode("edit-laser");
  };

  const handleSaveLaserProfile = async (profile: LaserProcessProfile) => {
    await actions.saveLaserProfile(profile);
    setViewMode("list");
    setEditingLaserProfile(null);
  };

  const handleDuplicateLaserProfile = (profile: LaserProcessProfile) => {
    setEditingLaserProfile({ ...profile, id: newId("process"), name: `${profile.name} (copy)` });
    setViewMode("edit-laser");
  };

  const handleNewCncProfile = () => {
    if (!state.selectedMachineId) return;
    setEditingCncProfile({
      processType: "cnc",
      id: newId("process"),
      machineProfileId: state.selectedMachineId,
      name: "",
      spindleSpeed: 10000,
      retractHeight: 5,
      cutDepth: -2,
      plungeFeed: 100,
      cutFeed: 500,
      travelFeed: 1500,
      dwellMs: 0,
    });
    setViewMode("edit-cnc");
  };

  const handleEditCncProfile = (profile: CncProcessProfile) => {
    setEditingCncProfile(profile);
    setViewMode("edit-cnc");
  };

  const handleSaveCncProfile = async (profile: CncProcessProfile) => {
    await actions.saveCncProfile(profile);
    setViewMode("list");
    setEditingCncProfile(null);
  };

  const handleDuplicateCncProfile = (profile: CncProcessProfile) => {
    setEditingCncProfile({ ...profile, id: newId("process"), name: `${profile.name} (copy)` });
    setViewMode("edit-cnc");
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setActionError(null);
    try {
      if (pendingDelete.kind === "machine") {
        await actions.deleteMachineProfile(pendingDelete.id);
      } else if (pendingDelete.kind === "plotter") {
        await actions.deletePlotterProfile(pendingDelete.id);
      } else if (pendingDelete.kind === "laser") {
        await actions.deleteLaserProfile(pendingDelete.id);
      } else {
        await actions.deleteCncProfile(pendingDelete.id);
      }
      setPendingDelete(null);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
      setPendingDelete(null);
    }
  };

  if (state.loading) {
    return <div className={styles.panel}>Loading profiles…</div>;
  }

  if (state.error) {
    return (
      <div className={styles.panel}>
        <p role="alert" className={styles.error}>
          Error: {state.error}
        </p>
      </div>
    );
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
          <Button variant="primary" icon={Plus} onPress={handleNewMachineProfile}>
            Create First Machine Profile
          </Button>
        </div>
      </div>
    );
  }

  if (viewMode === "edit-machine" && editingMachineProfile) {
    const back = () => {
      setViewMode("list");
      setEditingMachineProfile(null);
    };
    return (
      <div className={styles.panel}>
        <Button className={styles.backButton} icon={ArrowLeft} onPress={back}>
          Back
        </Button>
        <MachineProfileForm
          profile={editingMachineProfile}
          isNew={isNewMachineProfile}
          onSave={handleSaveMachineProfile}
          onCancel={back}
          validate={actions.validateMachineProfile}
        />
      </div>
    );
  }

  if (viewMode === "edit-plotter" && editingPlotterProfile) {
    const back = () => {
      setViewMode("list");
      setEditingPlotterProfile(null);
    };
    return (
      <div className={styles.panel}>
        <Button className={styles.backButton} icon={ArrowLeft} onPress={back}>
          Back
        </Button>
        <PlotterProfileForm
          profile={editingPlotterProfile}
          onSave={handleSavePlotterProfile}
          onCancel={back}
          validate={actions.validatePlotterProfile}
        />
      </div>
    );
  }

  if (viewMode === "edit-laser" && editingLaserProfile) {
    const back = () => {
      setViewMode("list");
      setEditingLaserProfile(null);
    };
    return (
      <div className={styles.panel}>
        <Button className={styles.backButton} icon={ArrowLeft} onPress={back}>
          Back
        </Button>
        <LaserProfileForm
          profile={editingLaserProfile}
          onSave={handleSaveLaserProfile}
          onCancel={back}
          validate={actions.validateLaserProfile}
        />
      </div>
    );
  }

  if (viewMode === "edit-cnc" && editingCncProfile) {
    const back = () => {
      setViewMode("list");
      setEditingCncProfile(null);
    };
    return (
      <div className={styles.panel}>
        <Button className={styles.backButton} icon={ArrowLeft} onPress={back}>
          Back
        </Button>
        <CncProfileForm
          profile={editingCncProfile}
          onSave={handleSaveCncProfile}
          onCancel={back}
          validate={actions.validateCncProfile}
        />
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      {actionError && (
        <p role="alert" className={styles.error}>
          {actionError}
        </p>
      )}

      <div className={styles.header}>
        <h2>Machine Profiles</h2>
        <Button variant="primary" icon={Plus} onPress={handleNewMachineProfile}>
          New Machine
        </Button>
      </div>

      <div className={styles.machineList}>
        {state.machineProfiles.map((profile) => (
          <div
            key={profile.id}
            className={`${styles.machineItem} ${
              state.selectedMachineId === profile.id ? styles.selected : ""
            }`}
          >
            <div className={styles.profileHeader}>
              {/* Selection lives in a button inside the heading so the card is
                  not itself interactive (avoids nested interactive controls). */}
              <h3>
                <button
                  type="button"
                  className={styles.selectName}
                  aria-pressed={state.selectedMachineId === profile.id}
                  onClick={() => actions.selectMachine(profile.id)}
                >
                  {profile.name}
                </button>
              </h3>
              <span className={styles.type}>{profile.type}</span>
            </div>
            <p className={styles.details}>
              Work Area: {profile.workArea.width}mm × {profile.workArea.height}
              mm
            </p>
            <div className={styles.actions}>
              <IconButton
                icon={Pencil}
                label="Edit machine profile"
                onPress={() => handleEditMachineProfile(profile)}
              />
              <IconButton
                icon={Copy}
                label="Duplicate machine profile"
                onPress={() => handleDuplicateMachineProfile(profile)}
              />
              <IconButton
                icon={Trash2}
                label="Delete machine profile"
                onPress={() => setPendingDelete({ kind: "machine", id: profile.id })}
              />
            </div>
          </div>
        ))}
      </div>

      {state.selectedMachineId && selectedMachine?.type === "plotter" && (
        <div className={styles.section}>
          <div className={styles.header}>
            <h2>Plotter Profiles</h2>
            <Button variant="primary" icon={Plus} onPress={handleNewPlotterProfile}>
              New Process
            </Button>
          </div>

          <div className={styles.plotterList}>
            {state.plotterProfiles.length === 0 ? (
              <p className={styles.empty}>No plotter profiles yet. Create one to get started.</p>
            ) : (
              state.plotterProfiles.map((profile) => (
                <div
                  key={profile.id}
                  className={`${styles.plotterItem} ${
                    state.selectedPlotterId === profile.id ? styles.selected : ""
                  }`}
                >
                  <div className={styles.profileHeader}>
                    <h3>
                      <button
                        type="button"
                        className={styles.selectName}
                        aria-pressed={state.selectedPlotterId === profile.id}
                        onClick={() => actions.selectPlotter(profile.id)}
                      >
                        {profile.name}
                      </button>
                    </h3>
                    <span className={styles.penControl}>{profile.penControl}</span>
                  </div>
                  <p className={styles.details}>
                    Draw: {profile.drawFeed} mm/min | Travel: {profile.travelFeed} mm/min | Dwell:{" "}
                    {profile.dwellMs}ms
                  </p>
                  <div className={styles.actions}>
                    <IconButton
                      icon={Pencil}
                      label="Edit plotter profile"
                      onPress={() => handleEditPlotterProfile(profile)}
                    />
                    <IconButton
                      icon={Copy}
                      label="Duplicate plotter profile"
                      onPress={() => handleDuplicatePlotterProfile(profile)}
                    />
                    <IconButton
                      icon={Trash2}
                      label="Delete plotter profile"
                      onPress={() => setPendingDelete({ kind: "plotter", id: profile.id })}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {state.selectedMachineId && selectedMachine?.type === "laser" && (
        <div className={styles.section}>
          <div className={styles.header}>
            <h2>Laser Profiles</h2>
            <Button variant="primary" icon={Plus} onPress={handleNewLaserProfile}>
              New Process
            </Button>
          </div>

          <div className={styles.plotterList}>
            {state.laserProfiles.length === 0 ? (
              <p className={styles.empty}>No laser profiles yet. Create one to get started.</p>
            ) : (
              state.laserProfiles.map((profile) => (
                <div
                  key={profile.id}
                  className={`${styles.plotterItem} ${
                    state.selectedLaserId === profile.id ? styles.selected : ""
                  }`}
                >
                  <div className={styles.profileHeader}>
                    <h3>
                      <button
                        type="button"
                        className={styles.selectName}
                        aria-pressed={state.selectedLaserId === profile.id}
                        onClick={() => actions.selectLaser(profile.id)}
                      >
                        {profile.name}
                      </button>
                    </h3>
                    <span className={styles.penControl}>{profile.cutPower}%</span>
                  </div>
                  <p className={styles.details}>
                    Cut: {profile.cutFeed} mm/min | Travel: {profile.travelFeed} mm/min | Dwell:{" "}
                    {profile.dwellMs}ms
                  </p>
                  <div className={styles.actions}>
                    <IconButton
                      icon={Pencil}
                      label="Edit laser profile"
                      onPress={() => handleEditLaserProfile(profile)}
                    />
                    <IconButton
                      icon={Copy}
                      label="Duplicate laser profile"
                      onPress={() => handleDuplicateLaserProfile(profile)}
                    />
                    <IconButton
                      icon={Trash2}
                      label="Delete laser profile"
                      onPress={() => setPendingDelete({ kind: "laser", id: profile.id })}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {state.selectedMachineId && selectedMachine?.type === "cnc" && (
        <div className={styles.section}>
          <div className={styles.header}>
            <h2>CNC Profiles</h2>
            <Button variant="primary" icon={Plus} onPress={handleNewCncProfile}>
              New Process
            </Button>
          </div>

          <div className={styles.plotterList}>
            {state.cncProfiles.length === 0 ? (
              <p className={styles.empty}>No CNC profiles yet. Create one to get started.</p>
            ) : (
              state.cncProfiles.map((profile) => (
                <div
                  key={profile.id}
                  className={`${styles.plotterItem} ${
                    state.selectedCncId === profile.id ? styles.selected : ""
                  }`}
                >
                  <div className={styles.profileHeader}>
                    <h3>
                      <button
                        type="button"
                        className={styles.selectName}
                        aria-pressed={state.selectedCncId === profile.id}
                        onClick={() => actions.selectCnc(profile.id)}
                      >
                        {profile.name}
                      </button>
                    </h3>
                    <span className={styles.penControl}>{profile.spindleSpeed} RPM</span>
                  </div>
                  <p className={styles.details}>
                    Cut: {profile.cutFeed} mm/min | Travel: {profile.travelFeed} mm/min | Retract:{" "}
                    {profile.retractHeight}mm | Cut depth: {profile.cutDepth}mm
                  </p>
                  <div className={styles.actions}>
                    <IconButton
                      icon={Pencil}
                      label="Edit CNC profile"
                      onPress={() => handleEditCncProfile(profile)}
                    />
                    <IconButton
                      icon={Copy}
                      label="Duplicate CNC profile"
                      onPress={() => handleDuplicateCncProfile(profile)}
                    />
                    <IconButton
                      icon={Trash2}
                      label="Delete CNC profile"
                      onPress={() => setPendingDelete({ kind: "cnc", id: profile.id })}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <AmDialog
        title="Delete profile?"
        isOpen={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        footer={
          <>
            <Button onPress={() => setPendingDelete(null)}>Cancel</Button>
            <Button variant="primary" onPress={confirmDelete}>
              Delete
            </Button>
          </>
        }
      >
        <p>This permanently removes the profile. This cannot be undone.</p>
      </AmDialog>
    </div>
  );
}
