import { describe, it, expect } from "vitest";
import {
  ADVENTURE_REVEAL_START_DELAY_MS,
  ADVENTURE_REVEAL_STAMP_DELAY_MS,
  ADVENTURE_REVEAL_TEXT_DELAY_MS,
  ADVENTURE_REVEAL_TUMBLE_MS,
  adventureRevealTimeline,
  flickerDiceFaces,
  hasAdventureRevealReached,
  initialAdventureRevealStage,
  percentileDiceFaces,
} from "./adventureReveal";

describe("adventure reveal (Phase 17 A6b)", () => {
  it("RV1: the percentile dice read tens 00–90 and units 0–9, and 00 with 0 is 100", () => {
    expect(
      [64, 100, 1, 10, 99, 50].map((rolledValue) =>
        percentileDiceFaces(rolledValue),
      ),
    ).toEqual([
      { tensFace: "60", unitsFace: "4" },
      { tensFace: "00", unitsFace: "0" },
      { tensFace: "00", unitsFace: "1" },
      { tensFace: "10", unitsFace: "0" },
      { tensFace: "90", unitsFace: "9" },
      { tensFace: "50", unitsFace: "0" },
    ]);
  });

  it("RV2: a value that isn't a percentile roll throws", () => {
    expect(
      [0, 101, 2.5].map((rolledValue) => {
        try {
          percentileDiceFaces(rolledValue);
          return "no throw";
        } catch {
          return "throws";
        }
      }),
    ).toEqual(["throws", "throws", "throws"]);
  });

  it("RV3: a roll starts waiting, then tumbles, lands, stamps and settles", () => {
    const tumblingAtMs = ADVENTURE_REVEAL_START_DELAY_MS;
    const landedAtMs = tumblingAtMs + ADVENTURE_REVEAL_TUMBLE_MS;
    const stampedAtMs = landedAtMs + ADVENTURE_REVEAL_STAMP_DELAY_MS;
    expect({
      initialStage: initialAdventureRevealStage("rolled", false),
      timeline: adventureRevealTimeline("rolled", false),
    }).toEqual({
      initialStage: "waiting",
      timeline: [
        { atMs: tumblingAtMs, stage: "tumbling" },
        { atMs: landedAtMs, stage: "landed" },
        { atMs: stampedAtMs, stage: "stamped" },
        {
          atMs: stampedAtMs + ADVENTURE_REVEAL_TEXT_DELAY_MS,
          stage: "settled",
        },
      ],
    });
  });

  it("RV4: an option with no check, and any reveal under reduced motion, starts settled with nothing to play", () => {
    expect([
      [
        initialAdventureRevealStage("certain", false),
        adventureRevealTimeline("certain", false),
      ],
      [
        initialAdventureRevealStage("rolled", true),
        adventureRevealTimeline("rolled", true),
      ],
    ]).toEqual([
      ["settled", []],
      ["settled", []],
    ]);
  });

  it("RV5: a stage has reached itself and the stages before it, not the ones after", () => {
    expect([
      hasAdventureRevealReached("landed", "waiting"),
      hasAdventureRevealReached("landed", "landed"),
      hasAdventureRevealReached("landed", "stamped"),
      hasAdventureRevealReached("settled", "stamped"),
      hasAdventureRevealReached("waiting", "tumbling"),
    ]).toEqual([true, true, false, true, false]);
  });

  it("RV6: the tumbling faces are real faces and both change on every flicker", () => {
    const facesByFlicker = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(
      (flickerCount) => flickerDiceFaces(flickerCount),
    );
    const tensFaces = new Set([
      "00",
      "10",
      "20",
      "30",
      "40",
      "50",
      "60",
      "70",
      "80",
      "90",
    ]);
    expect({
      allRealFaces: facesByFlicker.every(
        (faces) =>
          tensFaces.has(faces.tensFace) && /^[0-9]$/.test(faces.unitsFace),
      ),
      bothChangeEveryFlicker: facesByFlicker
        .slice(1)
        .every(
          (faces, index) =>
            faces.tensFace !== facesByFlicker[index].tensFace &&
            faces.unitsFace !== facesByFlicker[index].unitsFace,
        ),
    }).toEqual({ allRealFaces: true, bothChangeEveryFlicker: true });
  });
});
