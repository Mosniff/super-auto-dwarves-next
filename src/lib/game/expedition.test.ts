import { describe, it, expect } from "vitest";
import { buildTestCharacter } from "@/test/characterFixtures";
import { buildFixtureCharacterShopSlots } from "@/test/characterShopFixtures";
import {
  buildTestAdventureResolution,
  buildTestExpedition,
} from "@/test/expeditionFixtures";
import type { CampRoster } from "./campRoster";
import {
  battleCampRoster,
  generateAdventureStart,
  isAdventureResolved,
  startExpedition,
} from "./expedition";
import type { GamePhase, GameState } from "./types";

const fixtureCampRoster: CampRoster = [
  null,
  buildTestCharacter({ id: "dwarf-1" }),
  null,
  null,
  null,
  null,
  null,
];

function buildGameState(
  phase: GamePhase,
  overrides: Partial<GameState> = {},
): GameState {
  return {
    playerRoster: fixtureCampRoster,
    gold: 10,
    day: 1,
    depth: 1,
    phase,
    characterShopSlots: buildFixtureCharacterShopSlots(),
    enemyEncounter: null,
    expedition: null,
    seenAdventureEventIds: [],
    ...overrides,
  };
}

describe("expedition", () => {
  it("EX1: generateAdventureStart picks the day's event from the depth's pool and the seen list, and carries the seed", () => {
    const randomCallArguments: number[] = [];

    const adventureStart = generateAdventureStart(
      buildGameState("campPhase", {
        seenAdventureEventIds: ["placeholder-collapsed-tunnel"],
      }),
      (optionCount) => {
        randomCallArguments.push(optionCount);
        return 0;
      },
      123,
    );

    expect({ adventureStart, randomCallArguments }).toEqual({
      adventureStart: {
        adventureEventId: "placeholder-toll-bridge",
        nextSeenAdventureEventIds: [
          "placeholder-collapsed-tunnel",
          "placeholder-toll-bridge",
        ],
        adventureSeed: 123,
      },
      randomCallArguments: [1],
    });
  });

  it("EX2: startExpedition copies the camp roster and starts with nothing pending and nothing chosen", () => {
    const expedition = startExpedition(fixtureCampRoster, {
      adventureEventId: "placeholder-toll-bridge",
      nextSeenAdventureEventIds: ["placeholder-toll-bridge"],
      adventureSeed: 9,
    });

    expect({
      expedition,
      rosterIsACopy: expedition.expeditionRoster !== fixtureCampRoster,
    }).toEqual({
      expedition: buildTestExpedition({
        expeditionRoster: fixtureCampRoster,
        adventureEventId: "placeholder-toll-bridge",
        adventureSeed: 9,
      }),
      rosterIsACopy: true,
    });
  });

  it("EX3: the adventure is resolved only in adventurePhase, with an expedition that has a resolution", () => {
    expect([
      isAdventureResolved(
        buildGameState("adventurePhase", {
          expedition: buildTestExpedition({
            resolution: buildTestAdventureResolution(),
          }),
        }),
      ),
      isAdventureResolved(
        buildGameState("adventurePhase", { expedition: buildTestExpedition() }),
      ),
      isAdventureResolved(buildGameState("adventurePhase")),
      isAdventureResolved(
        buildGameState("battlePhase", {
          expedition: buildTestExpedition({
            resolution: buildTestAdventureResolution(),
          }),
        }),
      ),
    ]).toEqual([true, false, false, false]);
  });

  it("EX4: the battle's roster is the expedition roster; without an expedition it throws", () => {
    const expeditionRoster: CampRoster = [
      buildTestCharacter({ id: "dwarf-1", hp: 2 }),
      null,
      null,
      null,
      null,
      null,
      null,
    ];

    expect({
      battleRoster: battleCampRoster(
        buildGameState("battlePhase", {
          expedition: buildTestExpedition({ expeditionRoster }),
        }),
      ),
      throwsWithoutExpedition: (() => {
        try {
          battleCampRoster(buildGameState("battlePhase"));
          return false;
        } catch {
          return true;
        }
      })(),
    }).toEqual({
      battleRoster: expeditionRoster,
      throwsWithoutExpedition: true,
    });
  });

  it("EX5: a dwarf the adventure downed (0 hp) is left out of the battle's line-up; with all of them downed the line-up is empty", () => {
    const standingDwarf = buildTestCharacter({ id: "dwarf-1", hp: 2 });
    const downedDwarf = buildTestCharacter({ id: "dwarf-2", hp: 0 });

    expect([
      battleCampRoster(
        buildGameState("battlePhase", {
          expedition: buildTestExpedition({
            expeditionRoster: [
              downedDwarf,
              null,
              standingDwarf,
              null,
              null,
              null,
              null,
            ],
          }),
        }),
      ),
      battleCampRoster(
        buildGameState("battlePhase", {
          expedition: buildTestExpedition({
            expeditionRoster: [downedDwarf, null, null, null, null, null, null],
          }),
        }),
      ),
    ]).toEqual([
      [null, null, standingDwarf, null, null, null, null],
      [null, null, null, null, null, null, null],
    ]);
  });
});
