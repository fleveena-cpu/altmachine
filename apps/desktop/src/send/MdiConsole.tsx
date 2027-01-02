import { useId, useState } from "react";
import { Button, TextField } from "@altmachine/ui";
import { sendLine } from "../lib/ipc";
import styles from "./send.module.css";

export interface MdiConsoleProps {
  connectionId: string;
  /** Disabled while a sibling manual control (jog, Frame Box) holds the shared in-flight lock. */
  disabled?: boolean;
  /** Reports this control's in-flight state up so siblings disable while it sends. */
  onBusyChange?: (busy: boolean) => void;
}

/** Longest line this console will send; well over any real single G-code line, just a sane cap
 * against a pasted multi-line blob being sent as one giant line (T-24). */
const MAX_LINE_LENGTH = 256;

interface LogEntry {
  direction: "tx" | "rx";
  text: string;
}

/** Manual data input console (T-24): send one line, see the reply. */
export function MdiConsole({ connectionId, disabled = false, onBusyChange }: MdiConsoleProps) {
  const [command, setCommand] = useState("");
  const [log, setLog] = useState<LogEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const logId = useId();
  const locked = busy || disabled;

  const send = async () => {
    // Reject embedded newlines (a pasted multi-line blob) and cap length: this line goes straight
    // to the machine, so it must be exactly one command, not however much a paste happened to hold.
    const line = command.trim();
    if (!line || line.includes("\n") || line.includes("\r") || line.length > MAX_LINE_LENGTH) {
      return;
    }
    setBusy(true);
    onBusyChange?.(true);
    setLog((prev) => [...prev, { direction: "tx", text: line }]);
    setCommand("");
    try {
      const response = await sendLine(connectionId, `${line}\n`);
      setLog((prev) => [...prev, { direction: "rx", text: response.trim() || "(no response)" }]);
    } catch (e) {
      setLog((prev) => [
        ...prev,
        { direction: "rx", text: e instanceof Error ? e.message : String(e) },
      ]);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  return (
    <div className={styles.mdi}>
      <form
        className={styles.mdiForm}
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <TextField
          label="MDI command"
          value={command}
          onChange={setCommand}
          isDisabled={locked}
          placeholder="e.g. $H, G0 X0 Y0"
          aria-describedby={logId}
        />
        <Button type="submit" isDisabled={locked || command.trim() === ""}>
          Send command
        </Button>
      </form>
      <div id={logId} className={styles.mdiLog} role="log" aria-label="MDI command history">
        {log.length === 0 ? (
          <p>No commands sent yet.</p>
        ) : (
          log.map((entry, i) => (
            <div key={i}>
              {entry.direction === "tx" ? ">" : "<"} {entry.text}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
