import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@altmachine/ui";
import {
  checkGCode,
  generateGCode,
  type CheckReport,
  type CncProcessProfile,
  type Document,
  type LaserProcessProfile,
  type MachineProfile,
  type PlotterProcessProfile,
} from "@altmachine/core";
import { GcodeEditor } from "./GcodeEditor";
import { ToolpathPreview } from "./ToolpathPreview";
import { CheckReportView } from "./CheckReportView";
import "./gcode.css";

export interface GcodePanelProps {
  document: Document | null;
  machineProfile: MachineProfile;
  processProfile: PlotterProcessProfile | LaserProcessProfile | CncProcessProfile;
  /** Called when the user sends the current (valid) G-code. */
  onSend?: (gcode: string) => void;
}

/** S-03 G-code panel (C-07): generate, edit, preview and re-check G-code. */
export function GcodePanel({ document, machineProfile, processProfile, onSend }: GcodePanelProps) {
  const [generated, setGenerated] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [gcode, setGcode] = useState("");
  const [report, setReport] = useState<CheckReport | null>(null);
  const [rechecking, setRechecking] = useState(false);

  const handleGenerate = useCallback(() => {
    if (!document) return;
    // Show the "generating" state across a frame so it is observable even though the generator
    // itself is synchronous and fast; a larger document can take a noticeable moment.
    setGenerating(true);
    setTimeout(() => {
      const result = generateGCode({ document, machineProfile, processProfile });
      setGcode(result.gcode);
      setReport(result.report);
      setRechecking(false);
      setGenerated(true);
      setGenerating(false);
    }, 0);
  }, [document, machineProfile, processProfile]);

  const handleChange = useCallback((next: string) => {
    setGcode(next);
    setRechecking(true);
  }, []);

  // Debounced re-check after edits: shows the "re-check pending" state briefly, then updates.
  const firstRun = useRef(true);
  useEffect(() => {
    if (!generated) return;
    if (firstRun.current) {
      firstRun.current = false;
      return; // Generate already set the authoritative report.
    }
    const id = setTimeout(() => {
      setReport(checkGCode(gcode, machineProfile, processProfile));
      setRechecking(false);
    }, 120);
    return () => clearTimeout(id);
  }, [gcode, generated, machineProfile, processProfile]);

  if (!document) {
    return (
      <div className="gcode-panel">
        <p className="gcode-empty">Open a drawing to generate G-code.</p>
      </div>
    );
  }

  if (!generated) {
    return (
      <div className="gcode-panel" aria-busy={generating}>
        <div className="gcode-panel__toolbar">
          <Button variant="primary" onPress={handleGenerate} isDisabled={generating}>
            Generate G-code
          </Button>
        </div>
        <p className="gcode-empty">
          {generating
            ? "Generating…"
            : "No G-code yet. Press Generate to create it from the drawing."}
        </p>
      </div>
    );
  }

  const canSend = Boolean(report?.valid) && !rechecking;

  return (
    <div className="gcode-panel">
      <div className="gcode-panel__toolbar">
        <Button onPress={handleGenerate}>Regenerate</Button>
        <Button
          variant="primary"
          onPress={() => onSend?.(gcode)}
          isDisabled={!canSend}
          aria-label={canSend ? "Send G-code" : "Send disabled: fix the blocking error first"}
        >
          Send
        </Button>
      </div>

      <div className="gcode-panel__body">
        <GcodeEditor value={gcode} onChange={handleChange} ariaLabel="G-code editor" />
        <ToolpathPreview gcode={gcode} workArea={machineProfile.workArea} />
      </div>

      {report && <CheckReportView report={report} rechecking={rechecking} />}
    </div>
  );
}
