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
  // Optional and omitted by existing plotter profiles; absence means "plotter". Kept optional
  // so T-22's discriminant addition needs no migration for profiles saved before it existed.
  processType?: "plotter";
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

/** Laser process profile: cut power and feed settings (R-11). */
export interface LaserProcessProfile {
  processType: "laser";
  id: string;
  machineProfileId: string;
  name: string;
  cutPower: number; // 0-100%, scaled to the GRBL S value (S1000 max) when generating
  cutFeed: number; // mm/min while cutting (laser on)
  travelFeed: number; // mm/min for rapid travel (laser off)
  dwellMs: number; // milliseconds to wait after the laser switches on/off
}

/** A process profile of any supported machine type. */
export type ProcessProfile = PlotterProcessProfile | LaserProcessProfile;

/** Narrows a process profile to the laser dialect. */
export function isLaserProcessProfile(profile: ProcessProfile): profile is LaserProcessProfile {
  return profile.processType === "laser";
}

/** Validation errors for a profile. */
export interface ProfileValidationError {
  field: keyof MachineProfile | keyof PlotterProcessProfile | keyof LaserProcessProfile;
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

/** Validate a laser process profile. */
export function validateLaserProcessProfile(
  profile: LaserProcessProfile,
): ProfileValidationError[] {
  const errors: ProfileValidationError[] = [];

  if (!profile.name || profile.name.trim().length === 0) {
    errors.push({ field: "name", message: "Profile name is required" });
  }

  if (profile.cutPower <= 0 || profile.cutPower > 100) {
    errors.push({ field: "cutPower", message: "Cut power must be between 0 and 100%" });
  }

  if (profile.cutFeed <= 0) {
    errors.push({ field: "cutFeed", message: "Cut feed must be positive" });
  }

  if (profile.travelFeed <= 0) {
    errors.push({ field: "travelFeed", message: "Travel feed must be positive" });
  }

  if (profile.dwellMs < 0) {
    errors.push({ field: "dwellMs", message: "Dwell must not be negative" });
  }

  return errors;
}
