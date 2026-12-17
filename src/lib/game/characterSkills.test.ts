import { describe, it, expect } from "vitest";
import { buildTestCharacter } from "@/test/characterFixtures";
import {
  findCharacterAbility,
  type CharacterAbility,
} from "./characterAbilities";
import {
  CHARACTER_SKILL_IDS,
  characterSkillValue,
  isCharacterSkillId,
} from "./characterSkills";

describe("characterSkills", () => {
  it("SK1: CHARACTER_SKILL_IDS equals the full skill id list, in order", () => {
    expect(CHARACTER_SKILL_IDS).toEqual(["mining", "diplomacy"]);
  });

  it("SK2: isCharacterSkillId accepts every known skill id", () => {
    expect(["mining", "diplomacy"].map(isCharacterSkillId)).toEqual([
      true,
      true,
    ]);
  });

  it("SK3: isCharacterSkillId rejects non-skill-id values", () => {
    expect(
      ["Mining", "", "lore", "toString", 1, null, undefined, {}].map(
        isCharacterSkillId,
      ),
    ).toEqual([false, false, false, false, false, false, false, false]);
  });

  it("SK4: characterSkillValue reads a stored skill", () => {
    const skilledCharacter = buildTestCharacter({
      skills: { mining: 2, diplomacy: 1 },
    });

    expect([
      characterSkillValue(skilledCharacter, "mining"),
      characterSkillValue(skilledCharacter, "diplomacy"),
    ]).toEqual([2, 1]);
  });

  it("SK5: characterSkillValue is 0 for a skill the character lacks, and for a character with no skills", () => {
    const minerOnlyCharacter = buildTestCharacter({ skills: { mining: 2 } });
    const unskilledCharacter = buildTestCharacter();

    expect([
      characterSkillValue(minerOnlyCharacter, "diplomacy"),
      characterSkillValue(unskilledCharacter, "mining"),
    ]).toEqual([0, 0]);
  });

  it("SK6: a passive skill ability adds its bonus at the character's level to the stored value, for its own skill only", () => {
    const fixturePassiveMiningAbility: CharacterAbility = {
      abilityId: "dirt-lord",
      trigger: "passive",
      skillId: "mining",
      skillBonusByLevel: [2, 4, 6, 8, 10],
    };
    // experience 6 is level 3
    const levelThreeMiner = buildTestCharacter({
      experience: 6,
      skills: { mining: 1 },
    });

    expect([
      characterSkillValue(
        levelThreeMiner,
        "mining",
        () => fixturePassiveMiningAbility,
      ),
      characterSkillValue(
        levelThreeMiner,
        "diplomacy",
        () => fixturePassiveMiningAbility,
      ),
    ]).toEqual([7, 0]);
  });

  it("SK7: with the real data, Urist has Mining N and Biscoff Diplomacy N at level N", () => {
    // experience 0 is level 1, 6 is level 3, 15 is level 5
    const levelOneUrist = buildTestCharacter({
      characterTemplateId: "urist",
      experience: 0,
    });
    const levelThreeUrist = buildTestCharacter({
      characterTemplateId: "urist",
      experience: 6,
    });
    const levelFiveBiscoff = buildTestCharacter({
      characterTemplateId: "biscoff",
      experience: 15,
    });

    expect([
      characterSkillValue(levelOneUrist, "mining"),
      characterSkillValue(levelThreeUrist, "mining"),
      characterSkillValue(levelThreeUrist, "diplomacy"),
      characterSkillValue(levelFiveBiscoff, "diplomacy"),
    ]).toEqual([1, 3, 0, 5]);
  });

  it("SK8: a non-passive ability, or none, adds nothing to the stored value", () => {
    const storedMiner = buildTestCharacter({
      experience: 6,
      skills: { mining: 2 },
    });

    expect([
      characterSkillValue(storedMiner, "mining", () =>
        findCharacterAbility("growing-lad"),
      ),
      characterSkillValue(storedMiner, "mining", () => undefined),
    ]).toEqual([2, 2]);
  });
});
