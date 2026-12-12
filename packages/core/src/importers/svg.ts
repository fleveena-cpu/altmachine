import type { BuildDocumentInput } from "../document/document";
import type { RawPath } from "../document/path";
import type { Segment } from "../document/segment";
import type { LengthUnit } from "../units";

/** Error reasons when SVG import fails. */
export type ImportError = "file_too_large" | "not_svg" | "no_viewbox" | "parse_error" | "empty";

/** Result of SVG import: either a valid document input or an error. */
export type ImportResult =
  | { kind: "ok"; input: BuildDocumentInput }
  | { kind: "error"; error: ImportError; detail?: string };

/** Maximum SVG file size: 10 MB (conservative limit for web worker safety). */
const MAX_SVG_SIZE = 10_000_000;

/** Maximum number of paths to prevent memory exhaustion. */
const MAX_PATHS = 10_000;

/**
 * Parse an SVG file and extract paths as a document input.
 * Minimal implementation: extracts path elements and converts to document model.
 * T-04 will add full SVG parsing (markers, transforms, style attributes, etc).
 */
export function importSvg(svgString: string, fileName: string): ImportResult {
  if (svgString.length > MAX_SVG_SIZE) {
    return {
      kind: "error",
      error: "file_too_large",
      detail: `File is ${svgString.length} bytes, max 10 MB`,
    };
  }

  let svgRoot: Element;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, "image/svg+xml");
    // Check for parse errors (DOMParser doesn't throw, but returns an error document)
    if (doc.documentElement.nodeName === "parsererror") {
      return {
        kind: "error",
        error: "parse_error",
        detail: doc.documentElement.textContent ?? "SVG parse error",
      };
    }
    svgRoot = doc.documentElement;
  } catch (e) {
    return { kind: "error", error: "parse_error", detail: String(e) };
  }

  // Check if this is actually an SVG element (handle both "svg" and namespaced versions)
  const tagName = svgRoot.tagName.toLowerCase();
  if (tagName !== "svg" && !tagName.endsWith(":svg")) {
    return { kind: "error", error: "not_svg" };
  }

  // Extract viewBox to determine units and bounds
  const viewBox = svgRoot.getAttribute("viewBox");
  if (!viewBox) {
    return { kind: "error", error: "no_viewbox", detail: "SVG must have a viewBox attribute" };
  }

  const viewBoxParts = viewBox.split(/[\s,]+/).map(Number);
  if (viewBoxParts.length !== 4 || viewBoxParts.some(isNaN)) {
    return { kind: "error", error: "parse_error", detail: "Invalid viewBox format" };
  }

  const unit: LengthUnit = "px"; // SVG coordinates are in pixels at 96 DPI

  const paths: RawPath[] = [];
  const pathElements = svgRoot.querySelectorAll("path");

  if (pathElements.length === 0) {
    return { kind: "error", error: "empty", detail: "SVG contains no path elements" };
  }

  for (const pathElement of pathElements) {
    if (paths.length >= MAX_PATHS) {
      break;
    }

    const d = pathElement.getAttribute("d");
    if (!d) continue;

    try {
      const segments = parseSvgPath(d);
      if (segments.length > 0) {
        paths.push({
          id: pathElement.id || `path-${paths.length}`,
          layer: pathElement.getAttribute("class") || "default",
          segments,
        });
      }
    } catch (e) {
      // Skip unparseable paths; don't fail the whole document
      console.warn(`Failed to parse path ${pathElement.id}:`, e);
    }
  }

  if (paths.length === 0) {
    return { kind: "error", error: "empty", detail: "SVG contains no valid paths" };
  }

  const input: BuildDocumentInput = {
    sourceName: fileName,
    sourceUnit: unit,
    paths,
  };

  return { kind: "ok", input };
}

/**
 * Parse SVG path data (the 'd' attribute) into segments.
 * Supports: M (move), L (line), C (cubic bezier), Z (close).
 * Handles both absolute and relative commands.
 * Minimal implementation; T-04 will add arc, quadratic, and other features.
 */
function parseSvgPath(d: string): Segment[] {
  const segments: Segment[] = [];
  let currentPos = { x: 0, y: 0 };
  let startPos = { x: 0, y: 0 };

  // Tokenizer: split by commands and numbers
  const tokens: string[] = [];
  let current = "";

  for (let i = 0; i < d.length; i++) {
    const char = d[i];
    if ("MmLlCcZz".includes(char)) {
      if (current.trim()) {
        tokens.push(current.trim());
      }
      tokens.push(char);
      current = "";
    } else if ("0123456789-+.".includes(char) || (char === "e" && current)) {
      current += char;
    } else if ("\\s,".includes(char)) {
      if (current.trim()) {
        tokens.push(current.trim());
      }
      current = "";
    }
  }
  if (current.trim()) {
    tokens.push(current.trim());
  }

  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i];
    if (!cmd.match(/^[MmLlCcZz]$/)) {
      i++;
      continue;
    }

    const isAbsolute = cmd === cmd.toUpperCase();

    switch (cmd.toUpperCase()) {
      case "M": {
        // Move: M x y
        const x = parseFloat(tokens[++i] ?? "");
        const y = parseFloat(tokens[++i] ?? "");
        if (!isNaN(x) && !isNaN(y)) {
          currentPos = {
            x: isAbsolute ? x : currentPos.x + x,
            y: isAbsolute ? y : currentPos.y + y,
          };
          startPos = currentPos;
          segments.push({ type: "move", x: currentPos.x, y: currentPos.y });
        }
        break;
      }

      case "L": {
        // Line: L x y
        const x = parseFloat(tokens[++i] ?? "");
        const y = parseFloat(tokens[++i] ?? "");
        if (!isNaN(x) && !isNaN(y)) {
          currentPos = {
            x: isAbsolute ? x : currentPos.x + x,
            y: isAbsolute ? y : currentPos.y + y,
          };
          segments.push({ type: "line", x: currentPos.x, y: currentPos.y });
        }
        break;
      }

      case "C": {
        // Cubic bezier: C x1 y1 x2 y2 x y
        const x1 = parseFloat(tokens[++i] ?? "");
        const y1 = parseFloat(tokens[++i] ?? "");
        const x2 = parseFloat(tokens[++i] ?? "");
        const y2 = parseFloat(tokens[++i] ?? "");
        const x = parseFloat(tokens[++i] ?? "");
        const y = parseFloat(tokens[++i] ?? "");
        if (!isNaN(x1) && !isNaN(y1) && !isNaN(x2) && !isNaN(y2) && !isNaN(x) && !isNaN(y)) {
          const absX = isAbsolute ? x : currentPos.x + x;
          const absY = isAbsolute ? y : currentPos.y + y;
          segments.push({
            type: "cubic",
            x1: isAbsolute ? x1 : currentPos.x + x1,
            y1: isAbsolute ? y1 : currentPos.y + y1,
            x2: isAbsolute ? x2 : currentPos.x + x2,
            y2: isAbsolute ? y2 : currentPos.y + y2,
            x: absX,
            y: absY,
          });
          currentPos = { x: absX, y: absY };
        }
        break;
      }

      case "Z": {
        // Close path
        currentPos = startPos;
        break;
      }

      default:
        i++;
        break;
    }
    i++;
  }

  return segments;
}
