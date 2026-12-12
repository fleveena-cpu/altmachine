import DxfParser, { type IDxf, type IEntity } from "dxf-parser";
import { buildDocument, type Document } from "../../document/document";
import type { RawPath } from "../../document/path";
import { convertEntity, resetPathIdCounter } from "./convert";
import {
  MAX_DXF_SOURCE_LENGTH,
  MAX_ENTITY_COUNT,
  MAX_INSERT_COUNT,
  MAX_INSERT_DEPTH,
  MAX_VERTEX_COUNT,
} from "./limits";
import { resolveUnits } from "./units";

/** A report of how the import was interpreted, returned alongside the Document on success. */
export interface DxfImportReport {
  /** The unit used to convert coordinates to mm. */
  unit: "mm" | "in" | "cm";
  /** True when $INSUNITS was missing/unspecified/unrecognised and mm was assumed. */
  assumedMm: boolean;
  /** Number of entities successfully converted into paths. */
  convertedCount: number;
  /** Number of entities skipped, with the reason (e.g. unsupported type, degenerate geometry). */
  skipped: { entityType: string; reason: string }[];
}

export interface DxfImportError {
  code:
    | "EMPTY"
    | "TOO_LARGE"
    | "TOO_MANY_ENTITIES"
    | "TOO_MANY_VERTICES"
    | "MALFORMED"
    | "INSERT_LIMIT";
  message: string;
}

export type DxfImportResult =
  { ok: true; document: Document; report: DxfImportReport } | { ok: false; error: DxfImportError };

/**
 * Parses a DXF source string into an AltMachine {@link Document}, in mm. Never throws: malformed,
 * oversized or otherwise invalid input is returned as `{ ok: false, error }`, per CLAUDE.md's
 * security minimum ("errors not panics"). This is the only supported entry point for DXF import.
 */
export function importDxf(source: string, sourceName: string): DxfImportResult {
  if (typeof source !== "string" || source.length === 0) {
    return { ok: false, error: { code: "EMPTY", message: "DXF source is empty." } };
  }
  if (source.length > MAX_DXF_SOURCE_LENGTH) {
    return {
      ok: false,
      error: {
        code: "TOO_LARGE",
        message: `DXF source exceeds the ${MAX_DXF_SOURCE_LENGTH} character limit.`,
      },
    };
  }

  let dxf: IDxf | null;
  try {
    const parser = new DxfParser();
    dxf = parser.parseSync(source);
  } catch (err) {
    return {
      ok: false,
      error: {
        code: "MALFORMED",
        message: `Could not parse DXF: ${err instanceof Error ? err.message : String(err)}`,
      },
    };
  }

  if (dxf === null || !Array.isArray(dxf.entities)) {
    return {
      ok: false,
      error: { code: "MALFORMED", message: "DXF file has no entities section." },
    };
  }

  const entityCountCheck = checkEntityAndVertexLimits(dxf);
  if (entityCountCheck !== null) {
    return { ok: false, error: entityCountCheck };
  }

  const insertCheck = checkInsertLimits(dxf);
  if (insertCheck !== null) {
    return { ok: false, error: insertCheck };
  }

  const insunits =
    typeof dxf.header?.["$INSUNITS"] === "number" ? (dxf.header["$INSUNITS"] as number) : undefined;
  const units = resolveUnits(insunits);

  resetPathIdCounter();
  const paths: RawPath[] = [];
  const skipped: { entityType: string; reason: string }[] = [];
  const topLevelEntities = resolveEntitiesWithInserts(dxf);

  for (const entity of topLevelEntities) {
    let converted;
    try {
      converted = convertEntity(entity);
    } catch (err) {
      skipped.push({
        entityType: entity.type ?? "UNKNOWN",
        reason: `Conversion error: ${err instanceof Error ? err.message : String(err)}`,
      });
      continue;
    }
    if (converted.path !== null) {
      paths.push(converted.path);
      if (converted.note) {
        skipped.push({ entityType: entity.type, reason: converted.note });
      }
    } else if (converted.note) {
      skipped.push({ entityType: entity.type ?? "UNKNOWN", reason: converted.note });
    }
  }

  let document: Document;
  try {
    document = buildDocument({ sourceName, sourceUnit: units.unit, paths });
  } catch (err) {
    // buildDocument throws (e.g. RangeError from toMm) on non-finite
    // coordinates that dxf-parser accepted. Honour the never-throws contract.
    return {
      ok: false,
      error: {
        code: "MALFORMED",
        message: `DXF produced invalid geometry: ${err instanceof Error ? err.message : String(err)}`,
      },
    };
  }
  const report: DxfImportReport = {
    unit: units.unit as "mm" | "in" | "cm",
    assumedMm: units.assumedMm,
    convertedCount: paths.length,
    skipped,
  };
  return { ok: true, document, report };
}

