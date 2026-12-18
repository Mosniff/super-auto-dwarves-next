import type { CampRoster } from "./campRoster";
import type { ChooseRandomIndex } from "./chooseRandomIndex";
import type { AdventureOptionRoll } from "./adventureOdds";
import { isCharacterDowned } from "./adventureOutcomes";
import { chooseAdventureEvent } from "./adventureEventPools";
import type { GameState } from "./types";

// The day's expedition (Phase 17, the human's design): created at camp ->
// adventure, carried into the battle, discarded at battle -> camp. It holds
// the expedition roster (the copy of the camp roster that the adventure
// and the battle use), the day's adventure event and its seed, and what
// the adventure left behind. Stored on the Game; present in adventurePhase
// and battlePhase, null in campPhase.

export const MAX_ADVENTURE_SEED = 0xffffffff;

// What the player chose and what came of it, stored so a reload shows the
// same reveal. The outcomes themselves come from the event data
// (adventureOutcomesForRoll); this records the roll and who each outcome
// landed on, in order. Since A6c it also keeps the expedition roster and
// pending gold from just before the choice: the reveal starts from them
// and folds the outcomes in one at a time (adventureResolutionReveal.ts),
// like a battle's initial state and events. No per-outcome states are
// stored.
export interface AdventureResolution {
  optionId: string;
  optionRoll: AdventureOptionRoll;
  affectedCharacterIdsByOutcome: string[][];
  expeditionRosterBeforeChoice: CampRoster;
  pendingGoldBeforeChoice: number;
}

export interface Expedition {
  expeditionRoster: CampRoster;
  adventureEventId: string;
  // seeds the adventure's pure random source (the roll, then any random
  // targets); an unsigned 32-bit integer, rolled by the server
  adventureSeed: number;
  // added to (or taken from) the next camp's starting gold
  pendingGold: number;
  // added to the coming enemy's points (day x depth), which never go
  // below 0
  enemyPointsChange: number;
  // null until the player chooses an option
  resolution: AdventureResolution | null;
}

// What camp -> adventure needs from the server's randomness: the day's
// event (and the run's seen list after picking it) and the adventure seed.
export interface AdventureStart {
  adventureEventId: string;
  nextSeenAdventureEventIds: string[];
  adventureSeed: number;
}

// Injected into advanceGame so the pure logic never rolls anything; the
// server supplies the randomness (the CreateEnemyEncounter pattern).
export type CreateAdventureStart = (
  enteringGameState: GameState,
) => AdventureStart;

// The day's event, from the depth and the run's seen list, with the
// server's randomness. The adventure seed is rolled by the server too and
// only carried here.
export function generateAdventureStart(
  enteringGameState: GameState,
  chooseRandomIndex: ChooseRandomIndex,
  adventureSeed: number,
): AdventureStart {
  const adventureEventChoice = chooseAdventureEvent(
    enteringGameState.depth,
    enteringGameState.seenAdventureEventIds,
    chooseRandomIndex,
  );

  return {
    adventureEventId: adventureEventChoice.adventureEventId,
    nextSeenAdventureEventIds: adventureEventChoice.nextSeenAdventureEventIds,
    adventureSeed,
  };
}

// The new expedition for the day: a copy of the camp roster, nothing
// pending, nothing chosen.
export function startExpedition(
  campRoster: CampRoster,
  adventureStart: AdventureStart,
): Expedition {
  return {
    expeditionRoster: [...campRoster],
    adventureEventId: adventureStart.adventureEventId,
    adventureSeed: adventureStart.adventureSeed,
    pendingGold: 0,
    enemyPointsChange: 0,
    resolution: null,
  };
}

// The adventure can be left for the battle only once an option has been
// chosen (the human's call: no skipping).
export function isAdventureResolved(gameState: GameState): boolean {
  return (
    gameState.phase === "adventurePhase" &&
    gameState.expedition !== null &&
    gameState.expedition.resolution !== null
  );
}

// The roster the battle fights with: the expedition roster (Phase 17),
// with every dwarf the adventure downed left out of the line-up, as if it
// weren't there (the human's call). If all are downed the roster is empty,
// which the battle treats as an instant loss. Throws when a battle has no
// expedition (the save's invariant).
export function battleCampRoster(gameState: GameState): CampRoster {
  if (gameState.expedition === null) {
    throw new Error("A battle needs the day's expedition.");
  }
  return gameState.expedition.expeditionRoster.map((character) =>
    character === null || isCharacterDowned(character) ? null : character,
  );
}
