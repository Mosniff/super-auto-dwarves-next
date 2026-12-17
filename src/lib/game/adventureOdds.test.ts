import { describe, it, expect, vi } from "vitest";
import { buildTestCharacter } from "@/test/characterFixtures";
import type { CampRoster } from "./campRoster";
import type { CharacterAbility } from "./characterAbilities";
import type { AdventureOption } from "./adventureEvents";
import {
  ADVENTURE_MAXIMUM_CHANCE_PERCENT,
  ADVENTURE_MINIMUM_CHANCE_PERCENT,
  adventureOptionOdds,
  adventureOptionOddsBreakdown,
  adventurePartyPropertyValue,
  rollAdventureOption,
} from "./adventureOdds";

function noAbility(): CharacterAbility | undefined {
  return undefined;
}

// Slot 0 is the front. Experience 0 is level 1, 6 is level 3.
const frontCharacter = buildTestCharacter({
  id: "front",
  attack: 4,
  hp: 5,
  maxHp: 7,
  armour: 1,
  experience: 0,
  characterClassIds: ["miner", "smith"],
  skills: { mining: 1 },
});
const middleCharacter = buildTestCharacter({
  id: "middle",
  attack: 2,
  maxHp: 3,
  armour: 0,
  experience: 6,
  characterClassIds: ["miner"],
  skills: { mining: 2, diplomacy: 1 },
});
const backCharacter = buildTestCharacter({
  id: "back",
  attack: 3,
  maxHp: 6,
  armour: 2,
  experience: 0,
  characterClassIds: ["warrior"],
});

// Gaps are allowed in camp; they never count.
const partyWithGaps: CampRoster = [
  null,
  frontCharacter,
  null,
  middleCharacter,
  backCharacter,
  null,
  null,
];
const emptyParty: CampRoster = [null, null, null, null, null, null, null];

// deliberate test-data update: the option gains empty successOutcomes and failureOutcomes, which AdventureOption now requires (before: no outcome fields; after: successOutcomes: [], failureOutcomes: []) — Phase 17 A3a
const minersOption: AdventureOption = {
  optionId: "dig",
  check: {
    baseChancePercent: 30,
    bonuses: [
      { property: { kind: "skill", skillId: "mining" }, percentPerPoint: 10 },
      {
        property: { kind: "classCount", classId: "miner" },
        percentPerPoint: 5,
      },
    ],
  },
  successOutcomes: [],
  failureOutcomes: [],
};

describe("adventurePartyPropertyValue", () => {
  it("OD1: partySize counts the dwarves, ignoring gaps", () => {
    expect([
      adventurePartyPropertyValue(
        { kind: "partySize" },
        partyWithGaps,
        noAbility,
      ),
      adventurePartyPropertyValue({ kind: "partySize" }, emptyParty, noAbility),
    ]).toEqual([3, 0]);
  });

  it("OD2: skill sums the party's stored skill values", () => {
    expect([
      adventurePartyPropertyValue(
        { kind: "skill", skillId: "mining" },
        partyWithGaps,
        noAbility,
      ),
      adventurePartyPropertyValue(
        { kind: "skill", skillId: "diplomacy" },
        partyWithGaps,
        noAbility,
      ),
    ]).toEqual([3, 1]);
  });

  it("OD3: skill includes passive skill abilities at each dwarf's level (the real Urist)", () => {
    // experience 3 is level 2, so Dirt Lord gives Mining 2
    const levelTwoUrist = buildTestCharacter({
      id: "urist",
      characterTemplateId: "urist",
      experience: 3,
    });
    const storedMiner = buildTestCharacter({
      id: "stored-miner",
      skills: { mining: 1 },
    });
    const party: CampRoster = [
      levelTwoUrist,
      storedMiner,
      null,
      null,
      null,
      null,
      null,
    ];

    expect(
      adventurePartyPropertyValue({ kind: "skill", skillId: "mining" }, party),
    ).toBe(3);
  });

  it("OD4: classCount counts the dwarves that have the class", () => {
    expect(
      (["miner", "smith", "warrior", "mage"] as const).map((classId) =>
        adventurePartyPropertyValue(
          { kind: "classCount", classId },
          partyWithGaps,
          noAbility,
        ),
      ),
    ).toEqual([2, 1, 1, 0]);
  });

  it("OD5: partyStatTotal adds up attack, current hp and armour", () => {
    expect(
      (["attack", "hp", "armour"] as const).map((stat) =>
        adventurePartyPropertyValue(
          { kind: "partyStatTotal", stat },
          partyWithGaps,
          noAbility,
        ),
      ),
    ).toEqual([9, 14, 3]);
  });

  it("OD6: frontStat reads the front dwarf (the first occupied slot), and is 0 for an empty party", () => {
    expect([
      ...(["attack", "hp", "armour"] as const).map((stat) =>
        adventurePartyPropertyValue(
          { kind: "frontStat", stat },
          partyWithGaps,
          noAbility,
        ),
      ),
      adventurePartyPropertyValue(
        { kind: "frontStat", stat: "attack" },
        emptyParty,
        noAbility,
      ),
    ]).toEqual([4, 5, 1, 0]);
  });

  it("OD7: highestLevel and totalLevels read the dwarves' levels, and are 0 for an empty party", () => {
    expect([
      adventurePartyPropertyValue(
        { kind: "highestLevel" },
        partyWithGaps,
        noAbility,
      ),
      adventurePartyPropertyValue(
        { kind: "totalLevels" },
        partyWithGaps,
        noAbility,
      ),
      adventurePartyPropertyValue(
        { kind: "highestLevel" },
        emptyParty,
        noAbility,
      ),
      adventurePartyPropertyValue(
        { kind: "totalLevels" },
        emptyParty,
        noAbility,
      ),
    ]).toEqual([3, 5, 0, 0]);
  });
});

