import type { LengthUnit } from "../../units";

/**
 * Maps the DXF `$INSUNITS` header variable to a supported {@link LengthUnit}. Values follow the
 * DXF reference (AutoCAD Group Code Reference, $INSUNITS): 0 = unspecified, 1 = inches,
 * 2 = feet, 4 = millimeters, 5 = centimeters, 6 = meters, plus others we don't yet support.
 * Unknown, unsupported or unspecified values fall back to mm (acceptance criterion: "unknown
 * units -> mm assumed, reported").
 */
const INSUNITS_TO_UNIT: Record<number, LengthUnit> = {
  1: "in",
  4: "mm",
  5: "cm",
};

export interface ResolvedUnits {
  unit: LengthUnit;
  /** True when $INSUNITS was missing, 0 (unspecified) or an unrecognised value. */
  assumedMm: boolean;
  /** The raw $INSUNITS value found in the header, if any. */
  insunits: number | undefined;
}

/** Resolve the document's source unit from a parsed DXF header's `$INSUNITS` value. */
export function resolveUnits(insunits: number | undefined): ResolvedUnits {
  if (insunits === undefined) {
    return { unit: "mm", assumedMm: true, insunits: undefined };
  }
  const unit = INSUNITS_TO_UNIT[insunits];
  if (unit === undefined) {
    return { unit: "mm", assumedMm: true, insunits };
  }
  return { unit, assumedMm: false, insunits };
}
