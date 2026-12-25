import { useEffect, useState } from "react";
import { sendLine } from "../lib/ipc";
import { parsePosition, type Position } from "./grblStatus";
import styles from "./send.module.css";

export interface DroReadoutProps {
  connectionId: string;
}

/** Status-query interval while idle (T-24). Frequent enough to feel live, light enough to not
 * compete with the connection's own traffic. */
const POLL_MS = 1000;

/** Work/machine position readout (T-24), polling GRBL's realtime status report (`?`) while idle. */
export function DroReadout({ connectionId }: DroReadoutProps) {
  const [position, setPosition] = useState<Position | null>(null);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const response = await sendLine(connectionId, "?");
        if (cancelled) return;
        const parsed = parsePosition(response);
        if (parsed) setPosition(parsed);
      } catch {
        // A transient read/write failure here is not job-critical; just skip this tick.
      }
    };
    void poll();
    const interval = setInterval(() => void poll(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [connectionId]);

  return (
    <div className={styles.dro} role="status" aria-label="Work position readout">
      <span className={styles.sectionHeading}>
        {position?.source === "machine" ? "Machine position" : "Work position"}
      </span>
      <div className={styles.droRow}>
        {(["x", "y", "z"] as const).map((axis) => (
          <div key={axis} className={styles.droAxis}>
            <span className={styles.droLabel}>{axis.toUpperCase()}</span>
            <span>{position ? position[axis].toFixed(3) : "—"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