describe("adventureOptionOdds", () => {
  // deliberate test-data update: the option gains empty successOutcomes and failureOutcomes, which AdventureOption now requires (before: no outcome fields; after: successOutcomes: [], failureOutcomes: []) — Phase 17 A3a
  it("OD8: an option without a check is certain", () => {
    expect(
      adventureOptionOdds(
        { optionId: "walk-on", successOutcomes: [], failureOutcomes: [] },
        partyWithGaps,
        noAbility,
      ),
    ).toEqual({ oddsKind: "certain" });
  });

  it("OD9: the chance is the base plus every bonus times its property", () => {
    // 30 + 10 x Mining 3 + 5 x 2 miners = 70
    expect(adventureOptionOdds(minersOption, partyWithGaps, noAbility)).toEqual(
      {
        oddsKind: "roll",
        chancePercent: 70,
      },
    );
  });

  // deliberate test-data update: the option gains empty successOutcomes and failureOutcomes, which AdventureOption now requires (before: no outcome fields; after: successOutcomes: [], failureOutcomes: []) — Phase 17 A3a
  it("OD10: the chance is clamped to 5-95, negative bonuses included", () => {
    const certainLookingOption: AdventureOption = {
      optionId: "easy",
      check: {
        baseChancePercent: 90,
        bonuses: [{ property: { kind: "partySize" }, percentPerPoint: 10 }],
      },
      successOutcomes: [],
      failureOutcomes: [],
    };
    const hopelessLookingOption: AdventureOption = {
      optionId: "sneak",
      check: {
        baseChancePercent: 20,
        bonuses: [{ property: { kind: "partySize" }, percentPerPoint: -10 }],
      },
      successOutcomes: [],
      failureOutcomes: [],
    };

    expect([
      ADVENTURE_MINIMUM_CHANCE_PERCENT,
      ADVENTURE_MAXIMUM_CHANCE_PERCENT,
      adventureOptionOdds(certainLookingOption, partyWithGaps, noAbility),
      adventureOptionOdds(hopelessLookingOption, partyWithGaps, noAbility),
    ]).toEqual([
      5,
      95,
      { oddsKind: "roll", chancePercent: 95 },
      { oddsKind: "roll", chancePercent: 5 },
    ]);
  });
});

describe("rollAdventureOption", () => {
  // deliberate test-data update: the option gains empty successOutcomes and failureOutcomes, which AdventureOption now requires (before: no outcome fields; after: successOutcomes: [], failureOutcomes: []) — Phase 17 A3a
  it("OD11: an option without a check succeeds without using randomness", () => {
    const chooseRandomIndex = vi.fn(() => 0);

    expect({
      roll: rollAdventureOption(
        { optionId: "walk-on", successOutcomes: [], failureOutcomes: [] },
        partyWithGaps,
        chooseRandomIndex,
        noAbility,
      ),
      randomCalls: chooseRandomIndex.mock.calls.length,
    }).toEqual({ roll: { rollKind: "certain" }, randomCalls: 0 });
  });

  it("OD12: a check rolls 1-100 once and succeeds at or below the chance", () => {
    // the chance is 70; index 69 rolls 70 (success), index 70 rolls 71
    const chooseRandomIndexAtChance = vi.fn(() => 69);
    const chooseRandomIndexAboveChance = vi.fn(() => 70);

    expect({
      atChance: rollAdventureOption(
        minersOption,
        partyWithGaps,
        chooseRandomIndexAtChance,
        noAbility,
      ),
      aboveChance: rollAdventureOption(
        minersOption,
        partyWithGaps,
        chooseRandomIndexAboveChance,
        noAbility,
      ),
      randomCallArguments: [
        ...chooseRandomIndexAtChance.mock.calls,
        ...chooseRandomIndexAboveChance.mock.calls,
      ],
    }).toEqual({
      atChance: {
        rollKind: "rolled",
        chancePercent: 70,
        rolledValue: 70,
        succeeded: true,
      },
      aboveChance: {
        rollKind: "rolled",
        chancePercent: 70,
        rolledValue: 71,
        succeeded: false,
      },
      randomCallArguments: [[100], [100]],
    });
  });
});

describe("adventureOptionOddsBreakdown", () => {
  it("OD13: an option without a check is certain; a check lists its base, each bonus's value and change in order, and the clamped chance (Phase 17)", () => {
    const sneakOption: AdventureOption = {
      optionId: "sneak",
      check: {
        baseChancePercent: 20,
        bonuses: [{ property: { kind: "partySize" }, percentPerPoint: -10 }],
      },
      successOutcomes: [],
      failureOutcomes: [],
    };

    expect([
      adventureOptionOddsBreakdown(
        { optionId: "walk-on", successOutcomes: [], failureOutcomes: [] },
        partyWithGaps,
        noAbility,
      ),
      adventureOptionOddsBreakdown(minersOption, partyWithGaps, noAbility),
      adventureOptionOddsBreakdown(sneakOption, partyWithGaps, noAbility),
    ]).toEqual([
      { oddsKind: "certain" },
      {
        oddsKind: "roll",
        baseChancePercent: 30,
        contributions: [
          {
            property: { kind: "skill", skillId: "mining" },
            propertyValue: 3,
            percentChange: 30,
          },
          {
            property: { kind: "classCount", classId: "miner" },
            propertyValue: 2,
            percentChange: 10,
          },
        ],
        chancePercent: 70,
      },
      {
        oddsKind: "roll",
        baseChancePercent: 20,
        contributions: [
          {
            property: { kind: "partySize" },
            propertyValue: 3,
            percentChange: -30,
          },
        ],
        chancePercent: 5,
      },
    ]);
  });
});
