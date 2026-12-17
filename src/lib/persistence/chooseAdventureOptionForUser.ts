import {
  chooseAdventureOption,
  type ChooseAdventureOptionRejectionReason,
} from "@/lib/game/chooseAdventureOption";
import { buildGameStateFromLoadedRecord } from "./buildGameStateFromLoadedRecord";
import type { GameRepository } from "./gameRepository";

export interface ChooseAdventureOptionIntent {
  optionId: string;
  expectedRevision: number;
}

export type ChooseAdventureOptionForUserResult =
  | { outcome: "accepted" }
  | {
      outcome: "rejected";
      rejectionReason: ChooseAdventureOptionRejectionReason;
    }
  | { outcome: "stale" };

// Server-authority seam (CLAUDE.md -> "Security / anti-cheat model"): the
// caller supplies only the user id and an intent (which option, and the
// revision the screen was rendered from), never state or an outcome; the
// server rolls from the stored adventure seed (Phase 17). Mirrors the camp
// handlers' check order: load; no game throws; outside adventurePhase, or a
// stale expected revision, is stale; the record is built into trusted game
// state; the pure rule runs and a rejection is returned without saving; an
// accepted result is saved conditionally on the loaded revision, and a
// lost race is also stale.
export async function chooseAdventureOptionForUser(
  userId: string,
  chooseAdventureOptionIntent: ChooseAdventureOptionIntent,
  gameRepository: GameRepository,
): Promise<ChooseAdventureOptionForUserResult> {
  const loadedGameRecord = await gameRepository.loadGameForUser(userId);

  if (loadedGameRecord === null) {
    // Deliberately no user id in this message — it is identifying data and
    // this message may reach logs.
    throw new Error("No game found for this user.");
  }

  if (loadedGameRecord.phase !== "adventurePhase") {
    return { outcome: "stale" };
  }

  if (
    loadedGameRecord.revision !== chooseAdventureOptionIntent.expectedRevision
  ) {
    return { outcome: "stale" };
  }

  const currentGameState = buildGameStateFromLoadedRecord(loadedGameRecord);

  const chooseResult = chooseAdventureOption(
    currentGameState,
    chooseAdventureOptionIntent.optionId,
  );

  if (chooseResult.outcome === "rejected") {
    return {
      outcome: "rejected",
      rejectionReason: chooseResult.rejectionReason,
    };
  }

  const saved = await gameRepository.saveGameState(
    loadedGameRecord.gameId,
    chooseResult.nextGameState,
    loadedGameRecord.revision,
  );

  if (!saved) {
    return { outcome: "stale" };
  }

  return { outcome: "accepted" };
}
