import { describe, it, expect } from "vitest";
import { advanceGameForUser } from "./advanceGameForUser";
import type { GameRepository, LoadedGameRecord } from "./gameRepository";
import type { GamePhase, GameState } from "@/lib/game/types";
import type { CampRoster } from "@/lib/game/campRoster";
import {
  buildFixtureCharacterShopRollingSources,
  buildFixtureCharacterShopSlots,
  buildOfferingCharacterShopSlot,
  LOCKED_CHARACTER_SHOP_SLOT,
  SOLD_CHARACTER_SHOP_SLOT,
} from "@/test/characterShopFixtures";
import { buildTestCharacter } from "@/test/characterFixtures";
import { buildTestEnemyEncounter } from "@/test/enemyEncounterFixtures";
import {
  buildTestAdventureResolution,
  buildTestExpedition,
} from "@/test/expeditionFixtures";

// Arbitrary fixture value — starting gold is not yet specified.
const FIXTURE_GOLD = 10;

// mechanical refactor: replaced with buildTestCharacter
const fixtureCampRoster: CampRoster = [
  buildTestCharacter({
    id: "dwarf-1",
    name: "Borin",
    attack: 3,
    hp: 5,
    maxHp: 5,
    characterTemplateId: "fixture-dwarf",
    tier: 1,
    characterClassIds: ["warrior"],
    experience: 0,
  }),
  null,
  null,
  null,
  null,
  null,
  null,
];

interface RecordedSaveGameStateCall {
  gameId: string;
  nextGameState: GameState;
  expectedRevision: number;
}

function buildFakeGameRepository(
  initialLoadedGameRecord: LoadedGameRecord | null,
  options?: { saveGameStateResult?: boolean },
) {
  const saveGameStateResult = options?.saveGameStateResult ?? true;
  const recordedSaveGameStateCalls: RecordedSaveGameStateCall[] = [];

  const gameRepository: GameRepository = {
    loadGameForUser: async () => initialLoadedGameRecord,
    saveGameState: async (gameId, nextGameState, expectedRevision) => {
      recordedSaveGameStateCalls.push({
        gameId,
        nextGameState,
        expectedRevision,
      });
      return saveGameStateResult;
    },
    createGame: async () => {},
    deleteGameForUser: async () => {},
  };

  return { gameRepository, recordedSaveGameStateCalls };
}

// A battle the fixture roster wins: its one 3/5 dwarf beats this 1/1
// enemy. A lost battle can't be advanced out of (Phase 13), so the
// battlePhase fixtures must be winnable.
const fixtureWinnableEnemyEncounter = buildTestEnemyEncounter({
  enemyCharacters: [
    buildTestCharacter({ id: "fixture-enemy-1", attack: 1, hp: 1, maxHp: 1 }),
  ],
});

// A resolved expedition over the fixture roster, for records past camp
// (Phase 17).
const fixtureResolvedExpedition = buildTestExpedition({
  expeditionRoster: fixtureCampRoster,
  resolution: buildTestAdventureResolution(),
});

// deliberate test-helper rewrite: records past camp carry the day's expedition, resolved, over the fixture roster (before: no expedition; after: persistedExpedition is fixtureResolvedExpedition in adventurePhase and battlePhase, null in campPhase) — Phase 17
function buildFixtureLoadedGameRecord(
  phase: GamePhase,
  day: number,
): LoadedGameRecord {
  return {
    gameId: "fixture-game-1",
    persistedPlayerRoster: fixtureCampRoster,
    gold: FIXTURE_GOLD,
    day,
    depth: day,
    phase,
    persistedCharacterShopSlots: buildFixtureCharacterShopSlots(),
    persistedEnemyEncounter:
      phase === "battlePhase" ? fixtureWinnableEnemyEncounter : null,
    persistedExpedition: phase === "campPhase" ? null : fixtureResolvedExpedition,
    revision: 5,
    createdAt: new Date("2026-10-13T00:00:00.000Z"),
  };
}

