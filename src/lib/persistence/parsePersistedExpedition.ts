import {
  ADVENTURE_MAXIMUM_CHANCE_PERCENT,
  ADVENTURE_MINIMUM_CHANCE_PERCENT,
  type AdventureOptionRoll,
} from "@/lib/game/adventureOdds";
import type { AdventureBattleModifier } from "@/lib/game/adventureOutcomes";
import type { AdventureEnemyTarget } from "@/lib/game/adventureEvents";
import {
  MAX_ADVENTURE_SEED,
  type AdventureResolution,
  type Expedition,
} from "@/lib/game/expedition";
import { parsePersistedCampRoster } from "./parsePersistedCampRoster";

// Validates the stored expedition (Phase 17): null (camp) or the day's
// expedition. Throws on anything malformed, like the other parsers. The
// adventure event id must be a non-empty string; whether the event still
// exists is not checked here (ids are never deleted once used).

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

const ADVENTURE_ENEMY_TARGET_KINDS: readonly AdventureEnemyTarget["kind"][] = [
  "frontEnemy",
  "randomEnemy",
  "wholeEnemyParty",
];

function isValidBattleModifier(
  candidateModifier: unknown,
): candidateModifier is AdventureBattleModifier {
  if (!isPlainObject(candidateModifier)) {
    return false;
  }
  const { modifierKind, target, amount } = candidateModifier;
  return (
    modifierKind === "enemyDamage" &&
    isPlainObject(target) &&
    (ADVENTURE_ENEMY_TARGET_KINDS as readonly unknown[]).includes(
      target.kind,
    ) &&
    isInteger(amount) &&
    amount > 0
  );
}

function isValidOptionRoll(
  candidateRoll: unknown,
): candidateRoll is AdventureOptionRoll {
  if (!isPlainObject(candidateRoll)) {
    return false;
  }
  if (candidateRoll.rollKind === "certain") {
    return true;
  }
  const { rollKind, chancePercent, rolledValue, succeeded } = candidateRoll;
  return (
    rollKind === "rolled" &&
    isInteger(chancePercent) &&
    chancePercent >= ADVENTURE_MINIMUM_CHANCE_PERCENT &&
    chancePercent <= ADVENTURE_MAXIMUM_CHANCE_PERCENT &&
    isInteger(rolledValue) &&
    rolledValue >= 1 &&
    rolledValue <= 100 &&
    // the stored result must agree with the stored roll
    succeeded === rolledValue <= chancePercent
  );
}

function parseResolution(
  persistedResolution: unknown,
): AdventureResolution | null {
  if (persistedResolution === null) {
    return null;
  }
  if (!isPlainObject(persistedResolution)) {
    throw new Error(
      "Persisted adventure resolution must be an object or null.",
    );
  }
  const { optionId, optionRoll, affectedCharacterIdsByOutcome } =
    persistedResolution;
  if (
    !isNonEmptyString(optionId) ||
    !isValidOptionRoll(optionRoll) ||
    !Array.isArray(affectedCharacterIdsByOutcome) ||
    !affectedCharacterIdsByOutcome.every(
      (affectedCharacterIds) =>
        Array.isArray(affectedCharacterIds) &&
        affectedCharacterIds.every(isNonEmptyString),
    )
  ) {
    throw new Error("Persisted adventure resolution is invalid.");
  }
  return {
    optionId,
    optionRoll,
    affectedCharacterIdsByOutcome: affectedCharacterIdsByOutcome.map(
      (affectedCharacterIds: string[]) => [...affectedCharacterIds],
    ),
  };
}

export function parsePersistedExpedition(
  persistedValue: unknown,
): Expedition | null {
  if (persistedValue === null) {
    return null;
  }

  if (!isPlainObject(persistedValue)) {
    throw new Error("Persisted expedition must be an object or null.");
  }

  const {
    expeditionRoster,
    adventureEventId,
    adventureSeed,
    pendingGold,
    enemyPointsChange,
    battleModifiers,
    resolution,
  } = persistedValue;

  const validatedExpeditionRoster = parsePersistedCampRoster(expeditionRoster);

  if (!isNonEmptyString(adventureEventId)) {
    throw new Error("Persisted expedition has an invalid adventure event id.");
  }

  if (
    !isInteger(adventureSeed) ||
    adventureSeed < 0 ||
    adventureSeed > MAX_ADVENTURE_SEED
  ) {
    throw new Error("Persisted expedition has an invalid adventure seed.");
  }

  if (!isInteger(pendingGold) || !isInteger(enemyPointsChange)) {
    throw new Error(
      "Persisted expedition's pending gold and enemy points change must be integers.",
    );
  }

  if (
    !Array.isArray(battleModifiers) ||
    !battleModifiers.every(isValidBattleModifier)
  ) {
    throw new Error("Persisted expedition has invalid battle modifiers.");
  }

  return {
    expeditionRoster: validatedExpeditionRoster,
    adventureEventId,
    adventureSeed,
    pendingGold,
    enemyPointsChange,
    battleModifiers: [...battleModifiers],
    resolution: parseResolution(resolution),
  };
}

// The run's seen adventure event ids (Phase 17): an array of non-empty
// strings. Throws on anything else.
export function parsePersistedSeenAdventureEventIds(
  persistedValue: unknown,
): string[] {
  if (
    !Array.isArray(persistedValue) ||
    !persistedValue.every(isNonEmptyString)
  ) {
    throw new Error(
      "Persisted seen adventure event ids must be an array of non-empty strings.",
    );
  }
  return [...persistedValue];
}
