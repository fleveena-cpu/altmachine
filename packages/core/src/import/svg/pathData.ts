import type { Segment } from "../../document/segment";

/**
 * Minimal parser for the SVG path `d` attribute. Supports move (M/m), line (L/l), horizontal
 * and vertical lines (H/h, V/v), cubic Bezier (C/c, S/s approximated as a cubic with a mirrored
 * control point) and close path (Z/z). Quadratic (Q/q, T/t) and arc (A/a) commands are
 * approximated as a straight line to the command's end point: geometrically inexact but safe
 * (never throws, never under/over-reads the buffer) and good enough for M1's plotter use case;
 * a closer approximation is a backlog item if a fixture needs it.
 *
 * Never executes anything: this only ever produces numeric segment data.
 */
export function parsePathData(
  d: string,
  maxSegments: number,
): { segments: Segment[]; truncated: boolean } {
  const segments: Segment[] = [];
  const tokenRe = /([MLHVCSQTAZmlhvcsqtaz])|(-?\d*\.?\d+(?:e-?\d+)?)/g;
  // A token is a command only if it is exactly a command letter. Testing for
  // "any letter" would misread the "e" in an exponent token like "1e-5".
  const isCmd = (t: string): boolean => /^[MLHVCSQTAZmlhvcsqtaz]$/.test(t);
  const tokens: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(d)) !== null) {
    tokens.push(m[1] ?? m[2]);
  }

  let i = 0;
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;
  let lastCmd = "";
  let truncated = false;
  let lastCtrlX = 0;
  let lastCtrlY = 0;

  function takeNums(count: number): number[] {
    const out: number[] = [];
    for (let k = 0; k < count; k++) {
      const t = tokens[i];
      if (t === undefined || isCmd(t)) break;
      const n = Number(t);
      // Reject non-finite coordinates (e.g. "1e999" -> Infinity). Consume the
      // bad token so the outer loop cannot spin on it, then stop this run.
      if (!Number.isFinite(n)) {
        i++;
        break;
      }
      out.push(n);
      i++;
    }
    return out;
  }

  function push(seg: Segment): boolean {
    if (segments.length >= maxSegments) {
      truncated = true;
      return false;
    }
    segments.push(seg);
    return true;
  }

  while (i < tokens.length) {
    if (segments.length >= maxSegments) {
      truncated = true;
      break;
    }
    const t = tokens[i];
    let cmd: string;
    if (isCmd(t)) {
      cmd = t;
      i++;
    } else {
      // Implicit repeat of the previous command (common for L and C runs).
      // Z/z consumes no numbers, so a stray number after a closepath must not
      // re-run Z (that would spin until maxSegments). Stop the path instead.
      if (lastCmd === "Z" || lastCmd === "z") break;
      cmd = lastCmd === "M" ? "L" : lastCmd === "m" ? "l" : lastCmd;
      if (!cmd) break;
    }
    const rel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    switch (upper) {
      case "M": {
        const [x, y] = takeNums(2);
        if (x === undefined || y === undefined) break;
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        startX = cx;
        startY = cy;
        lastCtrlX = cx;
        lastCtrlY = cy;
        if (!push({ type: "move", x: cx, y: cy })) break;
        break;
      }
      case "L": {
        const [x, y] = takeNums(2);
        if (x === undefined || y === undefined) break;
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        lastCtrlX = cx;
        lastCtrlY = cy;
        if (!push({ type: "line", x: cx, y: cy })) break;
        break;
      }
      case "H": {
        const [x] = takeNums(1);
        if (x === undefined) break;
        cx = rel ? cx + x : x;
        lastCtrlX = cx;
        lastCtrlY = cy;
        if (!push({ type: "line", x: cx, y: cy })) break;
        break;
      }
      case "V": {
        const [y] = takeNums(1);
        if (y === undefined) break;
        cy = rel ? cy + y : y;
        lastCtrlX = cx;
        lastCtrlY = cy;
        if (!push({ type: "line", x: cx, y: cy })) break;
        break;
      }
      case "C": {
        const [x1, y1, x2, y2, x, y] = takeNums(6);
        if (x === undefined) break;
        const ax1 = rel ? cx + x1 : x1;
        const ay1 = rel ? cy + y1 : y1;
        const ax2 = rel ? cx + x2 : x2;
        const ay2 = rel ? cy + y2 : y2;
        const ax = rel ? cx + x : x;
        const ay = rel ? cy + y : y;
        if (!push({ type: "cubic", x1: ax1, y1: ay1, x2: ax2, y2: ay2, x: ax, y: ay })) break;
        lastCtrlX = ax2;
        lastCtrlY = ay2;
        cx = ax;
        cy = ay;
        break;
      }
      case "S": {
        const [x2, y2, x, y] = takeNums(4);
        if (x === undefined) break;
        const ax2 = rel ? cx + x2 : x2;
        const ay2 = rel ? cy + y2 : y2;
        const ax = rel ? cx + x : x;
        const ay = rel ? cy + y : y;
        // Reflect the previous control point for a smooth join.
        const x1 = 2 * cx - lastCtrlX;
        const y1 = 2 * cy - lastCtrlY;
        if (!push({ type: "cubic", x1, y1, x2: ax2, y2: ay2, x: ax, y: ay })) break;
        lastCtrlX = ax2;
        lastCtrlY = ay2;
        cx = ax;
        cy = ay;
        break;
      }
      case "Q": {
        const [, , x, y] = takeNums(4);
        if (x === undefined) break;
        const ax = rel ? cx + x : x;
        const ay = rel ? cy + y : y;
        if (!push({ type: "line", x: ax, y: ay })) break;
        lastCtrlX = ax;
        lastCtrlY = ay;
        cx = ax;
        cy = ay;
        break;
      }
      case "T": {
        const [x, y] = takeNums(2);
        if (x === undefined) break;
        const ax = rel ? cx + x : x;
        const ay = rel ? cy + y : y;
        if (!push({ type: "line", x: ax, y: ay })) break;
        lastCtrlX = ax;
        lastCtrlY = ay;
        cx = ax;
        cy = ay;
        break;
      }
      case "A": {
        const [, , , , , x, y] = takeNums(7);
        if (x === undefined) break;
        const ax = rel ? cx + x : x;
        const ay = rel ? cy + y : y;
        if (!push({ type: "line", x: ax, y: ay })) break;
        lastCtrlX = ax;
        lastCtrlY = ay;
        cx = ax;
        cy = ay;
        break;
      }
      case "Z": {
        if (!push({ type: "line", x: startX, y: startY })) break;
        lastCtrlX = startX;
        lastCtrlY = startY;
        cx = startX;
        cy = startY;
        break;
      }
      default:
        // Unknown command: stop parsing this path rather than looping forever.
        return { segments, truncated };
    }
    lastCmd = cmd;
  }

  return { segments, truncated };
}
