import { useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronsDown, ChevronsUp } from "lucide-react";
import { IconButton, ToggleGroup } from "@altmachine/ui";
import { sendLine } from "../lib/ipc";
import styles from "./send.module.css";

export interface JogPadProps {
  connectionId: string;
  /** The machine's own feed limit (profile.maxFeed); the jog feed is capped to it. */
  maxFeed: number;
}

const STEP_OPTIONS = [
  { id: "0.1", label: "0.1" },
  { id: "1", label: "1" },
  { id: "10", label: "10" },
  { id: "50", label: "50" },
];

/** Fixed jog feed for v1 (not a profile field); capped to the machine's own maximum. */
const JOG_FEED_DEFAULT = 500;

/** Manual jog pad (T-24): each press sends one bounded GRBL `$J=` move, not continuous jog. */
export function JogPad({ connectionId, maxFeed }: JogPadProps) {
  const [step, setStep] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const feed = Math.min(JOG_FEED_DEFAULT, maxFeed);

  const jog = async (axis: "X" | "Y" | "Z", sign: 1 | -1) => {
    setBusy(true);
    setError(null);
    try {
      const distance = Number(step) * sign;
      const response = await sendLine(connectionId, `$J=G91 G21 ${axis}${distance} F${feed}\n`);
      if (/error/i.test(response)) setError(response.trim());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.jogPad}>
      <div className={styles.jogPadHeader}>
        <span className={styles.sectionHeading}>Jog</span>
        <span className={styles.hint}>Step (mm)</span>
        <ToggleGroup
          aria-label="Jog step distance in millimetres"
          options={STEP_OPTIONS}
          selectedKeys={[step]}
          disallowEmptySelection
          onSelectionChange={(keys) => setStep(String([...keys][0]))}
        />
      </div>

      <div className={styles.jogGrid}>
        <span aria-hidden className={styles.jogGridSpacer} />
        <IconButton
          icon={ArrowUp}
          label={`Jog Y+ ${step} mm`}
          isDisabled={busy}
          onPress={() => void jog("Y", 1)}
        />
        <span aria-hidden className={styles.jogGridSpacer} />

        <IconButton
          icon={ArrowLeft}
          label={`Jog X- ${step} mm`}
          isDisabled={busy}
          onPress={() => void jog("X", -1)}
        />
        <span aria-hidden className={styles.jogGridSpacer} />
        <IconButton
          icon={ArrowRight}
          label={`Jog X+ ${step} mm`}
          isDisabled={busy}
          onPress={() => void jog("X", 1)}
        />

        <span aria-hidden className={styles.jogGridSpacer} />
        <IconButton
          icon={ArrowDown}
          label={`Jog Y- ${step} mm`}
          isDisabled={busy}
          onPress={() => void jog("Y", -1)}
        />
        <span aria-hidden className={styles.jogGridSpacer} />
      </div>

      <div className={styles.jogZRow}>
        <span className={styles.hint}>Z</span>
        <IconButton
          icon={ChevronsUp}
          label={`Jog Z+ ${step} mm`}
          isDisabled={busy}
          onPress={() => void jog("Z", 1)}
        />
        <IconButton
          icon={ChevronsDown}
          label={`Jog Z- ${step} mm`}
          isDisabled={busy}
          onPress={() => void jog("Z", -1)}
        />
      </div>

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
