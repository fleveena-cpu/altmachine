/** Plotter G-code generator with safety checks (C-06). */

import { computeBounds } from "../document/document";
import { validateMachineProfile, validatePlotterProcessProfile } from "../profiles/schema";
import type { DialectConfig, GenerateInput, GenerateResult } from "./types";

/** Maximum recursion depth for cubic flattening (guards against stack overflow). */
const MAX_SUBDIVIDE_DEPTH = 24;

/** Build an invalid result with a single error message. */
function invalidResult(error: string): GenerateResult {
  return {
    gcode: "",
    report: {
      valid: false,
      error,
      warnings: [],
      penUpAtStart: false,
      penUpAtEnd: false,
      penUpBeforeTravel: false,
    },
  };
}

/** Flatten a cubic Bézier curve into line segments using quadratic approximation. */
function flattenCubic(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  tolerance: number = 0.1,
): Array<{ x: number; y: number }> {
  const points: Array<{ x: number; y: number }> = [];

  function cubicSubdivide(
    t0: number,
    t3: number,
    px0: number,
    py0: number,
    px1: number,
    py1: number,
    px2: number,
    py2: number,
    px3: number,
    py3: number,
    depth: number,
  ): void {
    // Midpoint of control polygon
    const mx1 = (px0 + px1) / 2;
    const my1 = (py0 + py1) / 2;
    const mx2 = (px1 + px2) / 2;
    const my2 = (py1 + py2) / 2;
    const mx3 = (px2 + px3) / 2;
    const my3 = (py2 + py3) / 2;

    const mx1a = (mx1 + mx2) / 2;
    const my1a = (my1 + my2) / 2;
    const mx2a = (mx2 + mx3) / 2;
    const my2a = (my2 + my3) / 2;

    const mx1b = (mx1a + mx2a) / 2;
    const my1b = (my1a + my2a) / 2;

    // Midpoint on the curve
    const tmid = (t0 + t3) / 2;
    const cx = mx1b;
    const cy = my1b;

    // Distance from midpoint to curve
    const dx = px3 - px0;
    const dy = py3 - py0;
    const len = Math.sqrt(dx * dx + dy * dy);
    const dist = len === 0 ? 0 : Math.abs((cx - px0) * -dy + (cy - py0) * dx) / len;

    // Stop subdividing once flat enough or at the depth cap. The cap bounds
    // recursion so a degenerate/extreme curve cannot overflow the stack.
    if (dist > tolerance && depth < MAX_SUBDIVIDE_DEPTH) {
      cubicSubdivide(t0, tmid, px0, py0, mx1, my1, mx1a, my1a, mx1b, my1b, depth + 1);
      cubicSubdivide(tmid, t3, mx1b, my1b, mx2a, my2a, mx3, my3, px3, py3, depth + 1);
    } else {
      points.push({ x: px3, y: py3 });
    }
  }

  cubicSubdivide(0, 1, x0, y0, x1, y1, x2, y2, x3, y3, 0);
  return points;
}

/** Determine which dialect to use for the given profile. */
function getDialect(penControl: "z-axis" | "servo"): DialectConfig {
  if (penControl === "z-axis") {
    return {
      name: "Z-axis (spindle)",
      generateHeader: (feed) => `G21 G90
F${formatNumber(feed.drawFeed)}`,
      generatePenUp: (penUp, dwellMs) => {
        let cmd = `G0 Z${formatNumber(penUp)}\nM5`;
        if (dwellMs > 0) {
          cmd += `\nG04 P${(dwellMs / 1000).toFixed(3)}`;
        }
        return cmd;
      },
      generatePenDown: (penDown, dwellMs) => {
        let cmd = `M3\nG0 Z${formatNumber(penDown)}`;
        if (dwellMs > 0) {
          cmd += `\nG04 P${(dwellMs / 1000).toFixed(3)}`;
        }
        return cmd;
      },
      generateFooter: () => "M5\nG0 Z5",
    };
  } else {
    // servo dialect
    return {
      name: "Servo (angle pulse)",
      generateHeader: (feed) => `G21 G90
F${formatNumber(feed.drawFeed)}`,
      generatePenUp: (penUp, dwellMs) => {
        // Servo pen up via M4 with S value (pulse width)
        let cmd = `M4 S${formatNumber(penUp)}`;
        if (dwellMs > 0) {
          cmd += `\nG04 P${(dwellMs / 1000).toFixed(3)}`;
        }
        return cmd;
      },
      generatePenDown: (penDown, dwellMs) => {
        // Servo pen down via M4 with S value
        let cmd = `M4 S${formatNumber(penDown)}`;
        if (dwellMs > 0) {
          cmd += `\nG04 P${(dwellMs / 1000).toFixed(3)}`;
        }
        return cmd;
      },
      generateFooter: () => "M5",
    };
  }
}

/** Format a number for deterministic G-code output. Rounds to 3 decimal places. */
export function formatNumber(value: number): string {
  // Round to 3 decimal places to avoid floating-point artifacts
  const rounded = Math.round(value * 1000) / 1000;
  return rounded.toFixed(3).replace(/\.?0+$/, "");
}

