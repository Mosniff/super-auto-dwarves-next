import { describe, it, expect } from "vitest";
import { isGamePhase } from "./isGamePhase";

describe("isGamePhase", () => {
  it("(a) returns true for campPhase", () => {
    expect(isGamePhase("campPhase")).toBe(true);
  });

  it("(b) returns true for battlePhase", () => {
    expect(isGamePhase("battlePhase")).toBe(true);
  });

  // deliberate assertion rewrite: "adventurePhase" is a phase now, so it leaves the non-phase list (before: "adventurePhase" listed as a non-phase; after: not listed) — Phase 17
  it("(c) returns false for non-phase values", () => {
    const nonPhaseValues: unknown[] = ["", null, undefined, 42, {}];

    for (const nonPhaseValue of nonPhaseValues) {
      expect(isGamePhase(nonPhaseValue)).toBe(false);
    }
  });

  it("(d) returns true for adventurePhase (Phase 17)", () => {
    expect(isGamePhase("adventurePhase")).toBe(true);
  });
});
