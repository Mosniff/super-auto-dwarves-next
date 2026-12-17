import { createEmptyCampRoster } from "./campRoster";
import { CAMP_STARTING_GOLD } from "./campState";
import {
  rollCharacterShopSlots,
  STARTING_OPEN_CHARACTER_SHOP_SLOT_COUNT,
  type CharacterShopRollingSources,
} from "./characterShopSlots";
import type { GameState } from "./types";

// The starting state for a new game: seven empty camp slots, 10 gold, day
// 1, campPhase — decided 13 October 2026. This is deliberately a named
// function rather than inline literals, because it's the seam that will
// later grow into richer start-of-game logic. Each later camp's gold
// reset lives in advanceGame.ts's battlePhase -> campPhase transition. A
// new game's first camp rolls the character shop, same as every later
// camp.
export function createNewGameState(
  characterShopRollingSources: CharacterShopRollingSources,
): GameState {
  return {
    playerRoster: createEmptyCampRoster(),
    gold: CAMP_STARTING_GOLD,
    day: 1,
    depth: 1,
    phase: "campPhase",
    characterShopSlots: rollCharacterShopSlots(
      STARTING_OPEN_CHARACTER_SHOP_SLOT_COUNT,
      characterShopRollingSources.availableCharacterTemplates,
      characterShopRollingSources.chooseRandomIndex,
    ),
    enemyEncounter: null,
    // no expedition in camp, and nothing seen yet (Phase 17)
    expedition: null,
    seenAdventureEventIds: [],
  };
}
