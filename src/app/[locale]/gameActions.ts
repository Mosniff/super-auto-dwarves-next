"use server";

import { randomUUID, randomInt } from "node:crypto";
import { refresh } from "next/cache";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { readCurrentUserId } from "@/lib/supabase/readCurrentUserId";
import { prismaUserRepository } from "@/lib/persistence/prismaUserRepository";
import { prismaGameRepository } from "@/lib/persistence/prismaGameRepository";
import { createGameForUser } from "@/lib/persistence/createGameForUser";
import { endRunForUser } from "@/lib/persistence/endRunForUser";
import { advanceGameForUser } from "@/lib/persistence/advanceGameForUser";
import { buyCharacterForUser } from "@/lib/persistence/buyCharacterForUser";
import { repositionCharacterForUser } from "@/lib/persistence/repositionCharacterForUser";
import { mergeCharacterForUser } from "@/lib/persistence/mergeCharacterForUser";
import { sellCharacterForUser } from "@/lib/persistence/sellCharacterForUser";
import { chooseAdventureOptionForUser } from "@/lib/persistence/chooseAdventureOptionForUser";
import { GameAlreadyExistsError } from "@/lib/persistence/gameAlreadyExistsError";
import { isGamePhase } from "@/lib/game/isGamePhase";
import { generateEnemyEncounter } from "@/lib/game/generateEnemyEncounter";
import { MAX_BATTLE_SEED } from "@/lib/game/enemyEncounter";
import {
  generateAdventureStart,
  MAX_ADVENTURE_SEED,
} from "@/lib/game/expedition";
import {
  listCharacterTemplates,
  listPlayerShopCharacterTemplates,
} from "@/lib/game/characterTemplates";
import type { CharacterShopRollingSources } from "@/lib/game/characterShopSlots";
import { parseIntegerFormValue } from "@/lib/forms/parseIntegerFormValue";

// These actions take no game state from the client — intents, not state
// (CLAUDE.md, "Security / anti-cheat model"). Advance accepts only the
// expected phase as an intent qualifier; buy, reposition, merge and sell
// accept only slot indices and the expected revision, and choosing an
// adventure option only the option id and the expected revision, likewise
// validated qualifiers, never prices, gold, a roster or a roll. Each scopes everything to
// the signed-in session's own user id, so a player can only ever touch
// their own save. None of them creates a session: with no session, they
// redirect to the home page, and guest sign-in lives only in
// startPlayingAction.ts. Error UX beyond the duplicate-save case below is
// deliberately deferred.

// The single place real randomness enters, on the server only — every pure
// game module takes it injected (CLAUDE.md -> "Persistence & save model").
// The shop rolls only the player's faction (Phase 13).
function buildServerCharacterShopRollingSources(): CharacterShopRollingSources {
  return {
    availableCharacterTemplates: listPlayerShopCharacterTemplates(),
    chooseRandomIndex: (optionCount) => randomInt(optionCount),
  };
}

async function redirectToLocalePath(href: string): Promise<never> {
  const locale = await getLocale();

  return redirect({ href, locale });
}

// Never signs in — readCurrentUserId only ever reads an existing session.
async function requireSignedInUserId(): Promise<string> {
  const userId = await readCurrentUserId();

  if (userId !== null) {
    return userId;
  }

  return redirectToLocalePath("/");
}

export async function createGameAction(): Promise<void> {
  const userId = await requireSignedInUserId();

  await prismaUserRepository.ensureUserExists(userId);

  try {
    await createGameForUser(
      userId,
      prismaGameRepository,
      buildServerCharacterShopRollingSources(),
    );
  } catch (error) {
    // The save slab only ever offers "New game" when the player has no
    // save, so a duplicate here can only come from a double-submit or a
    // second tab — taking the player to their existing save is the
    // correct outcome, not an error to surface.
    if (!(error instanceof GameAlreadyExistsError)) {
      throw error;
    }
  }

  await redirectToLocalePath("/play");
}

export async function advanceGameAction(formData: FormData): Promise<void> {
  const userId = await requireSignedInUserId();

  // The phase here is an intent qualifier, not game state: it's validated
  // below, and the worst a tampered value can do is have the request
  // ignored (a mismatched phase) or rejected (not a phase at all).
  const submittedExpectedPhase = formData.get("expectedCurrentPhase");

  if (!isGamePhase(submittedExpectedPhase)) {
    throw new Error("Invalid advance intent.");
  }

  await advanceGameForUser(
    userId,
    submittedExpectedPhase,
    prismaGameRepository,
    buildServerCharacterShopRollingSources(),
    // The enemy is generated and the battle seed rolled here, on the server
    // only, then stored with the game (Phase 13).
    (enteringGameState) =>
      generateEnemyEncounter(
        enteringGameState,
        (optionCount) => randomInt(optionCount),
        randomInt(MAX_BATTLE_SEED + 1),
      ),
    // The day's adventure event is picked and its seed rolled here, on the
    // server only, then stored with the game (Phase 17).
    (enteringGameState) =>
      generateAdventureStart(
        enteringGameState,
        (optionCount) => randomInt(optionCount),
        randomInt(MAX_ADVENTURE_SEED + 1),
      ),
  );

  // Advance keeps the player on /play, so like the camp actions it
  // re-renders in place rather than redirecting. A redirect is a
  // navigation that remounts the page, and a later transition depends on
  // components staying mounted across a phase change.
  refresh();
}

