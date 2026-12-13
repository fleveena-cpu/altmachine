import { importSvg, type ImportSvgDocumentResult } from "@altmachine/core";

/**
 * Web Worker entry point for C-03's SVG import (T-04.4). Runs the pure parse/validate/build
 * pipeline from @altmachine/core off the UI thread so a large or hostile file never blocks the
 * main thread. This file does no file or network I/O itself: the caller (importSvgInWorker.ts)
 * already has the file's text and posts it in; the worker only computes.
 */
export interface SvgWorkerRequest {
  sourceName: string;
  svgText: string;
}

export type SvgWorkerResponse =
  { type: "progress"; percent: number } | { type: "result"; result: ImportSvgDocumentResult };

self.onmessage = (event: MessageEvent<SvgWorkerRequest>) => {
  const { sourceName, svgText } = event.data;
  const post = (msg: SvgWorkerResponse) => self.postMessage(msg);

  post({ type: "progress", percent: 0 });
  const result = importSvg({ sourceName, svgText });
  post({ type: "progress", percent: 100 });
  post({ type: "result", result });
};
