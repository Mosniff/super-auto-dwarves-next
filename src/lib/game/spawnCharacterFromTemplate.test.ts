import { describe, it, expect } from "vitest";
import { buildTestCharacterTemplate } from "@/test/characterFixtures";
import { spawnCharacterFromTemplate } from "./spawnCharacterFromTemplate";

// mechanical refactor: replaced with buildTestCharacterTemplate
const fixtureTemplate = buildTestCharacterTemplate({
  characterTemplateId: "fixture-dwarf",
  name: "Fixture Dwarf",
  tier: 2,
  characterClassIds: ["smith", "miner"],
  attack: 3,
  maxHp: 9,
  armour: 2,
});

describe("spawnCharacterFromTemplate", () => {
  // deliberate assertion rewrite: expected value gains characterFactionId "dwarf" (before: no characterFactionId; after: characterFactionId: "dwarf") — Phase 13 factions
  it("S1: builds an owned character from a template with a fresh id, hp at maxHp and no experience", () => {
    const spawnedCharacter = spawnCharacterFromTemplate(
      fixtureTemplate,
      "new-character-1",
    );

    expect(spawnedCharacter).toEqual({
      id: "new-character-1",
      characterTemplateId: "fixture-dwarf",
      name: "Fixture Dwarf",
      tier: 2,
      characterFactionId: "dwarf",
      characterClassIds: ["smith", "miner"],
      attack: 3,
      hp: 9,
      maxHp: 9,
      armour: 2,
      experience: 0,
    });
  });

  it("S2: the spawned character's characterClassIds is a copy, not the template's own array", () => {
    const spawnedCharacter = spawnCharacterFromTemplate(
      fixtureTemplate,
      "new-character-1",
    );

    expect(spawnedCharacter.characterClassIds).not.toBe(
      fixtureTemplate.characterClassIds,
    );
  });

  it("S3: the spawned character copies the template's faction", () => {
    const koboldTemplate = buildTestCharacterTemplate({
      characterFactionId: "kobold",
    });

    expect(
      spawnCharacterFromTemplate(koboldTemplate, "new-character-2")
        .characterFactionId,
    ).toBe("kobold");
  });

  it("S4: the spawned character copies the template's skills, as a copy", () => {
    const minerTemplate = buildTestCharacterTemplate({
      skills: { mining: 2 },
    });

    const spawnedCharacter = spawnCharacterFromTemplate(
      minerTemplate,
      "new-character-3",
    );

    expect({
      skills: spawnedCharacter.skills,
      sharesTemplateObject: spawnedCharacter.skills === minerTemplate.skills,
    }).toEqual({ skills: { mining: 2 }, sharesTemplateObject: false });
  });

  it("S5: a template without skills spawns a character without a skills field", () => {
    const spawnedCharacter = spawnCharacterFromTemplate(
      fixtureTemplate,
      "new-character-4",
    );

    expect("skills" in spawnedCharacter).toBe(false);
  });
});