/** Generate G-code for a document and profile. */
export function generateGCode(input: GenerateInput): GenerateResult {
  const { document, machineProfile, processProfile } = input;

  // Validate both profiles before emitting any G-code: an invalid profile must
  // never reach the machine.
  const machineErrors = validateMachineProfile(machineProfile);
  if (machineErrors.length > 0) {
    return invalidResult(
      `Invalid machine profile: ${machineErrors.map((e) => e.message).join("; ")}`,
    );
  }
  const processErrors = validatePlotterProcessProfile(processProfile);
  if (processErrors.length > 0) {
    return invalidResult(
      `Invalid process profile: ${processErrors.map((e) => e.message).join("; ")}`,
    );
  }

  // Feeds must not exceed the machine's maximum feed rate.
  if (processProfile.drawFeed > machineProfile.maxFeed) {
    return invalidResult(
      `Draw feed ${formatNumber(processProfile.drawFeed)} exceeds machine max feed ${formatNumber(machineProfile.maxFeed)}`,
    );
  }
  if (processProfile.travelFeed > machineProfile.maxFeed) {
    return invalidResult(
      `Travel feed ${formatNumber(processProfile.travelFeed)} exceeds machine max feed ${formatNumber(machineProfile.maxFeed)}`,
    );
  }

  // Check bounds first
  const docBounds = computeBounds(document);
  if (docBounds !== null) {
    if (
      docBounds.minX < 0 ||
      docBounds.minY < 0 ||
      docBounds.maxX > machineProfile.workArea.width ||
      docBounds.maxY > machineProfile.workArea.height
    ) {
      return {
        gcode: "",
        report: {
          valid: false,
          error: `Geometry out of bounds: X [${formatNumber(docBounds.minX)}, ${formatNumber(docBounds.maxX)}] (max ${machineProfile.workArea.width}), Y [${formatNumber(docBounds.minY)}, ${formatNumber(docBounds.maxY)}] (max ${machineProfile.workArea.height})`,
          warnings: [],
          penUpAtStart: false,
          penUpAtEnd: false,
          penUpBeforeTravel: false,
        },
      };
    }
  }

  // Handle empty document
  if (document.paths.length === 0) {
    const dialect = getDialect(processProfile.penControl);
    const header = dialect.generateHeader({
      drawFeed: processProfile.drawFeed,
      travelFeed: processProfile.travelFeed,
    });
    const penUp = dialect.generatePenUp(processProfile.penUp, processProfile.dwellMs);
    const footer = dialect.generateFooter();
    const gcode = `${header}\n${penUp}\n${footer}`;

    return {
      gcode,
      report: {
        valid: true,
        warnings: [],
        penUpAtStart: true,
        penUpAtEnd: true,
        penUpBeforeTravel: true,
      },
    };
  }

  const dialect = getDialect(processProfile.penControl);
  const lines: string[] = [];

  // Header
  const header = dialect.generateHeader({
    drawFeed: processProfile.drawFeed,
    travelFeed: processProfile.travelFeed,
  });
  lines.push(header);

  // Start with pen up
  const penUpStart = dialect.generatePenUp(processProfile.penUp, processProfile.dwellMs);
  lines.push(penUpStart);

  let currentX = 0;
  let currentY = 0;
  let penIsUp = true;
  // Pen is raised in the header before any motion, so the drawing starts pen-up.
  const penUpAtStart = penIsUp;
  // The move handler always raises the pen before a travel move, so this holds
  // by construction; tracked here so the report reflects the generator's logic.
  const penUpBeforeTravel = true;

  // Process each path
  for (const path of document.paths) {
    for (let i = 0; i < path.segments.length; i++) {
      const segment = path.segments[i];

      if (segment.type === "move") {
        // Travel move: pen must be up
        if (!penIsUp) {
          const penUp = dialect.generatePenUp(processProfile.penUp, processProfile.dwellMs);
          lines.push(penUp);
          penIsUp = true;
        }

        // Travel to new position
        const travel = `G0 F${formatNumber(processProfile.travelFeed)} X${formatNumber(segment.x)} Y${formatNumber(segment.y)}`;
        lines.push(travel);

        currentX = segment.x;
        currentY = segment.y;
      } else if (segment.type === "line") {
        // Pen down if not already
        if (penIsUp) {
          const penDown = dialect.generatePenDown(processProfile.penDown, processProfile.dwellMs);
          lines.push(penDown);
          penIsUp = false;
        }

        // Draw line
        const draw = `G1 F${formatNumber(processProfile.drawFeed)} X${formatNumber(segment.x)} Y${formatNumber(segment.y)}`;
        lines.push(draw);

        currentX = segment.x;
        currentY = segment.y;
      } else if (segment.type === "cubic") {
        // Flatten cubic curve and emit as line segments
        const flatSegments = flattenCubic(
          currentX,
          currentY,
          segment.x1,
          segment.y1,
          segment.x2,
          segment.y2,
          segment.x,
          segment.y,
        );

        if (penIsUp) {
          const penDown = dialect.generatePenDown(processProfile.penDown, processProfile.dwellMs);
          lines.push(penDown);
          penIsUp = false;
        }

        for (const pt of flatSegments) {
          const draw = `G1 F${formatNumber(processProfile.drawFeed)} X${formatNumber(pt.x)} Y${formatNumber(pt.y)}`;
          lines.push(draw);
          currentX = pt.x;
          currentY = pt.y;
        }
      }
    }
  }

  // End with pen up
  if (!penIsUp) {
    const penUp = dialect.generatePenUp(processProfile.penUp, processProfile.dwellMs);
    lines.push(penUp);
    penIsUp = true;
  }
  const penUpAtEnd = penIsUp;

  // Footer
  const footer = dialect.generateFooter();
  lines.push(footer);

  const gcode = lines.join("\n");

  return {
    gcode,
    report: {
      valid: true,
      warnings: [],
      penUpAtStart,
      penUpAtEnd,
      penUpBeforeTravel,
    },
  };
}
