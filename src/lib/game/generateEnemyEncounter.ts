import { findCharacterTemplate } from "./characterTemplates";
import type { ChooseRandomIndex } from "./chooseRandomIndex";
import type { EnemyEncounter } from "./enemyEncounter";
import {
  chooseEnemyListIdForDepth,
  ENEMY_LIST_DEPTH_BREAKPOINTS,
  findEnemyList,
} from "./enemyLists";
import { generateEnemyCharacters } from "./generateEnemyCharacters";
import type { GameState } from "./types";

// The encounter for the battle being entered, from the state leaving the
// adventure (Phase 13; Phase 17 moved it from camp -> battle): the list
// comes from the depth table, the points are day × depth plus the
// adventure's enemy-points change, never below 0, and the roster is
// generated with the server's randomness.
// The battle seed is rolled by the server too and only carried here.
export function generateEnemyEncounter(
  enteringGameState: GameState,
  chooseRandomIndex: ChooseRandomIndex,
  battleSeed: number,
): EnemyEncounter {
  const enemyList = findEnemyList(
    chooseEnemyListIdForDepth(
      enteringGameState.depth,
      ENEMY_LIST_DEPTH_BREAKPOINTS,
    ),
  );

  return {
    enemyFactionId: enemyList.enemyFactionId,
    enemyCharacters: generateEnemyCharacters(
      enemyList,
      Math.max(
        0,
        enteringGameState.day * enteringGameState.depth +
          (enteringGameState.expedition?.enemyPointsChange ?? 0),
      ),
      findCharacterTemplate,
      chooseRandomIndex,
    ),
    battleSeed,
  };
}
