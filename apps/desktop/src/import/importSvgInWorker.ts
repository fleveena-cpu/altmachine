import type { ImportSvgDocumentResult } from "@altmachine/core";
import type { SvgWorkerRequest, SvgWorkerResponse } from "./svgImport.worker";

export interface ImportSvgInWorkerOptions {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
  /** Injected for tests; defaults to the real SVG import worker. */
  createWorker?: () => Worker;
}

export class ImportCancelledError extends Error {
  constructor() {
    super("SVG import was cancelled.");
    this.name = "ImportCancelledError";
  }
}

function defaultWorkerFactory(): Worker {
  return new Worker(new URL("./svgImport.worker.ts", import.meta.url), { type: "module" });
}

/**
 * Parse an SVG file in a Web Worker so the UI thread stays responsive on a large file, with
 * progress reporting and cancellation (T-04.4). `sourceName`/`svgText` are read by the caller
 * (e.g. from a File via `file.text()`) before this is called - this module does no file I/O.
 *
 * Cancel is implemented by terminating the worker outright on abort: the pure parse in
 * @altmachine/core has no partial side effects to unwind, so terminating mid-parse is safe and
 * immediate, which is what "Cancel works" means for a worker that may be mid-computation on an
 * oversized or adversarial file.
 */
export function importSvgInWorker(
  input: { sourceName: string; svgText: string },
  { onProgress, signal, createWorker = defaultWorkerFactory }: ImportSvgInWorkerOptions = {},
): Promise<ImportSvgDocumentResult> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ImportCancelledError());
      return;
    }

    const worker = createWorker();
    let settled = false;

    const cleanup = () => {
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };

    function onMessage(event: MessageEvent<SvgWorkerResponse>) {
      const msg = event.data;
      if (msg.type === "progress") {
        onProgress?.(msg.percent);
        return;
      }
      if (msg.type === "result") {
        settled = true;
        cleanup();
        worker.terminate();
        resolve(msg.result);
      }
    }

    function onError(event: ErrorEvent) {
      if (settled) return;
      settled = true;
      cleanup();
      worker.terminate();
      reject(new Error(event.message || "SVG import worker failed."));
    }

    function onAbort() {
      if (settled) return;
      settled = true;
      cleanup();
      worker.terminate();
      reject(new ImportCancelledError());
    }

    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    signal?.addEventListener("abort", onAbort);

    const request: SvgWorkerRequest = { sourceName: input.sourceName, svgText: input.svgText };
    worker.postMessage(request);
  });
}
