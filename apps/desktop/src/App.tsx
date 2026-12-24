import { useCallback, useRef, useState } from "react";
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

  // These drawers aren't modal (the canvas stays usable alongside them), so there's no focus
  // trap — but a keyboard user still needs focus to land inside the drawer on open and return to
  // its trigger on close, rather than being left wherever it was on the canvas. Tracked as
  // "whichever element was actually clicked" rather than a fixed per-drawer ref, since the one
  // "Send to {profile}" / "Set up profile" button can open either drawer depending on whether a
  // machine profile exists.
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  const machineProfile =
    profilesState.machineProfiles.find((p) => p.id === profilesState.selectedMachineId) ?? null;
  // The process profile list to read from depends on the selected machine's type (R-11): each
  // machine type has its own process-profile shape and dialect.
  const processProfile =
    machineProfile?.type === "laser"
      ? (profilesState.laserProfiles.find((p) => p.id === profilesState.selectedLaserId) ?? null)
      : machineProfile?.type === "cnc"
        ? (profilesState.cncProfiles.find((p) => p.id === profilesState.selectedCncId) ?? null)
        : (profilesState.plotterProfiles.find((p) => p.id === profilesState.selectedPlotterId) ??
          null);

  const openSettings = useCallback((e?: { target: Element }) => {
    // No event when called programmatically (e.g. SendDrawer's own "Go to Settings" guard
    // action) — leave lastTriggerRef as whatever last opened the current drawer in that case.
    if (e) lastTriggerRef.current = e.target as HTMLElement;
    setActiveDrawer("settings");
  }, []);
  const openSend = useCallback((e: { target: Element }) => {
    lastTriggerRef.current = e.target as HTMLElement;
    setSendDrawerMounted(true);
    setActiveDrawer("send");
  }, []);
  const closeDrawer = useCallback(() => {
    setActiveDrawer(null);
    lastTriggerRef.current?.focus();
  }, []);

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
