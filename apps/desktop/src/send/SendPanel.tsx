import { useEffect, useState } from "react";
import { Button, ProgressBar, StatusBadge, Toast, ToastRegion } from "@altmachine/ui";
import type { MachineProfile, ProcessProfile } from "@altmachine/core";
import { saveGcodeAs } from "../lib/ipc";
import { useSendJob } from "./useSendJob";
import { JogPad } from "./JogPad";
import { DroReadout } from "./DroReadout";
import { MdiConsole } from "./MdiConsole";
import { FrameBox } from "./FrameBox";
import styles from "./send.module.css";

export interface SendPanelProps {
  machineProfile: MachineProfile;
  /** The process profile, used by Frame Box for the right safe-tool command before framing. */
  processProfile: ProcessProfile;
  /** The G-code to send or save; each non-empty line becomes one streamed line. */
  gcode: string;
}

/** S-04 Send panel (C-08): connect, stream with progress, hold/resume/stop, alarms, save for SD. */
export function SendPanel({ machineProfile, processProfile, gcode }: SendPanelProps) {
  const job = useSendJob(machineProfile);
  const [toast, setToast] = useState<{ message: string; tone: "ok" | "danger" } | null>(null);
  // One manual-control operation at a time: while any of jog / Frame Box / MDI is mid-command, the
  // others are disabled, so the operator can't land an extra move between a Frame Box run's corners
  // (all these write real motion to the one shared connection).
  const [manualBusy, setManualBusy] = useState(false);

  // A non-recoverable alarm means the backend job has already ended (like error/stopped/done),
  // so Resume/Stop have nothing left to act on and the shortcuts below must not attach.
  const jobIsActive =
    job.job.kind === "streaming" ||
    job.job.kind === "held" ||
    (job.job.kind === "alarm" && job.job.recoverable);

  // Stop and feed hold are always one click away while streaming, with Escape/Space shortcuts
  // (SCREENS.md S-04). Skip when a text input has focus so typing elsewhere is unaffected.
  useEffect(() => {
    if (!jobIsActive) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      // Also skip contenteditable editors (e.g. T-10's CodeMirror G-code editor is a
      // contenteditable div, not a native form tag) so typing there is never hijacked once
      // S-01 composes this panel alongside the G-code panel in one shell.
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }

      if (e.key === "Escape") {
        job.stop();
        e.preventDefault();
      } else if (e.key === " ") {
        if (job.job.kind === "held" || job.job.kind === "alarm") job.resume();
        else if (job.job.kind === "streaming") job.hold();
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [job, jobIsActive]);

  const handleSaveForSd = async () => {
    try {
      const path = await saveGcodeAs(gcode);
      if (path) setToast({ message: `Saved: ${path}`, tone: "ok" });
    } catch (e) {
      setToast({ message: e instanceof Error ? e.message : String(e), tone: "danger" });
    }
  };

  const saveButton = (
    <Button onPress={() => void handleSaveForSd()} isDisabled={gcode.trim() === ""}>
      Save for SD…
    </Button>
  );

  return (
    <div className={styles.panel}>
      <div className={styles.toolbar}>
        {job.connectionPhase === "disconnected" && (
          <>
            <StatusBadge tone="neutral" label="Disconnected" />
            <Button variant="primary" onPress={() => void job.connect()}>
              Connect
            </Button>
          </>
        )}

        {job.connectionPhase === "noPorts" && (
          <>
            <StatusBadge tone="warning" label="No ports found" />
            <Button onPress={() => void job.refreshPorts()}>Refresh ports</Button>
          </>
        )}

        {job.connectionPhase === "connecting" && <StatusBadge tone="warning" label="Connecting…" />}

        {job.connectionPhase === "connected" && (
          <>
            <StatusBadge tone="ok" label="Connected" />
            <Button onPress={() => void job.disconnect()}>Disconnect</Button>
          </>
        )}

        {saveButton}
      </div>

      {job.connectionError && (
        <p role="alert" className={styles.error}>
          {job.connectionError}
        </p>
      )}

      {job.connectionPhase === "noPorts" && (
        <p className={styles.hint}>
          No serial ports were found. Check the cable is connected. On Linux, you may also need to
          add your user to the <code>dialout</code> group (
          <code>sudo usermod -aG dialout $USER</code>, then log out and back in).
        </p>
      )}

      {job.connectionPhase === "connected" && job.job.kind === "idle" && (
        <div className={styles.status}>
          <StatusBadge tone="ok" label="Connected, idle" />
          <Button
            variant="primary"
            onPress={() => void job.send(gcode)}
            isDisabled={gcode.trim() === ""}
          >
            Send
          </Button>
        </div>
      )}

      {job.connectionPhase === "connected" && job.job.kind === "idle" && job.connectionId && (
        <div className={styles.manualControls}>
          <JogPad
            connectionId={job.connectionId}
            maxFeed={machineProfile.maxFeed}
            disabled={manualBusy}
            onBusyChange={setManualBusy}
          />
          <DroReadout connectionId={job.connectionId} />
          <FrameBox
            connectionId={job.connectionId}
            gcode={gcode}
            processProfile={processProfile}
            maxFeed={machineProfile.maxFeed}
            disabled={manualBusy}
            onBusyChange={setManualBusy}
          />
          <MdiConsole
            connectionId={job.connectionId}
            disabled={manualBusy}
            onBusyChange={setManualBusy}
          />
        </div>
      )}

      {(job.job.kind === "streaming" || job.job.kind === "held") && (
        <div className={styles.status}>
          <ProgressBar
            label={job.job.kind === "held" ? "On hold" : "Streaming"}
            value={job.progress.total > 0 ? (job.progress.acked / job.progress.total) * 100 : 0}
          />
          {job.job.kind === "held" ? (
            <Button variant="primary" onPress={job.resume} aria-keyshortcuts="Space">
              Resume
            </Button>
          ) : (
            <Button onPress={job.hold} aria-keyshortcuts="Space">
              Hold
            </Button>
          )}
          <Button onPress={job.stop} aria-keyshortcuts="Escape">
            Stop
          </Button>
          <span className={styles.shortcutHint}>Space: hold/resume · Escape: stop</span>
        </div>
      )}

      {job.job.kind === "alarm" && job.job.recoverable && (
        <div className={styles.status}>
          <StatusBadge tone="danger" label="Alarm" />
          <p role="alert">
            Line {job.job.line}: {job.job.message}. Clear the alarm on the machine, then Resume or
            Stop.
          </p>
          <Button variant="primary" onPress={job.resume} aria-keyshortcuts="Space">
            Resume
          </Button>
          <Button onPress={job.stop} aria-keyshortcuts="Escape">
            Stop
          </Button>
        </div>
      )}

      {job.job.kind === "alarm" && !job.job.recoverable && (
        <div className={styles.status}>
          <StatusBadge tone="danger" label="Alarm" />
          <p role="alert">
            Line {job.job.line}: {job.job.message}. The machine raised an alarm and stopped the job.
            Clear the alarm on the machine, then reconnect and send again.
          </p>
        </div>
      )}

      {job.job.kind === "done" && (
        <div className={styles.status}>
          <StatusBadge tone="ok" label="Done" />
          <p>
            The job finished. {job.progress.acked} of {job.progress.total} lines sent.
          </p>
        </div>
      )}

      {job.job.kind === "stopped" && (
        <div className={styles.status}>
          <StatusBadge tone="warning" label="Stopped" />
          <p>Stopped at line {job.job.line}.</p>
        </div>
      )}

      {job.job.kind === "error" && (
        <div className={styles.status}>
          <StatusBadge tone="danger" label="Error" />
          <p role="alert">
            Line {job.job.line}: {job.job.message}. Fix the G-code and try again.
          </p>
        </div>
      )}

      {job.job.kind === "connectionLost" && (
        <div className={styles.status}>
          <StatusBadge tone="danger" label="Connection lost" />
          <p role="alert">
            The connection was lost at line {job.job.line}. Reconnect, then Send to try again.
          </p>
        </div>
      )}

      <ToastRegion>
        {toast && (
          <Toast tone={toast.tone} message={toast.message} onDismiss={() => setToast(null)} />
        )}
      </ToastRegion>
    </div>
  );
}
