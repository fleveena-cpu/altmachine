import { describe, expect, it } from "vitest";
import paper from "paper";

// T-20: WorkspaceCanvas, EditCanvas and ToolpathPreview each create a new paper.PaperScope on
// every remount and must call scope.remove() in their effect cleanup, or Paper.js's global
// registry (and the whole document/toolpath object graph each scope still references) leaks for
// the life of the session — worst for EditCanvas, which remounts on every edit commit. This can't
// be observed from Playwright (the registry is internal, not reflected in the DOM), so it's
// checked here directly against Paper.js's own API contract instead. PaperScope registers itself
// in the constructor (no canvas/setup required), so this needs no DOM/jsdom environment.
function scopeCount(): number {
  return Object.keys((paper.PaperScope as unknown as { _scopes: object })._scopes).length;
}

describe("PaperScope lifecycle (T-20)", () => {
  it("scope.remove() deregisters the scope from Paper.js's global registry", () => {
    const before = scopeCount();
    const scope = new paper.PaperScope();
    expect(scopeCount()).toBe(before + 1);
    scope.remove();
    expect(scopeCount()).toBe(before);
  });

  it("repeated create+remove (simulating repeated remounts) never grows the registry", () => {
    const before = scopeCount();
    for (let i = 0; i < 20; i++) {
      const scope = new paper.PaperScope();
      scope.remove();
    }
    expect(scopeCount()).toBe(before);
  });

  it("without remove(), the registry does grow — this is the bug T-20 fixes", () => {
    const before = scopeCount();
    const leaked: InstanceType<typeof paper.PaperScope>[] = [];
    for (let i = 0; i < 5; i++) {
      leaked.push(new paper.PaperScope());
    }
    expect(scopeCount()).toBe(before + 5);
    // Clean up after ourselves so this test doesn't itself leak into later tests' counts.
    for (const scope of leaked) scope.remove();
    expect(scopeCount()).toBe(before);
  });
});
