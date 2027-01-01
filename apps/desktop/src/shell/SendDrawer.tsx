import { useEffect, useRef, useState } from "react";
import { ArrowLeft, X } from "lucide-react";
import { Button, EmptyState, IconButton } from "@altmachine/ui";
import type {
  CncProcessProfile,
  Document,
  LaserProcessProfile,
  MachineProfile,
  PlotterProcessProfile,
} from "@altmachine/core";
import { GcodePanel } from "../gcode/GcodePanel";
import { SendPanel } from "../send/SendPanel";

export interface SendDrawerProps {
  /** Visually and from-the-accessibility-tree hidden while not the active drawer, but never
   * unmounted (see T-18's mount-safety requirement: a live connection or streaming job must
   * never be left with no UI able to see or stop it). */
  hidden: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  document: Document | null;
  machineProfile: MachineProfile | null;
  processProfile: PlotterProcessProfile | LaserProcessProfile | CncProcessProfile | null;
}

/** S-03 + S-04 behind "Send to {profile}" (T-18): G-code first, then Send, as two steps of one
 * drawer. Once mounted (first opened), this component and everything under it — including
 * SendPanel's live connection/job state — stays mounted for the rest of the session; only
 * `hidden` toggles, matching T-14's fix for the same risk. */
export function SendDrawer({
  hidden,
  onClose,
  onOpenSettings,
  document,
  machineProfile,
  processProfile,
}: SendDrawerProps) {
  const [step, setStep] = useState<"gcode" | "send">("gcode");
  const [sentGcode, setSentGcode] = useState("");
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  // Not a modal (the canvas stays usable alongside it), so no focus trap — but a keyboard user
  // still needs focus to land inside the drawer whenever it becomes the visible one, rather than
  // staying on the canvas. Keyed on `hidden` rather than mount, since this component is mounted
  // once and only ever hidden/shown again after that (see the class doc above).
  useEffect(() => {
    if (!hidden) closeButtonRef.current?.focus();
  }, [hidden]);

  return (
    <div className="am-drawer" hidden={hidden} aria-label="Send">
      <div className="am-drawer__header">
        {step === "send" && (
          <IconButton icon={ArrowLeft} label="Back to G-code" onPress={() => setStep("gcode")} />
        )}
        <h2>Send</h2>
        <IconButton ref={closeButtonRef} icon={X} label="Close send" onPress={onClose} />
      </div>
      <div className="am-drawer__body">
        {!machineProfile || !processProfile ? (
          // Reachable if the active profile is deleted while this drawer is already mounted
          // (the "Send to {profile}" button itself never opens this drawer without a profile).
          <EmptyState
            title="No profile yet"
            body="Generating and sending G-code needs a machine and a process profile."
            action={
              // Called with no argument deliberately: this button lives inside SendDrawer, so if
              // openSettings captured its PressEvent target as the focus-return trigger, closing
              // Settings would try to refocus a button that's now hidden (SendDrawer is no longer
              // the active drawer) — a silent no-op that drops focus. Calling with zero args
              // leaves App.tsx's lastTriggerRef pointing at whatever opened Send instead.
              <Button variant="primary" onPress={() => onOpenSettings()}>
                Go to Settings
              </Button>
            }
          />
        ) : (
          <>
            <div hidden={step !== "gcode"}>
              <GcodePanel
                document={document}
                machineProfile={machineProfile}
                processProfile={processProfile}
                onSend={(gcode) => {
                  setSentGcode(gcode);
                  setStep("send");
                }}
              />
            </div>
            <div hidden={step !== "send"}>
              <SendPanel
                machineProfile={machineProfile}
                processProfile={processProfile}
                gcode={sentGcode}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
