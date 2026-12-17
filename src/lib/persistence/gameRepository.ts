import type { GamePhase, GameState } from "@/lib/game/types";

export interface LoadedGameRecord {
  gameId: string;
  // Deliberately unknown — the database cannot promise this column's shape;
  // validating it is the handler's job (see parsePersistedCampRoster.ts).
  persistedPlayerRoster: unknown;
  gold: number;
  day: number;
  depth: number;
  phase: GamePhase;
  // Deliberately unknown — the database cannot promise this column's shape;
  // validating it is the handler's job (see parsePersistedCharacterShopSlots.ts).
  persistedCharacterShopSlots: unknown;
  // Deliberately unknown — validating it is the handler's job (see
  // parsePersistedEnemyEncounter.ts). Null when no battle is in progress.
  persistedEnemyEncounter: unknown;
  // Deliberately unknown — validating them is parsePersistedExpedition.ts's
  // job (Phase 17). The expedition is null outside adventure and battle.
  // Optional only so test fixtures written before Phase 17 needn't change:
  // a missing value reads as null (no expedition) and [] (nothing seen).
  // prismaGameRepository always passes both columns.
  persistedExpedition?: unknown;
  persistedSeenAdventureEventIds?: unknown;
  revision: number;
  createdAt: Date;
}

// This interface is the seam that lets advanceGameForUser, createGameForUser
// and loadSavedGameForUser be tested without a database — tests supply a
// fake implementation; prismaGameRepository.ts supplies the real one.
export interface GameRepository {
  loadGameForUser(userId: string): Promise<LoadedGameRecord | null>;
  // Writes only if the stored revision still equals expectedRevision,
  // incrementing it on success; resolves true if saved, false if the game
  // changed since it was loaded (a lost race, not an error). See
  // CLAUDE.md -> "Persistence & save model".
  saveGameState(
    gameId: string,
    nextGameState: GameState,
    expectedRevision: number,
  ): Promise<boolean>;
  // Must reject with GameAlreadyExistsError if the user already has a game.
  createGame(userId: string, initialGameState: GameState): Promise<void>;
  // Deleting when no game exists is a no-op, not an error.
  deleteGameForUser(userId: string): Promise<void>;
}