function checkEntityAndVertexLimits(dxf: IDxf): DxfImportError | null {
  // Count both the top-level entities and the entities held inside blocks. The
  // INSERT-limit walk scans block.entities, so a shallow INSERT into a block
  // holding millions of entities would otherwise be CPU-expensive even with a
  // low insert count. Bounding the total entity/vertex budget closes that gap.
  let entityCount = dxf.entities.length;
  let vertexCount = 0;

  const countVertices = (entity: unknown): void => {
    const vertices = (entity as { vertices?: unknown[] }).vertices;
    if (Array.isArray(vertices)) {
      vertexCount += vertices.length;
    }
  };

  for (const entity of dxf.entities) {
    countVertices(entity);
  }

  const blocks = dxf.blocks ?? {};
  for (const blockName of Object.keys(blocks)) {
    const block = blocks[blockName];
    if (block && Array.isArray(block.entities)) {
      entityCount += block.entities.length;
      for (const entity of block.entities) {
        countVertices(entity);
      }
    }
  }

  if (entityCount > MAX_ENTITY_COUNT) {
    return {
      code: "TOO_MANY_ENTITIES",
      message: `DXF has ${entityCount} entities (including block definitions), exceeding the limit of ${MAX_ENTITY_COUNT}.`,
    };
  }
  if (vertexCount > MAX_VERTEX_COUNT) {
    return {
      code: "TOO_MANY_VERTICES",
      message: `DXF has ${vertexCount} polyline vertices, exceeding the limit of ${MAX_VERTEX_COUNT}.`,
    };
  }
  return null;
}

/**
 * Checks INSERT entities (block references) for depth/count before any expansion happens, so a
 * cyclic or very deep block reference chain is rejected rather than expanded unboundedly (see
 * security notes in docs/tasks/T-05.md).
 */
function checkInsertLimits(dxf: IDxf): DxfImportError | null {
  const blocks = dxf.blocks ?? {};
  let insertCount = 0;

  function depthOf(blockName: string, seen: Set<string>): number {
    if (seen.has(blockName)) return MAX_INSERT_DEPTH + 1; // cycle: force rejection
    if (insertCount > MAX_INSERT_COUNT) return MAX_INSERT_DEPTH + 1; // early exit for wide/deep trees
    const block = blocks[blockName];
    if (!block || !Array.isArray(block.entities)) return 0;
    const nextSeen = new Set(seen).add(blockName);
    let maxChildDepth = 0;
    for (const entity of block.entities) {
      if (entity.type === "INSERT") {
        insertCount += 1;
        if (insertCount > MAX_INSERT_COUNT) return MAX_INSERT_DEPTH + 1; // early exit
        const childName = (entity as unknown as { name?: string }).name;
        if (childName) {
          maxChildDepth = Math.max(maxChildDepth, 1 + depthOf(childName, nextSeen));
        }
      }
    }
    return maxChildDepth;
  }

  for (const entity of dxf.entities) {
    if (entity.type === "INSERT") {
      insertCount += 1;
      const name = (entity as unknown as { name?: string }).name;
      if (name) {
        const depth = 1 + depthOf(name, new Set());
        if (depth > MAX_INSERT_DEPTH) {
          return {
            code: "INSERT_LIMIT",
            message: `DXF block references are nested deeper than the limit of ${MAX_INSERT_DEPTH} (or form a cycle).`,
          };
        }
      }
    }
    if (insertCount > MAX_INSERT_COUNT) {
      return {
        code: "INSERT_LIMIT",
        message: `DXF has more than ${MAX_INSERT_COUNT} INSERT (block reference) entities.`,
      };
    }
  }
  return null;
}

/**
 * Resolves top-level entities for conversion. INSERT entities are intentionally NOT expanded into
 * their block's geometry in this task's scope (block expansion with transforms is a separate,
 * larger piece of work); they are reported as skipped. This keeps geometry conversion limited to
 * entities that are already validated above and avoids any recursive expansion at conversion time.
 */
function resolveEntitiesWithInserts(dxf: IDxf): IEntity[] {
  return dxf.entities;
}
