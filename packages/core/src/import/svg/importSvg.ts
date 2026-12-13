import { buildDocument, type Document } from "../../document/document";
import type { ImportSvgError, ParseSvgOptions } from "./parseSvg";
import { parseSvg } from "./parseSvg";

export interface ImportSvgInput {
  sourceName: string;
  svgText: string;
  options?: ParseSvgOptions;
}

export type ImportSvgDocumentResult =
  { ok: true; document: Document; truncated: boolean } | { ok: false; error: ImportSvgError };

/**
 * Parse untrusted SVG text and build a mm-based `Document` (C-02) from it in one call. This is
 * the public entry point for C-03's SVG side; callers outside a worker (e.g. tests) can use it
 * directly, and the worker wrapper in apps/desktop calls it after reading the file.
 */
export function importSvg(input: ImportSvgInput): ImportSvgDocumentResult {
  const result = parseSvg(input.svgText, input.options);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }
  const document = buildDocument({
    sourceName: input.sourceName,
    sourceUnit: result.value.unit,
    paths: result.value.paths,
  });
  return { ok: true, document, truncated: result.value.truncated };
}
