import { describe, it, expect } from "vitest";
import type { CampRoster } from "@/lib/game/campRoster";
import type { GamePhase, GameState } from "@/lib/game/types";
import { buildTestCharacter } from "@/test/characterFixtures";
import { buildFixtureCharacterShopSlots } from "@/test/characterShopFixtures";
import {
  buildTestAdventureResolution,
  buildTestExpedition,
} from "@/test/expeditionFixtures";
import { chooseAdventureOptionForUser } from "./chooseAdventureOptionForUser";
import type { GameRepository, LoadedGameRecord } from "./gameRepository";

const fixtureCampRoster: CampRoster = [
  buildTestCharacter({ id: "dwarf-1" }),
  null,
  null,
  null,
  null,
  null,
  null,
];

// The real placeholder tunnel event: "go-around" always succeeds and does
// nothing; "dig-through" doesn't exist on the toll bridge.
function buildRecord(
  phase: GamePhase,
  persistedExpedition: unknown = buildTestExpedition({
    expeditionRoster: fixtureCampRoster,
    adventureEventId: "placeholder-collapsed-tunnel",
    adventureSeed: 5,
  }),
): LoadedGameRecord {
  return {
    gameId: "fixture-game-1",
    persistedPlayerRoster: fixtureCampRoster,
    gold: 3,
    day: 1,
    depth: 1,
    phase,
    persistedCharacterShopSlots: buildFixtureCharacterShopSlots(),
    persistedEnemyEncounter: null,
    persistedExpedition: phase === "campPhase" ? null : persistedExpedition,
    persistedSeenAdventureEventIds: ["placeholder-collapsed-tunnel"],
    revision: 5,
    createdAt: new Date("2026-10-13T00:00:00.000Z"),
  };
}

function buildFakeGameRepository(
  loadedGameRecord: LoadedGameRecord | null,
  saveGameStateResult = true,
) {
  const savedCalls: { nextGameState: GameState; expectedRevision: number }[] =
    [];
  const gameRepository: GameRepository = {
    loadGameForUser: async () => loadedGameRecord,
    saveGameState: async (_gameId, nextGameState, expectedRevision) => {
      savedCalls.push({ nextGameState, expectedRevision });
      return saveGameStateResult;
    },
    createGame: async () => {},
    deleteGameForUser: async () => {},
  };
  return { gameRepository, savedCalls };
}

describe("chooseAdventureOptionForUser", () => {
  it("CH1: rejects when the user has no game", async () => {
    const { gameRepository } = buildFakeGameRepository(null);

    await expect(
      chooseAdventureOptionForUser(
        "fixture-user-1",
        { optionId: "go-around", expectedRevision: 5 },
        gameRepository,
      ),
    ).rejects.toThrow();
  });

  it("CH2: outside an adventure, or with a stale revision, it is stale and saves nothing", async () => {
    const outcomes = [];
    const allSavedCalls = [];
    for (const [loadedGameRecord, expectedRevision] of [
      [buildRecord("campPhase"), 5],
      [buildRecord("adventurePhase"), 4],
    ] as const) {
      const { gameRepository, savedCalls } =
        buildFakeGameRepository(loadedGameRecord);
      outcomes.push(
        await chooseAdventureOptionForUser(
          "fixture-user-1",
          { optionId: "go-around", expectedRevision },
          gameRepository,
        ),
      );
      allSavedCalls.push(...savedCalls);
    }

    expect({ outcomes, allSavedCalls }).toEqual({
      outcomes: [{ outcome: "stale" }, { outcome: "stale" }],
      allSavedCalls: [],
    });
  });

  it("CH3: a rejected choice (an unknown option, or a second choice) saves nothing", async () => {
    const outcomes = [];
    const allSavedCalls = [];
    for (const [loadedGameRecord, optionId] of [
      [buildRecord("adventurePhase"), "talk-your-way"],
      [
        buildRecord(
          "adventurePhase",
          buildTestExpedition({
            expeditionRoster: fixtureCampRoster,
            adventureEventId: "placeholder-collapsed-tunnel",
            resolution: buildTestAdventureResolution(),
          }),
        ),
        "go-around",
      ],
    ] as const) {
      const { gameRepository, savedCalls } =
        buildFakeGameRepository(loadedGameRecord);
      outcomes.push(
        await chooseAdventureOptionForUser(
          "fixture-user-1",
          { optionId, expectedRevision: 5 },
          gameRepository,
        ),
      );
      allSavedCalls.push(...savedCalls);
    }

    expect({ outcomes, allSavedCalls }).toEqual({
      outcomes: [
        { outcome: "rejected", rejectionReason: "unknownOption" },
        { outcome: "rejected", rejectionReason: "alreadyChosen" },
      ],
      allSavedCalls: [],
    });
  });

  // deliberate assertion rewrite: the saved resolution also keeps the expedition roster and pending gold from before the choice (before: optionId, optionRoll, affectedCharacterIdsByOutcome; after: also expeditionRosterBeforeChoice: the fixture roster, pendingGoldBeforeChoice: 0) — Phase 17 A6c-1
  it("CH4: an accepted choice is saved with its resolution, conditionally on the loaded revision", async () => {
    const { gameRepository, savedCalls } = buildFakeGameRepository(
      buildRecord("adventurePhase"),
    );

    const result = await chooseAdventureOptionForUser(
      "fixture-user-1",
      { optionId: "go-around", expectedRevision: 5 },
      gameRepository,
    );

    expect({
      result,
      saved: savedCalls.map((savedCall) => ({
        resolution: savedCall.nextGameState.expedition?.resolution,
        expectedRevision: savedCall.expectedRevision,
      })),
    }).toEqual({
      result: { outcome: "accepted" },
      saved: [
        {
          resolution: {
            optionId: "go-around",
            optionRoll: { rollKind: "certain" },
            affectedCharacterIdsByOutcome: [],
            expeditionRosterBeforeChoice: fixtureCampRoster,
            pendingGoldBeforeChoice: 0,
          },
          expectedRevision: 5,
        },
      ],
    });
  });

  it("CH5: a lost race at the save is stale", async () => {
    const { gameRepository } = buildFakeGameRepository(
      buildRecord("adventurePhase"),
      false,
    );

    expect(
      await chooseAdventureOptionForUser(
        "fixture-user-1",
        { optionId: "go-around", expectedRevision: 5 },
        gameRepository,
      ),
    ).toEqual({ outcome: "stale" });
  });
});
