import type { Character } from "./character";
import type { CharacterAbility } from "./characterAbilities";
import { findCharacterAbilityForCharacter } from "./characterAbilityLookup";
import { levelFromExperience } from "./characterExperience";

// Skills (Phase 17): what a dwarf is good at outside battle, read by
// adventure rolls. A string-literal list like CHARACTER_CLASS_IDS: ids stay
// English in code and saves; display names are translations in the
// characterSkill message namespace.
export const CHARACTER_SKILL_IDS = ["mining", "diplomacy"] as const;

export type CharacterSkillId = (typeof CHARACTER_SKILL_IDS)[number];

// Base skill values by skill id; a skill the character lacks is absent.
// The field is optional on templates and characters (the human's call):
// a missing field means no skills, so read it only through
// characterSkillValue.
export type CharacterSkills = Partial<Record<CharacterSkillId, number>>;

export function isCharacterSkillId(
  candidateSkillId: unknown,
): candidateSkillId is CharacterSkillId {
  return (
    typeof candidateSkillId === "string" &&
    (CHARACTER_SKILL_IDS as readonly string[]).includes(candidateSkillId)
  );
}

// A character's skill: its stored base value plus, when its ability is a
// passive bonus to this skill, the bonus at its level (Phase 17: Dirt Lord,
// Sweet Words). The ability lookup is injected last, as elsewhere.
export function characterSkillValue(
  character: Character,
  skillId: CharacterSkillId,
  findAbility: (
    character: Character,
  ) => CharacterAbility | undefined = findCharacterAbilityForCharacter,
): number {
  const storedSkillValue = character.skills?.[skillId] ?? 0;
  const ability = findAbility(character);

  if (ability?.trigger !== "passive" || ability.skillId !== skillId) {
    return storedSkillValue;
  }

  const characterLevel = levelFromExperience(character.experience);
  return storedSkillValue + ability.skillBonusByLevel[characterLevel - 1];
}
