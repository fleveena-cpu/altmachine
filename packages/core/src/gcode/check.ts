/** Pure G-code safety checker: edited text + profiles -> CheckReport (C-06, D-09). */
import {
  isCncProcessProfile,
  isLaserProcessProfile,
  type CncProcessProfile,
  type LaserProcessProfile,
  type MachineProfile,
  type PlotterProcessProfile,
} from "../profiles/schema";
import { hasCode, tokenize, word } from "./tokens";
import type { CheckReport } from "./types";

const EPS = 1e-6;

/**
 * Re-check G-code text against the machine and process profiles. Enforces the mandatory safety
 * rules (R-06/R-11): the tool (pen/laser/bit) is safe (up/off/retracted) at start, before every
 * travel and at the end; geometry inside the work area; feed within the machine maximum. Blocking
 * violations set `valid: false` with a message; softer issues are warnings. Never throws.
 */
export function checkGCode(
  text: string,
  machine: MachineProfile,
  process: PlotterProcessProfile | LaserProcessProfile | CncProcessProfile,
): CheckReport {
  if (isLaserProcessProfile(process)) {
    return checkLaserGCode(text, machine);
  }
  if (isCncProcessProfile(process)) {
    return checkCncGCode(text, machine, process);
  }
  return checkPlotterGCode(text, machine, process);
}

function checkPlotterGCode(
  text: string,
  machine: MachineProfile,
  process: PlotterProcessProfile,
): CheckReport {
  const { lines, errors: tokenErrors } = tokenize(text);
  const errors: string[] = [];
  const warnings: string[] = [];

  let x = 0;
  let y = 0;
  let absolute = true;
  let penDown = false;
  let firstMove = false;
  let maxFeedSeen = 0;

  let penUpAtStart = true;
  let penUpBeforeTravel = true;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let anyMove = false;

  const include = (px: number, py: number) => {
    minX = Math.min(minX, px);
    minY = Math.min(minY, py);
    maxX = Math.max(maxX, px);
    maxY = Math.max(maxY, py);
    anyMove = true;
  };

  for (const line of lines) {
    if (hasCode(line, "G", 90)) absolute = true;
    if (hasCode(line, "G", 91)) absolute = false;

    // Pen state, per dialect.
    if (process.penControl === "z-axis") {
      if (hasCode(line, "M", 3)) penDown = true;
      if (hasCode(line, "M", 5)) penDown = false;
    } else {
      const s = word(line, "S");
      if (hasCode(line, "M", 4) && s !== undefined) {
        if (Math.abs(s - process.penDown) < EPS) penDown = true;
        else if (Math.abs(s - process.penUp) < EPS) penDown = false;
      }
    }

    const f = word(line, "F");
    if (f !== undefined) maxFeedSeen = Math.max(maxFeedSeen, f);

    const isRapid = hasCode(line, "G", 0);
    const isLinear = hasCode(line, "G", 1);
    if (!isRapid && !isLinear) continue;

    const wx = word(line, "X");
    const wy = word(line, "Y");
    if (wx === undefined && wy === undefined) continue; // Z-only move.

    if (!firstMove) {
      firstMove = true;
      if (penDown) penUpAtStart = false;
    }
    if (isRapid && penDown) {
      penUpBeforeTravel = false;
      errors.push(`Travel move with the pen down at line ${line.line}`);
    }
    if (isLinear && !penDown) {
      warnings.push(`Drawing move while the pen is up at line ${line.line}`);
    }

    if (wx !== undefined) x = absolute ? wx : x + wx;
    if (wy !== undefined) y = absolute ? wy : y + wy;
    include(x, y);
  }

  if (tokenErrors.length > 0) {
    const extra = tokenErrors.length > 1 ? ` (+${tokenErrors.length - 1} more)` : "";
    errors.push(`G-code could not be parsed: ${tokenErrors[0].message}${extra}`);
  }

  const penUpAtEnd = !penDown;

  if (!penUpAtStart) errors.push("The pen is not raised before the first move");
  if (!penUpAtEnd) errors.push("The pen is not raised at the end of the program");

  if (anyMove) {
    const { width, height } = machine.workArea;
    if (minX < -EPS || minY < -EPS || maxX > width + EPS || maxY > height + EPS) {
      errors.push(
        `Geometry is outside the work area (X ${minX.toFixed(1)}..${maxX.toFixed(1)}, ` +
          `Y ${minY.toFixed(1)}..${maxY.toFixed(1)}; area ${width}×${height} mm)`,
      );
    }
  }

  if (maxFeedSeen > machine.maxFeed + EPS) {
    errors.push(`Feed ${maxFeedSeen} exceeds the machine maximum ${machine.maxFeed} mm/min`);
  }

  return {
    valid: errors.length === 0,
    error: errors.length > 0 ? errors.join("; ") : undefined,
    warnings,
    penUpAtStart,
    penUpAtEnd,
    penUpBeforeTravel,
    geometryBounds: anyMove ? { minX, minY, maxX, maxY } : undefined,
  };
}

