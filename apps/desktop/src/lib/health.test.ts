import { describe, expect, it } from "vitest";
import { summarizeHealth } from "./health";
import type { Health } from "./ipc";

const base: Health = { status: "ok", version: "0.1.0", runId: "test", checks: [] };

describe("summarizeHealth", () => {
  it("reports ok when every check passes", () => {
    const h = { ...base, checks: [{ name: "log_dir_writable", ok: true, detail: "" }] };
    expect(summarizeHealth(h)).toEqual({ tone: "ok", label: "All checks passed" });
  });

  it("reports a warning with the failed count", () => {
    const h: Health = {
      ...base,
      status: "degraded",
      checks: [
        { name: "log_dir_writable", ok: false, detail: "denied" },
        { name: "serial_enumeration", ok: true, detail: "0 ports" },
      ],
    };
    expect(summarizeHealth(h).tone).toBe("warning");
    expect(summarizeHealth(h).label).toBe("1 check(s) need attention");
  });
});
