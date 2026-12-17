import { describe, it, expect } from "vitest";
import { createEmptyCampRoster } from "@/lib/game/campRoster";
import type { GamePhase } from "@/lib/game/types";
import { buildFixtureCharacterShopSlots } from "@/test/characterShopFixtures";
import { buildTestCharacter } from "@/test/characterFixtures";
import { buildTestEnemyEncounter } from "@/test/enemyEncounterFixtures";
import {
  buildTestAdventureResolution,
  buildTestExpedition,
} from "@/test/expeditionFixtures";
import { buildGameStateFromLoadedRecord } from "./buildGameStateFromLoadedRecord";
import type { LoadedGameRecord } from "./gameRepository";

// deliberate test-helper rewrite: a record outside camp gets an expedition (resolved in battle) unless the test passes one, and the seen list can be passed (before: no expedition or seen list; after: persistedExpedition and persistedSeenAdventureEventIds, defaulting to a valid expedition outside camp and []) — Phase 17
function buildRecord(
  phase: GamePhase,
  persistedEnemyEncounter: unknown,
  persistedExpedition: unknown = phase === "campPhase"
    ? null
    : buildTestExpedition({
        resolution:
          phase === "battlePhase" ? buildTestAdventureResolution() : null,
      }),
  persistedSeenAdventureEventIds: unknown = [],
): LoadedGameRecord {
  return {
    gameId: "fixture-game-1",
    persistedPlayerRoster: createEmptyCampRoster(),
    gold: 10,
    day: 3,
    depth: 4,
    phase,
    persistedCharacterShopSlots: buildFixtureCharacterShopSlots(),
    persistedEnemyEncounter,
    persistedExpedition,
    persistedSeenAdventureEventIds,
    revision: 5,
    createdAt: new Date("2026-10-13T00:00:00.000Z"),
  };
}

function doesBuildThrow(loadedGameRecord: LoadedGameRecord): boolean {
  try {
    buildGameStateFromLoadedRecord(loadedGameRecord);
    return false;
  } catch {
    return true;
  }
}

describe("buildGameStateFromLoadedRecord", () => {
  // deliberate assertion rewrite: the built game state gains expedition null and an empty seen list (before: no expedition or seen list; after: expedition: null, seenAdventureEventIds: []) — Phase 17 save shape
  it("GS1: a campPhase record with no encounter builds the whole game state, depth included", () => {
    expect(
      buildGameStateFromLoadedRecord(buildRecord("campPhase", null)),
    ).toEqual({
      playerRoster: createEmptyCampRoster(),
      gold: 10,
      day: 3,
      depth: 4,
      phase: "campPhase",
      characterShopSlots: buildFixtureCharacterShopSlots(),
      enemyEncounter: null,
      expedition: null,
      seenAdventureEventIds: [],
    });
  });

  it("GS2: a battlePhase record carries its parsed encounter", () => {
    const persistedEnemyEncounter = buildTestEnemyEncounter({
      enemyFactionId: "kobold",
      enemyCharacters: [buildTestCharacter({ id: "enemy-1" })],
      battleSeed: 99,
    });

    expect(
      buildGameStateFromLoadedRecord(
        buildRecord("battlePhase", persistedEnemyEncounter),
      ).enemyEncounter,
    ).toEqual({
      enemyFactionId: "kobold",
      enemyCharacters: [buildTestCharacter({ id: "enemy-1" })],
      battleSeed: 99,
    });
  });

  it("GS3: throws for a battlePhase record with no encounter, a campPhase record with one, and a malformed encounter", () => {
    expect(
      [
        buildRecord("battlePhase", null),
        buildRecord("campPhase", buildTestEnemyEncounter()),
        buildRecord("battlePhase", { enemyFactionId: "kobold" }),
      ].map(doesBuildThrow),
    ).toEqual([true, true, true]);
  });

  it("GS4: an adventurePhase record carries its parsed expedition and the seen list (Phase 17)", () => {
    const persistedExpedition = buildTestExpedition({
      adventureEventId: "placeholder-toll-bridge",
      adventureSeed: 7,
      pendingGold: -2,
    });

    const builtGameState = buildGameStateFromLoadedRecord(
      buildRecord("adventurePhase", null, persistedExpedition, [
        "placeholder-collapsed-tunnel",
      ]),
    );

    expect({
      expedition: builtGameState.expedition,
      seenAdventureEventIds: builtGameState.seenAdventureEventIds,
    }).toEqual({
      expedition: buildTestExpedition({
        adventureEventId: "placeholder-toll-bridge",
        adventureSeed: 7,
        pendingGold: -2,
      }),
      seenAdventureEventIds: ["placeholder-collapsed-tunnel"],
    });
  });

  it("GS5: throws for an expedition in camp, none in an adventure or a battle, and an unresolved one in a battle (Phase 17)", () => {
    const encounter = buildTestEnemyEncounter();

    expect(
      [
        buildRecord("campPhase", null, buildTestExpedition()),
        buildRecord("adventurePhase", null, null),
        buildRecord("battlePhase", encounter, null),
        buildRecord("battlePhase", encounter, buildTestExpedition()),
      ].map(doesBuildThrow),
    ).toEqual([true, true, true, true]);
  });

  it("GS6: throws for a malformed expedition or seen list (Phase 17)", () => {
    expect(
      [
        buildRecord("adventurePhase", null, { adventureEventId: "x" }),
        buildRecord("campPhase", null, null, "not-a-list"),
        buildRecord("campPhase", null, null, [""]),
      ].map(doesBuildThrow),
    ).toEqual([true, true, true]);
  });

  it("GS7: a record without the Phase 17 fields reads as no expedition and nothing seen", () => {
    const {
      persistedExpedition: _removedExpedition,
      persistedSeenAdventureEventIds: _removedSeenIds,
      ...recordWithoutPhaseSeventeenFields
    } = buildRecord("campPhase", null);

    const builtGameState = buildGameStateFromLoadedRecord(
      recordWithoutPhaseSeventeenFields,
    );

    expect({
      expedition: builtGameState.expedition,
      seenAdventureEventIds: builtGameState.seenAdventureEventIds,
    }).toEqual({ expedition: null, seenAdventureEventIds: [] });
  });
});
