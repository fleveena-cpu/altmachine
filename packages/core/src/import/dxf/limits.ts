/**
 * DXF importer (C-03) size and entity limits. Every import is untrusted input: these caps bound
 * memory and CPU before any parsing or geometry work happens, per CLAUDE.md's security minimum.
 */

/** Maximum accepted raw DXF source length, in UTF-16 code units (roughly bytes for ASCII DXF). */
export const MAX_DXF_SOURCE_LENGTH = 25 * 1024 * 1024; // 25 MB

/** Maximum number of top-level entities accepted after parsing. */
export const MAX_ENTITY_COUNT = 50_000;

/** Maximum number of vertices accepted across all LWPOLYLINE/POLYLINE entities combined. */
export const MAX_VERTEX_COUNT = 200_000;

/** Maximum number of control/fit points accepted for a single SPLINE entity. */
export const MAX_SPLINE_POINTS = 10_000;

/**
 * Maximum INSERT nesting depth followed when resolving block references. DXF blocks can contain
 * INSERT entities that reference other blocks; a cyclic or very deep chain could otherwise cause
 * unbounded recursion/expansion (similar in spirit to entity-expansion attacks). Depth is counted
 * from the top-level entity list, so a chain longer than this is rejected rather than expanded.
 */
export const MAX_INSERT_DEPTH = 8;

/** Maximum number of INSERT entities resolved in total across the whole document. */
export const MAX_INSERT_COUNT = 2_000;
