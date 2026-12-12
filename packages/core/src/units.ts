/**
 * Units (C-02). AltMachine stores every length in millimetres.
 * Importers convert to mm at the boundary and report the source unit.
 */
export type LengthUnit = "mm" | "cm" | "in" | "pt" | "px";

/** Millimetres per unit. px assumes 96 px per inch (CSS/SVG default). */
const MM_PER_UNIT: Record<LengthUnit, number> = {
  mm: 1,
  cm: 10,
  in: 25.4,
  pt: 25.4 / 72,
  px: 25.4 / 96,
};

export function toMm(value: number, unit: LengthUnit): number {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Length must be a finite number, got ${value}`);
  }
  return value * MM_PER_UNIT[unit];
}

/** Format a length in mm for display, e.g. "120.5 mm". */
export function formatMm(valueMm: number, decimals = 1): string {
  return `${valueMm.toFixed(decimals)} mm`;
}
