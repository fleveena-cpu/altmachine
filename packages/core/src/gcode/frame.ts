/**
 * Frame Box helpers (T-26): compute a job's XY bounding box from its G-code and build the lines
 * that trace that box with the tool in its safe state, so the Send drawer can frame the job's
 * outline before a real run without dragging the tool across the material. Pure and deterministic
 * (C-06); no file, network or OS access.
 */

import { parseGCode } from "./parse";
import { formatNumber } from "./generator";
import {
  isCncProcessProfile,
  isLaserProcessProfile,
  type ProcessProfile,
} from "../profiles/schema";

/** The XY extent of a job's geometry, in mm. */
export interface JobBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * The XY bounding box of a job's geometry, or null if the G-code has no planar motion.
 *
 * Computed over the destination (`to`) point of every move. The start point (0,0) that the parser
 * begins from is only ever a move's `from`, never a `to` (unless the job genuinely moves to the
 * origin), so it is excluded — the box reflects where the job actually goes, not the rapid from the
 * origin to the first point.
 *
 * `parseGCode`'s parse errors are intentionally ignored here: the G-code reaching Frame Box has
 * already passed `checkGCode` (the Send panel blocks sending otherwise), so malformed lines can't
 * get this far; any that somehow did simply contribute no move and are left out of the box.
 */
export function jobBoundsFromGCode(gcode: string): JobBounds | null {
  const { moves } = parseGCode(gcode);
  if (moves.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const move of moves) {
    if (move.to.x < minX) minX = move.to.x;
    if (move.to.y < minY) minY = move.to.y;
    if (move.to.x > maxX) maxX = move.to.x;
    if (move.to.y > maxY) maxY = move.to.y;
  }
  return { minX, minY, maxX, maxY };
}

/** The tool's safe (non-cutting) state for a process, split so Frame Box can emit the Z retract as
 * an absolute jog rather than a modal move (see `frameBoxLines`). */
export interface ToolSafeState {
  /** Non-motion commands that make the tool safe: spindle/laser off, or the servo pen-up angle. */
  commands: string[];
  /** Absolute Z height to retract to before any XY motion, or null if the tool has no Z axis to
   * lift (laser; a servo pen is raised by `commands`, not by a Z move). */
  safeZ: number | null;
}

/**
 * The commands and retract height that put the tool in its safe, non-cutting state for the given
 * process: pen up, laser off, or spindle off and retracted. Matches the safe state the generator
 * establishes per type (generator.ts) — except the generator's optional post-move `dwellMs` dwell
 * (`G04 P…`), which is intentionally omitted: a dry run has no ink/servo to settle.
 */
export function toolSafeState(profile: ProcessProfile): ToolSafeState {
  if (isLaserProcessProfile(profile)) return { commands: ["M5"], safeZ: null };
  if (isCncProcessProfile(profile)) return { commands: ["M5"], safeZ: profile.retractHeight };
  // Plotter: z-axis lifts the pen with a Z move (returned as safeZ) then stops the spindle; servo
  // sets the pen-up angle pulse (the same M4 S<penUp> the generator uses for a servo pen up).
  if (profile.penControl === "z-axis") return { commands: ["M5"], safeZ: profile.penUp };
  return { commands: [`M4 S${formatNumber(profile.penUp)}`], safeZ: null };
}

/**
 * The ordered GRBL lines that frame a job's bounding box: first lift the tool to its safe Z and
 * stop the spindle/laser, then trace the four corners (and back to the first) with absolute jog
 * moves (`$J=G90`) at a bounded feed.
 *
 * Every motion — the Z lift included — is an absolute jog (`$J=G90`) rather than a modal `G0`: jogs
 * are feed-controlled and stoppable, and being modeless they carry their own absolute flag, so they
 * clear the material regardless of the machine's current G90/G91 state (the operator may have left
 * GRBL in G91 via the MDI console, which would turn a bare `G0 Z` into a relative move that fails to
 * lift). Same safety rationale as the manual jog pad (T-24, D-17). The caller caps `feed` to the
 * machine's maximum.
 */
export function frameBoxLines(profile: ProcessProfile, bounds: JobBounds, feed: number): string[] {
  const { minX, minY, maxX, maxY } = bounds;
  const safe = toolSafeState(profile);
  const lines: string[] = [];
  if (safe.safeZ !== null) {
    lines.push(`$J=G90 G21 Z${formatNumber(safe.safeZ)} F${formatNumber(feed)}`);
  }
  lines.push(...safe.commands);
  const corners: Array<[number, number]> = [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
    [minX, minY],
  ];
  for (const [x, y] of corners) {
    lines.push(`$J=G90 G21 X${formatNumber(x)} Y${formatNumber(y)} F${formatNumber(feed)}`);
  }
  return lines;
}
