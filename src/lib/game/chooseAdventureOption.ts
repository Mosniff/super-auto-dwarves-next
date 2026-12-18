import type { Character } from "./character";
import type { CharacterAbility } from "./characterAbilities";
import { findCharacterAbilityForCharacter } from "./characterAbilityLookup";
import { findAdventureEvent, type AdventureEvent } from "./adventureEvents";
import { rollAdventureOption } from "./adventureOdds";
import {
  adventureOutcomesForRoll,
  applyAdventureOutcomes,
} from "./adventureOutcomes";
import { createSeededChooseRandomIndex } from "./seededRandomSource";
import type { GameState } from "./types";

export type ChooseAdventureOptionRejectionReason =
  "notInAdventure" | "alreadyChosen" | "unknownOption";

export type ChooseAdventureOptionResult =
  | { outcome: "accepted"; nextGameState: GameState }
  | {
      outcome: "rejected";
      rejectionReason: ChooseAdventureOptionRejectionReason;
    };

// The player's one choice in the day's adventure (Phase 17). Pure: the
// randomness is the stored adventure seed, so the same choice always gives
// the same result. The roll comes first, then any random targets, from one
// source. Experience lands on both rosters; everything else on the
// expedition roster (applyAdventureOutcomes). A rejection is an expected
// outcome, never a throw; an unknown stored event is a data error and
// throws.
export function chooseAdventureOption(
  gameState: GameState,
  optionId: string,
  findAbility: (
    character: Character,
  ) => CharacterAbility | undefined = findCharacterAbilityForCharacter,
  findEvent: (
    adventureEventId: string,
  ) => AdventureEvent | undefined = findAdventureEvent,
): ChooseAdventureOptionResult {
  const expedition = gameState.expedition;
  if (gameState.phase !== "adventurePhase" || expedition === null) {
    return { outcome: "rejected", rejectionReason: "notInAdventure" };
  }

  if (expedition.resolution !== null) {
    return { outcome: "rejected", rejectionReason: "alreadyChosen" };
  }

  const adventureEvent = findEvent(expedition.adventureEventId);
  if (adventureEvent === undefined) {
    throw new Error(`Unknown adventure event: ${expedition.adventureEventId}`);
  }

  const adventureOption = adventureEvent.options.find(
    (candidateOption) => candidateOption.optionId === optionId,
  );
  if (adventureOption === undefined) {
    return { outcome: "rejected", rejectionReason: "unknownOption" };
  }

  const chooseRandomIndex = createSeededChooseRandomIndex(
    expedition.adventureSeed,
  );
  const optionRoll = rollAdventureOption(
    adventureOption,
    expedition.expeditionRoster,
    chooseRandomIndex,
    findAbility,
  );
  const { nextOutcomeState, outcomeReports } = applyAdventureOutcomes(
    {
      campRoster: gameState.playerRoster,
      expeditionRoster: expedition.expeditionRoster,
      pendingGold: expedition.pendingGold,
      enemyPointsChange: expedition.enemyPointsChange,
    },
    adventureOutcomesForRoll(adventureOption, optionRoll),
    chooseRandomIndex,
    findAbility,
  );

  return {
    outcome: "accepted",
    nextGameState: {
      ...gameState,
      playerRoster: nextOutcomeState.campRoster,
      expedition: {
        ...expedition,
        expeditionRoster: nextOutcomeState.expeditionRoster,
        pendingGold: nextOutcomeState.pendingGold,
        enemyPointsChange: nextOutcomeState.enemyPointsChange,
        resolution: {
          optionId,
          optionRoll,
          affectedCharacterIdsByOutcome: outcomeReports.map(
            (outcomeReport) => outcomeReport.affectedCharacterIds,
          ),
          expeditionRosterBeforeChoice: expedition.expeditionRoster,
          pendingGoldBeforeChoice: expedition.pendingGold,
        },
      },
    },
  };
}