function checkLaserGCode(text: string, machine: MachineProfile): CheckReport {
  const { lines, errors: tokenErrors } = tokenize(text);
  const errors: string[] = [];
  const warnings: string[] = [];

  let x = 0;
  let y = 0;
  let absolute = true;
  let laserOn = false;
  let firstMove = false;
  let maxFeedSeen = 0;

  let laserOffAtStart = true;
  let laserOffBeforeTravel = true;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let anyMove = false;

  const include = (px: number, py: number) => {
    minX = Math.min(minX, px);
    minY = Math.min(minY, py);
    maxX = Math.max(maxX, px);
    maxY = Math.max(maxY, py);
    anyMove = true;
  };

  for (const line of lines) {
    if (hasCode(line, "G", 90)) absolute = true;
    if (hasCode(line, "G", 91)) absolute = false;

    if (hasCode(line, "M", 3) || hasCode(line, "M", 4)) laserOn = true;
    if (hasCode(line, "M", 5)) laserOn = false;

    const f = word(line, "F");
    if (f !== undefined) maxFeedSeen = Math.max(maxFeedSeen, f);

    const isRapid = hasCode(line, "G", 0);
    const isLinear = hasCode(line, "G", 1);
    if (!isRapid && !isLinear) continue;

    const wx = word(line, "X");
    const wy = word(line, "Y");
    if (wx === undefined && wy === undefined) continue; // Z-only move.

    if (!firstMove) {
      firstMove = true;
      if (laserOn) laserOffAtStart = false;
    }
    if (isRapid && laserOn) {
      laserOffBeforeTravel = false;
      errors.push(`Travel move with the laser on at line ${line.line}`);
    }
    if (isLinear && !laserOn) {
      warnings.push(`Cutting move while the laser is off at line ${line.line}`);
    }

    if (wx !== undefined) x = absolute ? wx : x + wx;
    if (wy !== undefined) y = absolute ? wy : y + wy;
    include(x, y);
  }

  if (tokenErrors.length > 0) {
    const extra = tokenErrors.length > 1 ? ` (+${tokenErrors.length - 1} more)` : "";
    errors.push(`G-code could not be parsed: ${tokenErrors[0].message}${extra}`);
  }

  const laserOffAtEnd = !laserOn;

  if (!laserOffAtStart) errors.push("The laser is not off before the first move");
  if (!laserOffAtEnd) errors.push("The laser is not off at the end of the program");

  if (anyMove) {
    const { width, height } = machine.workArea;
    if (minX < -EPS || minY < -EPS || maxX > width + EPS || maxY > height + EPS) {
      errors.push(
        `Geometry is outside the work area (X ${minX.toFixed(1)}..${maxX.toFixed(1)}, ` +
          `Y ${minY.toFixed(1)}..${maxY.toFixed(1)}; area ${width}×${height} mm)`,
      );
    }
  }

  if (maxFeedSeen > machine.maxFeed + EPS) {
    errors.push(`Feed ${maxFeedSeen} exceeds the machine maximum ${machine.maxFeed} mm/min`);
  }

  return {
    valid: errors.length === 0,
    error: errors.length > 0 ? errors.join("; ") : undefined,
    warnings,
    penUpAtStart: laserOffAtStart,
    penUpAtEnd: laserOffAtEnd,
    penUpBeforeTravel: laserOffBeforeTravel,
    geometryBounds: anyMove ? { minX, minY, maxX, maxY } : undefined,
  };
}