// Accepted, rejected and stale outcomes all end with refresh(), so the
// player sees the authoritative state. Player-facing rejection messages
// are deferred, like the rest of error UX.
//
// It is refresh() rather than a redirect deliberately: a redirect to the
// current page is a navigation and remounts the camp, replaying every
// card's entrance animation, whereas refresh() re-renders in place, so
// only changed slots animate.
export async function buyCharacterAction(formData: FormData): Promise<void> {
  const userId = await requireSignedInUserId();

  const submittedShopSlotIndex = parseIntegerFormValue(
    formData.get("shopSlotIndex"),
  );
  const submittedTargetRosterSlotIndex = parseIntegerFormValue(
    formData.get("targetRosterSlotIndex"),
  );
  const submittedExpectedRevision = parseIntegerFormValue(
    formData.get("expectedRevision"),
  );

  if (
    submittedShopSlotIndex === null ||
    submittedTargetRosterSlotIndex === null ||
    submittedExpectedRevision === null
  ) {
    throw new Error("Invalid buy intent.");
  }

  await buyCharacterForUser(
    userId,
    {
      shopSlotIndex: submittedShopSlotIndex,
      targetRosterSlotIndex: submittedTargetRosterSlotIndex,
      expectedRevision: submittedExpectedRevision,
    },
    {
      gameRepository: prismaGameRepository,
      characterTemplates: listCharacterTemplates(),
      generateCharacterId: () => randomUUID(),
    },
  );

  refresh();
}

export async function repositionCharacterAction(
  formData: FormData,
): Promise<void> {
  const userId = await requireSignedInUserId();

  const submittedFromSlotIndex = parseIntegerFormValue(
    formData.get("fromSlotIndex"),
  );
  const submittedToSlotIndex = parseIntegerFormValue(
    formData.get("toSlotIndex"),
  );
  const submittedExpectedRevision = parseIntegerFormValue(
    formData.get("expectedRevision"),
  );

  if (
    submittedFromSlotIndex === null ||
    submittedToSlotIndex === null ||
    submittedExpectedRevision === null
  ) {
    throw new Error("Invalid reposition intent.");
  }

  await repositionCharacterForUser(
    userId,
    {
      fromSlotIndex: submittedFromSlotIndex,
      toSlotIndex: submittedToSlotIndex,
      expectedRevision: submittedExpectedRevision,
    },
    prismaGameRepository,
  );

  refresh();
}

export async function mergeCharacterAction(formData: FormData): Promise<void> {
  const userId = await requireSignedInUserId();

  const submittedFromSlotIndex = parseIntegerFormValue(
    formData.get("fromSlotIndex"),
  );
  const submittedIntoSlotIndex = parseIntegerFormValue(
    formData.get("intoSlotIndex"),
  );
  const submittedExpectedRevision = parseIntegerFormValue(
    formData.get("expectedRevision"),
  );

  if (
    submittedFromSlotIndex === null ||
    submittedIntoSlotIndex === null ||
    submittedExpectedRevision === null
  ) {
    throw new Error("Invalid merge intent.");
  }

  await mergeCharacterForUser(
    userId,
    {
      fromSlotIndex: submittedFromSlotIndex,
      intoSlotIndex: submittedIntoSlotIndex,
      expectedRevision: submittedExpectedRevision,
    },
    prismaGameRepository,
  );

  refresh();
}

export async function sellCharacterAction(formData: FormData): Promise<void> {
  const userId = await requireSignedInUserId();

  const submittedSlotIndex = parseIntegerFormValue(formData.get("slotIndex"));
  const submittedExpectedRevision = parseIntegerFormValue(
    formData.get("expectedRevision"),
  );

  if (submittedSlotIndex === null || submittedExpectedRevision === null) {
    throw new Error("Invalid sell intent.");
  }

  await sellCharacterForUser(
    userId,
    {
      slotIndex: submittedSlotIndex,
      expectedRevision: submittedExpectedRevision,
    },
    prismaGameRepository,
  );

  refresh();
}

// The player's one choice in the day's adventure (Phase 17). The option id
// is a qualifier the server checks against the stored event; the roll and
// the outcomes come from the stored seed, never from the client.
export async function chooseAdventureOptionAction(
  formData: FormData,
): Promise<void> {
  const userId = await requireSignedInUserId();

  const submittedOptionId = formData.get("optionId");
  const submittedExpectedRevision = parseIntegerFormValue(
    formData.get("expectedRevision"),
  );

  if (
    typeof submittedOptionId !== "string" ||
    submittedOptionId.length === 0 ||
    submittedExpectedRevision === null
  ) {
    throw new Error("Invalid adventure choice intent.");
  }

  await chooseAdventureOptionForUser(
    userId,
    {
      optionId: submittedOptionId,
      expectedRevision: submittedExpectedRevision,
    },
    prismaGameRepository,
  );

  refresh();
}

export async function deleteGameAction(): Promise<void> {
  const userId = await requireSignedInUserId();

  await prismaGameRepository.deleteGameForUser(userId);

  await redirectToLocalePath("/saves");
}

// The game-over screen's "Return to menu" (Phase 13): the server alone
// decides whether the run is over. A lost run's save is deleted and the
// player goes to /saves (a route change, so a redirect); a refused intent
// re-renders /play in place.
export async function endRunAction(): Promise<void> {
  const userId = await requireSignedInUserId();

  const endRunResult = await endRunForUser(userId, prismaGameRepository);

  if (endRunResult === "runNotLost") {
    refresh();
    return;
  }

  await redirectToLocalePath("/saves");
}
