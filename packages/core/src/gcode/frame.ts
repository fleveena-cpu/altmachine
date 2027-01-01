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

/**
 * The G-code lines that put the tool in its safe, non-cutting state for the given process: pen up,
 * laser off, or spindle off and retracted. Mirrors the safe state the generator emits in its
 * header/footer (generator.ts) so Frame Box leaves the tool exactly where a real job's pen-up
 * would — kept here as the single place the Send drawer reads that safe state from.
 */
export function toolSafeLines(profile: ProcessProfile): string[] {
  if (isLaserProcessProfile(profile)) return ["M5"];
  if (isCncProcessProfile(profile)) return [`G0 Z${formatNumber(profile.retractHeight)}`, "M5"];
  // Plotter: z-axis raises the pen with a Z move then stops the spindle; servo sets the pen-up
  // angle pulse (the same M4 S<penUp> the generator uses for a servo pen up).
  if (profile.penControl === "z-axis") return [`G0 Z${formatNumber(profile.penUp)}`, "M5"];
  return [`M4 S${formatNumber(profile.penUp)}`];
}

/**
 * The ordered GRBL lines that frame a job's bounding box: first make the tool safe, then trace the
 * four corners (and back to the first) with absolute jog moves (`$J=G90`) at a bounded feed.
 *
 * Jog moves rather than `G0` rapids on purpose: they are feed-controlled and stoppable, and being
 * modeless they never alter the machine's G90/G91 state — the same safety rationale as the manual
 * jog pad (T-24, D-17). The caller caps `feed` to the machine's maximum.
 */
export function frameBoxLines(profile: ProcessProfile, bounds: JobBounds, feed: number): string[] {
  const { minX, minY, maxX, maxY } = bounds;
  const corners: Array<[number, number]> = [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
    [minX, minY],
  ];
  const jogs = corners.map(
    ([x, y]) => `$J=G90 G21 X${formatNumber(x)} Y${formatNumber(y)} F${formatNumber(feed)}`,
  );
  return [...toolSafeLines(profile), ...jogs];
}
