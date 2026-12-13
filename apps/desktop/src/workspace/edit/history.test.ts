import { describe, expect, it } from "vitest";
import { buildDocument, translatePaths, type Document } from "@altmachine/core";
import { commit, initHistory, isDirty, redo, undo } from "./history";

function baseDoc(): Document {
  return buildDocument({
    sourceName: "t.svg",
    sourceUnit: "mm",
    paths: [{ id: "a", layer: "default", segments: [{ type: "move", x: 0, y: 0 }] }],
  });
}

describe("edit history", () => {
  it("starts clean with no undo/redo", () => {
    const s = initHistory(baseDoc());
    expect(isDirty(s)).toBe(false);
    expect(s.past).toHaveLength(0);
    expect(s.future).toHaveLength(0);
  });

  it("commit records history and marks dirty", () => {
    const s0 = initHistory(baseDoc());
    const s1 = commit(s0, translatePaths(s0.present, ["a"], 5, 0));
    expect(s1.past).toHaveLength(1);
    expect(isDirty(s1)).toBe(true);
  });

  it("a no-op commit (same geometry) is ignored", () => {
    const s0 = initHistory(baseDoc());
    const s1 = commit(s0, translatePaths(s0.present, ["a"], 0, 0));
    expect(s1).toBe(s0);
  });

  it("undo then redo restores each step", () => {
    const s0 = initHistory(baseDoc());
    const s1 = commit(s0, translatePaths(s0.present, ["a"], 5, 0));
    const s2 = commit(s1, translatePaths(s1.present, ["a"], 0, 7));

    const u1 = undo(s2);
    expect(u1.present).toEqual(s1.present);
    expect(u1.future).toHaveLength(1);

    const u2 = undo(u1);
    expect(u2.present).toEqual(s0.present);
    expect(isDirty(u2)).toBe(false);

    const r1 = redo(u2);
    expect(r1.present).toEqual(s1.present);
    const r2 = redo(r1);
    expect(r2.present).toEqual(s2.present);
  });

  it("a new commit after undo clears the redo stack", () => {
    const s0 = initHistory(baseDoc());
    const s1 = commit(s0, translatePaths(s0.present, ["a"], 5, 0));
    const s2 = commit(s1, translatePaths(s1.present, ["a"], 10, 0));
    const u = undo(s2);
    expect(u.future).toHaveLength(1);
    const branched = commit(u, translatePaths(u.present, ["a"], 0, 3));
    expect(branched.future).toHaveLength(0);
  });

  it("undo/redo at the ends are no-ops", () => {
    const s0 = initHistory(baseDoc());
    expect(undo(s0)).toBe(s0);
    expect(redo(s0)).toBe(s0);
  });
});
