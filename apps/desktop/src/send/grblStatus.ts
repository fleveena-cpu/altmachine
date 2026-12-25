/** Parses a GRBL realtime status report (T-24's DRO). Pure, no I/O. */

export interface Position {
  x: number;
  y: number;
  z: number;
  /** Which field the report carried. GRBL reports work position (WPos) or machine position
   * (MPos) depending on the `$10` status-report setting; either is shown as-is, not converted. */
  source: "work" | "machine";
}

/**
 * Extract the work or machine position from a GRBL status report, e.g.
 * `<Idle|WPos:10.000,5.000,0.000|FS:0,0>`. Returns null if the text has neither field (a timeout,
 * a bare `ok`, or a non-status response to some other command sharing `sendLine`'s poll window).
 */
export function parsePosition(status: string): Position | null {
  const work = /WPos:(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)/.exec(status);
  if (work) {
    return { x: Number(work[1]), y: Number(work[2]), z: Number(work[3]), source: "work" };
  }
  const machine = /MPos:(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)/.exec(status);
  if (machine) {
    return {
      x: Number(machine[1]),
      y: Number(machine[2]),
      z: Number(machine[3]),
      source: "machine",
    };
  }
  return null;
}
