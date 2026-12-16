import { describe, it, expect } from "vitest";
import { buildTestCharacter } from "@/test/characterFixtures";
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
});
