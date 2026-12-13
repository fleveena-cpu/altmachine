import { describe, expect, it, vi } from "vitest";
import type { SvgWorkerRequest, SvgWorkerResponse } from "./svgImport.worker";
import { ImportCancelledError, importSvgInWorker } from "./importSvgInWorker";

/**
 * A fake Worker that runs the same logic as svgImport.worker.ts synchronously (via microtasks),
 * so these tests exercise the wrapper's progress/cancel/message plumbing without needing a real
 * Worker runtime (not available under Vitest's default Node environment) or a bundler-resolved
 * worker URL.
 */
function makeFakeWorker(behavior: "succeed" | "slow" | "error") {
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  let terminated = false;

  const worker = {
    addEventListener(type: string, listener: (event: unknown) => void) {
      (listeners[type] ??= []).push(listener);
    },
    removeEventListener(type: string, listener: (event: unknown) => void) {
      listeners[type] = (listeners[type] ?? []).filter((l) => l !== listener);
    },
    postMessage(request: SvgWorkerRequest) {
      void request;
      if (behavior === "error") {
        queueMicrotask(() => {
          for (const l of listeners["error"] ?? []) l({ message: "boom" });
        });
        return;
      }
      const emit = (msg: SvgWorkerResponse) => {
        for (const l of listeners["message"] ?? []) l({ data: msg });
      };
      emit({ type: "progress", percent: 0 });
      const finish = () => {
        if (terminated) return;
        emit({ type: "progress", percent: 100 });
        emit({
          type: "result",
          result: {
            ok: true,
            document: { id: "d1", sourceName: "a.svg", units: "mm", paths: [] },
            truncated: false,
          },
        });
      };
      if (behavior === "slow") {
        // Simulate a long-running parse: only resolves after several ticks, giving a cancel a
        // chance to terminate the worker first.
        queueMicrotask(() => queueMicrotask(() => queueMicrotask(finish)));
      } else {
        queueMicrotask(finish);
      }
    },
    terminate() {
      terminated = true;
    },
  };
  return worker as unknown as Worker;
}

describe("importSvgInWorker", () => {
  it("resolves with the parse result and reports progress", async () => {
    const progress: number[] = [];
    const result = await importSvgInWorker(
      { sourceName: "a.svg", svgText: "<svg />" },
      { onProgress: (p) => progress.push(p), createWorker: () => makeFakeWorker("succeed") },
    );
    expect(result.ok).toBe(true);
    expect(progress).toEqual([0, 100]);
  });

  it("rejects with ImportCancelledError when the signal aborts before completion", async () => {
    const controller = new AbortController();
    const promise = importSvgInWorker(
      { sourceName: "a.svg", svgText: "<svg />" },
      { signal: controller.signal, createWorker: () => makeFakeWorker("slow") },
    );
    controller.abort();
    await expect(promise).rejects.toBeInstanceOf(ImportCancelledError);
  });

  it("rejects immediately if the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const promise = importSvgInWorker(
      { sourceName: "a.svg", svgText: "<svg />" },
      { signal: controller.signal, createWorker: () => makeFakeWorker("succeed") },
    );
    await expect(promise).rejects.toBeInstanceOf(ImportCancelledError);
  });

  it("rejects when the worker reports an error", async () => {
    const promise = importSvgInWorker(
      { sourceName: "a.svg", svgText: "<svg />" },
      { createWorker: () => makeFakeWorker("error") },
    );
    await expect(promise).rejects.toThrow("boom");
  });

  it("terminates the worker on cancel", async () => {
    const controller = new AbortController();
    const worker = makeFakeWorker("slow");
    const terminateSpy = vi.spyOn(worker, "terminate");
    const promise = importSvgInWorker(
      { sourceName: "a.svg", svgText: "<svg />" },
      { signal: controller.signal, createWorker: () => worker },
    );
    controller.abort();
    await expect(promise).rejects.toBeInstanceOf(ImportCancelledError);
    expect(terminateSpy).toHaveBeenCalled();
  });
});
