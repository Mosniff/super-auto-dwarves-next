import type { Character } from "./character";
import type { CharacterAbility } from "./characterAbilities";
import { findCharacterAbilityForCharacter } from "./characterAbilityLookup";
import type { AdventureEvent, AdventureOutcome } from "./adventureEvents";
import {
  adventureOutcomesForRoll,
  applyAdventureOutcomeToNamedDwarves,
  type AdventureRevealState,
} from "./adventureOutcomes";
import type { AdventureResolution } from "./expedition";

// One step of a stored resolution's reveal (Phase 17 A6c): an outcome,
// the dwarves it landed on, and the shown state after it.
export interface AdventureRevealStep {
  outcome: AdventureOutcome;
  affectedCharacterIds: string[];
  revealStateAfter: AdventureRevealState;
}

// A stored resolution, folded (the battle's initial state and events
// pattern): the state from just before the choice, and one step per
// outcome, in order. The last step's state is where the server ended. A
// resolution that doesn't match the event (an unknown option, or a
// different number of outcomes than recorded) is a data error and throws.
export function adventureResolutionReveal(
  adventureEvent: AdventureEvent,
  resolution: AdventureResolution,
  findAbility: (
    character: Character,
  ) => CharacterAbility | undefined = findCharacterAbilityForCharacter,
): {
  revealStateBefore: AdventureRevealState;
  revealSteps: AdventureRevealStep[];
} {
  const chosenOption = adventureEvent.options.find(
    (candidateOption) => candidateOption.optionId === resolution.optionId,
  );
  if (chosenOption === undefined) {
    throw new Error(
      `No option ${resolution.optionId} in adventure event ${adventureEvent.eventId}.`,
    );
  }

  const outcomes = adventureOutcomesForRoll(
    chosenOption,
    resolution.optionRoll,
  );
  if (outcomes.length !== resolution.affectedCharacterIdsByOutcome.length) {
    throw new Error(
      "The stored resolution's outcome targets don't match the event's outcomes.",
    );
  }

  const revealStateBefore: AdventureRevealState = {
    expeditionRoster: resolution.expeditionRosterBeforeChoice,
    pendingGold: resolution.pendingGoldBeforeChoice,
  };
  const revealSteps: AdventureRevealStep[] = [];
  let currentRevealState = revealStateBefore;

  outcomes.forEach((outcome, outcomeIndex) => {
    const affectedCharacterIds =
      resolution.affectedCharacterIdsByOutcome[outcomeIndex];
    currentRevealState = applyAdventureOutcomeToNamedDwarves(
      currentRevealState,
      outcome,
      affectedCharacterIds,
      findAbility,
    );
    revealSteps.push({
      outcome,
      affectedCharacterIds: [...affectedCharacterIds],
      revealStateAfter: currentRevealState,
    });
  });

  return { revealStateBefore, revealSteps };
}
