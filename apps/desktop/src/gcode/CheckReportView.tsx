import { StatusBadge } from "@altmachine/ui";
import type { CheckReport } from "@altmachine/core";

export interface CheckReportViewProps {
  report: CheckReport;
  /** True while a re-check is pending after an edit. */
  rechecking: boolean;
}

/** Shows the safety check result as text + badge (status never colour-only). */
export function CheckReportView({ report, rechecking }: CheckReportViewProps) {
  if (rechecking) {
    return (
      <div className="gcode-report" role="status">
        <StatusBadge tone="warning" label="Re-checking…" />
      </div>
    );
  }

  return (
    <div className="gcode-report" role="status">
      {report.valid ? (
        <StatusBadge tone="ok" label="Checks passed" />
      ) : (
        <StatusBadge tone="danger" label="Blocking error" />
      )}

      {!report.valid && report.error && (
        <p role="alert" className="gcode-report__error">
          {report.error}
        </p>
      )}

      {report.warnings.length > 0 && (
        <>
          <p>
            {report.warnings.length} warning{report.warnings.length > 1 ? "s" : ""}:
          </p>
          <ul className="gcode-report__list">
            {report.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