describe("advanceGameForUser", () => {
  // deliberate assertion rewrite: camp now leads to the adventure (before: "saves the game in battlePhase…", phase "battlePhase"; after: "saves the game in adventurePhase…", phase "adventurePhase") — Phase 17
  it("saves the game in adventurePhase with the day unchanged when it was in campPhase", async () => {
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository(buildFixtureLoadedGameRecord("campPhase", 1));

    await advanceGameForUser("fixture-user-1", "campPhase", gameRepository, buildFixtureCharacterShopRollingSources().characterShopRollingSources);

    expect(recordedSaveGameStateCalls).toHaveLength(1);
    expect(recordedSaveGameStateCalls[0].gameId).toBe("fixture-game-1");
    expect(recordedSaveGameStateCalls[0].nextGameState.phase).toBe(
      "adventurePhase",
    );
    expect(recordedSaveGameStateCalls[0].nextGameState.day).toBe(1);
  });

  it("saves the game in campPhase with the day incremented when it was in battlePhase", async () => {
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository(
        buildFixtureLoadedGameRecord("battlePhase", 1),
      );

    await advanceGameForUser("fixture-user-1", "battlePhase", gameRepository, buildFixtureCharacterShopRollingSources().characterShopRollingSources);

    expect(recordedSaveGameStateCalls).toHaveLength(1);
    expect(recordedSaveGameStateCalls[0].nextGameState.phase).toBe(
      "campPhase",
    );
    expect(recordedSaveGameStateCalls[0].nextGameState.day).toBe(2);
  });

  it("carries the roster and gold through unchanged", async () => {
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository(buildFixtureLoadedGameRecord("campPhase", 1));

    await advanceGameForUser("fixture-user-1", "campPhase", gameRepository, buildFixtureCharacterShopRollingSources().characterShopRollingSources);

    expect(recordedSaveGameStateCalls[0].nextGameState.playerRoster).toEqual(
      fixtureCampRoster,
    );
    expect(recordedSaveGameStateCalls[0].nextGameState.gold).toBe(
      FIXTURE_GOLD,
    );
  });

  it("rejects when the user has no game", async () => {
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository(null);

    await expect(
      advanceGameForUser("fixture-user-1", "campPhase", gameRepository, buildFixtureCharacterShopRollingSources().characterShopRollingSources),
    ).rejects.toThrow();

    expect(recordedSaveGameStateCalls).toHaveLength(0);
  });

  it("rejects when the stored roster is malformed", async () => {
    const malformedLoadedGameRecord: LoadedGameRecord = {
      gameId: "fixture-game-1",
      persistedPlayerRoster: { activeCharacters: "not-an-array" },
      gold: FIXTURE_GOLD,
      day: 1,
      phase: "campPhase",
      persistedCharacterShopSlots: buildFixtureCharacterShopSlots(),
      depth: 1,
      persistedEnemyEncounter: null,
      revision: 5,
      createdAt: new Date("2026-10-13T00:00:00.000Z"),
    };
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository(malformedLoadedGameRecord);

    await expect(
      advanceGameForUser("fixture-user-1", "campPhase", gameRepository, buildFixtureCharacterShopRollingSources().characterShopRollingSources),
    ).rejects.toThrow();

    expect(recordedSaveGameStateCalls).toHaveLength(0);
  });

  it("saves conditionally on the loaded revision", async () => {
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository(buildFixtureLoadedGameRecord("campPhase", 1));

    await advanceGameForUser("fixture-user-1", "campPhase", gameRepository, buildFixtureCharacterShopRollingSources().characterShopRollingSources);

    expect(
      recordedSaveGameStateCalls.map(
        (recordedCall) => recordedCall.expectedRevision,
      ),
    ).toEqual([5]);
  });

  it("resolves without error when the conditional save finds the game changed", async () => {
    const { gameRepository } = buildFakeGameRepository(
      buildFixtureLoadedGameRecord("campPhase", 1),
      { saveGameStateResult: false },
    );

    await expect(
      advanceGameForUser("fixture-user-1", "campPhase", gameRepository, buildFixtureCharacterShopRollingSources().characterShopRollingSources),
    ).resolves.toBeUndefined();
  });

  it("does nothing when the saved phase differs from the expected current phase", async () => {
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository(
        buildFixtureLoadedGameRecord("battlePhase", 1),
      );

    await expect(
      advanceGameForUser("fixture-user-1", "campPhase", gameRepository, buildFixtureCharacterShopRollingSources().characterShopRollingSources),
    ).resolves.toBeUndefined();

    expect(recordedSaveGameStateCalls).toHaveLength(0);
  });

  // deliberate test-data update: the battle record carries its resolved expedition, which a battle must have (before: no expedition; after: persistedExpedition: fixtureResolvedExpedition) — Phase 17
  it("H1: re-rolls the shop, keeping the open-slot count, when returning to camp", async () => {
    const battlePhaseLoadedGameRecord: LoadedGameRecord = {
      gameId: "fixture-game-1",
      persistedPlayerRoster: fixtureCampRoster,
      gold: FIXTURE_GOLD,
      day: 1,
      phase: "battlePhase",
      persistedCharacterShopSlots: [
        SOLD_CHARACTER_SHOP_SLOT,
        buildOfferingCharacterShopSlot("fixture-dwarf-one"),
        buildOfferingCharacterShopSlot("fixture-dwarf-two"),
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
      ],
      depth: 1,
      persistedEnemyEncounter: fixtureWinnableEnemyEncounter,
      persistedExpedition: fixtureResolvedExpedition,
      revision: 5,
      createdAt: new Date("2026-10-13T00:00:00.000Z"),
    };
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository(battlePhaseLoadedGameRecord);
    const { characterShopRollingSources } = buildFixtureCharacterShopRollingSources([1, 1, 1]);

    await advanceGameForUser(
      "fixture-user-1",
      "battlePhase",
      gameRepository,
      characterShopRollingSources,
    );

    expect(
      recordedSaveGameStateCalls.map(
        (recordedCall) => recordedCall.nextGameState.characterShopSlots,
      ),
    ).toEqual([
      [
        buildOfferingCharacterShopSlot("fixture-dwarf-two"),
        buildOfferingCharacterShopSlot("fixture-dwarf-two"),
        buildOfferingCharacterShopSlot("fixture-dwarf-two"),
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
        LOCKED_CHARACTER_SHOP_SLOT,
      ],
    ]);
  });

  it("H2: rejects when the stored shop is malformed, saving nothing", async () => {
    const malformedShopLoadedGameRecord: LoadedGameRecord = {
      gameId: "fixture-game-1",
      persistedPlayerRoster: fixtureCampRoster,
      gold: FIXTURE_GOLD,
      day: 1,
      phase: "campPhase",
      persistedCharacterShopSlots: "not-a-shop",
      depth: 1,
      persistedEnemyEncounter: null,
      revision: 5,
      createdAt: new Date("2026-10-13T00:00:00.000Z"),
    };
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository(malformedShopLoadedGameRecord);

    await expect(
      advanceGameForUser(
        "fixture-user-1",
        "campPhase",
        gameRepository,
        buildFixtureCharacterShopRollingSources().characterShopRollingSources,
      ),
    ).rejects.toThrow();

    expect(
      recordedSaveGameStateCalls.map(
        (recordedCall) => recordedCall.nextGameState,
      ),
    ).toEqual([]);
  });

  // deliberate assertion rewrite: the battle is now entered from the adventure, so the record and the expected phase are adventurePhase (before: from campPhase; after: from a resolved adventurePhase) — Phase 17
  it("AF1: entering battle (from a resolved adventure) saves the encounter from the given creator", async () => {
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository(
        buildFixtureLoadedGameRecord("adventurePhase", 1),
      );
    const createdEnemyEncounter = buildTestEnemyEncounter({
      enemyFactionId: "kobold",
      battleSeed: 99,
    });

    await advanceGameForUser(
      "fixture-user-1",
      "adventurePhase",
      gameRepository,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
      () => createdEnemyEncounter,
    );

    expect(
      recordedSaveGameStateCalls.map(
        (recordedCall) => recordedCall.nextGameState.enemyEncounter,
      ),
    ).toEqual([createdEnemyEncounter]);
  });

  it("AF2: an ordinary advance out of a lost battle is ignored, saving nothing", async () => {
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository({
        ...buildFixtureLoadedGameRecord("battlePhase", 1),
        // the fixture dwarf (3/5) loses to this 4/7 enemy
        persistedEnemyEncounter: buildTestEnemyEncounter({
          enemyCharacters: [
            buildTestCharacter({
              id: "fixture-enemy-1",
              attack: 4,
              hp: 7,
              maxHp: 7,
            }),
          ],
        }),
      });

    await advanceGameForUser(
      "fixture-user-1",
      "battlePhase",
      gameRepository,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    expect(recordedSaveGameStateCalls).toEqual([]);
  });

  // deliberate test-data update: the battle fights with the expedition roster, so the drawn roster goes into the expedition too (before: only persistedPlayerRoster; after: also persistedExpedition with the same roster) — Phase 17
  it("AF3: a drawn battle survives: advancing returns to camp", async () => {
    const drawnPlayerRoster: CampRoster = [
      buildTestCharacter({ id: "fixture-dwarf-1", attack: 5, hp: 5, maxHp: 5 }),
      null,
      null,
      null,
      null,
      null,
      null,
    ];
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository({
        ...buildFixtureLoadedGameRecord("battlePhase", 1),
        persistedPlayerRoster: drawnPlayerRoster,
        persistedExpedition: buildTestExpedition({
          expeditionRoster: drawnPlayerRoster,
          resolution: buildTestAdventureResolution(),
        }),
        persistedEnemyEncounter: buildTestEnemyEncounter({
          enemyCharacters: [
            buildTestCharacter({
              id: "fixture-enemy-1",
              attack: 5,
              hp: 5,
              maxHp: 5,
            }),
          ],
        }),
      });

    await advanceGameForUser(
      "fixture-user-1",
      "battlePhase",
      gameRepository,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
    );

    expect(
      recordedSaveGameStateCalls.map(
        (recordedCall) => recordedCall.nextGameState.phase,
      ),
    ).toEqual(["campPhase"]);
  });

  it("AF4: setting out saves the expedition from the given adventure start: a copy of the roster, the event, the seed and the seen list (Phase 17)", async () => {
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository(buildFixtureLoadedGameRecord("campPhase", 1));

    await advanceGameForUser(
      "fixture-user-1",
      "campPhase",
      gameRepository,
      buildFixtureCharacterShopRollingSources().characterShopRollingSources,
      undefined,
      () => ({
        adventureEventId: "placeholder-toll-bridge",
        nextSeenAdventureEventIds: ["placeholder-toll-bridge"],
        adventureSeed: 42,
      }),
    );

    expect(
      recordedSaveGameStateCalls.map((recordedCall) => ({
        expedition: recordedCall.nextGameState.expedition,
        seenAdventureEventIds: recordedCall.nextGameState.seenAdventureEventIds,
      })),
    ).toEqual([
      {
        expedition: buildTestExpedition({
          expeditionRoster: fixtureCampRoster,
          adventureEventId: "placeholder-toll-bridge",
          adventureSeed: 42,
        }),
        seenAdventureEventIds: ["placeholder-toll-bridge"],
      },
    ]);
  });

  it("AF5: an advance out of an adventure with no option chosen is ignored, saving nothing (Phase 17)", async () => {
    const { gameRepository, recordedSaveGameStateCalls } =
      buildFakeGameRepository({
        ...buildFixtureLoadedGameRecord("adventurePhase", 1),
        persistedExpedition: buildTestExpedition({
          expeditionRoster: fixtureCampRoster,
        }),
      });

    await expect(
      advanceGameForUser(
        "fixture-user-1",
        "adventurePhase",
        gameRepository,
        buildFixtureCharacterShopRollingSources().characterShopRollingSources,
      ),
    ).resolves.toBeUndefined();

    expect(recordedSaveGameStateCalls).toEqual([]);
  });
});
