import { useState } from "react";
import { Button, EmptyState, PageShell, Tabs } from "@altmachine/ui";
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
          aria-label="Side panel tabs"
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
              // Force-mounted: generated/edited G-code is local state inside GcodePanel, not
              // lifted here, so switching away to another tab and back must not lose it.
              forceMount: true,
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
                  <EmptyState
                    title="No profile picked yet"
                    body="G-code generation needs a machine and a process profile."
                    action={
                      <Button variant="primary" onPress={() => setSidePanelTab("profiles")}>
                        Go to Profiles
                      </Button>
                    }
                  />
                ),
            },
            {
              id: "send",
              label: "Send",
              // Force-mounted: a live connection or streaming job lives in useSendJob's state,
              // which must survive switching to another tab and back (SCREENS.md S-04's hold/
              // stop are "always one click away while streaming").
              forceMount: true,
              content: machineProfile ? (
                <SendPanel machineProfile={machineProfile} gcode={gcode} />
              ) : (
                <EmptyState
                  title="No machine profile picked yet"
                  body="Connecting and sending needs a machine profile."
                  action={
                    <Button variant="primary" onPress={() => setSidePanelTab("profiles")}>
                      Go to Profiles
                    </Button>
                  }
                />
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
