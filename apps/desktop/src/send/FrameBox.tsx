import { useState } from "react";
import { Scan } from "lucide-react";
import { Button } from "@altmachine/ui";
import { frameBoxLines, jobBoundsFromGCode, type ProcessProfile } from "@altmachine/core";
import { sendLine } from "../lib/ipc";
import styles from "./send.module.css";

export interface FrameBoxProps {
  connectionId: string;
  /** The G-code about to be sent; its geometry's bounding box is what gets framed. */
  gcode: string;
  /** Determines the safe-tool command (pen up / laser off / Z retract) sent before any XY motion. */
  processProfile: ProcessProfile;
  /** The machine's own feed limit (profile.maxFeed); the frame feed is capped to it. */
  maxFeed: number;
  /** Disabled while a sibling manual control (jog, MDI) holds the shared in-flight lock. */
  disabled?: boolean;
  /** Reports this control's in-flight state up so siblings disable while it frames. */
  onBusyChange?: (busy: boolean) => void;
}

/** Fixed frame feed for v1 (not a profile field); capped to the machine's own maximum. */
const FRAME_FEED_DEFAULT = 500;

/**
 * Frame Box dry-run (T-26): traces the job's bounding box with the tool up so the operator can
 * check it fits the material before running it. Reuses the validated `send_line` primitive (T-24),
 * one line at a time; the sequence (safe-tool then absolute jog corners) is built by the pure
 * `frameBoxLines` helper in core.
 */
export function FrameBox({
  connectionId,
  gcode,
  processProfile,
  maxFeed,
  disabled = false,
  onBusyChange,
}: FrameBoxProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [framed, setFramed] = useState(false);
  const bounds = jobBoundsFromGCode(gcode);

  const runFrame = async () => {
    if (!bounds) return;
    setBusy(true);
    onBusyChange?.(true);
    setError(null);
    setFramed(false);
    try {
      const feed = Math.min(FRAME_FEED_DEFAULT, maxFeed);
      const lines = frameBoxLines(processProfile, bounds, feed);
      for (const line of lines) {
        const response = await sendLine(connectionId, `${line}\n`);
        if (/error/i.test(response)) {
          setError(response.trim());
          return;
        }
      }
      setFramed(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  return (
    <div className={styles.frameBox}>
      <span className={styles.sectionHeading}>Frame box</span>
      <p className={styles.hint}>
        Traces the job outline with the tool up, so you can check it fits on the material.
      </p>
      <Button
        icon={Scan}
        onPress={() => void runFrame()}
        isDisabled={busy || disabled || bounds === null}
      >
        {busy ? "Framing…" : "Frame box"}
      </Button>
      {bounds === null && (
        <p className={styles.hint}>Generate G-code first to frame its outline.</p>
      )}
      {framed && (
        <p className={styles.status} role="status">
          Framed the job outline.
        </p>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
