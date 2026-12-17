import type { CampRoster } from "./campRoster";
import type { CharacterShopSlots } from "./characterShopSlots";
import type { EnemyEncounter } from "./enemyEncounter";
import type { Expedition } from "./expedition";

// camp -> adventure -> battle -> camp (the adventure since Phase 17)
export type GamePhase = "campPhase" | "adventurePhase" | "battlePhase";

// Mirrors the persisted Game run-state described in CLAUDE.md → "Persistence & save model".
// The saved roster is the 7-slot camp roster (gaps allowed), squeezed into a
// gapless battle Roster at battle start.
export interface GameState {
  playerRoster: CampRoster;
  gold: number;
  day: number;
  // how deep the run has gone; incremented with day (Phase 13)
  depth: number;
  phase: GamePhase;
  characterShopSlots: CharacterShopSlots;
  // the stored enemy for the battle in progress: present in battlePhase,
  // null otherwise (Phase 13)
  enemyEncounter: EnemyEncounter | null;
  // the day's expedition: present in adventurePhase and battlePhase, null
  // in campPhase (Phase 17)
  expedition: Expedition | null;
  // every adventure event seen this run, for the no-repeats rule; a pool's
  // ids are cleared from it when the pool is used up (Phase 17)
  seenAdventureEventIds: string[];
}
