import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { IconButton } from "@altmachine/ui";
import type { UseProfilesActions, UseProfilesState } from "../profiles/useProfiles";
import { ProfilesPanel } from "../profiles/ProfilesPanel";
import { DiagnosticsPanel } from "../diagnostics/DiagnosticsPanel";

export interface SettingsDrawerProps {
  state: UseProfilesState;
  actions: UseProfilesActions;
  onClose: () => void;
}

/** S-02 + S-05 behind the gear icon (T-18): machine/process profiles, then Diagnostics. Free to
 * mount and unmount on open/close — unlike the Send drawer, nothing here holds live, hard-to-
 * recover state. */
export function SettingsDrawer({ state, actions, onClose }: SettingsDrawerProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  // Not a modal (the canvas stays usable alongside it), so no focus trap — but a keyboard user
  // still needs focus to land inside the drawer on open, rather than staying on the canvas.
  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  return (
    <div className="am-drawer">
      <div className="am-drawer__header">
        <h2>Settings</h2>
        <IconButton ref={closeButtonRef} icon={X} label="Close settings" onPress={onClose} />
      </div>
      <div className="am-drawer__body">
        <ProfilesPanel state={state} actions={actions} />
        <DiagnosticsPanel />
      </div>
    </div>
  );
}