function checkCncGCode(
  text: string,
  machine: MachineProfile,
  process: CncProcessProfile,
): CheckReport {
  const { lines, errors: tokenErrors } = tokenize(text);
  const errors: string[] = [];
  const warnings: string[] = [];

  let x = 0;
  let y = 0;
  let z = 0;
  let absolute = true;
  let firstMove = false;
  let maxFeedSeen = 0;

  let retractedAtStart = true;
  let retractedBeforeTravel = true;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let anyMove = false;

  const include = (px: number, py: number) => {
    minX = Math.min(minX, px);
    minY = Math.min(minY, py);
    maxX = Math.max(maxX, px);
    maxY = Math.max(maxY, py);
    anyMove = true;
  };

  const isRetracted = () => z >= process.retractHeight - EPS;

  for (const line of lines) {
    if (hasCode(line, "G", 90)) absolute = true;
    if (hasCode(line, "G", 91)) absolute = false;

    const wz = word(line, "Z");
    if (wz !== undefined) z = absolute ? wz : z + wz;

    const f = word(line, "F");
    if (f !== undefined) maxFeedSeen = Math.max(maxFeedSeen, f);

    const isRapid = hasCode(line, "G", 0);
    const isLinear = hasCode(line, "G", 1);
    if (!isRapid && !isLinear) continue;

    const wx = word(line, "X");
    const wy = word(line, "Y");
    if (wx === undefined && wy === undefined) continue; // Z-only move (the retract/plunge itself).

    if (!firstMove) {
      firstMove = true;
      if (!isRetracted()) retractedAtStart = false;
    }
    if (isRapid && !isRetracted()) {
      retractedBeforeTravel = false;
      errors.push(`Travel move while plunged at line ${line.line}`);
    }
    if (isLinear && isRetracted()) {
      warnings.push(`Cutting move while retracted at line ${line.line}`);
    }

    if (wx !== undefined) x = absolute ? wx : x + wx;
    if (wy !== undefined) y = absolute ? wy : y + wy;
    include(x, y);
  }

  if (tokenErrors.length > 0) {
    const extra = tokenErrors.length > 1 ? ` (+${tokenErrors.length - 1} more)` : "";
    errors.push(`G-code could not be parsed: ${tokenErrors[0].message}${extra}`);
  }

  const retractedAtEnd = isRetracted();

  if (!retractedAtStart) errors.push("The tool is not retracted before the first move");
  if (!retractedAtEnd) errors.push("The tool is not retracted at the end of the program");

  if (anyMove) {
    const { width, height } = machine.workArea;
    if (minX < -EPS || minY < -EPS || maxX > width + EPS || maxY > height + EPS) {
      errors.push(
        `Geometry is outside the work area (X ${minX.toFixed(1)}..${maxX.toFixed(1)}, ` +
          `Y ${minY.toFixed(1)}..${maxY.toFixed(1)}; area ${width}×${height} mm)`,
      );
    }
  }

  if (maxFeedSeen > machine.maxFeed + EPS) {
    errors.push(`Feed ${maxFeedSeen} exceeds the machine maximum ${machine.maxFeed} mm/min`);
  }

  return {
    valid: errors.length === 0,
    error: errors.length > 0 ? errors.join("; ") : undefined,
    warnings,
    penUpAtStart: retractedAtStart,
    penUpAtEnd: retractedAtEnd,
    penUpBeforeTravel: retractedBeforeTravel,
    geometryBounds: anyMove ? { minX, minY, maxX, maxY } : undefined,
  };
}
