import { isCharacterClassId } from "@/lib/game/characterClasses";
import { isCharacterExperience } from "@/lib/game/characterExperience";
import { isCharacterFactionId } from "@/lib/game/characterFactions";
import { isCharacterSkillId } from "@/lib/game/characterSkills";
import { isCharacterTier } from "@/lib/game/characterTiers";
import type { Character } from "@/lib/game/character";
import { CAMP_ROSTER_SLOT_COUNT, type CampRoster } from "@/lib/game/campRoster";

// Owned characters have no upper bound on their number of classes — only
// templates are capped at 3 — so this only checks length >= 1, validity and
// no duplicates.
function hasValidCharacterClassIds(characterClassIds: unknown): boolean {
  return (
    Array.isArray(characterClassIds) &&
    characterClassIds.length >= 1 &&
    characterClassIds.every((classId) => isCharacterClassId(classId)) &&
    new Set(characterClassIds).size === characterClassIds.length
  );
}

// Skills (Phase 17) are optional: a missing field means no skills. When
// present they must be a plain object mapping known skill ids to
// non-negative integers.
function hasValidCharacterSkills(skills: unknown): boolean {
  if (skills === undefined) {
    return true;
  }

  if (typeof skills !== "object" || skills === null || Array.isArray(skills)) {
    return false;
  }

  return Object.entries(skills).every(
    ([skillId, skillValue]) =>
      isCharacterSkillId(skillId) &&
      typeof skillValue === "number" &&
      Number.isInteger(skillValue) &&
      skillValue >= 0,
  );
}

// The only validator for a persisted character (the old battle-roster
// parser was removed in Phase 8). Template existence is deliberately not
// checked here — owned characters are self-contained and may diverge from
// their template, so characterTemplateId only needs to be a non-empty
// string. experience must be an integer from 0 to MAX_CHARACTER_EXPERIENCE;
// the level is derived from it (levelFromExperience) and never stored.
// armour must be a non-negative integer. characterFactionId must be a known
// faction id (Phase 13). skills, when present, are checked by
// hasValidCharacterSkills (Phase 17).
export function isValidPersistedCharacter(
  candidateCharacter: unknown,
): candidateCharacter is Character {
  if (
    typeof candidateCharacter !== "object" ||
    candidateCharacter === null ||
    Array.isArray(candidateCharacter)
  ) {
    return false;
  }

  const {
    id,
    name,
    attack,
    hp,
    maxHp,
    armour,
    characterTemplateId,
    tier,
    characterFactionId,
    characterClassIds,
    experience,
    skills,
  } = candidateCharacter as Record<string, unknown>;

  return (
    typeof id === "string" &&
    typeof name === "string" &&
    typeof attack === "number" &&
    Number.isFinite(attack) &&
    typeof hp === "number" &&
    Number.isFinite(hp) &&
    typeof maxHp === "number" &&
    Number.isFinite(maxHp) &&
    typeof armour === "number" &&
    Number.isInteger(armour) &&
    armour >= 0 &&
    typeof characterTemplateId === "string" &&
    characterTemplateId.length > 0 &&
    isCharacterTier(tier) &&
    isCharacterFactionId(characterFactionId) &&
    hasValidCharacterClassIds(characterClassIds) &&
    isCharacterExperience(experience) &&
    hasValidCharacterSkills(skills)
  );
}

export function parsePersistedCampRoster(persistedValue: unknown): CampRoster {
  if (!Array.isArray(persistedValue)) {
    throw new Error("Persisted camp roster must be an array.");
  }

  if (persistedValue.length !== CAMP_ROSTER_SLOT_COUNT) {
    throw new Error(
      `Persisted camp roster must have exactly ${CAMP_ROSTER_SLOT_COUNT} slots.`,
    );
  }

  persistedValue.forEach((candidateSlot, slotIndex) => {
    if (candidateSlot === null) {
      return;
    }

    if (!isValidPersistedCharacter(candidateSlot)) {
      throw new Error(
        `Persisted camp roster has an invalid slot at index ${slotIndex}.`,
      );
    }
  });

  return persistedValue as CampRoster;
}
