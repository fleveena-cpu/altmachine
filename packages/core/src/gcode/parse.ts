/** Pure G-code parser: text -> planar toolpath moves for the preview (C-06, D-09). */
import { hasCode, tokenize, word, type TokenizeError } from "./tokens";

/** One planar move. `travel` is a rapid (pen up, G0); `draw` is a feed move (pen down, G1). */
export interface ToolpathMove {
  kind: "travel" | "draw";
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** 1-based source line. */
  line: number;
}

export interface ParsedGcode {
  moves: ToolpathMove[];
  errors: TokenizeError[];
}

/**
 * Parse G-code into planar (X/Y) moves. Honours G90/G91 (absolute/relative); G0 lines with X/Y
 * are travels, G1 lines with X/Y are draws. Lines that move only Z (pen up/down) produce no
 * planar move. Never throws: malformed tokens are reported as errors.
 */
export function parseGCode(text: string): ParsedGcode {
  const { lines, errors } = tokenize(text);
  const moves: ToolpathMove[] = [];
  let x = 0;
  let y = 0;
  let absolute = true;

  for (const line of lines) {
    if (hasCode(line, "G", 90)) absolute = true;
    if (hasCode(line, "G", 91)) absolute = false;

    const isRapid = hasCode(line, "G", 0);
    const isLinear = hasCode(line, "G", 1);
    if (!isRapid && !isLinear) continue;

    const wx = word(line, "X");
    const wy = word(line, "Y");
    if (wx === undefined && wy === undefined) continue; // Z-only move: no planar motion.

    const from = { x, y };
    if (wx !== undefined) x = absolute ? wx : x + wx;
    if (wy !== undefined) y = absolute ? wy : y + wy;

    moves.push({ kind: isRapid ? "travel" : "draw", from, to: { x, y }, line: line.line });
  }

  return { moves, errors };
}
