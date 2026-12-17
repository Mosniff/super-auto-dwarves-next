import { CAMP_STARTING_GOLD } from "./campState";
import {
  countOpenCharacterShopSlots,
  rollCharacterShopSlots,
  type CharacterShopRollingSources,
} from "./characterShopSlots";
import { campStartActivations } from "./campStartAbilities";
import { findCharacterAbilityForCharacter } from "./characterAbilityLookup";
import type { Character } from "./character";
import type { CharacterAbility } from "./characterAbilities";
import type { GameState } from "./types";
import type { CreateEnemyEncounter } from "./enemyEncounter";
import { buildPlaceholderEnemyEncounter } from "./dummyEnemyRoster";
import {
  generateAdventureStart,
  isAdventureResolved,
  startExpedition,
  type CreateAdventureStart,
} from "./expedition";

export function advanceGame(
  gameState: GameState,
  characterShopRollingSources: CharacterShopRollingSources,
  findAbility: (
    character: Character,
  ) => CharacterAbility | undefined = findCharacterAbilityForCharacter,
  // A fixture convenience default (seed 0); the server always passes its
  // own, with a rolled seed (Phase 13).
  createEnemyEncounter: CreateEnemyEncounter = () =>
    buildPlaceholderEnemyEncounter(0),
  // A fixture convenience default (the first pick, seed 0); the server
  // always passes its own, with its own randomness (Phase 17).
  createAdventureStart: CreateAdventureStart = (enteringGameState) =>
    generateAdventureStart(enteringGameState, () => 0, 0),
): GameState {
  switch (gameState.phase) {
    case "campPhase": {
      // The day's adventure (Phase 17): its event is picked once, here,
      // and the camp roster is copied into the expedition roster, which the
      // adventure and the battle use.
      const adventureStart = createAdventureStart(gameState);
      return {
        ...gameState,
        phase: "adventurePhase",
        seenAdventureEventIds: adventureStart.nextSeenAdventureEventIds,
        expedition: startExpedition(gameState.playerRoster, adventureStart),
      };
    }
    case "adventurePhase":
      // No skipping (the human's call): the handler refuses an advance
      // before an option is chosen, so reaching here without one is a
      // programmer error.
      if (!isAdventureResolved(gameState)) {
        throw new Error("The adventure must be resolved before the battle.");
      }
      // The enemy is created once, here, and stored, so every re-resolve
      // of this battle replays it exactly (Phase 13; Phase 17 moved it
      // here, after the adventure, so the adventure can change it).
      return {
        ...gameState,
        phase: "battlePhase",
        enemyEncounter: createEnemyEncounter(gameState),
      };
    case "battlePhase": {
      // A future battle outcome will become an input to this transition
      // (CLAUDE.md → "Persistence & save model"). Every return to camp
      // resets gold to CAMP_STARTING_GOLD, fires every onCampStart
      // ability front to back (Penny Pincher and friends), adds the
      // adventure's pending gold (Phase 17; the total never goes below 0),
      // discards the expedition (so its damage and buffs end), and
      // re-rolls every open slot (sold or still offering), keeping the
      // open-slot count.
      const campStartGoldGained = campStartActivations(
        gameState.playerRoster,
        findAbility,
      ).reduce((total, activation) => total + activation.goldGained, 0);

      return {
        ...gameState,
        phase: "campPhase",
        day: gameState.day + 1,
        // depth goes up with the day on every return to camp (Phase 13)
        depth: gameState.depth + 1,
        gold: Math.max(
          0,
          CAMP_STARTING_GOLD +
            campStartGoldGained +
            (gameState.expedition?.pendingGold ?? 0),
        ),
        characterShopSlots: rollCharacterShopSlots(
          countOpenCharacterShopSlots(gameState.characterShopSlots),
          characterShopRollingSources.availableCharacterTemplates,
          characterShopRollingSources.chooseRandomIndex,
        ),
        // the battle is over; its stored enemy goes with it (Phase 13),
        // and so does the day's expedition (Phase 17)
        enemyEncounter: null,
        expedition: null,
      };
    }
    default: {
      const exhaustiveCheck: never = gameState.phase;
      return exhaustiveCheck;
    }
  }
}
