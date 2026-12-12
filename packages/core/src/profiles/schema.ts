/** Profile schema: machine profiles and plotter process profiles (C-05). */

/** Pen control type for plotter machines. */
export type PenControlType = "z-axis" | "servo";

/** Work area dimensions in mm. */
export interface WorkArea {
  width: number;
  height: number;
}

/** Machine profile: machine configuration and work area. */
export interface MachineProfile {
  id: string;
  name: string;
  type: "plotter" | "laser" | "cnc";
  controller: "grbl";
  workArea: WorkArea;
  maxFeed: number; // mm/min
  connection: {
    type: "serial" | "tcp";
    port?: string; // for serial: COM1, /dev/ttyUSB0; for TCP: IP:port
    baudRate?: number; // for serial only, default 115200
  };
}

/** Plotter process profile: pen control and feed settings. */
export interface PlotterProcessProfile {
  id: string;
  machineProfileId: string;
  name: string;
  penControl: PenControlType;
  penUp: number; // Z height or servo value when pen is up
  penDown: number; // Z height or servo value when pen is down
  dwellMs: number; // milliseconds to wait after pen up/down
  drawFeed: number; // mm/min for drawing lines
  travelFeed: number; // mm/min for rapid travel
}

/** Validation errors for a profile. */
export interface ProfileValidationError {
  field: keyof MachineProfile | keyof PlotterProcessProfile;
  message: string;
}

/** Validate a machine profile. */
export function validateMachineProfile(profile: MachineProfile): ProfileValidationError[] {
  const errors: ProfileValidationError[] = [];

  if (!profile.name || profile.name.trim().length === 0) {
    errors.push({ field: "name", message: "Profile name is required" });
  }

  if (profile.workArea.width <= 0) {
    errors.push({ field: "workArea", message: "Work area width must be positive" });
  }

  if (profile.workArea.height <= 0) {
    errors.push({ field: "workArea", message: "Work area height must be positive" });
  }

  if (profile.maxFeed <= 0) {
    errors.push({ field: "maxFeed", message: "Max feed must be positive" });
  }

  return errors;
}

/** Validate a plotter process profile. */
export function validatePlotterProcessProfile(
  profile: PlotterProcessProfile,
): ProfileValidationError[] {
  const errors: ProfileValidationError[] = [];

  if (!profile.name || profile.name.trim().length === 0) {
    errors.push({ field: "name", message: "Profile name is required" });
  }

  if (profile.drawFeed <= 0) {
    errors.push({ field: "drawFeed", message: "Draw feed must be positive" });
  }

  if (profile.travelFeed <= 0) {
    errors.push({ field: "travelFeed", message: "Travel feed must be positive" });
  }

  if (profile.dwellMs < 0) {
    errors.push({ field: "dwellMs", message: "Dwell must not be negative" });
  }

  return errors;
}
