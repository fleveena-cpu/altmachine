import type { Segment } from "./segment";

/** A single drawable path (C-02). Segments are already in mm. */
export interface Path {
  id: string;
  segments: Segment[];
  layer: string;
}

/** Input for building a Path: coordinates are in `unit`, converted to mm when the Document is built. */
export interface RawPath {
  id: string;
  segments: Segment[];
  layer?: string;
}
