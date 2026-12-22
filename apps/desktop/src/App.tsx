import { useCallback, useState } from "react";
import { Button, IconButton, PageShell } from "@altmachine/ui";
import { Settings } from "lucide-react";
import type { Document } from "@altmachine/core";
import { Workspace } from "./workspace/Workspace";
import { useProfiles } from "./profiles/useProfiles";
import { SettingsDrawer } from "./shell/SettingsDrawer";
import { SendDrawer } from "./shell/SendDrawer";

type ActiveDrawer = "settings" | "send" | null;

/** S-01 Workspace: the one screen that owns the full flow (docs/ux/SCREENS.md). Canvas-first
 * (T-18): the side panel is collapsed unless a drawer is open, reached from the floating toolbar's
 * gear icon (Settings) or "Send to {profile}" button (Send). */
export default function App() {
  const [statusBarText, setStatusBarText] = useState("No file loaded");
  const [document, setDocument] = useState<Document | null>(null);
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>(null);
  // One-way latch: once Send has been opened, its subtree (GcodePanel/SendPanel/useSendJob) stays
  // mounted for the rest of the session, per T-18's mount-safety requirement. `activeDrawer`
  // alone only controls visibility (via SendDrawer's `hidden` prop), never mounting.
  const [sendDrawerMounted, setSendDrawerMounted] = useState(false);
  const [profilesState, profilesActions] = useProfiles();

  const machineProfile =
    profilesState.machineProfiles.find((p) => p.id === profilesState.selectedMachineId) ?? null;
  const processProfile =
    profilesState.plotterProfiles.find((p) => p.id === profilesState.selectedPlotterId) ?? null;

  const openSettings = useCallback(() => setActiveDrawer("settings"), []);
  const openSend = useCallback(() => {
    setSendDrawerMounted(true);
    setActiveDrawer("send");
  }, []);
  const closeDrawer = useCallback(() => setActiveDrawer(null), []);

  return (
    <PageShell
      title="AltMachine"
      sidebarVisible={activeDrawer !== null}
      sidebar={
        activeDrawer !== null || sendDrawerMounted ? (
          <>
            {activeDrawer === "settings" && (
              <SettingsDrawer
                state={profilesState}
                actions={profilesActions}
                onClose={closeDrawer}
              />
            )}
            {sendDrawerMounted && (
              <SendDrawer
                hidden={activeDrawer !== "send"}
                onClose={closeDrawer}
                onOpenSettings={openSettings}
                document={document}
                machineProfile={machineProfile}
                processProfile={processProfile}
              />
            )}
          </>
        ) : null
      }
      statusBar={<span>{statusBarText}</span>}
    >
      <Workspace
        onStatusChange={setStatusBarText}
        onDocumentChange={setDocument}
        toolbarEnd={
          <>
            <span className="workspace__profile-label">
              {machineProfile ? machineProfile.name : "No profile yet"}
            </span>
            <Button variant="primary" onPress={machineProfile ? openSend : openSettings}>
              {machineProfile ? `Send to ${machineProfile.name}` : "Set up profile"}
            </Button>
            <IconButton icon={Settings} label="Settings" onPress={openSettings} />
          </>
        }
      />
    </PageShell>
  );
}
