import type { GameState } from "@/lib/game/types";
import { parsePersistedCampRoster } from "./parsePersistedCampRoster";
import { parsePersistedCharacterShopSlots } from "./parsePersistedCharacterShopSlots";
import { parsePersistedEnemyEncounter } from "./parsePersistedEnemyEncounter";
import {
  parsePersistedExpedition,
  parsePersistedSeenAdventureEventIds,
} from "./parsePersistedExpedition";
import type { LoadedGameRecord } from "./gameRepository";

// The single place a stored record becomes trusted game state: it
// validates the roster, the character shop, the enemy encounter, the
// expedition and the seen adventure events, throwing on any malformed one,
// and enforces the phase invariants: the encounter only in battlePhase; the
// expedition in adventurePhase and battlePhase only, and resolved in
// battlePhase (Phase 17).
export function buildGameStateFromLoadedRecord(
  loadedGameRecord: LoadedGameRecord,
): GameState {
  const validatedPlayerCampRoster = parsePersistedCampRoster(
    loadedGameRecord.persistedPlayerRoster,
  );
  const validatedCharacterShopSlots = parsePersistedCharacterShopSlots(
    loadedGameRecord.persistedCharacterShopSlots,
  );
  const validatedEnemyEncounter = parsePersistedEnemyEncounter(
    loadedGameRecord.persistedEnemyEncounter,
  );

  const validatedExpedition = parsePersistedExpedition(
    loadedGameRecord.persistedExpedition ?? null,
  );
  const validatedSeenAdventureEventIds = parsePersistedSeenAdventureEventIds(
    loadedGameRecord.persistedSeenAdventureEventIds ?? [],
  );

  // Only a battle has its stored enemy (Phase 13).
  if (
    (loadedGameRecord.phase === "battlePhase") !==
    (validatedEnemyEncounter !== null)
  ) {
    throw new Error(
      `A ${loadedGameRecord.phase} game must ${
        loadedGameRecord.phase === "battlePhase" ? "have" : "not have"
      } a stored enemy encounter.`,
    );
  }

  // The day's expedition exists from the adventure to the end of the battle,
  // and a battle is only reached once the adventure is resolved (Phase 17).
  const phaseHasExpedition = loadedGameRecord.phase !== "campPhase";
  if (phaseHasExpedition !== (validatedExpedition !== null)) {
    throw new Error(
      `A ${loadedGameRecord.phase} game must ${
        phaseHasExpedition ? "have" : "not have"
      } an expedition.`,
    );
  }
  if (
    loadedGameRecord.phase === "battlePhase" &&
    validatedExpedition?.resolution === null
  ) {
    throw new Error("A battlePhase game's adventure must be resolved.");
  }

  return {
    playerRoster: validatedPlayerCampRoster,
    gold: loadedGameRecord.gold,
    day: loadedGameRecord.day,
    depth: loadedGameRecord.depth,
    phase: loadedGameRecord.phase,
    characterShopSlots: validatedCharacterShopSlots,
    enemyEncounter: validatedEnemyEncounter,
    expedition: validatedExpedition,
    seenAdventureEventIds: validatedSeenAdventureEventIds,
  };
}
