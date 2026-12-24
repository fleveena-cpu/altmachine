/** G-code generator types and interfaces (C-06). */

import type { Document } from "../document/document";
import type {
  CncProcessProfile,
  LaserProcessProfile,
  MachineProfile,
  PlotterProcessProfile,
} from "../profiles/schema";

/** Report from G-code generation and safety checks. */
export interface CheckReport {
  /** Whether generation was successful. */
  valid: boolean;
  /** Error message if generation failed (e.g., out-of-bounds geometry). */
  error?: string;
  /** Warnings detected (e.g., geometry at exact bounds). */
  warnings: string[];
  /** Whether the tool (pen/laser) is safe (up/off) at document start. */
  penUpAtStart: boolean;
  /** Whether the tool (pen/laser) is safe (up/off) at document end. */
  penUpAtEnd: boolean;
  /** Whether the tool (pen/laser) is safe (up/off) before every travel move. */
  penUpBeforeTravel: boolean;
  /** Bounds of the generated geometry in mm. */
  geometryBounds?: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  };
}

/** G-code generation result. */
export interface GenerateResult {
  /** The generated G-code as a string. */
  gcode: string;
  /** Safety check report. */
  report: CheckReport;
}

/** Input for G-code generation: document and profiles. */
export interface GenerateInput {
  document: Document;
  machineProfile: MachineProfile;
  processProfile: PlotterProcessProfile | LaserProcessProfile | CncProcessProfile;
}

/** Dialect for G-code generation. */
export type GCodeDialect = "z-axis" | "servo";

/** Configuration for each dialect. */
export interface DialectConfig {
  /** Name of the dialect for user-facing messages. */
  name: string;
  /** Generate dialect-specific G-code header (e.g., G21 for mm). */
  generateHeader: (feed: { drawFeed: number; travelFeed: number }) => string;
  /** Generate dialect-specific pen-up command. */
  generatePenUp: (penUp: number, dwellMs: number) => string;
  /** Generate dialect-specific pen-down command. */
  generatePenDown: (penDown: number, dwellMs: number) => string;
  /** Generate dialect-specific footer (e.g., spindle off). */
  generateFooter: () => string;
}
