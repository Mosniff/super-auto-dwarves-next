import { describe, it, expect } from "vitest";
import { createEmptyCampRoster } from "@/lib/game/campRoster";
import type { EnemyEncounter } from "@/lib/game/enemyEncounter";
import type { GamePhase, GameState } from "@/lib/game/types";
import { buildTestCharacter } from "@/test/characterFixtures";
import { buildFixtureCharacterShopSlots } from "@/test/characterShopFixtures";
import { buildTestEnemyEncounter } from "@/test/enemyEncounterFixtures";
import {
  buildTestAdventureResolution,
  buildTestExpedition,
} from "@/test/expeditionFixtures";
import { storedBattleOutcome } from "./storedBattleOutcome";

// deliberate test-helper rewrite: the battle fights with the expedition roster, so a battle state gets a resolved expedition holding the same roster (before: no expedition; after: expedition with expeditionRoster: playerRoster and a resolution in battlePhase, null in campPhase, and an empty seen list) — Phase 17
function buildGameStateWithOneFighter(
  phase: GamePhase,
  playerFighter: { attack: number; hp: number },
  enemyEncounter: EnemyEncounter | null,
): GameState {
  const playerRoster = createEmptyCampRoster();
  playerRoster[0] = buildTestCharacter({
    id: "player-1",
    attack: playerFighter.attack,
    hp: playerFighter.hp,
    maxHp: playerFighter.hp,
  });

  return {
    playerRoster,
    gold: 10,
    day: 1,
    depth: 1,
    phase,
    characterShopSlots: buildFixtureCharacterShopSlots(),
    enemyEncounter,
    expedition:
      phase === "battlePhase"
        ? buildTestExpedition({
            expeditionRoster: playerRoster,
            resolution: buildTestAdventureResolution(),
          })
        : null,
    seenAdventureEventIds: [],
  };
}

function buildOneEnemyEncounter(enemyFighter: {
  attack: number;
  hp: number;
}): EnemyEncounter {
  return buildTestEnemyEncounter({
    enemyCharacters: [
      buildTestCharacter({
        id: "enemy-1",
        attack: enemyFighter.attack,
        hp: enemyFighter.hp,
        maxHp: enemyFighter.hp,
      }),
    ],
  });
}

describe("storedBattleOutcome", () => {
  it("SB1: is null in campPhase", () => {
    expect(
      storedBattleOutcome(
        buildGameStateWithOneFighter("campPhase", { attack: 3, hp: 5 }, null),
      ),
    ).toBeNull();
  });

  it("SB2: re-resolves the stored battle: a loss, a win and a draw", () => {
    expect(
      [
        buildGameStateWithOneFighter(
          "battlePhase",
          { attack: 3, hp: 5 },
          buildOneEnemyEncounter({ attack: 4, hp: 7 }),
        ),
        buildGameStateWithOneFighter(
          "battlePhase",
          { attack: 3, hp: 5 },
          buildOneEnemyEncounter({ attack: 1, hp: 1 }),
        ),
        buildGameStateWithOneFighter(
          "battlePhase",
          { attack: 5, hp: 5 },
          buildOneEnemyEncounter({ attack: 5, hp: 5 }),
        ),
      ].map(storedBattleOutcome),
    ).toEqual(["enemyWin", "playerWin", "draw"]);
  });

  it("SB3: the battle fights with the expedition roster, not the camp roster (Phase 17)", () => {
    const campStrengthGameState = buildGameStateWithOneFighter(
      "battlePhase",
      { attack: 3, hp: 5 },
      buildOneEnemyEncounter({ attack: 4, hp: 7 }),
    );
    // the adventure left the copy's dwarf strong enough to win
    const expeditionRoster = createEmptyCampRoster();
    expeditionRoster[0] = buildTestCharacter({
      id: "player-1",
      attack: 9,
      hp: 9,
      maxHp: 9,
    });

    expect(
      storedBattleOutcome({
        ...campStrengthGameState,
        expedition: buildTestExpedition({
          expeditionRoster,
          resolution: buildTestAdventureResolution(),
        }),
      }),
    ).toBe("playerWin");
  });

  it("SB4: if the adventure downed the whole party, the battle is an instant loss (the existing empty-roster rule)", () => {
    const campStrengthGameState = buildGameStateWithOneFighter(
      "battlePhase",
      { attack: 3, hp: 5 },
      buildOneEnemyEncounter({ attack: 4, hp: 7 }),
    );
    const downedExpeditionRoster = createEmptyCampRoster();
    downedExpeditionRoster[0] = buildTestCharacter({
      id: "player-1",
      attack: 9,
      hp: 0,
      maxHp: 9,
    });

    expect(
      storedBattleOutcome({
        ...campStrengthGameState,
        expedition: buildTestExpedition({
          expeditionRoster: downedExpeditionRoster,
          resolution: buildTestAdventureResolution(),
        }),
      }),
    ).toBe("enemyWin");
  });
});
