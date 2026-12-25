import { describe, expect, it } from "vitest";
import { parsePosition } from "./grblStatus";

describe("parsePosition", () => {
  it("parses a work-position status report", () => {
    expect(parsePosition("<Idle|WPos:10.000,5.500,0.000|FS:0,0>")).toEqual({
      x: 10,
      y: 5.5,
      z: 0,
      source: "work",
    });
  });

  it("parses a machine-position status report", () => {
    expect(parsePosition("<Run|MPos:1.250,-2.000,3.000|FS:500,0>")).toEqual({
      x: 1.25,
      y: -2,
      z: 3,
      source: "machine",
    });
  });

  it("prefers WPos over MPos when both are present", () => {
    expect(parsePosition("<Idle|MPos:9.000,9.000,9.000|WPos:1.000,2.000,3.000>")).toEqual({
      x: 1,
      y: 2,
      z: 3,
      source: "work",
    });
  });

  it("returns null for a plain ok response", () => {
    expect(parsePosition("ok")).toBeNull();
  });

  it("returns null for an empty response (a poll timeout)", () => {
    expect(parsePosition("")).toBeNull();
  });

  it("returns null for an error response", () => {
    expect(parsePosition("error:9")).toBeNull();
  });
});
