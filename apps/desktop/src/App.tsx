import { useState } from "react";
import { PageShell, Tabs } from "@altmachine/ui";
import type { Document } from "@altmachine/core";
import { Workspace } from "./workspace/Workspace";
import { DiagnosticsPanel } from "./diagnostics/DiagnosticsPanel";
import { ProfilesPanel } from "./profiles/ProfilesPanel";
import { useProfiles } from "./profiles/useProfiles";
import { GcodePanel } from "./gcode/GcodePanel";
import { SendPanel } from "./send/SendPanel";

/** S-01 Workspace: the one screen that owns the full flow (docs/ux/SCREENS.md). */
export default function App() {
  const [statusBarText, setStatusBarText] = useState("No file loaded");
  const [document, setDocument] = useState<Document | null>(null);
  const [gcode, setGcode] = useState("");
  const [sidePanelTab, setSidePanelTab] = useState("profiles");
  const [profilesState, profilesActions] = useProfiles();

  const machineProfile =
    profilesState.machineProfiles.find((p) => p.id === profilesState.selectedMachineId) ?? null;
  const processProfile =
    profilesState.plotterProfiles.find((p) => p.id === profilesState.selectedPlotterId) ?? null;

  return (
    <PageShell
      title="AltMachine"
      sidebar={
        <Tabs
          aria-label="Panels"
          selectedKey={sidePanelTab}
          onSelectionChange={(key) => setSidePanelTab(String(key))}
          items={[
            {
              id: "profiles",
              label: "Profiles",
              content: <ProfilesPanel state={profilesState} actions={profilesActions} />,
            },
            {
              id: "gcode",
              label: "G-code",
              content:
                machineProfile && processProfile ? (
                  <GcodePanel
                    document={document}
                    machineProfile={machineProfile}
                    processProfile={processProfile}
                    onSend={(sent) => {
                      setGcode(sent);
                      setSidePanelTab("send");
                    }}
                  />
                ) : (
                  <p>Pick a machine and process profile in the Profiles tab first.</p>
                ),
            },
            {
              id: "send",
              label: "Send",
              content: machineProfile ? (
                <SendPanel machineProfile={machineProfile} gcode={gcode} />
              ) : (
                <p>Pick a machine profile in the Profiles tab first.</p>
              ),
            },
            {
              id: "diagnostics",
              label: "Diagnostics",
              content: <DiagnosticsPanel />,
            },
          ]}
        />
      }
      statusBar={<span>{statusBarText}</span>}
    >
      <Workspace onStatusChange={setStatusBarText} onDocumentChange={setDocument} />
    </PageShell>
  );
}
